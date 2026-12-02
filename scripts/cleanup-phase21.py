#!/usr/bin/env python3
"""删除 Phase 21 演示数据(scripts/seed-phase21-id.txt 里记录的 memo)。"""
import json
import os
import sys
import urllib.error
import urllib.request

env = {}
with open(".env.local", encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
BASE = env["MEMOS_BASE_URL"].rstrip("/")
PAT = env["MEMOS_PAT"]
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

path = "scripts/seed-phase21-id.txt"
if not os.path.exists(path):
    print("nothing to clean")
    sys.exit(0)
mid = open(path, encoding="utf-8").read().strip()
if not mid:
    print("empty id")
    sys.exit(0)

r = urllib.request.Request(
    BASE + "/api/memos/" + mid,
    headers={"Authorization": "Bearer " + PAT},
    method="DELETE",
)
try:
    with urllib.request.urlopen(r, timeout=30) as resp:
        print("deleted", mid, resp.status)
except urllib.error.HTTPError as e:
    print("delete failed", e.code, e.read().decode("utf-8", "replace"))
    sys.exit(1)
os.remove(path)
