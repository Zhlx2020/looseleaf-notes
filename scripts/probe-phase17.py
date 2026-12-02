#!/usr/bin/env python3
"""Phase 17 探针 —— 登录契约 + 评论(replies)契约。

实测:
- POST /api/auth/signin 的请求/响应形状、JWT 能否直接当 Bearer 用
- GET /api/auth/me 用 JWT
- 评论 = 带 parent 的 memo:创建 body 形状、列表查询方式、commentCount
- signout 端点是否存在

用法: python scripts/probe-phase17.py
只打印结论,不打印 PAT / 密码。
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
            txt, code, headers = resp.read().decode("utf-8", "replace"), resp.status, dict(resp.headers)
    except urllib.error.HTTPError as e:
        txt, code, headers = e.read().decode("utf-8", "replace"), e.code, dict(e.headers)
    except Exception as e:  # noqa: BLE001
        return 0, {"error": str(e)}, {}
    try:
        return code, json.loads(txt), headers
    except Exception:  # noqa: BLE001
        return code, txt, headers


def show(label, result, maxlen=420):
    code, payload, _ = result
    print(f"[{label}] HTTP {code}: {json.dumps(payload, ensure_ascii=False)[:maxlen]}")


def keys(obj, label):
    print(f"  {label} keys: {sorted(obj.keys()) if isinstance(obj, dict) else type(obj).__name__}")


stamp = str(int(time.time()))[-6:]
username = f"p17probe{stamp}"
password = "Probe-" + secrets.token_urlsafe(12)

print("== 1. 建临时用户(管理员 PAT) ==")
show("create user", req("POST", "/api/users", body={
    "username": username, "password": password, "displayName": "Phase17 Probe",
}))

print("\n== 2. 登录 ==")
code, signin, headers = req("POST", "/api/auth/signin", body={
    "passwordCredentials": {"username": username, "password": password},
})
show("signin", (code, signin, headers))
jwt = signin.get("accessToken") if isinstance(signin, dict) else None
if isinstance(signin, dict):
    keys(signin, "signin")
    if isinstance(signin.get("user"), dict):
        keys(signin["user"], "signin.user")
print("  has accessToken:", bool(jwt))
print("  set-cookie headers:", [v for k, v in headers.items() if k.lower() == "set-cookie"])

show("signin wrong password", req("POST", "/api/auth/signin", body={
    "passwordCredentials": {"username": username, "password": "wrong-password"},
}))

if not jwt:
    print("!! 无 JWT,后续跳过")
    sys.exit(1)

print("\n== 3. JWT 当 Bearer 用 ==")
show("auth me (JWT)", req("GET", "/api/auth/me", token=jwt))

print("\n== 4. 用 JWT 建父 memo ==")
code, parent, _ = req("POST", "/api/memos", token=jwt, body={
    "content": "Phase17 探针父笔记 —— 可删除", "visibility": "PRIVATE",
})
show("create parent", (code, parent, {}))
parent_name = parent.get("name") if isinstance(parent, dict) else None
if isinstance(parent, dict):
    print("  parent.creator:", parent.get("creator"), "| parent:", parent.get("parent"), "| visibility:", parent.get("visibility"))
    keys(parent, "memo")
parent_id = parent_name.split("/")[-1] if parent_name else None

if not parent_id:
    print("!! 父 memo 创建失败,终止")
    sys.exit(1)

print("\n== 5. 建评论(parent 字段的三种写法) ==")
attempts = [
    ("parent=memos/<id>", {"content": "探针评论 A", "parent": parent_name}),
    ("parent=<id>", {"content": "探针评论 B", "parent": parent_id}),
    ("parent + visibility 省略", {"content": "探针评论 C", "parent": parent_name, "visibility": "PRIVATE"}),
]
reply_ids = []
for label, body in attempts:
    code, reply, _ = req("POST", "/api/memos", token=jwt, body=body)
    show(f"create reply [{label}]", (code, reply, {}))
    if code == 200 and isinstance(reply, dict) and reply.get("name"):
        print("   reply.parent:", reply.get("parent"), "| creator:", reply.get("creator"), "| visibility:", reply.get("visibility"))
        reply_ids.append(reply["name"].split("/")[-1])

print("\n== 6. 查评论的三种方式 ==")
show("GET ?parent=<memos/name>", req("GET", "/api/memos", query={"parent": parent_name, "pageSize": "20"}))
show("GET ?parent=<id>", req("GET", "/api/memos", query={"parent": parent_id, "pageSize": "20"}))
show("GET filter parent == 'memos/<id>'", req("GET", "/api/memos", query={
    "filter": f"parent == '{parent_name}'", "pageSize": "20"}))
show("GET filter parent == '<id>'", req("GET", "/api/memos", query={
    "filter": f"parent == '{parent_id}'", "pageSize": "20"}))
show("GET 无 filter 前 3 条(看是否混入评论)", req("GET", "/api/memos", query={"pageSize": "3"}))

print("\n== 7. 父 memo 的 commentCount ==")
show("get parent after replies", req("GET", f"/api/memos/{parent_id}"))

print("\n== 8. signout 端点 ==")
show("POST /api/auth/signout (JWT)", req("POST", "/api/auth/signout", token=jwt, body={}))
show("POST /api/auth/signout (no body)", req("POST", "/api/auth/signout", token=jwt))
show("auth me after signout", req("GET", "/api/auth/me", token=jwt))

print("\n== 9. 清理 ==")
for rid in reply_ids:
    show(f"delete reply {rid}", req("DELETE", f"/api/memos/{rid}", token=jwt))
show("delete parent", req("DELETE", f"/api/memos/{parent_id}", token=jwt))
# 删除用户(不同版本路径不同,逐个试)
show("delete user", req("DELETE", f"/api/users/{username}"))
show("list users 尾部检查", req("GET", "/api/users", query={"pageSize": "5"}))
print("\nDONE")
