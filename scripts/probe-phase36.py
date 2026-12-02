#!/usr/bin/env python3
"""Phase 36 前置探针:用户 JWT 能否用于附件上传 / 管理员 JWT 能否改他人笔记。

只回答两个实现前提:
  1. `POST /api/attachments:upload` 接受普通用户的 JWT(而不是只有 PAT)。
  2. ADMIN 角色的 JWT PATCH 他人 memo 是否被 Memos 放行。
测试账号在 finally 里删除,不打印 PAT / 密码。
"""
import base64
import json
import os
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if not os.path.exists(os.path.join(ROOT, ".env.local")):
    ROOT = "C:/Users/zlx/Documents/AIwork/qoder/app"
for line in open(os.path.join(ROOT, ".env.local"), encoding="utf-8"):
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))

MEMOS = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

USERS = []


def call(method, path, body=None, token=None, query=None):
    url = MEMOS + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None
    headers = {"Authorization": "Bearer " + (token or PAT)}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            text = resp.read().decode("utf-8", "replace")
            return resp.status, json.loads(text) if text else {}
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(text)
        except Exception:
            return e.code, text


def create_user(role):
    stamp = str(int(time.time()))[-6:]
    username = f"p36probe{role.lower()}{stamp}{secrets.token_hex(2)}"
    password = "Probe-" + secrets.token_urlsafe(12)
    code, payload = call("POST", "/api/users", {
        "username": username, "password": password, "role": role,
    })
    if code != 200:
        raise SystemExit(f"建用户失败 {code} {payload}")
    USERS.append(username)
    code, payload = call("POST", "/api/auth/signin", {
        "passwordCredentials": {"username": username, "password": password},
    })
    if code != 200:
        raise SystemExit(f"登录失败 {code} {payload}")
    return username, payload["accessToken"]


def upload(token, label):
    # 1x1 PNG
    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=="
    )
    code, spec = call("POST", "/api/attachments:upload", {
        "spec": {"attachment": {"filename": f"{label}.png", "type": "image/png"},
                 "totalSize": str(len(png))},
        "writeOffset": "0",
    }, token=token)
    if code != 200:
        return code, spec
    upload_id = spec.get("uploadId")
    code, done = call("POST", "/api/attachments:upload", {
        "uploadId": upload_id,
        "writeOffset": "0",
        "data": base64.b64encode(png).decode(),
        "finishWrite": True,
    }, token=token)
    return code, done


try:
    print("=== 1. 普通用户 JWT 上传附件 ===")
    a, a_token = create_user("USER")
    code, done = upload(a_token, "p36a")
    print(f"USER {a} upload -> HTTP {code} attachment={bool(done.get('attachment'))}")
    assert code == 200 and done.get("attachment"), done

    print("=== 2. 普通用户 JWT 建自己的 memo / 改自己的 memo ===")
    code, memo = call("POST", "/api/memos", {
        "content": "p36 probe A", "visibility": "PROTECTED",
    }, token=a_token)
    print(f"create own memo -> HTTP {code}")
    assert code == 200, memo
    a_memo = memo["name"].split("/")[-1]
    code, patched = call("PATCH", f"/api/memos/{a_memo}", {
        "name": f"memos/{a_memo}", "attachments": [done["attachment"]],
    }, token=a_token, query={"updateMask": "attachments"})
    print(f"patch own memo attachments -> HTTP {code}")
    assert code == 200, patched

    print("=== 3. ADMIN JWT 改普通用户笔记 ===")
    admin, admin_token = create_user("ADMIN")
    code, memos = call("GET", "/api/memos", token=admin_token, query={"pageSize": "50"})
    print(f"ADMIN JWT list memos -> HTTP {code}, visible={len((memos or {}).get('memos', []))}")
    code, patched = call("PATCH", f"/api/memos/{a_memo}", {
        "name": f"memos/{a_memo}", "content": "p36 probe admin edit",
    }, token=admin_token, query={"updateMask": "content"})
    print(f"ADMIN JWT patch A's memo -> HTTP {code} {str(patched)[:100]}")
    print(f"ADMIN JWT read A's memo -> HTTP {call('GET', f'/api/memos/{a_memo}', token=admin_token)[0]}")

    print("=== 4. 普通用户 JWT 改他人笔记(预期 403) ===")
    b, b_token = create_user("USER")
    code, patched = call("PATCH", f"/api/memos/{a_memo}", {
        "name": f"memos/{a_memo}", "content": "p36 probe B edit",
    }, token=b_token, query={"updateMask": "content"})
    print(f"USER B patch A's memo -> HTTP {code} {str(patched)[:100]}")

    call("DELETE", f"/api/memos/{a_memo}")
finally:
    for u in USERS:
        call("DELETE", f"/api/users/{u}")
    print("cleanup done")
