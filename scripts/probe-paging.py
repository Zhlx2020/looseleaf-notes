#!/usr/bin/env python3
"""Phase 8 分页探针 — 实测 Memos listMemos 的分页契约。

用法: python scripts/probe-paging.py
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


def keys(payload):
    if isinstance(payload, dict):
        return list(payload.keys())
    return None


def summary(label, result):
    code, payload = result
    if isinstance(payload, dict):
        memos = payload.get("memos") or []
        n = len(memos)
        ids = [m.get("name", "").split("/")[-1][:8] for m in memos]
        extra = {k: v for k, v in payload.items() if k not in ("memos",)}
        print(f"[{label}] HTTP {code}: {n} memos, keys={extra}, ids={ids}")
    else:
        print(f"[{label}] HTTP {code}: {json.dumps(payload, ensure_ascii=False)[:200]}")


# 1) 总条数:pageSize 拉大看真实规模
summary("total probe pageSize=500", req("GET", "/api/memos", query={
    "filter": "parent == null", "pageSize": "500"}))

# 2) 响应是否带 total / nextPageToken 字段
code, big = req("GET", "/api/memos", query={"filter": "parent == null", "pageSize": "3"})
print("  pageSize=3 keys:", keys(big))
print("  pageSize=3 nextPageToken:", repr(big.get("nextPageToken")) if isinstance(big, dict) else None)

# 3) pageToken 翻页
token = big.get("nextPageToken") if isinstance(big, dict) else None
if token:
    summary("page 2 via pageToken", req("GET", "/api/memos", query={
        "filter": "parent == null", "pageSize": "3", "pageToken": token}))
else:
    print("  !!! 没有 nextPageToken,pageToken 分页可能不可用")

# 4) offset 参数是否存在
summary("offset probe", req("GET", "/api/memos", query={
    "filter": "parent == null", "pageSize": "3", "offset": "3"}))

# 5) orderBy + pageToken 组合
if token:
    summary("orderBy + pageToken", req("GET", "/api/memos", query={
        "filter": "parent == null", "pageSize": "3", "pageToken": token,
        "orderBy": "pinned desc, create_time desc"}))

# 6) contains(搜索) + 分页
summary("search pageSize=3", req("GET", "/api/memos", query={
    "filter": 'parent == null && content.contains("手绘")', "pageSize": "3"}))
code, sp = req("GET", "/api/memos", query={
    "filter": 'parent == null && content.contains("手绘")', "pageSize": "3"})
stoken = sp.get("nextPageToken") if isinstance(sp, dict) else None
if stoken:
    summary("search page 2", req("GET", "/api/memos", query={
        "filter": 'parent == null && content.contains("手绘")', "pageSize": "3",
        "pageToken": stoken}))
else:
    print("  search: 无 nextPageToken")

# 7) space == null(散页)+ 分页
code, lp = req("GET", "/api/memos", query={
    "filter": "parent == null && space == null", "pageSize": "3"})
ltoken = lp.get("nextPageToken") if isinstance(lp, dict) else None
summary("loose pageSize=3", (code, lp))
if ltoken:
    summary("loose page 2", req("GET", "/api/memos", query={
        "filter": "parent == null && space == null", "pageSize": "3",
        "pageToken": ltoken}))

# 8) ARCHIVED + 分页
summary("archive pageSize=3", req("GET", "/api/memos", query={
    "filter": "parent == null", "state": "ARCHIVED", "pageSize": "3"}))
