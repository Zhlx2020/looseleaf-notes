#!/usr/bin/env python3
"""Phase 17 探针 C —— 多用户可见性矩阵(评论能不能共享)。

问题:BFF 读数据用的是 PAT(users/qoder)。评论若按用户 JWT 以 PRIVATE 写入,
PAT 看不到其他人的评论。这里实测:
- 非属主能否看到 / 评论别人的 PRIVATE memo
- 评论用 PROTECTED / PUBLIC 写入后,PAT、作者 JWT 分别能否列出
- 评论 visibility 能否独立于父 memo

用法: python scripts/probe-phase17c.py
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


def show(label, result, maxlen=300):
    code, payload = result
    print(f"[{label}] HTTP {code}: {json.dumps(payload, ensure_ascii=False)[:maxlen]}")


def names(payload):
    if isinstance(payload, dict) and isinstance(payload.get("memos"), list):
        return [(m.get("name"), m.get("creator"), m.get("visibility")) for m in payload["memos"]]
    return None


def list_replies(parent_name, token=None, label=""):
    code, payload = req("GET", "/api/memos", query={"filter": f"parent == '{parent_name}'", "pageSize": "30"}, token=token)
    print(f"  list replies {label}: HTTP {code}: {names(payload) if code == 200 else json.dumps(payload, ensure_ascii=False)[:200]}")


stamp = str(int(time.time()))[-6:]
username = f"p17probe{stamp}"
password = "Probe-" + secrets.token_urlsafe(12)
show("create probe user", req("POST", "/api/users", body={"username": username, "password": password}))
code, signin = req("POST", "/api/auth/signin", body={"passwordCredentials": {"username": username, "password": password}})
jwt = signin.get("accessToken")
print("probe jwt:", bool(jwt))

# 父 memo:qoder (PAT) 所有,PRIVATE
code, private_parent = req("POST", "/api/memos", body={"content": "P17C qoder 的 PRIVATE 父笔记", "visibility": "PRIVATE"})
pp_name = private_parent.get("name")
pp_id = pp_name.split("/")[-1]
print("qoder parent:", pp_name)

# 父 memo:qoder 所有,PROTECTED
code, protected_parent = req("POST", "/api/memos", body={"content": "P17C qoder 的 PROTECTED 父笔记", "visibility": "PROTECTED"})
pt_name = protected_parent.get("name")
pt_id = pt_name.split("/")[-1]
print("qoder protected parent:", pt_name)

print("\n== 1. 非属主看别人的 memo ==")
show("probe GET qoder PRIVATE parent (JWT)", req("GET", f"/api/memos/{pp_id}", token=jwt))
show("probe GET qoder PROTECTED parent (JWT)", req("GET", f"/api/memos/{pt_id}", token=jwt))
show("probe list all (JWT) 是否含 qoder 的", req("GET", "/api/memos", query={"pageSize": "10"}, token=jwt))

print("\n== 2. 非属主评论 qoder 的 PRIVATE / PROTECTED 父笔记 ==")
show("probe reply PRIVATE parent", req("POST", "/api/memos", token=jwt, body={
    "content": "P17C probe 评论 PRIVATE 父", "parent": pp_name}))
show("probe reply PROTECTED parent", req("POST", "/api/memos", token=jwt, body={
    "content": "P17C probe 评论 PROTECTED 父", "parent": pt_name}))
r_private = req("POST", "/api/memos", token=jwt, body={
    "content": "P17C probe 评论2 PRIVATE 父", "parent": pp_name})
show("probe reply PRIVATE parent (2)", r_private)
show("probe reply PRIVATE parent visibility=PROTECTED", req("POST", "/api/memos", token=jwt, body={
    "content": "P17C probe 评论3 visibility PROTECTED", "parent": pp_name, "visibility": "PROTECTED"}))
show("probe reply PRIVATE parent visibility=PUBLIC", req("POST", "/api/memos", token=jwt, body={
    "content": "P17C probe 评论4 visibility PUBLIC", "parent": pp_name, "visibility": "PUBLIC"}))

print("\n== 3. 评论可见性:同一父笔记,分别用 PAT / probe JWT 列 ==")
list_replies(pp_name, None, "(qoder PAT)")
list_replies(pp_name, jwt, "(probe JWT)")
list_replies(pt_name, None, "(qoder PAT)")
list_replies(pt_name, jwt, "(probe JWT)")

print("\n== 4. 默认列表(PAT/JWT)会混入评论吗 ==")
for label, tok in [("PAT", None), ("probe JWT", jwt)]:
    code, payload = req("GET", "/api/memos", query={"pageSize": "50"}, token=tok)
    if code == 200:
        withp = [(m["name"], m["parent"]) for m in payload.get("memos", []) if m.get("parent")]
        print(f"  {label}: total={len(payload.get('memos', []))} replies_in_list={withp}")

print("\n== 5. 清理 ==")
code, payload = req("GET", "/api/memos", query={"filter": "parent != null", "pageSize": "100"})
# 清理本次探针创建的评论:两个身份各删各的
for parent in (pp_name, pt_name):
    for tok in (None, jwt):
        code, payload = req("GET", "/api/memos", query={"filter": f"parent == '{parent}'", "pageSize": "50"}, token=tok)
        for m in payload.get("memos", []) if code == 200 else []:
            show("delete " + m["name"], req("DELETE", f"/api/memos/{m['name'].split('/')[-1]}", token=tok))
for name, tok in ((pp_name, None), (pt_name, None)):
    if name:
        show("delete parent " + name, req("DELETE", f"/api/memos/{name.split('/')[-1]}", token=tok))
show("delete probe user", req("DELETE", f"/api/users/{username}"))
print("DONE")
