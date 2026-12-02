#!/usr/bin/env python3
"""删除指定 id 的 memo(诊断/清理用)。用法: python scripts/delete-memos.py <id> [id...]"""
import os
import sys
import urllib.error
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

for mid in sys.argv[1:]:
    r = urllib.request.Request(
        f"{BASE}/api/memos/{mid}",
        headers={"Authorization": "Bearer " + PAT},
        method="DELETE",
    )
    try:
        with urllib.request.urlopen(r, timeout=20) as resp:
            print("delete", mid, "->", resp.status)
    except urllib.error.HTTPError as e:
        print("delete", mid, "->", e.code)
