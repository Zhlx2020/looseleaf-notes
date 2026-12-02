#!/usr/bin/env python3
"""Phase 17 功能自检:登录 cookie、写闸门、评论、5 条分页。

用法: python scripts/verify-phase17.py
会创建 p17demo<stamp> 用户与一条演示笔记/两条评论,输出 CLEANUP 行里的
数值供后续清理;不会打印密码全文(测试口令固定,本文件内可见)。
"""
import http.cookiejar
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.environ.get("ENV_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if not os.path.exists(os.path.join(ROOT, ".env.local")):
    ROOT = "C:/Users/zlx/Documents/AIwork/qoder/app"

with open(os.path.join(ROOT, ".env.local"), encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))

MEMOS = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]
APP = os.environ.get("APP_BASE", "http://localhost:3022").rstrip("/")

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

stamp = str(int(time.time()))[-6:]
USERNAME = f"p17demo{stamp}"
PASSWORD = "p17-demo-pass"
DISPLAY = "演示用户"

print("== 0. 建演示用户(管理员 PAT) ==")
req = urllib.request.Request(
    f"{MEMOS}/api/users",
    data=json.dumps({"username": USERNAME, "password": PASSWORD, "displayName": DISPLAY}).encode(),
    headers={"Authorization": f"Bearer {PAT}", "Content-Type": "application/json"},
    method="POST",
)
with urllib.request.urlopen(req, timeout=30) as r:
    user = json.loads(r.read().decode())
print("user:", user["name"], "| displayName:", user["displayName"])

jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


def call(method, path, body=None, opener_=None, base=APP, headers=None):
    data = None
    h = dict(headers or {})
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode()
        h["Content-Type"] = "application/json"
    req = urllib.request.Request(base + path, data=data, headers=h, method=method)
    op = opener_ or opener
    try:
        with op.open(req, timeout=60) as r:
            return r.status, dict(r.headers), r.read().decode("utf-8", "replace"), r.geturl()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode("utf-8", "replace"), e.geturl()


def body_json(text):
    try:
        return json.loads(text)
    except Exception:  # noqa: BLE001
        return None


def show(label, result, n=180):
    status, headers, text, url = result
    print(f"[{label}] HTTP {status} url={url} body={text[:n].replace(chr(10), ' ')}")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


no_redirect = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar), NoRedirect())

print("\n== 1. BFF 登录 + 会话 cookie ==")
show("wrong password", call("POST", "/api/auth/signin", {"username": USERNAME, "password": "nope"}))
status, headers, text, _ = call("POST", "/api/auth/signin", {"username": USERNAME, "password": PASSWORD})
show("signin", (status, headers, text, ""))
signin = body_json(text) or {}
print("  signin ok:", status == 200, "| user:", signin.get("user", {}).get("username"))
cookies = {c.name: c.value for c in jar}
print("  cookies:", sorted(cookies.keys()), "| ll_session httpOnly:",
      next((c.has_nonstandard_attr("HttpOnly") or c._rest.get("HttpOnly") is not None for c in jar if c.name == "ll_session"), None))
session_cookie = next((c for c in jar if c.name == "ll_session"), None)
print("  ll_session secure:", session_cookie.secure if session_cookie else None,
      "| expires:", time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(session_cookie.expires)) if session_cookie else None)

show("session with cookie", call("GET", "/api/auth/session"))
show("session without cookie", call("GET", "/api/auth/session", opener_=urllib.request.build_opener()))

print("\n== 2. 写闸门 ==")
show("guest POST /api/memos", call("POST", "/api/memos", {"content": "x"}, opener_=urllib.request.build_opener()))

print("\n== 3. 登录后建笔记 + 评论 ==")
status, _, text, _ = call("POST", "/api/memos", {
    "content": "# 评论功能演示\n\n这张纸用来展示评论区:Memos 原生 replies,登录后可留言。\n\n#演示 #评论"
})
show("signed POST note", (status, {}, text, ""))
note = (body_json(text) or {}).get("note") or {}
note_id = note.get("id")
print("  note id:", note_id, "| creator:", note.get("creator"), "| visibility:", note.get("visibility"))
if not note_id:
    sys.exit(1)

