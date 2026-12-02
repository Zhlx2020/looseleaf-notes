#!/usr/bin/env python3
"""Phase 17 探针 D —— 评论用 PROTECTED 能否被属主(PAT)看到。

用法: python scripts/probe-phase17d.py
"""
import json
import os
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.environ.get("ENV_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if not os.path.exists(os.path.join(ROOT, ".env.local")):
    ROOT = "C:/Users/zlx/Documents/AIwork/qoder/app"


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


def req(method, path, body=None, query=None, token=None):
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None
    h = {"Authorization": "Bearer " + (token or PAT)}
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


def show(label, r, n=340):
    print(f"[{label}] HTTP {r[0]}: {json.dumps(r[1], ensure_ascii=False)[:n]}")


def vis_list(parent, token, label):
    code, p = req("GET", "/api/memos", query={"filter": f"parent == '{parent}'", "pageSize": "50"}, token=token)
    rows = [(m["name"], m["creator"], m["visibility"], m["content"][:20]) for m in p.get("memos", [])] if code == 200 else p
    print(f"  {label}: HTTP {code} -> {rows}")


stamp = str(int(time.time()))[-6:]
u = f"p17probe{stamp}"
pw = "Probe-" + secrets.token_urlsafe(12)
show("create user", req("POST", "/api/users", body={"username": u, "password": pw}))
code, si = req("POST", "/api/auth/signin", body={"passwordCredentials": {"username": u, "password": pw}})
jwt = si.get("accessToken")
print("token expires at:", si.get("accessTokenExpireTime"))

# qoder 的 PROTECTED 父笔记
code, parent = req("POST", "/api/memos", body={"content": "P17D qoder PROTECTED 父", "visibility": "PROTECTED"})
pn = parent["name"]
print("parent:", pn)

print("\n== probe 用户用不同 visibility 评论 ==")
for v in ("PROTECTED", "PUBLIC", "PRIVATE"):
    show(f"reply visibility={v}", req("POST", "/api/memos", token=jwt, body={
        "content": f"P17D probe 评论 {v}", "parent": pn, "visibility": v}))

print("\n== 列表 ==")
vis_list(pn, None, "qoder PAT")
vis_list(pn, jwt, "probe JWT")

# 同属主 PRIVATE 父笔记 + PROTECTED 评论
code, own = req("POST", "/api/memos", token=jwt, body={"content": "P17D probe PRIVATE 父", "visibility": "PRIVATE"})
on = own["name"]
print("own parent:", on)
show("own parent + PROTECTED reply", req("POST", "/api/memos", token=jwt, body={
    "content": "P17D 自己的 PROTECTED 评论", "parent": on, "visibility": "PROTECTED"}))
vis_list(on, None, "qoder PAT on probe's parent")
vis_list(on, jwt, "probe JWT on own parent")

print("\n== 清理 ==")
for parent_name in (pn, on):
    for tok in (None, jwt):
        code, p = req("GET", "/api/memos", query={"filter": f"parent == '{parent_name}'", "pageSize": "50"}, token=tok)
        for m in p.get("memos", []) if code == 200 else []:
            show("delete " + m["name"], req("DELETE", f"/api/memos/{m['name'].split('/')[-1]}", token=tok))
for name in (pn, on):
    show("delete parent " + name, req("DELETE", f"/api/memos/{name.split('/')[-1]}"))
show("delete user", req("DELETE", f"/api/users/{u}"))
print("DONE")
