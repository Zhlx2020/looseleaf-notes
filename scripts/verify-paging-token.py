#!/usr/bin/env python3
"""验证 pageToken 是 protobuf(Limit+Offset)编码,能否自造偏移量翻到任意页。"""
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


t = "CAMQAw=="
raw = base64.b64decode(t)
print("decode CAMQAw==:", raw.hex())

tk = mk_token(20, 20)
print("constructed page2 token:", tk, "->", base64.b64decode(tk).hex())
code, p = req({"filter": "parent == null", "pageSize": "20", "pageToken": tk})
ids = [m["name"].split("/")[-1][:8] for m in p.get("memos", [])]
print("page2 via constructed token: HTTP", code, len(ids), "memos, nextPageToken=", repr(p.get("nextPageToken")), "ids=", ids)

tk3 = mk_token(20, 40)
code, p3 = req({"filter": "parent == null", "pageSize": "20", "pageToken": tk3})
print("page3 (offset 40): HTTP", code, len(p3.get("memos", [])), "memos, nextPageToken=", repr(p3.get("nextPageToken")))

tk1 = mk_token(20, 0)
code, p1 = req({"filter": "parent == null", "pageSize": "20", "pageToken": tk1})
print("page1 via constructed offset 0: HTTP", code, len(p1.get("memos", [])), "memos, nextPageToken=", repr(p1.get("nextPageToken")))
