#!/usr/bin/env python3
"""往 Memos 里造 Phase 2 的验收用测试数据。
用法: python scripts/seed-phase2.py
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


# 故意带 sticker 元数据的一条 + 纯中文 + 多行正文
SEED = [
    {
        "content": '<!--ll:{"sticker":"idea"}-->\n# 手绘风的排版笔记\n'
                   '记录一下这次的设计取舍:正文用系统中文字体栈,手绘只做在外壳层。\n'
                   '这样中文不会掉进宋体字里,纸和字的割裂感也就没了。',
    },
    {
        "content": "买牛奶、寄快递、给妈妈打电话 ✅\n"
                   "周末想把书房重新收拾一遍,扔掉三箱旧杂志。",
    },
    {
        "content": '<!--ll:{"sticker":"urgent"}-->\n# 紧急:周五前要交\n'
                   '设计稿的最后一版还没回。\n明天上午一定要发出去,不然赶不上评审。',
    },
    {
        "content": "今天天气很好,下午在公园长椅上坐了半小时。\n"
                   "什么都没干,只是看树影慢慢移动。☕️",
    },
    {
        "content": '<!--ll:{"sticker":"done"}-->\n# Phase 0 探测收尾\n'
                   'Memos 的 CEL filter 全部跑通,附件分块协议也摸清了。',
    },
]

created = []
for item in SEED:
    code, r = req("POST", "/api/memos", {"content": item["content"], "visibility": "PRIVATE"})
    name = r.get("name") if isinstance(r, dict) else None
    print(f"  seed -> {code} {name}  {item['content'].splitlines()[0][:40]!r}")
    if name:
        created.append(name.split("/")[-1])

print()
print("已创建", len(created), "条:", created)
with open(os.path.join(ROOT, "scripts", "seed-phase2-ids.json"), "w", encoding="utf-8") as f:
    json.dump(created, f)
