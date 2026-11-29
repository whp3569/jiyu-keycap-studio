#!/usr/bin/env python3
"""노래방 곡별 집계 — 조회수(재생 수)·좋아요를 abacus 카운터에서 읽어 data/karaoke-stats.json으로 남긴다.

왜 파일로 남기나
  abacus는 한 IP에서 10초에 30번까지만 받아 준다. 곡 34개 × 2종 = 68번을 손님 화면에서
  그때그때 부르면 첫 화면이 느려지고 일부는 429로 비어 버린다. 그래서 집계는 이 스크립트가
  주기적으로 읽어 파일 하나(data/karaoke-stats.json)로 남기고, 화면은 그 파일 하나만 읽는다.

키 규칙 (karaoke/index.html과 반드시 같아야 한다)
  조회수 — data/counter.config.json의 ns, 키 `karaoke-<곡번호>`  (예: karaoke-001)
  좋아요 — likes 네임스페이스 `paris-jps-like`, 키 `karaoke-<곡번호>` (assets/like.js와 같은 계열)

쓰임
  python3 tools/karaoke_stats.py            # 바뀐 것이 있으면 파일을 고친다
  python3 tools/karaoke_stats.py --check    # 바뀐 것이 있으면 exit 0, 그대로면 exit 1
  python3 tools/karaoke_stats.py --dry      # 읽기만 하고 결과만 보여 준다
"""
from __future__ import annotations

import json
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SONGS = ROOT / "data" / "karaoke.json"
STATS = ROOT / "data" / "karaoke-stats.json"
CFG = ROOT / "data" / "counter.config.json"
API = "https://abacus.jasoncameron.dev/"
LIKE_NS = "paris-jps-like"
KST = timezone(timedelta(hours=9))
RATE = 18           # 10초에 이만큼까지만 (한도 30/10초인데, 같은 IP의 다른 요청까지 세므로 여유를 둔다)
WINDOW = 10.0
WORKERS = 4
RETRY_WAIT = 12


def key_of(no: str) -> str:
    return "karaoke-" + str(no)


class Gate:
    """10초 창에 RATE번까지만 통과시키는 문. 여러 스레드가 함께 쓴다."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.slots: list[float] = []

    def wait(self) -> None:
        while True:
            with self.lock:
                now = time.time()
                self.slots = [t for t in self.slots if now - t < WINDOW]
                if len(self.slots) < RATE:
                    self.slots.append(now)
                    return
                wait = WINDOW - (now - self.slots[0]) + 0.05
            time.sleep(max(0.05, wait))


def get(ns: str, key: str, gate: Gate) -> int:
    """카운터 하나를 읽는다. 아직 한 번도 세지 않은 키(404)는 0으로 본다."""
    url = f"{API}get/{urllib.parse.quote(ns, safe='')}/{urllib.parse.quote(key, safe='')}"
    for attempt in (0, 1, 2):
        gate.wait()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "paris-studio-karaoke/1.0"})
            with urllib.request.urlopen(req, timeout=12) as r:
                val = json.load(r).get("value")
                return int(val) if isinstance(val, (int, float)) else 0
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return 0
            if e.code == 429 and attempt < 2:
                time.sleep(RETRY_WAIT)
                continue
            raise
        except Exception:
            if attempt == 0:
                time.sleep(2)
                continue
            raise
    return 0


def build() -> dict:
    songs = json.loads(SONGS.read_text(encoding="utf-8")).get("songs") or []
    cfg = json.loads(CFG.read_text(encoding="utf-8")) if CFG.exists() else {}
    view_ns = (cfg.get("ns") or "") if cfg.get("on", True) else ""

    gate = Gate()
    jobs = []
    for s in songs:
        k = key_of(s.get("no", ""))
        jobs.append((s.get("no", ""), "v", view_ns, k))
        jobs.append((s.get("no", ""), "l", LIKE_NS, k))

    values: dict[str, dict[str, int]] = {str(s.get("no", "")): {"v": 0, "l": 0} for s in songs}

    def work(job):
        no, kind, ns, key = job
        if not ns:
            values[no][kind] = 0
            return
        values[no][kind] = get(ns, key, gate)

    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        list(pool.map(work, jobs))

    total_v = sum(v["v"] for v in values.values())
    total_l = sum(v["l"] for v in values.values())

    return {
        "schema": 1,
        "updated_at": datetime.now(KST).replace(microsecond=0).isoformat(),
        "note": (
            "노래방 곡별 집계 스냅샷 — tools/karaoke_stats.py가 abacus 카운터를 읽어 만든다. "
            "조회수는 data/counter.config.json의 ns에 키 karaoke-<곡번호>, 좋아요는 paris-jps-like 네임스페이스에 같은 키로 쌓인다. "
            "화면(/karaoke/)은 이 파일 하나만 읽어 인기순을 정렬하고, 곡을 틀거나 좋아요를 누르면 카운터를 바로 올린 뒤 응답값을 그 자리에서 보여 준다. "
            "값은 실제 집계값만 쓴다 — 모르면 0."
        ),
        "view_ns": view_ns,
        "like_ns": LIKE_NS,
        "totals": {"views": total_v, "likes": total_l, "songs": len(values)},
        "songs": values,
    }


def main() -> int:
    args = set(sys.argv[1:])
    dry = "--dry" in args or "--check" in args
    data = build()
    before = None
    if STATS.exists():
        try:
            before = json.loads(STATS.read_text(encoding="utf-8"))
        except Exception:
            before = None

    changed = (before or {}).get("songs") != data["songs"]
    if changed:
        diff = [
            (no, (before or {}).get("songs", {}).get(no, {}), cur)
            for no, cur in data["songs"].items()
            if (before or {}).get("songs", {}).get(no, {}) != cur
        ]
        print(f"changed: {len(diff)}곡")
        for no, old, cur in diff[:8]:
            print(f"  {no}: {old or '—'} → {cur}")
    else:
        print("변경 없음")

    if not dry and changed:
        STATS.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"wrote {STATS.relative_to(ROOT)}")
    print(f"합계 — 조회 {data['totals']['views']}, 좋아요 {data['totals']['likes']}, 곡 {data['totals']['songs']}")

    if "--check" in args:
        return 0 if changed else 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
