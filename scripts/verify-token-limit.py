#!/usr/bin/env python3
"""验证 pageToken 里的 limit 与 query pageSize 哪个生效(探测 hasNext 用)。"""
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


base = {"filter": "parent == null"}

# token limit=21, query pageSize=21 -> 应返回 21
code, p = req({**base, "pageSize": "21", "pageToken": mk_token(21, 0)})
print("token21/pageSize21 offset0:", len(p.get("memos", [])), "next=", repr(p.get("nextPageToken")))

# token limit=21, query pageSize=20 -> 谁生效?
code, p = req({**base, "pageSize": "20", "pageToken": mk_token(21, 0)})
print("token21/pageSize20 offset0:", len(p.get("memos", [])), "next=", repr(p.get("nextPageToken")))

# token limit=20, query pageSize=21
code, p = req({**base, "pageSize": "21", "pageToken": mk_token(20, 0)})
print("token20/pageSize21 offset0:", len(p.get("memos", [])), "next=", repr(p.get("nextPageToken")))

# token limit=21, query pageSize=21, offset=21 (应只有 5 条,因为剩 5)
code, p = req({**base, "pageSize": "21", "pageToken": mk_token(21, 21)})
print("token21/pageSize21 offset21:", len(p.get("memos", [])), "next=", repr(p.get("nextPageToken")))
