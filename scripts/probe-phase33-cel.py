# Phase 33 探针：Memos 26.11.3 的 CEL 是否支持按创建时间过滤。
# 逐一尝试字段名与比较形式，记录 HTTP 状态与错误信息。
import json
import re
import urllib.parse
import urllib.request

env = {}
with open(".env.local", encoding="utf-8") as f:
    for line in f:
        m = re.match(r"^([A-Z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"').strip("'")

BASE = env.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = env["MEMOS_PAT"]

FILTERS = [
    "parent == null",
    'parent == null && created_ts > 0',
    'parent == null && createdTs > 0',
    'parent == null && create_time > timestamp("2000-01-01T00:00:00Z")',
    'parent == null && create_time >= timestamp("2000-01-01T00:00:00Z")',
    'parent == null && createTime > timestamp("2000-01-01T00:00:00Z")',
    'parent == null && created_time > timestamp("2000-01-01T00:00:00Z")',
    'parent == null && created_ts > timestamp("2000-01-01T00:00:00Z")',
    'parent == null && created_ts >= timestamp("2000-01-01T00:00:00Z") && created_ts < timestamp("2099-01-01T00:00:00Z")',
    'parent == null && created_ts >= timestamp("2026-12-01T00:00:00+08:00") && created_ts < timestamp("2026-12-02T00:00:00+08:00")',
    'parent == null && created_ts >= timestamp("2026-12-01T00:00:00Z") && created_ts < timestamp("2026-12-02T00:00:00Z")',
    'parent == null && created_ts >= timestamp("2026-12-01T00:00:00Z") && created_ts < timestamp("2026-12-02T00:00:00Z") && space == null',
    'parent == null && created_ts >= timestamp("2026-12-01T00:00:00Z") && created_ts < timestamp("2026-12-02T00:00:00Z") && content.contains("p31")',
    'parent == null && created_ts >= timestamp("2026-11-30T16:00:00.000Z") && created_ts < timestamp("2026-12-01T16:00:00.000Z")',
]


def call(q):
    params = urllib.parse.urlencode({"filter": q, "pageSize": "2"})
    req = urllib.request.Request(
        f"{BASE}/api/memos?{params}",
        headers={"Authorization": f"Bearer {PAT}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            data = json.loads(r.read().decode("utf-8"))
            return r.status, f"{len(data.get('memos', []))} memos"
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        try:
            body = json.loads(body).get("message", body)
        except Exception:
            pass
        return e.code, body[:160]
    except Exception as e:  # noqa: BLE001
        return -1, str(e)[:160]


for q in FILTERS:
    status, detail = call(q)
    print(f"{status:>4}  {q}\n      -> {detail}")
