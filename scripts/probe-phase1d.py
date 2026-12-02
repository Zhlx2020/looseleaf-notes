#!/usr/bin/env python3
"""Phase 1 探测四 —— 多字段 updateMask、archived 是否出现在列表、visibility 组合。"""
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
code, m = req("POST", "/api/memos", {"content": "多字段 mask 探测", "visibility": "PRIVATE"})
mid = m.get("name", "").split("/")[-1]
created.append(mid)
print("create ->", code, mid)

print()
print("=" * 8, "A. 多字段 updateMask(逗号分隔)", "=" * 8)
for mask, body in (
    ("content,pinned", {"name": f"memos/{mid}", "content": "新内容", "pinned": True}),
    ("content,visibility", {"name": f"memos/{mid}", "content": "新内容2", "visibility": "PUBLIC"}),
    ("pinned,visibility", {"name": f"memos/{mid}", "pinned": False, "visibility": "PRIVATE"}),
):
    code, r = req("PATCH", f"/api/memos/{mid}", body, query={"updateMask": mask})
    print(f"  mask={mask:22} -> {code}", jd({k: r.get(k) for k in ("content", "pinned", "visibility")})[:150] if isinstance(r, dict) else r)

print()
print("=" * 8, "B. ARCHIVED 状态的笔记是否出现在列表里", "=" * 8)
code, r = req("PATCH", f"/api/memos/{mid}", {"name": f"memos/{mid}", "state": "ARCHIVED"},
              query={"updateMask": "state"})
print("  archive ->", code, "state =", r.get("state") if isinstance(r, dict) else r)
code, lst = req("GET", "/api/memos", query={"pageSize": "100"})
names = [x.get("name") for x in lst.get("memos", [])] if isinstance(lst, dict) else []
print("  archived memo in plain list:", ("memos/" + mid) in names)
code, lst = req("GET", "/api/memos", query={"filter": "parent == null", "pageSize": "100"})
names2 = [x.get("name") for x in lst.get("memos", [])] if isinstance(lst, dict) else []
print("  archived memo in parent==null list:", ("memos/" + mid) in names2)
for f in ("state == 'ARCHIVED'", "archived == true"):
    code, r = req("GET", "/api/memos", query={"filter": f, "pageSize": "100"})
    n = len(r.get("memos", [])) if isinstance(r, dict) else "?"
    print(f"  filter {f!r} -> {code} count={n}")

print()
print("=" * 8, "C. visibility 组合能否过滤", "=" * 8)
for f in ("visibility == 'PUBLIC'", "visibility == 'SPACE'", "creator == 'users/qoder' && visibility == 'PRIVATE'"):
    code, r = req("GET", "/api/memos", query={"filter": f, "pageSize": "100"})
    n = len(r.get("memos", [])) if isinstance(r, dict) else "?"
    print(f"  {f!r} -> {code} count={n}")

print()
print("=" * 8, "D. 清理", "=" * 8)
for x in created:
    if x:
        code, _ = req("DELETE", f"/api/memos/{x}")
        print("  delete", x, "->", code)
