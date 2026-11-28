#!/usr/bin/env python3
"""업데이트 4컷 카드 생성 — 1080×1350 PNG, @2x, A4 1쪽 PDF.
사용: python3 assets/guide/update_4cut.py v6.2
전제: cap-game.png / cap-academy.png / cap-app.png / cap-taste.png (라이브 화면 캡처)
"""
import os, sys, json
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = HERE
VER = sys.argv[1] if len(sys.argv) > 1 else "v6.2"

def main():
    url = "file://" + os.path.join(HERE, "update-4cut.html")
    report = {}
    with sync_playwright() as p:
        b = p.chromium.launch()
        for scale, name in ((1, "update-%s-4cut.png" % VER), (2, "update-%s-4cut@2x.png" % VER)):
            pg = b.new_page(viewport={"width": 1080, "height": 1350}, device_scale_factor=scale)
            pg.goto(url)
            pg.wait_for_timeout(600)
            # 넘침 측정
            report[str(scale)] = pg.evaluate("""() => {
              const card = document.getElementById('card');
              const out = { cardOverflowY: card.scrollHeight - card.clientHeight,
                            cardOverflowX: card.scrollWidth - card.clientWidth, panels: [] };
              document.querySelectorAll('.panel').forEach((p, i) => {
                out.panels.push({ i: i, ovY: p.scrollHeight - p.clientHeight, ovX: p.scrollWidth - p.clientWidth });
              });
              return out;
            }""")
            pg.screenshot(path=os.path.join(OUT, name), full_page=False)
            if scale == 1:
                pg.pdf(path=os.path.join(OUT, "update-%s.pdf" % VER), format="A4", print_background=True,
                       margin={"top": "10mm", "bottom": "10mm", "left": "10mm", "right": "10mm"})
            pg.close()
        b.close()
    print(json.dumps(report, ensure_ascii=False, indent=1))

if __name__ == "__main__":
    main()
