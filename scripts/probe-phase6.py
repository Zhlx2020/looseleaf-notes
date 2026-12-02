#!/usr/bin/env python3
"""Phase 6 探针 — 实测 spaces CRUD、space==null、contains、tags、orderBy。

用法: python scripts/probe-phase6.py
只打印结论,不打印 PAT。
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.environ.get("ENV_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# worktree 里没有 .env.local,回退到主仓
if not os.path.exists(os.path.join(ROOT, ".env.local")):
    ROOT = "C:/Users/zlx/Documents/AIwork/qoder/app"


def load_env():
    path = os.path.join(ROOT, ".env.local")
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env()
BASE = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.stderr.reconfigure(encoding="utf-8", errors="replace")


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
            txt, code = resp.read().decode("utf-8", "replace"), resp.status
    except urllib.error.HTTPError as e:
        txt, code = e.read().decode("utf-8", "replace"), e.code
    except Exception as e:  # noqa: BLE001
        return 0, {"error": str(e)}
    try:
        return code, json.loads(txt)
    except Exception:  # noqa: BLE001
        return code, txt


def show(label, result):
    code, payload = result
    print(f"[{label}] HTTP {code}: {json.dumps(payload, ensure_ascii=False)[:300]}")


# 1) 现有 spaces
show("list spaces", req("GET", "/api/spaces"))

# 2) 创建测试分册
code, space = req("POST", "/api/spaces", body={"title": "测试-分册A", "description": "phase6 探针"})
show("create space", (code, space))
space_name = space.get("name") if isinstance(space, dict) else None

# 3) 测试分册下建一条笔记
if space_name:
    code, memo = req("POST", "/api/memos", body={
        "content": "测试-分册笔记 这是 Phase 6 探针造的测试笔记 #测试标签",
        "visibility": "PRIVATE",
        "space": space_name,
    })
    show("create memo in space", (code, memo))
    memo_id = memo.get("name", "").split("/")[-1] if isinstance(memo, dict) else None

    # 4) CEL 过滤:space == 某分册
    show("filter space ==", req("GET", "/api/memos", query={
        "filter": f"parent == null && space == '{space_name}'", "pageSize": "5"}))

    # 5) 把这条笔记移走:PATCH updateMask=space,body 带新 space
    code, memo2 = req("POST", "/api/memos", body={
        "content": "测试-散页笔记 这是 Phase 6 探针造的散页测试笔记 #测试标签",
        "visibility": "PRIVATE",
    })
    memo2_id = memo2.get("name", "").split("/")[-1] if isinstance(memo2, dict) else None
    show("filter space == null", req("GET", "/api/memos", query={
        "filter": "parent == null && space == null", "pageSize": "5"}))

    # PATCH space: memo -> space
    if memo2_id:
        show("patch memo space", req("PATCH", f"/api/memos/{memo2_id}",
            body={"name": f"memos/{memo2_id}", "space": space_name},
            query={"updateMask": "space"}))

    # 6) contains 搜索
    show("contains 中文", req("GET", "/api/memos", query={
        "filter": 'parent == null && content.contains("散页")', "pageSize": "5"}))
    show("contains 引号", req("GET", "/api/memos", query={
        "filter": 'parent == null && content.contains("a\'b")', "pageSize": "5"}))
    show("contains 多词", req("GET", "/api/memos", query={
        "filter": 'parent == null && content.contains("测试") && content.contains("笔记")', "pageSize": "5"}))

    # 7) tags
    show("tag in tags", req("GET", "/api/memos", query={
        "filter": 'parent == null && "测试标签" in tags', "pageSize": "5"}))

    # 8) state=ARCHIVED 归档视图
    if memo_id:
        show("archive memo", req("PATCH", f"/api/memos/{memo_id}",
            body={"name": f"memos/{memo_id}", "state": "ARCHIVED"},
            query={"updateMask": "state"}))
        show("list ARCHIVED", req("GET", "/api/memos", query={
            "state": "ARCHIVED", "filter": "parent == null", "pageSize": "5"}))

    # 9) orderBy
    show("orderBy pinned", req("GET", "/api/memos", query={
        "filter": "parent == null", "orderBy": "pinned desc, create_time desc", "pageSize": "3"}))

    # 10) 清理测试数据
    if memo_id:
        show("delete memo1", req("DELETE", f"/api/memos/{memo_id}"))
    if memo2_id:
        show("delete memo2", req("DELETE", f"/api/memos/{memo2_id}"))
    if space_name:
        show("delete space", req("DELETE", f"/api/{space_name}"))
