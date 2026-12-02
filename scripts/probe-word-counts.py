#!/usr/bin/env python3
"""为分页演示找合适的搜索词(命中数 > 20 才能出现第 2 页),并列出分册。"""
import json
import sys
import urllib.error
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


def req(path, query=None):
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    r = urllib.request.Request(url, headers={"Authorization": "Bearer " + PAT})
    try:
        with urllib.request.urlopen(r, timeout=20) as resp:
            return json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        return json.loads(e.read().decode("utf-8", "replace"))


spaces = req("/api/spaces").get("spaces", [])
print("spaces:", [(s["name"], s["title"]) for s in spaces])

for w in ["的", "笔记", "手绘", "是", "在", "一", "把", "我", "页", "说", "写"]:
    code = req("/api/memos", {"filter": f'parent == null && content.contains("{w}")', "pageSize": "500"})
    n = len(code.get("memos", []))
    print(f"  contains({w!r}) = {n}")
