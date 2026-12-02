#!/usr/bin/env python3
"""Phase 17 探针 B —— 评论列表到底怎么查。

A 探针发现 `filter=parent == 'memos/<id>'` 返回空。这里保留数据逐条试:
- GET /api/memos/<id> 的 commentCount
- 专用 comments 端点
- CEL 字段名 parent / parent_id / reply_to
- 不同引号、state=ALL、用评论作者 JWT
- 默认列表会不会混入评论

用法: python scripts/probe-phase17b.py
"""
import json
import os
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.environ.get("ENV_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if not os.path.exists(os.path.join(ROOT, ".env.local")):
    ROOT = "C:/Users/zlx/Documents/AIwork/qoder/app"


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


def req(method, path, body=None, query=None, token=None):
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None
    h = {"Authorization": "Bearer " + (token or PAT)}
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


def show(label, result, maxlen=260):
    code, payload = result
    print(f"[{label}] HTTP {code}: {json.dumps(payload, ensure_ascii=False)[:maxlen]}")


def names(payload):
    if isinstance(payload, dict) and isinstance(payload.get("memos"), list):
        return [(m.get("name"), m.get("parent"), m.get("creator")) for m in payload["memos"]]
    return None


stamp = str(int(time.time()))[-6:]
username = f"p17probe{stamp}"
password = "Probe-" + secrets.token_urlsafe(12)
show("create user", req("POST", "/api/users", body={"username": username, "password": password}))
code, signin = req("POST", "/api/auth/signin", body={"passwordCredentials": {"username": username, "password": password}})
jwt = signin.get("accessToken") if isinstance(signin, dict) else None
print("jwt:", bool(jwt))

code, parent = req("POST", "/api/memos", token=jwt, body={"content": "P17B 父笔记", "visibility": "PRIVATE"})
parent_name = parent.get("name")
parent_id = parent_name.split("/")[-1]
print("parent:", parent_name)

code, r1 = req("POST", "/api/memos", token=jwt, body={"content": "P17B 评论一", "parent": parent_name})
code, r2 = req("POST", "/api/memos", body={"content": "P17B 评论二(admin)", "parent": parent_name})
print("reply1:", r1.get("name"), "| reply2:", r2.get("name"))

print("\n== A. 父 memo 详情(commentCount) ==")
code, got = req("GET", f"/api/memos/{parent_id}")
print("commentCount:", got.get("commentCount"), "| keys:", sorted(got.keys()))

print("\n== B. 专用端点 ==")
for path in [
    f"/api/memos/{parent_id}/comments",
    f"/api/memos/{parent_name}/comments",
    f"/api/comments?memo={parent_name}",
    f"/api/memos/{parent_id}/replies",
]:
    show(path, req("GET", path))

print("\n== C. CEL 字段名 ==")
for f in [
    f"parent == '{parent_name}'",
    f'parent == "{parent_name}"',
    f"parent == '{parent_id}'",
    f"parent_id == '{parent_id}'",
    "parent != null",
    f"parent != '' && parent == '{parent_name}'",
]:
    code, payload = req("GET", "/api/memos", query={"filter": f, "pageSize": "20"})
    print(f"[filter {f}] HTTP {code}: {names(payload) if code == 200 else json.dumps(payload, ensure_ascii=False)[:200]}")

print("\n== D. state / 鉴权 变体 ==")
for label, q, tok in [
    ("state=ALL + parent", {"filter": f"parent == '{parent_name}'", "state": "ALL", "pageSize": "20"}, None),
    ("state=NORMAL + parent", {"filter": f"parent == '{parent_name}'", "state": "NORMAL", "pageSize": "20"}, None),
    ("parent + JWT 作者", {"filter": f"parent == '{parent_name}'", "pageSize": "20"}, jwt),
    ("creator + JWT 作者", {"filter": f"creator == 'users/{username}'", "pageSize": "20"}, jwt),
    ("creator (PAT)", {"filter": f"creator == 'users/{username}'", "pageSize": "20"}, None),
]:
    code, payload = req("GET", "/api/memos", query=q, token=tok)
    print(f"[{label}] HTTP {code}: {names(payload) if code == 200 else json.dumps(payload, ensure_ascii=False)[:200]}")

print("\n== E. 默认列表混入评论吗(前 30 条) ==")
code, payload = req("GET", "/api/memos", query={"pageSize": "30"})
if code == 200:
    hit = [m for m in payload.get("memos", []) if m.get("parent")]
    print("total:", len(payload.get("memos", [])), "| with parent:", [(m["name"], m["parent"]) for m in hit])
    print("any of our replies:", [m["name"] for m in payload.get("memos", []) if m["name"] in (r1.get("name"), r2.get("name"))])

print("\n== F. 评论是否可按 parent 用 pageToken 翻页 / 是否继承父 visibility ==")
code, payload = req("GET", "/api/memos", query={"filter": f"parent == '{parent_name}'", "pageSize": "1"})
print("reply visibility:", r1.get("visibility"), r2.get("visibility"), "| parent visibility:", parent.get("visibility"))

print("\n== G. 清理 ==")
for r in (r1, r2):
    if r.get("name"):
        show("delete " + r["name"], req("DELETE", f"/api/memos/{r['name'].split('/')[-1]}"))
show("delete parent", req("DELETE", f"/api/memos/{parent_id}"))
show("delete user", req("DELETE", f"/api/users/{username}"))
print("DONE")
