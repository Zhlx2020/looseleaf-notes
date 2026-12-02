#!/usr/bin/env python3
"""Phase 1 探测续 —— 追查上一轮两个疑点。"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_env():
    with open(os.path.join(ROOT, ".env.local"), encoding="utf-8") as f:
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
print("=" * 8, "A. 重复 POST 同一条内容 —— 上一轮 parent 400 的疑点", "=" * 8)
for i in range(3):
    code, r = req("POST", "/api/memos", {"content": "重复内容探测 probe-repeat", "visibility": "PRIVATE"})
    print(f"  第{i+1}次 -> code={code} name={r.get('name') if isinstance(r, dict) else None}")
    print(f"          完整响应: {jd(r)[:220]}")
    if isinstance(r, dict) and r.get("name"):
        created.append(r["name"].split("/")[-1])

print()
print("=" * 8, "B. POST 携带各种非法字段会怎样", "=" * 8)
for extra in ({"pinned": True}, {"parent": "memos/x"}, {"tags": ["a"]}, {"state": "ARCHIVED"}, {"property": {"title": "x"}}):
    body = {"content": "非法字段探测 " + jd(extra), "visibility": "PRIVATE"}
    body.update(extra)
    code, r = req("POST", "/api/memos", body)
    ok = code == 200
    got = {k: r.get(k) for k in ("pinned", "parent", "tags", "state")} if isinstance(r, dict) else r
    print(f"  extra={jd(extra):32} -> {code} got={jd(got)[:150]}")
    if ok and isinstance(r, dict) and r.get("name"):
        created.append(r["name"].split("/")[-1])

print()
print("=" * 8, "C. 列表排序与 pinned 行为", "=" * 8)
code, r = req("GET", "/api/memos", query={"filter": "parent == null", "pageSize": "100"})
memos = r.get("memos", []) if isinstance(r, dict) else []
print("  count =", len(memos))
for m in memos[:8]:
    print(f"    {m.get('name')} pinned={m.get('pinned')} create={m.get('createTime')} snippet={m.get('snippet','')[:20]!r}")
print("  order by createTime desc?", [m.get("createTime") for m in memos] == sorted([m.get("createTime") for m in memos], reverse=True))

print()
print("=" * 8, "D. filter 传空字符串 / 非法 CEL", "=" * 8)
for f in ("", "bogus(", "creator == 'users/qoder' && creator == 'users/other'"):
    code, r = req("GET", "/api/memos", query={"filter": f, "pageSize": "100"})
    n = len(r.get("memos", [])) if isinstance(r, dict) else "?"
    msg = r.get("message") if isinstance(r, dict) else r
    print(f"  filter={f!r} -> {code} count={n} {'' if code == 200 else str(msg)[:110]}")

print()
print("=" * 8, "E. 附件挂载 updateMask + 完整上传流程", "=" * 8)
import base64  # noqa: E402

payload = "附件内容".encode("utf-8")
b64 = base64.b64encode(payload).decode("ascii")
code, r = req("POST", "/api/attachments:upload", {
    "spec": {"attachment": {"filename": "att.txt", "type": "text/plain"}, "totalSize": str(len(payload))},
    "writeOffset": "0", "data": b64, "finishWrite": True,
})
print("  upload ->", code, jd(r)[:200])
att = r.get("attachment", {}) if isinstance(r, dict) else {}
if att.get("name") and created:
    mid = created[0]
    code, r = req("PATCH", f"/api/memos/{mid}",
                  {"name": f"memos/{mid}", "attachments": [att]},
                  query={"updateMask": "attachments"})
    got = r.get("attachments") if isinstance(r, dict) else r
    print("  attach ->", code, jd(got)[:200])

print()
print("=" * 8, "F. 清理", "=" * 8)
for m in created:
    if m:
        code, _ = req("DELETE", f"/api/memos/{m}")
        print("  delete", m, "->", code)
