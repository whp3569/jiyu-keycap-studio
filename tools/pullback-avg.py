#!/usr/bin/env python3
"""눌림 평균을 계산해 pos/avg.json 으로 내보낸다.

정의: 한 거래일 안에서 고가 대비 저가까지 내려간 폭 (low/high-1)*100 의
최근 N거래일 평균. 장중에 돌리면 야후 일봉의 오늘 봉이 지금까지의
고가·저가를 담고 있으므로 값이 장중에도 조금씩 움직인다.

쓰는 곳: pos/index.html 의 고점 대비 줄 '눌림 평균 X%'.
"""
import json
import statistics
import subprocess
import sys
import time
from datetime import datetime, timezone, timedelta

SYMS = ["BRAI", "SLS", "AIXI", "CRMN", "RETO"]
DAYS = 10
OUT = "pos/avg.json"
KST = timezone(timedelta(hours=9))


def bars(sym):
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/%s"
           "?interval=1d&range=2mo&includePrePost=true" % sym)
    for _ in range(3):
        p = subprocess.run(["curl", "-s", "-m", "25", "-H",
                            "User-Agent: Mozilla/5.0", url],
                           capture_output=True, text=True)
        try:
            j = json.loads(p.stdout)
            r = j["chart"]["result"][0]
            ts = r.get("timestamp") or []
            q = r["indicators"]["quote"][0]
            out = []
            for i, t in enumerate(ts):
                h, l = q["high"][i], q["low"][i]
                c = (q.get("close") or [None] * len(ts))[i]
                if h and l and h > 0:
                    out.append({"t": t, "h": h, "l": l, "c": c})
            if out:
                return out
        except Exception:
            pass
        time.sleep(2)
    return []


def main():
    res = {"schema": 1, "days": DAYS, "asof": None, "note": "고가 대비 저가 낙폭의 최근 %d거래일 평균" % DAYS, "sym": {}}
    for s in SYMS:
        b = bars(s)
        if not b:
            print("miss", s, file=sys.stderr)
            continue
        tail = b[-DAYS:]
        drops = [(x["l"] / x["h"] - 1) * 100 for x in tail]
        # 기준가 = 최근 10거래일 종가 평균(오늘 봉 제외, 서버 PosLevels 와 같은 정의)
        closes = [x["c"] for x in b[:-1] if x.get("c")]
        ref = round(statistics.mean(closes[-DAYS:]), 4) if closes else None
        hi = round(b[-1]["h"], 4) if b else None
        lo = round(b[-1]["l"], 4) if b else None
        pc = round(b[-2]["c"], 4) if len(b) >= 2 and b[-2].get("c") else None
        # 최근 10거래일 고가·저가 — 자리 목록이 없는 종목의 뚫을·지킬 자리를 만들 때 쓴다(2026-12-01)
        hi10 = round(max(x["h"] for x in tail), 4)
        lo10 = round(min(x["l"] for x in tail), 4)
        res["sym"][s] = {
            "ref": ref,
            "hi": hi,
            "lo": lo,
            "pc": pc,
            "h10": hi10,
            "l10": lo10,
            "avg": round(statistics.mean(drops), 2),
            "med": round(statistics.median(drops), 2),
            "n": len(drops),
            "last": datetime.fromtimestamp(tail[-1]["t"], KST).strftime("%Y-%m-%d"),
        }
        print(s, res["sym"][s])
    if not res["sym"]:
        print("no data", file=sys.stderr)
        return 1
    res["asof"] = datetime.now(KST).strftime("%Y-%m-%dT%H:%M:%S+09:00")
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    print("wrote", OUT, res["asof"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
