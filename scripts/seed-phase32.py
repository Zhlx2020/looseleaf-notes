#!/usr/bin/env python3
"""往 Memos 里造 Phase 32 的验收笔记:同一页里放单行/跨两行/跨三行圈注。

用法: python scripts/seed-phase32.py
输出的 memo id 写到 .shots/seed-phase32-ids.json(.shots/ 已被 .gitignore 忽略)。
"""
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def load_env():
    with open(os.path.join(ROOT, ".env.local"), encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env()
BASE = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]


def req(method, path, body=None):
    data = None
    h = {"Authorization": "Bearer " + PAT}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        h["Content-Type"] = "application/json"
    r = urllib.request.Request(BASE + path, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8", "replace"))


CONTENT = """<!--ll:{"sticker":"idea"}-->
# 多行圈注验收

单行圈注回归:<span data-annot="circle">这十几个字应该是一整个椭圆</span>,位置要贴着文字,不能被改动。

跨两行圈注:<span data-annot="circle">这一段文字故意写得足够长,在六百四十像素的正文列宽里会折成两行,圈注应该跟着每一行各自画一个手绘椭圆,而不是罩住整段的大椭圆</span>。后面再接一句普通文字,用来观察椭圆有没有压到相邻的行。

跨三行圈注(窄屏会折到四行):<span data-annot="circle">这一段会更长一些,用来在三百七十五像素的窄屏上稳定折成三行以上,逐行各画一个圈,环与环之间可以轻微重叠,但不要压到字身上,更不要越到上一段与下一段去,这样才像人手持笔画出来的一串圈</span>。

对照组:高亮<span data-annot="highlight">多行高亮本来就按行分片</span>,下划线<span data-annot="underline">多行下划线也按行分片</span>,删除线<s>跨行删除线同样分片</s>。
"""


def main():
    code, r = req("POST", "/api/memos", {"content": CONTENT, "visibility": "PRIVATE"})
    name = r.get("name") if isinstance(r, dict) else None
    print(f"seed -> {code} {name}")
    if not name:
        print(json.dumps(r, ensure_ascii=False, indent=2))
        sys.exit(1)
    memo_id = name.split("/")[-1]
    code, got = req("GET", "/api/memos/" + memo_id)
    same = isinstance(got, dict) and got.get("content") == CONTENT
    print(f"readback -> {code} content identical: {same}")
    shots = os.path.join(ROOT, ".shots")
    os.makedirs(shots, exist_ok=True)
    out = os.path.join(shots, "seed-phase32-ids.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"annot": memo_id}, f)
    print("wrote", out)
    print("URL: http://localhost:3037/note/" + memo_id)


if __name__ == "__main__":
    main()
