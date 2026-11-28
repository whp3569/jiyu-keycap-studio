#!/usr/bin/env python3
"""오늘 날짜로 data/*.json 스냅샷을 남긴다 (배포 전 실행)."""
import os, shutil, glob, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
day = datetime.date.today().isoformat()
dst = os.path.join(DATA, "archive", day)
os.makedirs(dst, exist_ok=True)
n = 0
for f in glob.glob(os.path.join(DATA, "*.json")):
    shutil.copy2(f, os.path.join(dst, os.path.basename(f))); n += 1
print(f"snapshot: {day} · {n}개")