show("guest comment", call("POST", f"/api/memos/{note_id}/comments", {"content": "游客不该成功"}, opener_=urllib.request.build_opener()))
status, _, text, _ = call("POST", f"/api/memos/{note_id}/comments", {"content": "第一条评论:这张纸上的铅笔线真好看。"})
show("signed comment 1", (status, {}, text, ""))
c1 = (body_json(text) or {}).get("comment") or {}
print("  comment creator:", c1.get("creator"), "| id:", c1.get("id"))
status, _, text, _ = call("POST", f"/api/memos/{note_id}/comments", {"content": "第二条:评论区用索引卡,和正文纸分开,读起来很清楚。"})
show("signed comment 2", (status, {}, text, ""))
c2 = (body_json(text) or {}).get("comment") or {}

print("\n== 4. 评论可见性(服务端 PAT 列表) ==")
q = urllib.parse.urlencode({"filter": f"parent == 'memos/{note_id}'", "pageSize": "20"})
status, _, text, _ = call("GET", f"/api/memos?{q}", base=MEMOS, headers={"Authorization": f"Bearer {PAT}"})
payload = body_json(text) or {}
rows = [(m.get("creator"), m.get("visibility"), m.get("content")[:20]) for m in payload.get("memos", [])]
print("  PAT-visible replies:", rows)

print("\n== 5. 页面渲染 ==")
status, _, html, _ = call("GET", f"/note/{note_id}", opener_=urllib.request.build_opener())
print("  guest note:", status, "| has comment text:", "第一条评论" in html,
      "| guest prompt:", "登录后评论" in html, "| comment form:", "写下你的评论" in html)
status, _, html, _ = call("GET", f"/note/{note_id}")
print("  signed note:", status, "| has comment text:", "第一条评论" in html,
      "| guest prompt:", "登录后评论" in html, "| comment form:", "写下你的评论" in html)

print("\n== 6. /note/new 登录闸门 ==")
# cacheComponents 下 cookies() 在 Suspense 内,redirect 是流式下发:
# HTTP 200 + <meta http-equiv="refresh"> / NEXT_REDIRECT,浏览器仍会跳登录页。
# 注意:no_redirect 与登录共享同一个 CookieJar —— 这里要一个**没有 cookie** 的
# opener,才是真游客。
guest_no_redirect = urllib.request.build_opener(NoRedirect())
status, headers, html, url = call("GET", "/note/new?sample=1", opener_=guest_no_redirect)
redirected = "/signin?next=" in html or "__next-page-redirect" in html
print("  guest /note/new:", status, "| streamed redirect to signin:", redirected,
      "| next kept:", "sample%3D1" in html or "sample=1" in html)
status, _, html, url = call("GET", "/note/new?sample=1")
print("  signed /note/new:", status, "| editor text present:", "从今天卡住我的一件事写起" in html)

print("\n== 7. 首页每页 5 条 ==")
status, _, html, _ = call("GET", "/", opener_=urllib.request.build_opener())
ids = sorted(set(re.findall(r'href="/note/([A-Za-z0-9]{8,})"', html)))
print("  home status:", status, "| note links:", len(ids), "| has next page:", "下一页" in html)
print("  sample ids:", ids[:6])

print("\n== 8. 登录页已登录回跳 ==")
status, headers, html, url = call("GET", f"/signin?next=/note/{note_id}", opener_=no_redirect)
redirected = f"/note/{note_id}" in html or "__next-page-redirect" in html
print("  signed GET /signin:", status, "| streamed redirect to next:", redirected)

print("\n== 9. 登出 ==")
show("signout", call("POST", "/api/auth/signout"))
show("session after signout", call("GET", "/api/auth/session"))
show("write after signout", call("POST", "/api/memos", {"content": "x"}))

print("\nCLEANUP", json.dumps({
    "username": USERNAME,
    "note_id": note_id,
    "comment_ids": [c1.get("id"), c2.get("id")],
}, ensure_ascii=False))
