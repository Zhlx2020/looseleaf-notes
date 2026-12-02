#!/usr/bin/env python3
"""Phase 0 探测 v3 —— 全 Python,避免 shell 的 UTF-8 破坏。用法:
   MEMOS_BASE_URL=... MEMOS_PAT=... python scripts/spike.py
"""
import base64
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = os.environ.get("MEMOS_BASE_URL", "http://localhost:8081").rstrip("/")
PAT = os.environ["MEMOS_PAT"]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "spike-raw.txt")

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.stderr.reconfigure(encoding="utf-8", errors="replace")

log_f = open(OUT, "w", encoding="utf-8")


def log(*parts):
    line = " ".join(str(p) for p in parts)
    print(line)
    log_f.write(line + "\n")


def section(title):
    log("")
    log("=" * 8, title, "=" * 8)


def req(method, path, body=None, query=None, raw=None, headers=None):
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = None
    h = {"Authorization": "Bearer " + PAT}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        h["Content-Type"] = "application/json"
    if raw is not None:
        data = raw
    if headers:
        h.update(headers)
    r = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            body_txt = resp.read().decode("utf-8", "replace")
            code = resp.status
    except urllib.error.HTTPError as e:
        body_txt = e.read().decode("utf-8", "replace")
        code = e.code
    except Exception as e:  # noqa: BLE001
        return 0, {"error": str(e)}
    try:
        return code, json.loads(body_txt)
    except Exception:  # noqa: BLE001
        return code, body_txt


def jd(o):
    return json.dumps(o, ensure_ascii=False, indent=2)


created = []

# ---------------------------------------------------------------- A
section("A. create memo — flat body + 中文往返")
CN = "中文内容测试 —— 手绘笔记 ✅ こんにちは"
code, memo = req("POST", "/api/memos", {"content": CN, "visibility": "PRIVATE"})
log("status", code)
log(jd(memo))
mid = memo.get("name", "").split("/")[-1] if isinstance(memo, dict) else ""
created.append(mid)
code, got = req("GET", f"/api/memos/{mid}")
log("GET back status", code)
log("content == sent ?", got.get("content") == CN)
log("sent:", repr(CN))
log("got :", repr(got.get("content")))
log("property.title =", repr(got.get("property", {}).get("title")))
log("snippet =", repr(got.get("snippet")))

# ---------------------------------------------------------------- B
section("B. PATCH — body: 'memo' + updateMask 走 query")
for label, query in (("no mask", None), ("updateMask=content", {"updateMask": "content"})):
    code, r = req(
        "PATCH",
        f"/api/memos/{mid}",
        {"name": f"memos/{mid}", "content": f"patched via {label}"},
        query=query,
    )
    log(f"--- PATCH {label} status", code)
    log(jd(r) if isinstance(r, dict) else r)
    code2, g2 = req("GET", f"/api/memos/{mid}")
    log("   content now:", repr(g2.get("content")))

# ---------------------------------------------------------------- C
section("C. metadata encoding round-trip (UTF-8 正确)")
CASES = {
    "frontmatter": "---\nll: {\"sticker\":\"todo\",\"x\":120,\"y\":80}\n---\n正文 frontmatter",
    "htmlcomment": "<!--ll:{\"sticker\":\"idea\",\"x\":10,\"y\":20}-->\n正文 htmlcomment",
    "firstline": "[ll] {\"sticker\":\"done\"}\n正文 firstline",
}
verdict = {}
for enc, body in CASES.items():
    code, r = req("POST", "/api/memos", {"content": body, "visibility": "PRIVATE"})
    id_ = r.get("name", "").split("/")[-1] if isinstance(r, dict) else ""
    created.append(id_)
    code2, g = req("GET", f"/api/memos/{id_}")
    got = g.get("content", "") if isinstance(g, dict) else ""
    same = got == body
    verdict[enc] = same
    log(f"--- {enc}: status {code} round-trip {'IDENTICAL' if same else 'DIFFERENT'}")
    if not same:
        log("    sent:", repr(body))
        log("    got :", repr(got))
    log("    snippet:", repr(g.get("snippet")) if isinstance(g, dict) else None)
log("")
log("VERDICT:", json.dumps(verdict, ensure_ascii=False))

# ---------------------------------------------------------------- D
section("D. spaces — 创建并把 memo 放进 space")
code, sp = req("POST", "/api/spaces", {"title": "手绘笔记", "description": "hand-drawn notes"})
log("status", code)
log(jd(sp) if isinstance(sp, dict) else sp)
space = sp.get("name", "") if isinstance(sp, dict) else ""
code, sps = req("GET", "/api/spaces")
log("list spaces status", code, jd(sps) if isinstance(sps, dict) else sps)
if space:
    code, r = req(
        "POST",
        "/api/memos",
        {"content": "在 space 里的笔记", "visibility": "SPACE", "space": space},
    )
    log("create memo in space status", code)
    log(jd(r) if isinstance(r, dict) else r)
    if isinstance(r, dict) and r.get("name"):
        created.append(r["name"].split("/")[-1])
    code, fl = req("GET", "/api/memos", query={"filter": f"space == '{space}'"})
    log("filter by space status", code, "count =", len(fl.get("memos", [])) if isinstance(fl, dict) else "?")

# ---------------------------------------------------------------- E
section("E. CEL filter 实测")
for f in ("parent == null", "visibility == 'PRIVATE'", "creator == 'users/qoder'", "tags != ''"):
    code, r = req("GET", "/api/memos", query={"filter": f, "pageSize": "100"})
    n = len(r.get("memos", [])) if isinstance(r, dict) else "?"
    err = r.get("message") if isinstance(r, dict) else None
    log(f"filter {f!r} -> status {code}, count={n}" + (f", err={err}" if err else ""))

# ---------------------------------------------------------------- F
section("F. attachment upload — 分块协议")
payload = "probe-content-中文".encode("utf-8")
b64 = base64.b64encode(payload).decode("ascii")
code, r = req(
    "POST",
    "/api/attachments:upload",
    {
        "spec": {
            "attachment": {"filename": "ll-probe.txt", "type": "text/plain"},
            "totalSize": str(len(payload)),
        },
        "writeOffset": "0",
        "data": b64,
        "finishWrite": True,
    },
)
log("status", code)
log(jd(r) if isinstance(r, dict) else r)
att = r.get("attachment", {}) if isinstance(r, dict) else {}
log("attachment.name =", att.get("name"), "size =", att.get("size"))
if att.get("name"):
    an = att["name"]
    for path in (f"/file/{an}", f"/file/{an}/ll-probe.txt", f"/{an}"):
        c, b = req("GET", path)
        log(f"download probe {path} -> status {c}")

# ---------------------------------------------------------------- G
section("G. 把附件挂到 memo")
if att.get("name") and mid:
    for label, query in (("no mask", None), ("updateMask=attachments", {"updateMask": "attachments"})):
        code, r = req(
            "PATCH",
            f"/api/memos/{mid}",
            {"name": f"memos/{mid}", "attachments": [att]},
            query=query,
        )
        log(f"--- set attachments {label} status", code, jd(r) if isinstance(r, dict) else r)

# ---------------------------------------------------------------- H
section("H. 删除清理")
for m in created:
    if not m:
        continue
    code, r = req("DELETE", f"/api/memos/{m}")
    log("delete", m, "->", code)

section("I. 错误形状")
code, r = req("GET", "/api/memos")
log("GET /api/memos ->", code, r)

log_f.close()
log("")
log(f"raw output -> {OUT}")
