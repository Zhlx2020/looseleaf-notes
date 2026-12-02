#!/usr/bin/env python3
"""快速清点顶层笔记数。"""
import json
import sys
import urllib.parse
import urllib.request

ROOT = "C:/Users/zlx/Documents/AIwork/qoder/app"
env = {}
with open(ROOT + "/.env.local", encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
BASE = env["MEMOS_BASE_URL"].rstrip("/")
PAT = env["MEMOS_PAT"]
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

url = BASE + "/api/memos?" + urllib.parse.urlencode({"filter": "parent == null", "pageSize": "500"})
r = urllib.request.Request(url, headers={"Authorization": "Bearer " + PAT})
p = json.loads(urllib.request.urlopen(r, timeout=20).read().decode("utf-8", "replace"))
print("total memos:", len(p.get("memos", [])))
