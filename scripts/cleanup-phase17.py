#!/usr/bin/env python3
"""清理 Phase 17 自检/截图留下的 p17demo* 用户及其笔记、评论。

演示用户口令固定为 p17-demo-pass(仅本地测试)。用用户自己的 JWT 列出并删除
其名下所有 memo(含 PRIVATE),再由管理员 PAT 删除用户。
"""
import json
import os
import sys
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

BASE = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]
PASSWORD = "p17-demo-pass"

sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def req(method, path, body=None, query=None, token=None):
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    headers = {"Authorization": "Bearer " + (token or PAT)}
    if data:
        headers["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            text = resp.read().decode("utf-8", "replace")
            return resp.status, json.loads(text) if text else None
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")
        return e.code, json.loads(text) if text else None


_, payload = req("GET", "/api/users", query={"pageSize": "200"})
users = [u for u in (payload or {}).get("users", []) if u["username"].startswith("p17demo")]
print("demo users:", [u["username"] for u in users])

for user in users:
    username = user["username"]
    code, signin = req("POST", "/api/auth/signin", {
        "passwordCredentials": {"username": username, "password": PASSWORD},
    })
    jwt = (signin or {}).get("accessToken") if code == 200 else None
    if jwt:
        _, listing = req("GET", "/api/memos", query={
            "filter": f"creator == 'users/{username}'", "pageSize": "200",
        }, token=jwt)
        for memo in (listing or {}).get("memos", []):
            mid = memo["name"].split("/")[-1]
            status, _ = req("DELETE", f"/api/memos/{mid}", token=jwt)
            print(f"  delete memo {mid}: {status}")
    else:
        print(f"  signin failed for {username}, delete user anyway")
    status, _ = req("DELETE", f"/api/users/{username}")
    print(f"  delete user {username}: {status}")

print("done")
