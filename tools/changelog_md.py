#!/usr/bin/env python3
"""data/changelog.json → CHANGELOG.md (저장소 루트, 사람이 읽는 형태, 최신순).

실행: python3 tools/changelog_md.py
값은 JSON 한 곳에서만 고친다. 이 파일은 생성물이므로 손으로 고치지 않는다.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "changelog.json"
DST = ROOT / "CHANGELOG.md"


def main() -> None:
    data = json.loads(SRC.read_text(encoding="utf-8"))
    releases = data.get("releases") or []
    out = ["# CHANGELOG — PARIS STUDIO", ""]
    out.append("무엇이 바뀌었나, 버전별로. 최신이 위. (이 파일은 `data/changelog.json`에서 생성됩니다: `python3 tools/changelog_md.py`)")
    out.append("")
    for rel in releases:
        ver = rel.get("version", "")
        date = rel.get("date", "")
        out.append(f"## {ver} · {date}")
        if rel.get("summary"):
            out.append("")
            out.append(f"**{rel['summary']}**")
        items = rel.get("items") or []
        if items:
            out.append("")
            for it in items:
                out.append(f"- {it}")
        links = rel.get("links") or []
        if links:
            out.append("")
            out.append(" · ".join(f"[{l.get('label', '')}]({l.get('href', '')})" for l in links))
        out.append("")
    DST.write_text("\n".join(out).rstrip() + "\n", encoding="utf-8")
    print(f"wrote {DST.relative_to(ROOT)} — {len(releases)} releases")


if __name__ == "__main__":
    main()
