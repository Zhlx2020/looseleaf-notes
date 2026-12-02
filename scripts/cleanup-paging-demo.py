#!/usr/bin/env python3
"""清理 Phase 8 分页演示数据:删「分页演示」分册及其全部笔记。"""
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


def req(method, path, body=None, query=None):
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None
    h = {"Authorization": "Bearer " + PAT}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        h["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8", "replace"))


code, spaces = req("GET", "/api/spaces")
spaces = spaces if isinstance(spaces, list) else spaces.get("spaces", [])
space = next((s for s in spaces if s["title"] == "分页演示"), None)
if space is None:
    print("no 分页演示 space")
    sys.exit(0)
space_name = space["name"]

# 拉全部并删除
code, result = req("GET", "/api/memos", query={"filter": f"parent == null && space == '{space_name}'", "pageSize": "500"})
for m in result.get("memos", []):
    mid = m["name"].split("/")[-1]
    req("DELETE", f"/api/memos/{mid}")
print(f"deleted {len(result.get('memos', []))} memos")

code, r = req("DELETE", f"/api/{space_name}")
print("delete space:", code, r)
