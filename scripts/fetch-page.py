#!/usr/bin/env python3
"""抓取页面 HTML 并做结构化检查。用法: python scripts/fetch-page.py <url> [关键词...]"""
import re
import sys
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
url = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000/"
keywords = sys.argv[2:]

req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
with urllib.request.urlopen(req, timeout=30) as resp:
    html = resp.read().decode("utf-8", "replace")

print(f"HTML 长度 {len(html)}")
for slot in ("mascot", "doodle", "sticker", "empty", "paper", "scroll-area"):
    print(f'  data-slot="{slot}" x{html.count(f"data-slot=\"{slot}\"")}')
for kw in keywords:
    print(f"  关键词 {kw!r}: {'找到' if kw in html else '未找到'}")

for m in re.finditer(r"<svg[^>]*data-slot=\"mascot\"[^>]*>", html):
    print("  mascot svg:", m.group(0)[:260])
for m in re.finditer(r"<svg[^>]*data-slot=\"sticker\"[^>]*>", html):
    print("  sticker svg:", m.group(0)[:200])
