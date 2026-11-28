#!/usr/bin/env python3
"""data/archive/YYYY-MM-DD/ 스냅샷으로 data/ 를 되돌린다.
사용: python3 tools/data_restore.py 2026-11-29 [--dry]"""
import os, sys, shutil, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")

def main():
    if len(sys.argv) < 2:
        print("사용: data_restore.py YYYY-MM-DD"); return 2
    day = sys.argv[1]
    src = os.path.join(DATA, "archive", day)
    if not os.path.isdir(src):
        print("스냅샷 없음:", src); return 2
    dry = "--dry" in sys.argv
    n = 0
    for f in glob.glob(os.path.join(src, "*.json")):
        dst = os.path.join(DATA, os.path.basename(f))
        if not dry:
            if os.path.exists(dst):
                shutil.copy2(dst, dst + ".bak")
            shutil.copy2(f, dst)
        n += 1
    print(("%s: " % ("(미리보기)" if dry else "복원")) + f"{n}개 파일 ← {day}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
