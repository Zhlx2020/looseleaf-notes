#!/usr/bin/env python3
"""扫描构建产物,确认 MEMOS_PAT 的值没有出现在任何前端 bundle 里。
用法: python scripts/scan-pat-leak.py [目录...]
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCAN_EXT = {
    ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".json", ".html", ".css", ".txt", ".map",
    ".woff2", ".py", ".md", ".mts", ".yml", ".yaml", ".sh", ".ps1",
}
SKIP_DIR = {"node_modules", ".git"}


def load_pat():
    with open(os.path.join(ROOT, ".env.local"), encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line.startswith("MEMOS_PAT="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return None


def scan(root, needles):
    hits = []
    count = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIR]
        for name in filenames:
            path = os.path.join(dirpath, name)
            if os.path.splitext(name)[1].lower() not in SCAN_EXT:
                continue
            try:
                with open(path, "rb") as f:
                    data = f.read()
            except OSError:
                continue
            count += 1
            text = data.decode("utf-8", "replace")
            for label, needle in needles:
                if needle and needle in text:
                    hits.append((label, path))
    return count, hits


def main():
    pat = load_pat()
    if not pat:
        print("!! .env.local 里没有 MEMOS_PAT")
        return 2
    needles = [("PAT 完整值", pat), ("PAT 前缀 memos_pat", "memos_pat"), ("环境变量名 MEMOS_PAT", "MEMOS_PAT")]
    roots = sys.argv[1:] or [os.path.join(ROOT, ".next")]
    bad = False
    for root in roots:
        if not os.path.isdir(root):
            print(f"-- 跳过 {root}(不存在)")
            continue
        count, hits = scan(root, needles)
        print(f"\n== 扫描 {root}: {count} 个文本文件")
        if not hits:
            print("   OK: 没有发现任何 PAT 相关字符串")
        else:
            bad = True
            for label, path in hits:
                print(f"   LEAK [{label}] {path}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
