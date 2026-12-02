#!/usr/bin/env python3
"""补充探针 — tag 筛选 + 分页、分册(space==)+ 分页、多词搜索 + 分页。"""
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


def req(query):
    url = BASE + "/api/memos?" + urllib.parse.urlencode(query)
    r = urllib.request.Request(url, headers={"Authorization": "Bearer " + PAT})
    try:
        with urllib.request.urlopen(r, timeout=20) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8", "replace"))


def show(label, p):
    memos = p.get("memos", []) if isinstance(p, dict) else []
    ids = [m["name"].split("/")[-1][:8] for m in memos]
    print(f"[{label}] {len(memos)} memos, nextPageToken={repr(p.get('nextPageToken') if isinstance(p,dict) else None)}, ids={ids}")


# 找现存的标签与分册
code, allm = req({"filter": "parent == null", "pageSize": "500"})
tags = {}
spaces = {}
for m in allm.get("memos", []):
    for t in m.get("tags", []):
        tags[t] = tags.get(t, 0) + 1
    if m.get("space"):
        spaces[m["space"]] = spaces.get(m["space"], 0) + 1
print("tags:", tags)
print("spaces:", spaces)

tag = next(iter(tags), None)
if tag:
    tag = tag.lstrip("#")
    code, p1 = req({"filter": f'parent == null && "{tag}" in tags', "pageSize": "3"})
    show(f"tag page1 (pageSize=3)", p1)
    tok = p1.get("nextPageToken")
    if tok:
        code, p2 = req({"filter": f'parent == null && "{tag}" in tags', "pageSize": "3", "pageToken": tok})
        show("tag page2", p2)

space = next(iter(spaces), None)
if space:
    code, p1 = req({"filter": f"parent == null && space == '{space}'", "pageSize": "3"})
    show("space page1 (pageSize=3)", p1)
    tok = p1.get("nextPageToken")
    if tok:
        code, p2 = req({"filter": f"parent == null && space == '{space}'", "pageSize": "3", "pageToken": tok})
        show("space page2", p2)

# 多词搜索 + 分页
code, p1 = req({"filter": 'parent == null && content.contains("手绘") && content.contains("笔记")', "pageSize": "3"})
show("multi-word search page1", p1)
tok = p1.get("nextPageToken")
if tok:
    code, p2 = req({"filter": 'parent == null && content.contains("手绘") && content.contains("笔记")', "pageSize": "3", "pageToken": tok})
    show("multi-word search page2", p2)
