#!/usr/bin/env python3
"""往 Memos 里造 Phase 5(rich 渲染)验收用笔记:代码块 + 表格(含 8+ 行) + 图片。

用法: python scripts/seed-phase5.py
输出 memo id 写到 .shots/seed-phase5-ids.json。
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


# 两张 https 图片(不同 seed 验证「不同倾斜」)。本地图床相对路径的渲染
# 由编辑器「先上传附件再插图」流程验证 —— Memos 会拒绝未绑定到本 memo 的
# 附件引用(实测 code:9 "must be bound to the memo")。
NOTE_IMAGE_A = "https://picsum.photos/seed/looseleaf-a/600/400"
NOTE_IMAGE_B = "https://picsum.photos/seed/looseleaf-b/500/500"

CONTENT = """<!--ll:{"sticker":"idea"}-->
# 富文本渲染验收

这是 Phase 5 的验收笔记,验证代码块、表格(sticky 表头)与宝丽来图片。

## 代码块

一段 TypeScript,应该渲染成「打字纸」代码块,带语法高亮:

```ts
interface Note {
  id: string;
  content: string;
  meta: Record<string, unknown>;
}

export function decodeMeta(content: string) {
  const match = /^<!--ll:([\\s\\S]*?)-->\\n?/.exec(content);
  return match ? JSON.parse(match[1]) : {};
}
```

没有语言的代码块只显示纸框:

```
这里不做任何手绘描边,只有等宽字。
```

## 表格(8+ 行,滚动时表头应保持可见)

| 序号 | 名称 | 状态 | 备注 |
|---|---|---|---|
| 1 | 收件箱 | 已读 | 一 |
| 2 | 草稿 | 未读 | 二 |
| 3 | 归档 | 已读 | 三 |
| 4 | 待办 | 进行中 | 四 |
| 5 | 灵感 | 新建 | 五 |
| 6 | 会议纪要 | 已归档 | 六 |
| 7 | 读书笔记 | 进行中 | 七 |
| 8 | 行程 | 未读 | 八 |
| 9 | 购物清单 | 已读 | 九 |
| 10 | 随手记 | 新建 | 十 |

## 图片(宝丽来)

一张 https 图片:

![第一张说明](%s)

另一张 https 图片(不同 seed 不同倾斜):

![第二张说明](%s)

非法地址要被拒绝:

![http 图片](http://example.com/x.png)

![javascript 图片](javascript:alert(1))
""" % (NOTE_IMAGE_A, NOTE_IMAGE_B)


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
    out = os.path.join(shots, "seed-phase5-ids.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"rich": memo_id}, f)
    print("wrote", out)
    print("URL: http://localhost:3003/note/" + memo_id)


if __name__ == "__main__":
    main()
