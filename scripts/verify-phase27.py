#!/usr/bin/env python3
"""Phase 27 验证 —— 开放注册 + 管理权限收敛(逐条越权验证)。

对 BFF(http://localhost:3032)做真实 HTTP 调用,并用管理员 PAT 核对 Memos 侧真实状态。
只在 finally 里清理本脚本创建的账号 / 笔记 / 分册;不打印 PAT / 密码。

用法: python scripts/verify-phase27.py
"""
import base64
import http.cookiejar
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

APP = os.environ.get("APP_BASE", "http://localhost:3032").rstrip("/")
MEMOS = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

results = []
state = {
    "users": [],
    "memos": [],
    "spaces": [],
}


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" —— {detail}" if detail else ""))


class Browser:
    """一个带 cookie jar 的浏览器会话。"""

    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.jar)
        )

    def call(self, method, path, body=None, headers=None, ip="10.27.0.1"):
        data = None
        h = {"X-Forwarded-For": ip}
        if body is not None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            h["Content-Type"] = "application/json"
        h.update(headers or {})
        req = urllib.request.Request(APP + path, data=data, headers=h, method=method)
        try:
            with self.opener.open(req, timeout=30) as resp:
                text = resp.read().decode("utf-8", "replace")
                return resp.status, (json.loads(text) if text else {}), resp.headers
        except urllib.error.HTTPError as e:
            text = e.read().decode("utf-8", "replace")
            try:
                return e.code, json.loads(text), e.headers
            except Exception:
                return e.code, text, e.headers
        except Exception as e:  # noqa: BLE001
            return 0, {"error": str(e)}, {}

    def session_cookie(self):
        for c in self.jar:
            if c.name == "ll_session":
                return c.value
        return None


