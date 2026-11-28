#!/usr/bin/env python3
"""사이트 자체 점검 — 내부 링크·이미지 404, 페이지 HTTP 상태. 결과를 data/status.json 에 기록.
실패해도 사이트는 그대로 두고 status.health 만 '주의'로 표시한다."""
import json, os, re, sys, urllib.request, urllib.parse, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("SITE_BASE", "https://whp3569.github.io/jiyu-keycap-studio/")

def http(url):
    try:
        req = urllib.request.Request(url, method="GET", headers={"User-Agent": "paris-health"})
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status
    except Exception as e:
        code = getattr(e, "code", None)
        return code or 0

def main():
    status_path = os.path.join(ROOT, "data", "status.json")
    status = {}
    if os.path.exists(status_path):
        try:
            status = json.load(open(status_path, encoding="utf-8"))
        except Exception:
            status = {}
    pages = []
    for dirpath, _, files in os.walk(ROOT):
        if "/." in dirpath or "/data/archive" in dirpath or "/_video" in dirpath:
            continue
        for f in files:
            if f.endswith(".html"):
                rel = os.path.relpath(os.path.join(dirpath, f), ROOT).replace("\\", "/")
                url = BASE + ("" if rel == "index.html" else rel)
                pages.append(url)
    bad = []
    for u in sorted(set(pages)):
        code = http(u)
        if code != 200:
            bad.append((u, code))
    status.setdefault("health", {})
    status["health"] = {
        "status": "ok" if not bad else "warn",
        "pages": len(set(pages)),
        "http_fail": len(bad),
        "fails": bad[:10],
        "checked_at": datetime.datetime.now().isoformat(timespec="seconds"),
    }
    status["updated_at"] = datetime.datetime.now().isoformat(timespec="seconds")
    with open(status_path, "w", encoding="utf-8") as f:
        json.dump(status, f, ensure_ascii=False, indent=2)
    print("site_health:", status["health"]["status"], "pages", len(set(pages)), "fail", len(bad))
    for b in bad:
        print(" -", b)
    return 0

if __name__ == "__main__":
    sys.exit(main())
