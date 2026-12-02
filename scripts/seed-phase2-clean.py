#!/usr/bin/env python3
"""清掉 seed-phase2.py 造的测试数据。用法: python scripts/seed-phase2-clean.py"""
import json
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

ids_path = os.path.join(ROOT, "scripts", "seed-phase2-ids.json")
if not os.path.exists(ids_path):
    print("没有 seed 记录文件,跳过")
    sys.exit(0)

with open(ids_path, encoding="utf-8") as f:
    ids = json.load(f)

for i in ids:
    r = urllib.request.Request(f"{BASE}/api/memos/{i}", headers={"Authorization": "Bearer " + PAT}, method="DELETE")
    try:
        with urllib.request.urlopen(r, timeout=20) as resp:
            print("  delete", i, "->", resp.status)
    except urllib.error.HTTPError as e:
        print("  delete", i, "->", e.code)

os.remove(ids_path)
print("已清理", len(ids), "条")
