#!/usr/bin/env python3
"""Phase 27 清理 —— 删除探针留下的 p27probe / p27weak / p27tmp 账号与分册。
不打印 PAT。
"""
import json
import os
import sys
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

BASE = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]
sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def call(method, path):
    req = urllib.request.Request(
        BASE + path, headers={"Authorization": "Bearer " + PAT}, method=method
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            text = resp.read().decode("utf-8", "replace")
            return resp.status, json.loads(text) if text else {}
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


# 先删这些孤儿账号名下的所有 memo(含评论),再删账号。
code, users = call("GET", "/api/users?pageSize=200")
victims = []
if code == 200:
    for u in users.get("users", []):
        name = u.get("username", "")
        if name.startswith(("p27probe", "p27weak", "p27tmp")):
            victims.append(name)

for name in victims:
    flt = urllib.parse.quote(f"creator == 'users/{name}'")
    code, memos = call("GET", f"/api/memos?pageSize=100&filter={flt}")
    if code == 200:
        for m in memos.get("memos", []):
            mid = m["name"].split("/")[-1]
            print(f"delete memo {mid}:", call("DELETE", f"/api/memos/{mid}")[0])
    else:
        print(f"list memos {name}: {code} {memos}")

    # 账号可能还留在自己建的分册里 —— 用临时密码登录,以该身份退出/删除分册。
    temp_pass = "Cleanup-" + name
    # PATCH 需要 body,单独发
    req = urllib.request.Request(
        BASE + f"/api/users/{name}?updateMask=password",
        data=json.dumps({"name": f"users/{name}", "password": temp_pass}).encode(),
        headers={"Authorization": "Bearer " + PAT, "Content-Type": "application/json"},
        method="PATCH",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            print(f"reset password {name}: {resp.status}")
    except urllib.error.HTTPError as e:
        print(f"reset password {name}: {e.code} {e.read().decode('utf-8', 'replace')[:120]}")

    try:
        req = urllib.request.Request(
            BASE + "/api/auth/signin",
            data=json.dumps(
                {"passwordCredentials": {"username": name, "password": temp_pass}}
            ).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            token = json.loads(resp.read().decode()).get("accessToken")
        req = urllib.request.Request(
            BASE + "/api/spaces", headers={"Authorization": "Bearer " + token}
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            own_spaces = json.loads(resp.read().decode()).get("spaces", [])
        for s in own_spaces:
            sid = s["name"].split("/")[-1]
            req = urllib.request.Request(
                BASE + f"/api/spaces/{sid}",
                headers={"Authorization": "Bearer " + token},
                method="DELETE",
            )
            try:
                with urllib.request.urlopen(req, timeout=30) as resp:
                    print(f"  delete own space {sid}: {resp.status}")
            except urllib.error.HTTPError as e:
                print(f"  delete own space {sid}: {e.code} {e.read().decode('utf-8', 'replace')[:100]}")
    except Exception as e:  # noqa: BLE001
        print(f"signin {name} for cleanup: {e}")

    print(f"delete user {name}:", call("DELETE", f"/api/users/{name}"))

code, spaces = call("GET", "/api/spaces")
if code == 200:
    for s in spaces.get("spaces", []):
        title = s.get("title", "")
        sid = s["name"].split("/")[-1]
        if title.startswith(("p27 probe", "p27 临时", "p27 qoder")):
            print(f"delete space {title}:", call("DELETE", f"/api/spaces/{sid}")[0])
print("done")
