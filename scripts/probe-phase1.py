#!/usr/bin/env python3
"""Phase 1 收尾探测 —— 确认 BFF 实现所需的 Memos 契约细节。
只打印结论,不打印 PAT。

用法: python scripts/probe-phase1.py
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_env():
    path = os.path.join(ROOT, ".env.local")
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env()
BASE = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.stderr.reconfigure(encoding="utf-8", errors="replace")


def req(method, path, body=None, query=None):
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None
    h = {"Authorization": "Bearer " + PAT}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        h["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            txt, code = resp.read().decode("utf-8", "replace"), resp.status
    except urllib.error.HTTPError as e:
        txt, code = e.read().decode("utf-8", "replace"), e.code
    except Exception as e:  # noqa: BLE001
        return 0, {"error": str(e)}
    try:
        return code, json.loads(txt)
    except Exception:  # noqa: BLE001
        return code, txt


def jd(o):
    return json.dumps(o, ensure_ascii=False)


created = []


def section(t):
    print("\n" + "=" * 8, t, "=" * 8)


# ---------------------------------------------------------------- A
section("A. 子评论是否会混进无 filter 的列表")
code, parent = req("POST", "/api/memos", {"content": "父笔记 probe-parent", "visibility": "PRIVATE"})
pid = parent.get("name", "").split("/")[-1]
created.append(pid)
code, child = req("POST", "/api/memos", {"content": "子评论 probe-child", "visibility": "PRIVATE", "parent": pid})
cid = child.get("name", "").split("/")[-1]
created.append(cid)
print("create parent", code, pid)
print("create child ", code, cid, "parent field =", child.get("parent"))
code, allm = req("GET", "/api/memos", query={"pageSize": "100"})
names = [m.get("name") for m in allm.get("memos", [])] if isinstance(allm, dict) else []
print("list no filter -> parent in list:", ("memos/" + pid) in names, "| child in list:", ("memos/" + cid) in names)
code, top = req("GET", "/api/memos", query={"filter": "parent == null", "pageSize": "100"})
tnames = [m.get("name") for m in top.get("memos", [])] if isinstance(top, dict) else []
print("list filter 'parent == null' -> parent in list:", ("memos/" + pid) in names and ("memos/" + pid) in tnames,
      "| child in list:", ("memos/" + cid) in tnames)

# ---------------------------------------------------------------- B
section("B. updateMask 字段名 —— pinned / visibility / state / attachments")
for field, value in (("pinned", True), ("visibility", "PUBLIC"), ("state", "ARCHIVED")):
    code, r = req("PATCH", f"/api/memos/{pid}",
                  {"name": f"memos/{pid}", field: value},
                  query={"updateMask": field})
    ok = isinstance(r, dict) and r.get(field) == value
    msg = r.get("message") if isinstance(r, dict) else r
    print(f"  updateMask={field:11} -> {code} applied={ok} {'' if ok else msg}")

# 创建时能否直接带 pinned
code, r = req("POST", "/api/memos", {"content": "probe pinned at create", "visibility": "PRIVATE", "pinned": True})
print("  create with pinned=true ->", code, "pinned =", r.get("pinned") if isinstance(r, dict) else r)
if isinstance(r, dict) and r.get("name"):
    created.append(r["name"].split("/")[-1])

# 非法 updateMask 会怎样
code, r = req("PATCH", f"/api/memos/{pid}", {"name": f"memos/{pid}", "pinned": False},
              query={"updateMask": "bogus_field"})
print("  updateMask=bogus_field ->", code, jd(r)[:160])

# 不带 mask
code, r = req("PATCH", f"/api/memos/{pid}", {"name": f"memos/{pid}", "pinned": False})
print("  no mask ->", code, jd(r)[:160])

# ---------------------------------------------------------------- C
section("C. CEL 组合表达式")
code, sp = req("GET", "/api/spaces")
space = sp.get("spaces", [{}])[0].get("name") if isinstance(sp, dict) and sp.get("spaces") else None
print("space =", space)
for f in (
    "parent == null && space == 'spaces/x'",
    f"parent == null && space == '{space}'",
    "parent == null && creator == 'users/qoder'",
    "parent == null && visibility == 'PRIVATE'",
    "parent == null && state == 'NORMAL'",
    "\"probe\" in tags",
):
    code, r = req("GET", "/api/memos", query={"filter": f, "pageSize": "100"})
    n = len(r.get("memos", [])) if isinstance(r, dict) else "?"
    msg = r.get("message") if isinstance(r, dict) else r
    print(f"  {f!r} -> {code} count={n} {'' if code == 200 else msg}")

# 注入尝试
inj = "space == 'x' || creator == 'users/qoder'"
code, r = req("GET", "/api/memos", query={"filter": inj, "pageSize": "100"})
print("  injection-ish ->", code, "count =", len(r.get("memos", [])) if isinstance(r, dict) else "?")

# ---------------------------------------------------------------- D
section("D. pageSize 边界 / 分页 token")
for ps in ("0", "1", "500", "1000"):
    code, r = req("GET", "/api/memos", query={"filter": "parent == null", "pageSize": ps})
    n = len(r.get("memos", [])) if isinstance(r, dict) else "?"
    msg = r.get("message") if isinstance(r, dict) else r
    print(f"  pageSize={ps} -> {code} count={n} {'' if code == 200 else msg}")
code, r = req("GET", "/api/memos", query={"filter": "parent == null", "pageSize": "2"})
tok = r.get("nextPageToken", "") if isinstance(r, dict) else ""
print("  pageSize=2 nextPageToken =", repr(tok))
if tok:
    code, r2 = req("GET", "/api/memos", query={"filter": "parent == null", "pageSize": "2", "pageToken": tok})
    ids1 = [m["name"] for m in r.get("memos", [])] if isinstance(r, dict) else []
    ids2 = [m["name"] for m in r2.get("memos", [])] if isinstance(r, dict) else []
    print("  page2 status", code, "overlap =", set(ids1) & set(ids2))

# ---------------------------------------------------------------- E
section("E. 错误形状与 code 取值")
code, r = req("GET", "/api/memos/does-not-exist-0000")
print("  GET missing memo ->", code, jd(r)[:200])
code, r = req("DELETE", "/api/memos/does-not-exist-0000")
print("  DELETE missing memo ->", code, jd(r)[:200])
code, r = req("POST", "/api/memos", {"visibility": "PRIVATE"})
print("  POST without content ->", code, jd(r)[:200])
code, r = req("PATCH", "/api/memos/" + pid, {"name": f"memos/{pid}", "content": "x"}, query={"updateMask": "content"})
print("  PATCH content on parent ->", code, "ok" if code == 200 else jd(r)[:200])

# ---------------------------------------------------------------- F
section("F. 附件上传:先 spec 后 data vs 一次带上")
import base64  # noqa: E402

payload = "probe-附件-中文".encode("utf-8")
b64 = base64.b64encode(payload).decode("ascii")
code, r = req("POST", "/api/attachments:upload", {
    "spec": {"attachment": {"filename": "p.txt", "type": "text/plain"}, "totalSize": str(len(payload))},
    "writeOffset": "0", "finishWrite": True,
})
print("  spec-only + finishWrite ->", code, jd(r)[:220])
code, r = req("POST", "/api/attachments:upload", {
    "spec": {"attachment": {"filename": "p2.txt", "type": "text/plain"}, "totalSize": str(len(payload))},
    "writeOffset": "0", "data": b64, "finishWrite": True,
})
print("  spec+data+finishWrite  ->", code, jd(r)[:220])

# ---------------------------------------------------------------- G
section("G. 清理")
for m in created:
    if m:
        code, r = req("DELETE", f"/api/memos/{m}")
        print("  delete", m, "->", code)
