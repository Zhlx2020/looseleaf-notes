#!/usr/bin/env python3
"""统计各词命中数,为分页演示找合适搜索词/标签/分册。"""
import json
import sys
import urllib.parse
import urllib.request
import urllib.error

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


def req(query):
    url = BASE + "/api/memos?" + urllib.parse.urlencode(query)
    r = urllib.request.Request(url, headers={"Authorization": "Bearer " + PAT})
    try:
        with urllib.request.urlopen(r, timeout=20) as resp:
            return json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        return json.loads(e.read().decode("utf-8", "replace"))


allm = req({"filter": "parent == null", "pageSize": "500"})
memos = allm.get("memos", [])
print("total:", len(memos))
for m in memos:
    print("-", m["name"].split("/")[-1][:8], "space=", m.get("space"), "tags=", m.get("tags"), "content=", repr(m["content"][:40]))
