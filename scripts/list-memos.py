#!/usr/bin/env python3
"""列出当前顶层 memo(诊断用)。"""
import json
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def load_env():
    with open(os.path.join(ROOT, ".env.local"), encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env()
BASE = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]
r = urllib.request.Request(
    BASE + "/api/memos?filter=parent+%3D%3D+null&pageSize=100",
    headers={"Authorization": "Bearer " + PAT},
)
data = json.load(urllib.request.urlopen(r, timeout=20))
memos = data.get("memos", [])
print(f"共 {len(memos)} 条")
for m in memos:
    print(" ", m["name"].split("/")[-1], repr(m["content"][:60]))
