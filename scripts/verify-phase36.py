#!/usr/bin/env python3
"""Phase 36 验证 —— Server Action 权限漏洞修复(必须实证越权被拒)。

覆盖 uploadNoteImage(插图上传)与 saveDrawing(画板保存)两个 Server Action:
  ① 普通用户 A 对他人笔记调用 -> 拒绝,且 Memos 侧数据未变
  ② A 对自己笔记 -> 成功
  ③ ADMIN 对任意笔记 -> 成功
  ④ 未登录 -> 拒绝
额外:伪造 ll_session(cookie 里把 role 改成 ADMIN,但 token 是 A 的)-> 仍拒绝。

服务端动作通过真实 HTTP 调用(Next-Action 头 + Flight JSON body),动作 ID 从
`.next/dev/server/app/note/new/page/server-reference-manifest.json` 读取。
所有测试账号/笔记在 finally 清理;不打印 PAT / 密码 / session token。

用法: python scripts/verify-phase36.py [APP_BASE]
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

APP = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("APP_BASE", "http://localhost:3041")).rstrip("/")
MEMOS = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]
MANIFEST = os.path.join(ROOT, ".next", "dev", "server", "app", "note", "new", "page", "server-reference-manifest.json")

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/"
    "q842iQAAAABJRU5ErkJggg=="
)

results = []
state = {"users": [], "memos": []}


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" —— {detail}" if detail else ""))


# ---------- Memos 管理端(只用 PAT 建号 / 核对 / 清理,不参与被测写入) ----------

def memos(method, path, body=None, query=None):
    url = MEMOS + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None
    headers = {"Authorization": "Bearer " + PAT}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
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


def memo_of(note_id):
    code, payload = memos("GET", f"/api/memos/{note_id}")
    return payload if code == 200 else None


# ---------- BFF 浏览器会话 ----------

class Browser:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def call(self, method, path, body=None):
        data = None
        headers = {}
        if body is not None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(APP + path, data=data, headers=headers, method=method)
        try:
            with self.opener.open(req, timeout=60) as resp:
                text = resp.read().decode("utf-8", "replace")
                return resp.status, (json.loads(text) if text else {})
        except urllib.error.HTTPError as e:
            text = e.read().decode("utf-8", "replace")
            try:
                return e.code, json.loads(text)
            except Exception:
                return e.code, text

    def cookie(self):
        for c in self.jar:
            if c.name == "ll_session":
                return c.value
        return None


def b64url(obj):
    return base64.urlsafe_b64encode(json.dumps(obj, ensure_ascii=False).encode("utf-8")).decode("ascii").rstrip("=")


def unb64url(raw):
    return json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)).decode("utf-8"))


def make_user(role):
    stamp = str(int(time.time()))[-6:]
    username = f"p36{role.lower()}{stamp}{secrets.token_hex(2)}"
    password = "Verify-" + secrets.token_urlsafe(12)
    code, payload = memos("POST", "/api/users", {
        "username": username, "password": password, "role": role,
    })
    if code != 200:
        raise SystemExit(f"无法创建测试用户 {username}: {code} {payload}")
    state["users"].append(username)

    browser = Browser()
    code, payload = browser.call("POST", "/api/auth/signin", {
        "username": username, "password": password,
    })
    if code != 200 or not browser.cookie():
        raise SystemExit(f"测试用户 {username} 登录 BFF 失败: {code} {payload}")
    return browser


# ---------- Server Action 调用 ----------

def load_action_ids():
    if not os.path.exists(MANIFEST):
        raise SystemExit(f"找不到动作清单 {MANIFEST}(先访问一次 {APP}/note/new 让 dev 编译)")
    node = json.load(open(MANIFEST, encoding="utf-8")).get("node", {})
    ids = {}
    for action_id, meta in node.items():
        ids[meta["exportedName"]] = action_id
    for name in ("uploadNoteImage", "saveDrawing", "loadDrawing"):
        if name not in ids:
            raise SystemExit(f"清单里没有 {name}: {list(ids)}")
    return ids


def call_action(action_id, args, cookie=None):
    body = json.dumps(args, ensure_ascii=False).encode("utf-8")
    headers = {
        "Next-Action": action_id,
        "Content-Type": "text/plain;charset=UTF-8",
        "Accept": "text/x-component",
    }
    if cookie:
        headers["Cookie"] = f"ll_session={cookie}"
    req = urllib.request.Request(APP + "/note/new", data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        return 0, str(e)


def denied(status, text, want):
    return status >= 400 and want in text


def attachments_of(note_id):
    memo = memo_of(note_id)
    return len(memo.get("attachments") or []) if memo else None


def content_of(note_id):
    memo = memo_of(note_id)
    return (memo or {}).get("content", "")


def main():
    ids = load_action_ids()
    print(f"actions: upload={ids['uploadNoteImage'][:8]}… save={ids['saveDrawing'][:8]}…\n")

    a = make_user("USER")
    b = make_user("USER")
    admin = make_user("ADMIN")

    print("=== 0. 准备:各自建一条笔记(PROTECTED) ===")
    code, payload = a.call("POST", "/api/memos", {"content": "p36 A 的笔记"})
    a_note = (payload.get("note") or {}).get("id")
    if a_note:
        state["memos"].append(a_note)
    check("A 建笔记", code == 201 and bool(a_note), f"HTTP {code}")
    code, payload = b.call("POST", "/api/memos", {"content": "p36 B 的笔记"})
    b_note = (payload.get("note") or {}).get("id")
    if b_note:
        state["memos"].append(b_note)
    check("B 建笔记", code == 201 and bool(b_note), f"HTTP {code}")

    a_before = attachments_of(a_note)
    b_before = attachments_of(b_note)
    b_content_before = content_of(b_note)

    print("\n=== ① 普通用户 A 对他人(B)的笔记:upload / 画板保存 ===")
    status, text = call_action(ids["uploadNoteImage"], [b_note, PNG_B64, "p36-steal.png", "image/png"], a.cookie())
    check("A upload 到 B 的笔记 -> 拒绝", denied(status, text, "FORBIDDEN"), f"HTTP {status}")
    status, text = call_action(ids["saveDrawing"], [b_note, f"data:image/png;base64,{PNG_B64}", "p36-steal.canvas.png"], a.cookie())
    check("A saveDrawing 到 B 的笔记 -> 拒绝", denied(status, text, "FORBIDDEN"), f"HTTP {status}")
    check("B 的附件数未变", attachments_of(b_note) == b_before, f"{b_before} -> {attachments_of(b_note)}")
    check("B 的正文未变", content_of(b_note) == b_content_before)

    print("\n=== ② 普通用户 A 对自己的笔记:upload / 画板保存 ===")
    status, text = call_action(ids["uploadNoteImage"], [a_note, PNG_B64, "p36-own.png", "image/png"], a.cookie())
    check("A upload 到自己的笔记 -> 成功", status == 200, f"HTTP {status}")
    check("A 的附件 +1", attachments_of(a_note) == a_before + 1, f"{a_before} -> {attachments_of(a_note)}")
    status, text = call_action(ids["saveDrawing"], [a_note, f"data:image/png;base64,{PNG_B64}", "p36-own.canvas.png"], a.cookie())
    check("A saveDrawing 到自己的笔记 -> 成功", status == 200, f"HTTP {status}")
    check("A 的附件再 +1", attachments_of(a_note) == a_before + 2, f"-> {attachments_of(a_note)}")
    check("A 的正文已追加画板引用", "![画板](" in content_of(a_note))
    check("A 的正文仍含有原内容", "p36 A 的笔记" in content_of(a_note))

    print("\n=== ③ ADMIN 对任意笔记:upload / 画板保存 ===")
    b_mid = attachments_of(b_note)
    status, text = call_action(ids["uploadNoteImage"], [b_note, PNG_B64, "p36-admin.png", "image/png"], admin.cookie())
    check("ADMIN upload 到 B 的笔记 -> 成功", status == 200, f"HTTP {status}")
    check("B 的附件 +1", attachments_of(b_note) == b_mid + 1, f"{b_mid} -> {attachments_of(b_note)}")
    status, text = call_action(ids["saveDrawing"], [a_note, f"data:image/png;base64,{PNG_B64}", "p36-admin.canvas.png"], admin.cookie())
    check("ADMIN saveDrawing 到 A 的笔记 -> 成功", status == 200, f"HTTP {status}")

    a_mid = attachments_of(a_note)

    print("\n=== ④ 未登录调用 ===")
    for name, args in (
        ("uploadNoteImage", [a_note, PNG_B64, "p36-guest.png", "image/png"]),
        ("saveDrawing", [a_note, f"data:image/png;base64,{PNG_B64}", "p36-guest.canvas.png"]),
        ("loadDrawing", [a_note]),
    ):
        status, text = call_action(ids[name], args, None)
        check(f"游客 {name} -> 拒绝", denied(status, text, "AUTH_REQUIRED"), f"HTTP {status}")
    check("A 的附件数未被游客改动", attachments_of(a_note) == a_mid, f"{a_mid} -> {attachments_of(a_note)}")

    print("\n=== ⑤ 伪造 session:把自己的 role 改成 ADMIN ===")
    raw = unb64url(a.cookie())
    raw["user"]["role"] = "ADMIN"
    forged = b64url(raw)
    status, text = call_action(ids["uploadNoteImage"], [b_note, PNG_B64, "p36-forged.png", "image/png"], forged)
    check("伪造 ADMIN cookie 写 B 的笔记 -> 拒绝", denied(status, text, "FORBIDDEN"), f"HTTP {status}")
    check("B 的附件数未变", attachments_of(b_note) == b_mid + 1, f"-> {attachments_of(b_note)}")
    # 伪造 role 但只写自己的笔记:身份仍来自 token,应成功(证明身份不取自 cookie)
    status, text = call_action(ids["uploadNoteImage"], [a_note, PNG_B64, "p36-forged-own.png", "image/png"], forged)
    check("伪造 ADMIN cookie 写自己的笔记 -> 成功(身份来自 JWT)", status == 200, f"HTTP {status}")

    print("\n=== ⑥ 读路径:登录用户 loadDrawing 自己的笔记 -> 成功 ===")
    status, text = call_action(ids["loadDrawing"], [a_note], a.cookie())
    check("A loadDrawing 自己的笔记 -> 成功", status == 200, f"HTTP {status}")


try:
    main()
finally:
    print("\n=== 清理 ===")
    for note_id in state["memos"]:
        memos("DELETE", f"/api/memos/{note_id}")
    for username in state["users"]:
        code, payload = memos("DELETE", f"/api/users/{username}")
        if code != 200:
            print(f"  删除用户 {username} 失败: {code} {str(payload)[:80]}")
    print(f"  已删除 {len(state['memos'])} 条笔记 / {len(state['users'])} 个测试用户")

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n结果:{passed}/{len(results)} PASS")
    if passed != len(results):
        sys.exit(1)
