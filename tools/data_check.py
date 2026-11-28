#!/usr/bin/env python3
"""data/*.json 배포 전 게이트 — 문법·필수 키·타입 검사. 실패하면 종료코드 1."""
import json, sys, os, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
errors = []

REQ = {
    "rewards.config.json": {"schema": int, "points": dict, "levels": list},
    "ratings.config.json": {"schema": int, "form_url": str},
    "feedback.config.json": {"schema": int, "chips": list, "categories": list},
    "ratings.json": {"schema": int, "count": (int, float)},
    "feedback.json": {"schema": int, "items": list},
    "status.json": {"schema": int, "version": str},
    "notes.json": {"schema": int, "items": list},
    "channels.json": {"schema": int, "channels": list},
    "magazine.json": {"schema": int, "items": list},
}

for name, keys in REQ.items():
    path = os.path.join(DATA, name)
    if not os.path.exists(path):
        errors.append(f"{name}: 파일 없음")
        continue
    try:
        with open(path, encoding="utf-8") as f:
            j = json.load(f)
    except Exception as e:
        errors.append(f"{name}: JSON 문법 오류 — {e}")
        continue
    for k, t in keys.items():
        if k not in j:
            errors.append(f"{name}: '{k}' 없음")
        elif not isinstance(j[k], t):
            errors.append(f"{name}: '{k}' 타입 오류 ({type(j[k]).__name__})")

# 값 범위
try:
    with open(os.path.join(DATA, "rewards.config.json"), encoding="utf-8") as f:
        r = json.load(f)
    cap = r.get("points", {}).get("daily_cap")
    if not isinstance(cap, (int, float)) or cap < 0:
        errors.append("rewards.config.json: points.daily_cap 은 0 이상 숫자여야 함")
    for lv in r.get("levels", []):
        if not isinstance(lv.get("min"), (int, float)) or lv.get("min", -1) < 0:
            errors.append(f"rewards.config.json: 레벨 '{lv.get('name')}' 의 min 값 오류")
    q = r.get("invite", {}).get("quota")
    if q is not None and (not isinstance(q, (int, float)) or q < 0):
        errors.append("rewards.config.json: invite.quota 값 오류")
except Exception:
    pass

# 채널 비밀값 금지
try:
    with open(os.path.join(DATA, "channels.json"), encoding="utf-8") as f:
        ch = json.load(f)
    for c in ch.get("channels", []):
        blob = json.dumps(c, ensure_ascii=False).lower()
        for bad in ("token", "secret", "password", "api_key", "apikey"):
            if bad in blob:
                errors.append(f"channels.json: '{c.get('id')}' 에 비밀값으로 보이는 키({bad})")
except Exception:
    pass

if errors:
    print("data_check: 실패")
    for e in errors:
        print(" -", e)
    sys.exit(1)
print("data_check: 통과 (%d개 파일)" % len(REQ))
