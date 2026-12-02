#!/usr/bin/env python3
"""验证自造 offset token 在 orderBy 与 state 参数下依然成立。"""
import base64
import json
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = "C:/Users/zlx/Documents/AIwork/qoder/app"
env = {}
with open(ROOT + "/.env.local", encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
BASE = env["MEMOS_BASE_URL"].rstrip("/")
PAT = env["MEMOS_PAT"]
sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def req(query):
    url = BASE + "/api/memos?" + urllib.parse.urlencode(query)
    r = urllib.request.Request(url, headers={"Authorization": "Bearer " + PAT})
    try:
        with urllib.request.urlopen(r, timeout=20) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8", "replace"))


def varint(n):
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            break
    return bytes(out)


def mk_token(size, offset):
    return base64.b64encode(b"\x08" + varint(size) + b"\x10" + varint(offset)).decode()


base_query = {"filter": "parent == null", "orderBy": "pinned desc, create_time desc"}

# 全量 id 顺序(作为基准)
code, allm = req({**base_query, "pageSize": "500"})
all_ids = [m["name"].split("/")[-1] for m in allm.get("memos", [])]
print("total:", len(all_ids))

for page, offset in [(1, 0), (2, 20), (3, 40)]:
    code, p = req({**base_query, "pageSize": "20", "pageToken": mk_token(20, offset)})
    ids = [m["name"].split("/")[-1] for m in p.get("memos", [])]
    expected = all_ids[offset:offset + 20]
    print(f"page{page} offset={offset}: got {len(ids)}, match={ids == expected}")

# state=ARCHIVED + 自造 token
code, p = req({"filter": "parent == null", "state": "ARCHIVED", "pageSize": "20", "pageToken": mk_token(20, 0)})
print("ARCHIVED offset 0:", len(p.get("memos", [])), "nextPageToken=", repr(p.get("nextPageToken")))
