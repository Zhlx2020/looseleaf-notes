# Phase 33 探针：能否给 memo 指定/改写 createTime(验收需要「不同日期」的样本)。
import json
import re
import urllib.error
import urllib.request

env = {}
with open(".env.local", encoding="utf-8") as f:
    for line in f:
        m = re.match(r"^([A-Z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"').strip("'")

BASE = env.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = env["MEMOS_PAT"]


def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        BASE + path,
        data=data,
        method=method,
        headers={"Authorization": f"Bearer {PAT}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            text = r.read().decode("utf-8")
            return r.status, json.loads(text) if text else None
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


# 1) POST 带 createTime(预期 OUTPUT_ONLY,被忽略)
st, memo = call("POST", "/api/memos", {
    "content": "p33-backdate-probe\n\n仅用于探测 createTime 是否可写。",
    "visibility": "PRIVATE",
    "createTime": "2026-11-20T02:00:00Z",
})
print("POST", st, "createTime =", (memo or {}).get("createTime") if isinstance(memo, dict) else memo)
mid = memo["name"].split("/")[-1] if isinstance(memo, dict) and "name" in memo else None

if mid:
    # 2) PATCH updateMask=create_time
    st2, r2 = call("PATCH", f"/api/memos/{mid}?updateMask=create_time", {
        "name": f"memos/{mid}",
        "createTime": "2026-11-20T02:00:00Z",
    })
    print("PATCH create_time", st2, json.dumps(r2, ensure_ascii=False)[:200])
    st3, r3 = call("GET", f"/api/memos/{mid}")
    print("GET after patch createTime =", (r3 or {}).get("createTime"))
    # 3) 清理
    print("DELETE", call("DELETE", f"/api/memos/{mid}")[0])
