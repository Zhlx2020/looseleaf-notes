#!/usr/bin/env python3
"""Phase 8 分页演示:造一个临时分册 + 22 条含「分页演示」的笔记。

拍完截图后必须用 cleanup-paging-demo.py 清理。
"""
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


# 已存在同名分册则复用,否则新建
code, spaces = req("GET", "/api/spaces")
space = next((s for s in (spaces if isinstance(spaces, list) else spaces.get("spaces", [])) if s["title"] == "分页演示"), None)
if space is None:
    code, space = req("POST", "/api/spaces", body={"title": "分页演示"})
    if code >= 400:
        print("create space failed:", space)
        sys.exit(1)
space_name = space["name"]
space_id = space_name.split("/")[-1]
print("space:", space_name, "id:", space_id)

# 该分册现有笔记数
code, existing = req("GET", "/api/memos", query={"filter": f"parent == null && space == '{space_name}'", "pageSize": "500"})
have = len(existing.get("memos", []))
need = 22 - have
for i in range(need):
    n = have + i + 1
    content = f"# 分页演示 {n:02d}\n\n这是第 {n} 条「分页演示」专用笔记,用于验证服务端分页。"
    code, memo = req("POST", "/api/memos", body={
        "content": content,
        "visibility": "PRIVATE",
        "space": space_name,
    })
    if code >= 400:
        print("create memo failed:", memo)
        sys.exit(1)
print(f"seeded {need} memos, total in space = {have + need}")

# 顺便验证搜索命中数
code, sr = req("GET", "/api/memos", query={"filter": 'parent == null && content.contains("分页演示")', "pageSize": "500"})
print("search hits for 分页演示:", len(sr.get("memos", [])))
