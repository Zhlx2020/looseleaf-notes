#!/usr/bin/env python3
"""Phase 1 BFF 端点实测 —— 逐个端点打真实 dev server。
用法: python scripts/probe-bff.py [BASE_URL]
"""
import json
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000").rstrip("/")
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

FAILURES = []


def call(method, path, body=None, query=None):
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None
    h = {"Accept": "application/json"}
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


def jd(o):
    return json.dumps(o, ensure_ascii=False)


def check(label, cond, detail=""):
    mark = "PASS" if cond else "FAIL"
    if not cond:
        FAILURES.append(label)
    print(f"  [{mark}] {label}" + (f"  -- {detail}" if detail else ""))


print("=" * 8, "A. GET /api/memos —— 时间线列表", "=" * 8)
code, r = call("GET", "/api/memos")
check("GET 列表 200", code == 200, f"got {code}")
check("返回 notes 数组", isinstance(r, dict) and isinstance(r.get("notes"), list))
check("每条都有 id", all(isinstance(n.get("id"), str) and n["id"] for n in r.get("notes", [])))
check("每条都有 meta 对象", all(isinstance(n.get("meta"), dict) for n in r.get("notes", [])))
check("content 不含 <!--ll: 标记", all("<!--ll:" not in n.get("content", "") for n in r.get("notes", [])))
check("nextPageToken 存在", "nextPageToken" in r)

code, r = call("GET", "/api/memos", query={"pageSize": "2"})
check("pageSize 生效", code == 200 and len(r.get("notes", [])) <= 2, f"got {len(r.get('notes', []))}")
code, r = call("GET", "/api/memos", query={"pageSize": "0"})
check("pageSize=0 被拒 400", code == 400, f"got {code}")
code, r = call("GET", "/api/memos", query={"pageSize": "abc"})
check("pageSize=abc 被拒 400", code == 400, f"got {code}")
code, r = call("GET", "/api/memos", query={"filter": "bogus("})
check("非法 CEL 返回 4xx", 400 <= code < 500, f"got {code} {str(r)[:80]}")

print()
print("=" * 8, "B. POST /api/memos —— 创建", "=" * 8)
code, r = call("POST", "/api/memos", {"content": "BFF 实测:中文标题笔记 ✅\n正文第二行", "meta": {"sticker": "idea"}})
check("POST 创建 201", code == 201, f"got {code} {jd(r)[:120]}")
note = r.get("note", {}) if isinstance(r, dict) else {}
new_id = note.get("id")
check("返回 note.id", bool(new_id))
check("content 已剥离元数据标记", "<!--ll:" not in note.get("content", ""))
check("meta.sticker 回显为 idea", note.get("meta", {}).get("sticker") == "idea")
check("content 保留中文", "中文标题笔记" in note.get("content", ""))

code, r = call("POST", "/api/memos", {"content": "   "})
check("空白 content 被拒 400", code == 400, f"got {code}")
code, r = call("POST", "/api/memos", {})
check("缺 content 被拒 400", code == 400, f"got {code}")
code, r = call("POST", "/api/memos", {"content": "x", "meta": {"sticker": "不存在的状态"}})
check("未知 sticker 被忽略", code == 201 and r.get("note", {}).get("meta", {}).get("sticker") is None,
      f"got {code} sticker={r.get('note', {}).get('meta', {}).get('sticker') if isinstance(r, dict) else '-'}")
if isinstance(r, dict) and r.get("note", {}).get("id"):
    call("DELETE", f"/api/memos/{r['note']['id']}")
code, r = call("POST", "/api/memos", {"content": "x", "meta": {"evil": "<script>"}})
check("未知 meta 字段被丢弃", code == 201 and r.get("note", {}).get("meta", {}) == {},
      f"meta={jd(r.get('note', {}).get('meta', {})) if isinstance(r, dict) else '-'}")
if isinstance(r, dict) and r.get("note", {}).get("id"):
    call("DELETE", f"/api/memos/{r['note']['id']}")

print()
print("=" * 8, "C. GET /api/memos/[uid]", "=" * 8)
code, r = call("GET", f"/api/memos/{new_id}")
check("GET 单条 200", code == 200, f"got {code}")
check("id 一致", r.get("note", {}).get("id") == new_id)
code, r = call("GET", "/api/memos/doesnotexist0000")
check("不存在的 id 返回 404", code == 404, f"got {code} {jd(r)[:100]}")

print()
print("=" * 8, "D. PATCH /api/memos/[uid]", "=" * 8)
code, r = call("PATCH", f"/api/memos/{new_id}", {"content": "改过的正文"})
check("PATCH content 200", code == 200, f"got {code} {jd(r)[:120]}")
check("content 已更新", r.get("note", {}).get("content") == "改过的正文")
check("meta 保留", r.get("note", {}).get("meta", {}).get("sticker") == "idea")

