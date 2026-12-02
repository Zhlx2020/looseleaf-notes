#!/usr/bin/env python3
"""Phase 6 测试数据:建 2 个「测试-」分册、若干带标签/置顶/归档的测试笔记。

用法:
  python scripts/seed-phase6.py seed     # 造数据(幂等:先清旧测试数据)
  python scripts/seed-phase6.py clean    # 清理所有测试数据
"""
import json
import os
import sys
import urllib.error
import urllib.parse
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
            return resp.status, json.loads(resp.read().decode("utf-8", "replace") or "null")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode("utf-8", "replace"))
        except Exception:
            return e.code, {}


MARK = "测试-"
SPACE_TITLES = [MARK + "工作", MARK + "生活"]


def clean():
    # 删测试分册(级联清里面的测试笔记)
    _, spaces = req("GET", "/api/spaces")
    for s in spaces.get("spaces", []):
        if s["title"].startswith(MARK):
            code, memos = req("GET", "/api/memos", query={
                "filter": f"parent == null && space == '{s['name']}'", "pageSize": "200"})
            for m in memos.get("memos", []):
                req("DELETE", "/api/" + m["name"])
            print("删分册", s["title"], "->", req("DELETE", "/api/" + s["name"])[0])
    # 删散页里带标记的测试笔记(含归档态)
    for state in ("NORMAL", "ARCHIVED"):
        _, memos = req("GET", "/api/memos", query={"state": state, "filter": "parent == null", "pageSize": "200"})
        for m in memos.get("memos", []):
            if m["content"].startswith(MARK) or MARK in m["content"][:12]:
                print("删笔记", m["name"], "->", req("DELETE", "/api/" + m["name"])[0])


def seed():
    clean()
    spaces = {}
    for title in SPACE_TITLES:
        _, s = req("POST", "/api/spaces", body={"title": title})
        spaces[title] = s["name"]
        print("建分册", title, s["name"])

    notes = [
        # (space, pinned, archived, content)
        (SPACE_TITLES[0], True, False, "# 测试-置顶的工作笔记\n这是置顶笔记,应该在「工作」分册顶部。#工作"),
        (SPACE_TITLES[0], False, False, "# 测试-普通的分册笔记\n带标签 #工作的普通笔记,用来验分册过滤与搜索。"),
        (SPACE_TITLES[1], False, False, "# 测试-生活分册笔记\n生活分册的笔记,标签 #生活 与 #随手记。"),
        (None, False, False, "# 测试-散页笔记\n没有归属分册的笔记,应出现在「散页」视图。#随手记"),
        (None, False, False, "# 测试-可删的笔记\n这条笔记用来验「删除严肃确认框」,确认后即删。"),
        (None, False, True, "# 测试-已归档笔记\n这条在归档视图里,默认列表不可见。"),
    ]
    for space, pinned, archived, content in notes:
        body = {"content": content, "visibility": "PRIVATE"}
        if space:
            body["space"] = spaces[space]
        _, memo = req("POST", "/api/memos", body=body)
        mid = memo["name"].split("/")[-1]
        if pinned:
            req("PATCH", f"/api/memos/{mid}", body={"name": f"memos/{mid}", "pinned": True}, query={"updateMask": "pinned"})
        if archived:
            req("PATCH", f"/api/memos/{mid}", body={"name": f"memos/{mid}", "state": "ARCHIVED"}, query={"updateMask": "state"})
        print("建笔记", mid, "pinned:", pinned, "archived:", archived)


if __name__ == "__main__":
    action = sys.argv[1] if len(sys.argv) > 1 else "seed"
    if action == "clean":
        clean()
    else:
        seed()
