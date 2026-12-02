#!/usr/bin/env python3
"""只读:列出当前 Memos 里的顶层笔记(space/state/pinned/摘要)。"""
import json
import os
import sys
import urllib.request

ROOT = os.environ.get("ENV_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if not os.path.exists(os.path.join(ROOT, ".env.local")):
    ROOT = "C:/Users/zlx/Documents/AIwork/qoder/app"

with open(os.path.join(ROOT, ".env.local"), encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))

BASE = os.environ["MEMOS_BASE_URL"].rstrip("/")
PAT = os.environ["MEMOS_PAT"]
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

r = urllib.request.Request(
    BASE + "/api/memos?pageSize=1000&filter=parent%20%3D%3D%20null",
    headers={"Authorization": "Bearer " + PAT},
)
d = json.loads(urllib.request.urlopen(r, timeout=30).read())
for m in d["memos"]:
    print(m["name"], "| space:", m.get("space") or "-", "| state:", m["state"],
          "| pinned:", m["pinned"], "|", m["content"].replace("\n", " ")[:44])
