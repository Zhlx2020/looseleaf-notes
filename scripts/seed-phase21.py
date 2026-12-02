#!/usr/bin/env python3
"""Phase 21 演示数据:一条「批注跨搜索词边界」的笔记。

正文源码:`今天<span data-annot="highlight">天气</span>很好`
服务端 `content.contains('天气很好')` 匹配源码字符串 -> 搜不到;
剥掉标签后的纯文本「今天天气很好」-> 本地补充检索能命中。

拍完截图后用 cleanup-phase21.py 删除。
"""
import json
import sys
import urllib.error
import urllib.parse
import urllib.request

env = {}
with open(".env.local", encoding="utf-8") as f:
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


content = (
    "# 今天的天气\n\n"
    "今天<span data-annot=\"highlight\">天气</span>很好,适合把笔记本带到公园写。\n\n"
    "窗外<span data-annot=\"circle\">天气</span>很好,但风有点大。\n"
)

code, memo = req("POST", "/api/memos", body={"content": content, "visibility": "PRIVATE"})
if code >= 400:
    print("create memo failed:", code, memo)
    sys.exit(1)
mid = memo["name"].split("/")[-1]
print("memo id:", mid)

# 验证服务端确实搜不到(源码里夹着标签)
code, hit = req("GET", "/api/memos", query={
    "filter": "parent == null && content.contains('天气很好')",
    "pageSize": "50",
})
print("server hits for 天气很好:", len(hit.get("memos", [])))
print("server sees our memo:", any(m["name"].endswith(mid) for m in hit.get("memos", [])))

with open("scripts/seed-phase21-id.txt", "w", encoding="utf-8") as f:
    f.write(mid)
