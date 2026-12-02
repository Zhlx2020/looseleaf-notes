# Phase 33 探针：列出笔记的创建日期分布(本地时区),给日历验收挑样本。
import json
import re
import urllib.parse
import urllib.request
from collections import Counter

env = {}
with open(".env.local", encoding="utf-8") as f:
    for line in f:
        m = re.match(r"^([A-Z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"').strip("'")

BASE = env.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = env["MEMOS_PAT"]


def call(q, page_size=200):
    params = urllib.parse.urlencode({"filter": q, "pageSize": str(page_size), "orderBy": "create_time desc"})
    req = urllib.request.Request(f"{BASE}/api/memos?{params}", headers={"Authorization": f"Bearer {PAT}"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


data = call("parent == null")
memos = data.get("memos", [])
print(f"共 {len(memos)} 条 top-level memo")
counts = Counter()
for m in memos:
    local = m["createTime"].replace("Z", "+00:00")
    from datetime import datetime

    d = datetime.fromisoformat(local).astimezone()
    counts[d.strftime("%Y-%m-%d")] += 1
for day, n in sorted(counts.items(), reverse=True):
    print(f"  {day}: {n}")
print("\n样本(最近 10):")
for m in memos[:10]:
    print(" ", m["name"].split("/")[-1], m["createTime"], m["state"], repr(m["content"][:40]))
