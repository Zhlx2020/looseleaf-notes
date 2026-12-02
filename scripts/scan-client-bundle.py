#!/usr/bin/env python3
"""严格版 PAT 泄漏检查:像浏览器一样真正下载前端资源,逐个检查内容。
- 抓 / 的 HTML,解析所有 <script src> 与 <link href>
- 递归下载静态资源
- 检查每一份里是否含 PAT 值 / PAT 前缀 / 环境变量名的内联值
用法: python scripts/scan-client-bundle.py [base_url]
"""
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000").rstrip("/")
sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def load_pat():
    with open(os.path.join(ROOT, ".env.local"), encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line.startswith("MEMOS_PAT="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return ""


PAT = load_pat()
seen = set()
assets = []


def fetch(url):
    try:
        r = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.read(), resp.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        return e.read(), ""
    except Exception as e:  # noqa: BLE001
        print(f"  下载失败 {url}: {e}")
        return b"", ""


def collect(url, depth=0):
    if url in seen or depth > 3:
        return
    seen.add(url)
    data, ctype = fetch(url)
    text = data.decode("utf-8", "replace")
    assets.append((url, len(data), ctype))
    if "html" not in ctype:
        return
    for m in re.finditer(r'(?:src|href)\s*=\s*["\']([^"\']+)["\']', text):
        ref = m.group(1)
        if ref.startswith(("data:", "#", "mailto:")):
            continue
        nxt = urllib.parse.urljoin(url, ref)
        if nxt.startswith(BASE):
            collect(nxt, depth + 1)


def main():
    print(f"抓取 {BASE}/ ...", flush=True)
    collect(BASE + "/")
    print(f"共抓到 {len(assets)} 个前端资源\n")
    js_assets = [(u, n) for u, n, c in assets if ".js" in u or "javascript" in c]
    print(f"其中 JS: {len(js_assets)} 个")

    needles = [
        ("PAT 完整值", PAT),
        ("PAT 前缀 memos_pat", "memos_pat"),
        ("MEMOS_PAT 环境变量名", "MEMOS_PAT"),
        ("MEMOS_BASE_URL", "MEMOS_BASE_URL"),
    ]
    bad = False
    for url, size in js_assets:
        data, _ = fetch(url)
        text = data.decode("utf-8", "replace")
        for label, needle in needles:
            if needle and needle in text:
                bad = True
                print(f"  LEAK [{label}] {url}")
    if not bad:
        print("\nOK: 浏览器下载到的所有 JS 里都没有 PAT 值、PAT 前缀、MEMOS_PAT / MEMOS_BASE_URL 变量名")
    print("\n资源清单:")
    for url, size, ctype in assets:
        print(f"  {size:>9} B  {ctype.split(';')[0]:<28} {url}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
