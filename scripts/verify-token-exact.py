#!/usr/bin/env python3
"""验证恰好整除边界:pageSize 整除 total 时,最后一页 nextPageToken 是否为空。"""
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


# total=26。pageSize=13 恰好整除 -> 两页
for offset in (0, 13):
    code, p = req({"filter": "parent == null", "pageSize": "13", "pageToken": mk_token(13, offset)})
    print(f"size13 offset={offset}: {len(p.get('memos',[]))} memos, nextPageToken={repr(p.get('nextPageToken'))}")

# total=26。pageSize=26 恰好一页
code, p = req({"filter": "parent == null", "pageSize": "26", "pageToken": mk_token(26, 0)})
print(f"size26 offset=0: {len(p.get('memos',[]))} memos, nextPageToken={repr(p.get('nextPageToken'))}")
