#!/usr/bin/env python3
"""Phase 27 补充探针 —— 测试用管理员账号的创建 / 降级 / 删除能力。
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
            return resp.status, json.loads(resp.read().decode("utf-8", "replace") or "{}")
    except urllib.error.HTTPError as e:
        txt = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(txt)
        except Exception:
            return e.code, txt
    except Exception as e:  # noqa: BLE001
        return 0, str(e)


def show(label, result):
    print(f"[{label}] HTTP {result[0]}: {json.dumps(result[1], ensure_ascii=False)[:300]}")


stamp = str(int(time.time()))[-6:]
u = f"p27tmp{stamp}"
p = "Tmp-" + secrets.token_urlsafe(12)
show("create USER", req("POST", "/api/users", {"username": u, "password": p, "role": "USER"}))
show("patch role ADMIN", req("PATCH", f"/api/users/{u}", {"name": f"users/{u}", "role": "ADMIN"}, {"updateMask": "role"}))
code, listing = req("GET", "/api/users", query={"pageSize": "200"})
found = [x for x in listing.get("users", []) if x.get("username") == u] if code == 200 else []
show("role after patch", (200, found))
show("patch role back USER", req("PATCH", f"/api/users/{u}", {"name": f"users/{u}", "role": "USER"}, {"updateMask": "role"}))
show("delete user", req("DELETE", f"/api/users/{u}"))
code, listing = req("GET", "/api/users", query={"pageSize": "200"})
since = [x for x in listing.get("users", []) if x.get("username") == u] if code == 200 else []
show("user after delete", (200, since))
