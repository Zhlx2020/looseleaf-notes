#!/usr/bin/env python3
"""Phase 1 探测三连 —— 修正上一轮脚本的 print 顺序 bug,并验证附件分块与子评论。"""
import base64
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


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


created = []

print("=" * 8, "A. 父/子评论创建(修正 print 顺序)", "=" * 8)
code, parent = req("POST", "/api/memos", {"content": "父笔记 probe-parent", "visibility": "PRIVATE"})
pid = parent.get("name", "").split("/")[-1]
print("  create parent ->", code, pid)
if pid:
    created.append(pid)
    code, child = req("POST", "/api/memos", {"content": "子评论 probe-child", "visibility": "PRIVATE", "parent": pid})
    print("  create child  ->", code, jd(child)[:220])
    if isinstance(child, dict) and child.get("name"):
        created.append(child["name"].split("/")[-1])
    # 列表是否含子评论
    code, lst = req("GET", "/api/memos", query={"pageSize": "100"})
    names = [m.get("name") for m in lst.get("memos", [])] if isinstance(lst, dict) else []
    print("  parent in list:", ("memos/" + pid) in names)

print()
print("=" * 8, "B. 附件上传:spec-only(不 finishWrite)拿到 uploadId", "=" * 8)
payload = ("分块测试" * 40).encode("utf-8")
print("  payload bytes =", len(payload))
code, r = req("POST", "/api/attachments:upload", {
    "spec": {"attachment": {"filename": "chunk.txt", "type": "text/plain"}, "totalSize": str(len(payload))},
    "writeOffset": "0",
})
print("  spec-only(no finishWrite) ->", code, jd(r)[:260])
upload_id = r.get("uploadId") if isinstance(r, dict) else None

if upload_id:
    offset = 0
    chunk = 64
    while offset < len(payload):
        part = payload[offset:offset + chunk]
        body = {
            "uploadId": upload_id,
            "writeOffset": str(offset),
            "data": base64.b64encode(part).decode("ascii"),
            "finishWrite": offset + chunk >= len(payload),
        }
        code, r = req("POST", "/api/attachments:upload", body)
        print(f"  chunk @{offset} -> {code} committed={r.get('committedSize') if isinstance(r,dict) else r} att={bool(r.get('attachment')) if isinstance(r,dict) else '-'}")
        if not isinstance(r, dict):
            break
        if r.get("attachment"):
            print("  final attachment:", jd(r["attachment"])[:200])
            break
        offset = int(r.get("committedSize") or offset + len(part))

print()
print("=" * 8, "C. 超 2MB 单次 data 会怎样", "=" * 8)
big = b"x" * (2 * 1024 * 1024 + 10)
code, r = req("POST", "/api/attachments:upload", {
    "spec": {"attachment": {"filename": "big.bin", "type": "application/octet-stream"}, "totalSize": str(len(big))},
    "writeOffset": "0",
    "data": base64.b64encode(big).decode("ascii"),
    "finishWrite": True,
})
print("  >2MB in one shot ->", code, jd(r)[:200])

print()
print("=" * 8, "D. 清理", "=" * 8)
for m in created:
    if m:
        code, _ = req("DELETE", f"/api/memos/{m}")
        print("  delete", m, "->", code)
