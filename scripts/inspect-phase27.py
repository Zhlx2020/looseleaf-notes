#!/usr/bin/env python3
"""Phase 27 检查残留测试数据(不打印 PAT)。"""
import json
import os
import urllib.request

ROOT = "C:/Users/zlx/Documents/AIwork/qoder/app"
for line in open(os.path.join(ROOT, ".env.local"), encoding="utf-8"):
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
base = os.environ["MEMOS_BASE_URL"].rstrip("/")
pat = os.environ["MEMOS_PAT"]


def get(path):
    req = urllib.request.Request(base + path, headers={"Authorization": "Bearer " + pat})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode())


users = get("/api/users?pageSize=200")["users"]
print("users p27:", [(u["username"], u["role"]) for u in users if u["username"].startswith("p27")])
spaces = get("/api/spaces").get("spaces", [])
print("spaces:", [(s["title"], s["name"].split("/")[-1], s.get("creator")) for s in spaces])
memos = get("/api/memos?pageSize=200").get("memos", [])
print("memos p27:", [(m["creator"], m["content"][:30], m["name"].split("/")[-1]) for m in memos if m["creator"].startswith("users/p27")])
