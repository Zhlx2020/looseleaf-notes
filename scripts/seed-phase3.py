#!/usr/bin/env python3
"""往 Memos 里造 Phase 3 的验收用笔记(含全部批注形态 + 跨行内元素 + 恶意 HTML)。

用法: python scripts/seed-phase3.py
输出的 memo id 写到 .shots/seed-phase3-ids.json(.shots/ 已被 .gitignore 忽略)。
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
# 批注层验收笔记

这一段验**中文批注的垂直位置**:<span data-annot="highlight">高亮要刚好盖住字身,不能压到上一行,也不能漏到下一行</span>。位置对了,手绘感才成立。

圈注:<span data-annot="circle">把这几个字圈起来</span>,圈要贴着文字走,首尾略有重叠。

下划线:<span data-annot="underline">这段文字下面应该是一条手绘的线</span>,不是浏览器默认的直尺线。

删除线:<s>这句话写错了,应该划掉</s>。删除线要穿过字身中部,而不是压在基线上。

涂鸦:<span data-annot="scribble">涂掉这一段</span>,像用铅笔来回划掉一样。

## 跨行内元素的用例(必测)

这一句故意让批注跨到加粗和链接上:<span data-annot="highlight">前面是普通文字,**这里是加粗**,后面接一个[链接](https://example.com),然后继续普通文字</span>。笔迹不能溢到这一行以外。

再来一个长一点的圈注,窄屏上一定会换行:<span data-annot="circle">这一句足够长,在窄一点的屏幕上应该会换行,而且中间夹着**加粗**与[链接](https://example.com),圈注要按行贴合,而不是画一个覆盖整行的大矩形</span>。

跨行内元素的下划线:<span data-annot="underline">这里也夹着**加粗**和[链接](https://example.com),看看下划线会不会跑到相邻内容上</span>。

## 安全(sanitize)

下面这些必须被剥掉:<script>alert("xss")</script><span onmouseover="alert(1)" style="color:red" data-annot="highlight">style 与事件属性该被剥离,但高亮语义要保留</span>。

javascript 链接也要被拦:[点我](javascript:alert(1))。

## 普通 Markdown

- 列表项一
- 列表项二,带 <span data-annot="underline">下划线批注</span>
- 列表项三

> 引用块里也可以有 <span data-annot="highlight">高亮</span>。

```
代码块里不做任何手绘描边
```

| 列 | 值 |
|---|---|
| 一 | 1 |
| 二 | 2 |
"""


def main():
    code, r = req("POST", "/api/memos", {"content": CONTENT, "visibility": "PRIVATE"})
    name = r.get("name") if isinstance(r, dict) else None
    print(f"seed -> {code} {name}")
    if not name:
        print(json.dumps(r, ensure_ascii=False, indent=2))
        sys.exit(1)
    memo_id = name.split("/")[-1]
    # 回读一次,确认 Memos 原样存下了内联 HTML
    code, got = req("GET", "/api/memos/" + memo_id)
    same = isinstance(got, dict) and got.get("content") == CONTENT
    print(f"readback -> {code} content identical: {same}")
    if not same and isinstance(got, dict):
        print("  stored:", repr(got.get("content", "")[:200]))
    shots = os.path.join(ROOT, ".shots")
    os.makedirs(shots, exist_ok=True)
    out = os.path.join(shots, "seed-phase3-ids.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"annot": memo_id}, f)
    print("wrote", out)
    print("URL: http://localhost:3001/note/" + memo_id)


if __name__ == "__main__":
    main()
