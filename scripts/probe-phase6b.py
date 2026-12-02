#!/usr/bin/env python3
"""Phase 6 探针 B — 分册改名/删除、清空 space(移到散页)、批量清点。"""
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
    except Exception as e:  # noqa: BLE001
        return 0, {"error": str(e)}


def show(label, result):
    code, payload = result
    print(f"[{label}] HTTP {code}: {json.dumps(payload, ensure_ascii=False)[:240]}")


# 造一个分册 + 一条笔记
code, space = req("POST", "/api/spaces", body={"title": "测试-分册B"})
space_name = space.get("name")
show("create space", (code, space))
code, memo = req("POST", "/api/memos", body={"content": "测试-待移散页", "visibility": "PRIVATE", "space": space_name})
memo_id = memo["name"].split("/")[-1]

# 分册改名
show("rename space", req("PATCH", f"/api/{space_name}", body={"name": space_name, "title": "测试-分册B2"}, query={"updateMask": "title"}))

# 清空 space:PATCH space 为空串
show("clear space (empty str)", req("PATCH", f"/api/memos/{memo_id}", body={"name": f"memos/{memo_id}", "space": ""}, query={"updateMask": "space"}))
code, check = req("GET", f"/api/memos/{memo_id}")
print("  after clear, space =", repr(check.get("space")))

# 删除分册(笔记已移出)
show("delete space", req("DELETE", f"/api/{space_name}"))
show("delete memo", req("DELETE", f"/api/memos/{memo_id}"))

# 大 pageSize 上限探测
code, big = req("GET", "/api/memos", query={"filter": "parent == null", "pageSize": "1000"})
n = len(big.get("memos", [])) if isinstance(big, dict) else -1
print(f"[pageSize=1000] HTTP {code}, returned {n} memos")
