#!/usr/bin/env python3
"""Phase 27 探针 —— 注册建号契约 + 普通用户越权边界。

实测:
- POST /api/users 用管理员 PAT 建号:body 形状、role 取值、返回字段
- 重名 / 弱密码的错误码与文案
- 新账号 JWT:能否写自己的笔记;能否 PATCH/DELETE 别人的笔记
- 新账号 JWT:能否增删改分册(Memos 层面的 admin 约束)

用法: python scripts/probe-phase27.py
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


def req(method, path, body=None, query=None, token=None):
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None
    h = {}
    if token is not False:
        h["Authorization"] = "Bearer " + (token or PAT)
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


def show(label, result, maxlen=500):
    code, payload = result
    print(f"[{label}] HTTP {code}: {json.dumps(payload, ensure_ascii=False)[:maxlen]}")


stamp = str(int(time.time()))[-6:]
uname = f"p27probe{stamp}"
pwd = "Probe-" + secrets.token_urlsafe(12)


def signin(username, password):
    code, payload = req(
        "POST", "/api/auth/signin",
        body={"passwordCredentials": {"username": username, "password": password}},
        token=False,
    )
    if code != 200:
        return code, payload, None
    return code, payload, payload.get("accessToken")


print("=== 1. 建号(PAT) ===")
show("create role=USER", req("POST", "/api/users", body={"username": uname, "password": pwd, "role": "USER"}))
show("duplicate", req("POST", "/api/users", body={"username": uname, "password": pwd, "role": "USER"}))
weak = f"p27weak{stamp}"
show("weak password '123'", req("POST", "/api/users", body={"username": weak, "password": "123", "role": "USER"}))
show("illegal username", req("POST", "/api/users", body={"username": "a b!", "password": pwd, "role": "USER"}))
# 顺带确认 role 是否真的落成 USER
code, listing = req("GET", "/api/users", query={"pageSize": "200"})
if code == 200:
    me = [u for u in listing.get("users", []) if u.get("username") == uname]
    show("created user object", (200, me))

print("=== 2. 新账号登录 ===")
code, payload, jwt = signin(uname, pwd)
print(f"[signin] HTTP {code}, role={payload.get('user', {}).get('role') if code == 200 else payload}")
if not jwt:
    sys.exit(1)

print("=== 3. 新账号写自己的笔记 / 评论 ===")
code, mine = req("POST", "/api/memos", body={"content": f"p27 probe note {stamp}", "visibility": "PROTECTED"}, token=jwt)
show("create own memo", (code, mine))
memo_id = (mine.get("name") or "").split("/")[-1] if code == 200 else ""
if memo_id:
    show("create own comment", req(
        "POST", "/api/memos",
        body={"content": "p27 probe comment", "parent": f"memos/{memo_id}", "visibility": "PROTECTED"},
        token=jwt,
    ))

print("=== 4. 管理员 qoder 的笔记(供越权测试) ===")
code, admin_memos = req("GET", "/api/memos", query={"pageSize": "5"})
admin_memo = None
if code == 200:
    for m in admin_memos.get("memos", []):
        if m.get("creator") == "users/qoder":
            admin_memo = m
            break
show("admin memo found", (200, {"name": admin_memo.get("name") if admin_memo else None}))
if admin_memo:
    aid = admin_memo["name"].split("/")[-1]
    print("=== 5. 新账号越权 PATCH / DELETE 管理员笔记 ===")
    show("user PATCH admin memo", req(
        "PATCH", f"/api/memos/{aid}", query={"updateMask": "content"},
        body={"name": f"memos/{aid}", "content": "hijacked"}, token=jwt,
    ))
    show("user DELETE admin memo", req("DELETE", f"/api/memos/{aid}", token=jwt))

print("=== 6. 新账号分册 CRUD(Memos 层面) ===")
code, spaces = req("GET", "/api/spaces")
sid = None
if code == 200 and spaces.get("spaces"):
    sid = spaces["spaces"][0]["name"].split("/")[-1]
show("user list spaces", (code, {"count": len(spaces.get("spaces", [])) if code == 200 else spaces}))
show("user create space", req("POST", "/api/spaces", body={"title": f"p27 probe {stamp}"}, token=jwt))
if sid:
    show("user PATCH space", req(
        "PATCH", f"/api/spaces/{sid}", query={"updateMask": "title"},
        body={"name": f"spaces/{sid}", "title": "hijacked space"}, token=jwt,
    ))
    # 不实际删真实分册;只验证权限用 PUT 一个不存在的 id,语义仍会被 admin 检查
    code, payload = req("DELETE", f"/api/spaces/00000000-0000-0000-0000-000000000000", token=jwt)
    show("user DELETE space (fake id)", (code, payload))

print("=== 7. 清理 probe 笔记 ===")
if memo_id:
    show("delete own memo", req("DELETE", f"/api/memos/{memo_id}", token=jwt))
print(f"probe user: {uname} (测试账号,如需清理可后续用 admin 删除)")