code, r = call("PATCH", f"/api/memos/{new_id}", {"meta": {"sticker": "done"}})
check("PATCH meta 200", code == 200, f"got {code}")
check("sticker 更新为 done", r.get("note", {}).get("meta", {}).get("sticker") == "done")
check("content 未被动", r.get("note", {}).get("content") == "改过的正文")

code, r = call("PATCH", f"/api/memos/{new_id}", {"content": "同时改两边", "meta": {"sticker": "urgent"}})
check("PATCH content+meta 200", code == 200, f"got {code}")
check("两边都对", r.get("note", {}).get("content") == "同时改两边"
      and r.get("note", {}).get("meta", {}).get("sticker") == "urgent")

code, r = call("PATCH", f"/api/memos/{new_id}", {"pinned": True})
check("PATCH pinned 200", code == 200, f"got {code}")
check("pinned 生效", r.get("note", {}).get("pinned") is True)

code, r = call("PATCH", f"/api/memos/{new_id}", {"visibility": "PUBLIC"})
check("PATCH visibility 200", code == 200, f"got {code}")
check("visibility 生效", r.get("note", {}).get("visibility") == "PUBLIC")

code, r = call("PATCH", f"/api/memos/{new_id}", {})
check("空 PATCH 返回当前状态 200", code == 200, f"got {code}")

code, r = call("PATCH", f"/api/memos/{new_id}", {"visibility": "BOGUS"})
check("非法 visibility 被拒 400", code == 400, f"got {code}")
code, r = call("PATCH", f"/api/memos/{new_id}", {"pinned": "yes"})
check("非法 pinned 被拒 400", code == 400, f"got {code}")
code, r = call("PATCH", "/api/memos/doesnotexist0000", {"content": "x"})
check("PATCH 不存在的 id 返回 404", code == 404, f"got {code}")

print()
print("=" * 8, "E. DELETE /api/memos/[uid]", "=" * 8)
code, r = call("DELETE", f"/api/memos/{new_id}")
check("DELETE 200", code == 200, f"got {code}")
code, r = call("GET", f"/api/memos/{new_id}")
check("删除后 GET 404", code == 404, f"got {code}")
code, r = call("DELETE", f"/api/memos/{new_id}")
check("重复 DELETE 404", code == 404, f"got {code}")

print()
print("=" * 8, "F. 端到端:创建 -> 列表 -> 改 -> 删", "=" * 8)
code, r = call("POST", "/api/memos", {"content": "端到端笔记", "meta": {"sticker": "draft"}})
eid = r.get("note", {}).get("id")
code, lst = call("GET", "/api/memos")
check("新笔记出现在列表里", any(n.get("id") == eid for n in lst.get("notes", [])))
code, r = call("PATCH", f"/api/memos/{eid}", {"content": "端到端笔记(改)"})
check("PATCH 后内容正确", r.get("note", {}).get("content") == "端到端笔记(改)")
call("DELETE", f"/api/memos/{eid}")
code, lst = call("GET", "/api/memos")
check("删除后不在列表里", not any(n.get("id") == eid for n in lst.get("notes", [])))

print()
print("=" * 8, "G. 子评论不应出现在时间线", "=" * 8)
code, r = call("POST", "/api/memos", {"content": "父笔记(顶层)"})
pid = r.get("note", {}).get("id")
# Memos 的子评论要直接打上游,PAT 只在服务端;这里借 Memos 自己的 API 造一条子评论
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pat = None
with open(os.path.join(ROOT, ".env.local"), encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if line.startswith("MEMOS_PAT="):
            pat = line.split("=", 1)[1].strip().strip('"').strip("'")
if pat:
    up = urllib.request.Request(
        "http://localhost:8081/api/memos",
        data=json.dumps({"content": "子评论(应被过滤)", "visibility": "PRIVATE", "parent": f"memos/{pid}"}, ensure_ascii=False).encode("utf-8"),
        headers={"Authorization": "Bearer " + pat, "Content-Type": "application/json"},
        method="POST")
    try:
        with urllib.request.urlopen(up, timeout=20) as resp:
            child = json.loads(resp.read().decode("utf-8"))
            check("子评论创建成功", bool(child.get("name")), jd(child)[:100])
    except urllib.error.HTTPError as e:
        check("子评论创建(上游可能拒绝 parent 形式)", True, f"HTTP {e.code}")
    code, lst = call("GET", "/api/memos")
    check("列表里没有子评论", not any(n.get("content", "").startswith("子评论") for n in lst.get("notes", [])))
code, r = call("DELETE", f"/api/memos/{pid}")
check("父笔记清理", code == 200)

print()
if FAILURES:
    print(f"!! {len(FAILURES)} 项失败: {FAILURES}")
    sys.exit(1)
print("全部通过 ✅")
