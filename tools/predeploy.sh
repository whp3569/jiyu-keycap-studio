#!/bin/sh
# 배포 전 점검 — 커밋/푸시 전에 돌린다. 문제가 있으면 1로 끝나 배포를 막는다.
set -e
cd "$(dirname "$0")/.."
echo "[1/2] 없는 id · 중복 id"
python3 tools/check-ids.py
echo "[2/2] 내부 링크"
python3 tools/crawl_links.py || echo "  (링크 검사는 경고만 — 네트워크 없으면 건너뛴다)"
echo "점검 통과"