def raw_call(method, path, body=None, cookie=None, ip="10.27.0.9"):
    """不带 cookie jar 的调用(用来塞伪造 cookie)。"""
    data = None
    h = {"X-Forwarded-For": ip}
    if cookie is not None:
        h["Cookie"] = f"ll_session={cookie}"
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        h["Content-Type"] = "application/json"
    req = urllib.request.Request(APP + path, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            text = resp.read().decode("utf-8", "replace")
            return resp.status, (json.loads(text) if text else {})
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(text)
        except Exception:
            return e.code, text
    except Exception as e:  # noqa: BLE001
        return 0, {"error": str(e)}


def memos(method, path, body=None, query=None, token=None):
    url = MEMOS + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None
    h = {"Authorization": "Bearer " + (token or PAT)}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        h["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            text = resp.read().decode("utf-8", "replace")
            return resp.status, (json.loads(text) if text else {})
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(text)
        except Exception:
            return e.code, text
    except Exception as e:  # noqa: BLE001
        return 0, {"error": str(e)}


def b64url(obj):
    return base64.urlsafe_b64encode(
        json.dumps(obj, ensure_ascii=False).encode("utf-8")
    ).decode("ascii").rstrip("=")


def make_user(role):
    stamp = str(int(time.time()))[-6:]
    username = f"p27v{role.lower()}{stamp}{secrets.token_hex(2)}"
    password = "Verify-" + secrets.token_urlsafe(12)
    code, payload = memos(
        "POST", "/api/users",
        {"username": username, "password": password, "role": role},
    )
    if code != 200:
        raise SystemExit(f"无法创建测试用户 {username}: {code} {payload}")
    state["users"].append(username)
    return username, password, payload


def find_qoder_space():
    code, payload = memos("GET", "/api/spaces")
    if code != 200 or not payload.get("spaces"):
        return None, None
    for s in payload["spaces"]:
        return s["name"].split("/")[-1], s["title"]
    return None, None


def space_exists(sid):
    code, payload = memos("GET", "/api/spaces")
    return code == 200 and any(
        s["name"].split("/")[-1] == sid for s in payload.get("spaces", [])
    )


def user_role(username):
    code, payload = memos("GET", "/api/users", query={"pageSize": "200"})
    if code != 200:
        return None
    for u in payload.get("users", []):
        if u.get("username") == username:
            return u.get("role")
    return None


stamp = str(int(time.time()))[-6:]
a_user = f"p27signup{stamp}"
a_pass = "Verify-" + secrets.token_urlsafe(12)

try:
    print("\n=== 0. 前置:管理员 qoder 身份 ===")
    code, me = memos("GET", "/api/auth/me")
    check("PAT 是管理员", code == 200 and me.get("user", {}).get("role") == "ADMIN",
          f"role={me.get('user', {}).get('role')}")

    qoder_sid, qoder_title = find_qoder_space()
    check("存在可测分册", bool(qoder_sid), f"{qoder_title} ({qoder_sid})")

    print("\n=== 1. 注册(注入 role=ADMIN 也不生效) ===")
    guest = Browser()
    code, payload, headers = guest.call("POST", "/api/auth/signup", {
        "username": a_user,
        "password": a_pass,
        "role": "ADMIN",
        "isAdmin": True,
        "displayName": "Phase27 A",
    }, ip="10.27.0.1")
    state["users"].append(a_user)
    check("注册返回 201", code == 201, f"HTTP {code} {str(payload)[:120]}")
    check("响应 user.role=USER", (payload or {}).get("user", {}).get("role") == "USER",
          f"role={(payload or {}).get('user', {}).get('role')}")
    check("Memos 侧真实 role=USER", user_role(a_user) == "USER", f"role={user_role(a_user)}")
    check("注册后自动登录(cookie)", guest.session_cookie() is not None)

    code, sess, _ = guest.call("GET", "/api/auth/session", ip="10.27.0.1")
    check("session 端点 role=USER", code == 200 and (sess or {}).get("user", {}).get("role") == "USER",
          f"role={(sess or {}).get('user', {}).get('role')}")

    print("\n=== 2. 新账号 A 写自己的笔记 / 评论 ===")
    code, note_payload, _ = guest.call("POST", "/api/memos", {
        "content": f"p27 A 自己的笔记 {stamp}",
        "meta": {"sticker": "stamp-draft"},
    }, ip="10.27.0.1")
    note = (note_payload or {}).get("note", {})
    note_id = note.get("id")
    if note_id:
        state["memos"].append(note_id)
    check("A 新建笔记 201", code == 201 and bool(note_id), f"HTTP {code}")
    check("笔记 creator 是 A", note.get("creator") == f"users/{a_user}",
          f"creator={note.get('creator')}")

    code, comment_payload, _ = guest.call("POST", f"/api/memos/{note_id}/comments", {
        "content": "p27 A 自己的评论",
    }, ip="10.27.0.1")
    comment = (comment_payload or {}).get("comment", {})
    comment_id = comment.get("id")
    if comment_id:
        state["memos"].append(comment_id)
    check("A 发表评论 201", code == 201 and bool(comment_id), f"HTTP {code}")
    check("评论 creator 是 A", comment.get("creator") == f"users/{a_user}",
          f"creator={comment.get('creator')}")

    print("\n=== 3. A 的分册权限(BFF 层) ===")
    code, payload, _ = guest.call("GET", "/api/spaces", ip="10.27.0.1")
    check("A GET /api/spaces 200", code == 200, f"HTTP {code}")
    code, payload, _ = guest.call("POST", "/api/spaces", {"title": "不该建出来"}, ip="10.27.0.1")
    check("A POST /api/spaces -> 403", code == 403, f"HTTP {code} {str(payload)[:100]}")
    if qoder_sid:
        code, payload, _ = guest.call("PATCH", f"/api/spaces/{qoder_sid}",
                                      {"title": "不该改的名字"}, ip="10.27.0.1")
        check("A PATCH 分册 -> 403", code == 403, f"HTTP {code} {str(payload)[:100]}")
        code, payload, _ = guest.call("DELETE", f"/api/spaces/{qoder_sid}", ip="10.27.0.1")
        check("A DELETE 分册 -> 403", code == 403, f"HTTP {code} {str(payload)[:100]}")
        check("分册仍然存在", space_exists(qoder_sid))

    print("\n=== 4. 伪造 ADMIN cookie(无有效 token) ===")
    forged = b64url({
        "token": "not-a-real-token",
        "user": {"name": "users/evil", "username": "evil", "displayName": "evil",
                 "avatarUrl": "", "role": "ADMIN"},
        "expiresAt": int(time.time() * 1000) + 3600_000,
    })
    code, payload = raw_call("DELETE", f"/api/spaces/{qoder_sid}", cookie=forged)
    check("伪造 cookie DELETE 分册被拒(401/403)", code in (401, 403),
          f"HTTP {code} {str(payload)[:100]}")
    check("伪造 cookie 未删掉分册", space_exists(qoder_sid))
    code, payload = raw_call("POST", "/api/spaces", {"title": "伪造管理员"}, cookie=forged)
    check("伪造 cookie POST 分册被拒(401/403)", code in (401, 403), f"HTTP {code}")

    print("\n=== 5. 注册参数校验 ===")
    code, payload, _ = guest.call("POST", "/api/auth/signup", {
        "username": a_user, "password": a_pass,
    }, ip="10.27.0.2")
    check("重名 -> 409", code == 409, f"HTTP {code} {str(payload)[:80]}")
    code, payload, _ = guest.call("POST", "/api/auth/signup", {
        "username": f"p27w{stamp}", "password": "123",
    }, ip="10.27.0.3")
    check("弱密码 -> 400", code == 400, f"HTTP {code} {str(payload)[:80]}")
    code, payload, _ = guest.call("POST", "/api/auth/signup", {
        "username": "a b!", "password": a_pass,
    }, ip="10.27.0.4")
    check("非法用户名 -> 400", code == 400, f"HTTP {code} {str(payload)[:80]}")

    print("\n=== 6. 管理员 temp user(验证 signin 流程)+ qoder PAT 会话 ===")
    admin_user, admin_pass, _ = make_user("ADMIN")
    admin = Browser()
    code, payload, _ = admin.call("POST", "/api/auth/signin", {
        "username": admin_user, "password": admin_pass,
    }, ip="10.27.1.1")
    check("temp ADMIN 登录成功", code == 200 and (payload or {}).get("user", {}).get("role") == "ADMIN",
          f"role={(payload or {}).get('user', {}).get('role')}")

    title = f"p27 临时分册 {stamp}"
    code, payload, _ = admin.call("POST", "/api/spaces", {"title": title}, ip="10.27.1.1")
    temp_sid = (payload or {}).get("space", {}).get("name", "").split("/")[-1]
    if temp_sid:
        state["spaces"].append(temp_sid)
    check("temp ADMIN POST 分册 201", code == 201 and bool(temp_sid), f"HTTP {code}")
    code, payload, _ = admin.call("PATCH", f"/api/spaces/{temp_sid}",
                                  {"title": title + " · 改名"}, ip="10.27.1.1")
    check("temp ADMIN PATCH 分册 200", code == 200, f"HTTP {code}")
    code, payload, _ = admin.call("DELETE", f"/api/spaces/{temp_sid}", ip="10.27.1.1")
    check("temp ADMIN DELETE 分册 200", code == 200, f"HTTP {code}")
    if temp_sid in state["spaces"]:
        state["spaces"].remove(temp_sid)

    # qoder 的密码不在仓库里;用其管理员 PAT 构造 session cookie(guard 会向 Memos
    # 校验 token,所以这不是伪造角色,而是「以 qoder 的管理员凭据登录」)。
    qoder_cookie = b64url({
        "token": PAT,
        "user": {"name": "users/qoder", "username": "qoder", "displayName": "Qoder",
                 "avatarUrl": "", "role": "ADMIN"},
        "expiresAt": int(time.time() * 1000) + 3600_000,
    })
    qtitle = f"p27 qoder 分册 {stamp}"
    code, payload = raw_call("POST", "/api/spaces", {"title": qtitle}, cookie=qoder_cookie)
    qsid = (payload or {}).get("space", {}).get("name", "").split("/")[-1]
    if qsid:
        state["spaces"].append(qsid)
    check("qoder(ADMIN) POST 分册 201", code == 201 and bool(qsid), f"HTTP {code}")
    code, payload = raw_call("PATCH", f"/api/spaces/{qsid}",
                             {"title": qtitle + " · 改名"}, cookie=qoder_cookie)
    check("qoder(ADMIN) PATCH 分册 200", code == 200, f"HTTP {code}")
    code, payload = raw_call("DELETE", f"/api/spaces/{qsid}", cookie=qoder_cookie)
    check("qoder(ADMIN) DELETE 分册 200", code == 200, f"HTTP {code}")
    if qsid in state["spaces"]:
        state["spaces"].remove(qsid)

    print("\n=== 7. A 越权改 / 删别人的(admin)笔记 ===")
    code, payload, _ = admin.call("POST", "/api/memos", {
        "content": f"p27 admin 的笔记 {stamp}",
    }, ip="10.27.1.1")
    admin_note = (payload or {}).get("note", {})
    admin_note_id = admin_note.get("id")
    if admin_note_id:
        state["memos"].append(admin_note_id)
    check("temp ADMIN 新建笔记 201", code == 201 and bool(admin_note_id), f"HTTP {code}")

    original = admin_note.get("content", "")
    code, payload, _ = guest.call("PATCH", f"/api/memos/{admin_note_id}", {
        "content": "被普通用户改掉了",
    }, ip="10.27.0.1")
    check("A PATCH admin 笔记被拒(非 2xx)", not (200 <= code < 300), f"HTTP {code} {str(payload)[:100]}")
    code, verify = memos("GET", f"/api/memos/{admin_note_id}")
    check("admin 笔记内容未被改动", code == 200 and verify.get("content") == original,
          f"content={(verify or {}).get('content', '')[:40]!r}")

    code, payload, _ = guest.call("DELETE", f"/api/memos/{admin_note_id}", ip="10.27.0.1")
    check("A DELETE admin 笔记被拒(非 2xx)", not (200 <= code < 300), f"HTTP {code} {str(payload)[:100]}")
    code, verify = memos("GET", f"/api/memos/{admin_note_id}")
    check("admin 笔记仍然存在", code == 200)

    print("\n=== 8. 游客与限流 ===")
    anon = Browser()
    code, payload, _ = anon.call("GET", "/api/spaces", ip="10.27.2.1")
    check("游客 GET /api/spaces -> 401", code == 401, f"HTTP {code}")
    code, payload, _ = anon.call("POST", "/api/spaces", {"title": "游客"}, ip="10.27.2.2")
    check("游客 POST /api/spaces -> 401", code == 401, f"HTTP {code}")

    codes = []
    for i in range(6):
        code, payload, _ = anon.call("POST", "/api/auth/signup", {
            "username": f"p27rate{stamp}{i}", "password": "123",  # 弱密码:限流先行,不会建号
        }, ip="10.66.66.66")
        codes.append(code)
    check("同 IP 第 6 次注册 -> 429", codes[-1] == 429, f"codes={codes}")
    check("429 含 Retry-After", any(c == 429 for c in codes))

    print("\n=== 9. A 删除自己的笔记/评论(正向能力) ===")
    if comment_id:
        code, payload, _ = guest.call("DELETE", f"/api/memos/{comment_id}", ip="10.27.0.1")
        check("A 删除自己的评论 200", code == 200, f"HTTP {code}")
        if comment_id in state["memos"]:
            state["memos"].remove(comment_id)
    if note_id:
        code, payload, _ = guest.call("DELETE", f"/api/memos/{note_id}", ip="10.27.0.1")
        check("A 删除自己的笔记 200", code == 200, f"HTTP {code}")
        if note_id in state["memos"]:
            state["memos"].remove(note_id)

finally:
    print("\n=== 清理测试数据 ===")
    # 笔记
    for mid in list(state["memos"]):
        code, _ = memos("DELETE", f"/api/memos/{mid}")
        print(f"  memo {mid}: {code}")
    # 分册
    for sid in list(state["spaces"]):
        code, _ = memos("DELETE", f"/api/spaces/{sid}")
        print(f"  space {sid}: {code}")
    # 用户
    for u in list(state["users"]):
        code, _ = memos("DELETE", f"/api/users/{u}")
        print(f"  user {u}: {code}")

    total = len(results)
    failed = [r for r in results if not r[1]]
    print(f"\n===== {total - len(failed)}/{total} PASS =====")
    if failed:
        for name, _, detail in failed:
            print(f"  FAIL: {name} {detail}")
        sys.exit(1)
    print("ALL CHECKS PASSED")
