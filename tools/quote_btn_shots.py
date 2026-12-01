#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""견적서 공유 버튼 문구·폭 확인 — 아이폰 390px / 안드로이드 390px 각각.
사용: python3 tools/quote_btn_shots.py <url> <out_prefix>
"""
import json
import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8912/quote/?staff=SMHEE"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/quote_btn"
SERVE = "--serve" in sys.argv

if SERVE:
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    handler = partial(SimpleHTTPRequestHandler, directory=ROOT)
    srv = ThreadingHTTPServer(("127.0.0.1", 8912), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = "http://127.0.0.1:8912/quote/?staff=SMHEE"

UA_IPHONE = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 "
             "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")
UA_ANDROID = ("Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/131.0.0.0 Mobile Safari/537.36")

READ = """() => {
  const bar = document.querySelector('.ps-share-bar');
  const out = { barWidth: bar ? Math.round(bar.getBoundingClientRect().width) : null, buttons: [] };
  document.querySelectorAll('.ps-share-bar .ps-kbtn').forEach(b => {
    const r = b.getBoundingClientRect();
    const cs = getComputedStyle(b);
    const txt = b.textContent.trim();
    out.buttons.push({
      text: txt,
      hidden: b.hidden || r.width === 0,
      w: Math.round(r.width), h: Math.round(r.height),
      top: Math.round(r.top), left: Math.round(r.left),
      fontSize: cs.fontSize,
      scrollW: b.scrollWidth, clientW: b.clientWidth,
      overflow: b.scrollWidth > b.clientWidth + 1,
      wrapped: b.getClientRects().length > 1,
      sameRow: null
    });
  });
  const vis = out.buttons.filter(b => !b.hidden);
  if (vis.length) {
    const tops = new Set(vis.map(b => b.top));
    out.sameRow = tops.size === 1;
    out.gapToEdge = Math.round(window.innerWidth - (vis[vis.length - 1].left + vis[vis.length - 1].w));
  }
  out.innerWidth = window.innerWidth;
  out.dev = (window.ParisShareCard && window.ParisShareCard.device) ? window.ParisShareCard.device() : null;
  return out;
}"""

result = {}
with sync_playwright() as p:
    browser = p.chromium.launch(args=["--no-sandbox"])
    for name, ua, mobile in (("iphone", UA_IPHONE, True), ("android", UA_ANDROID, True)):
        W = int(os.environ.get("QW", "390"))
        ctx = browser.new_context(
            viewport={"width": W, "height": 844}, device_scale_factor=3,
            is_mobile=True, has_touch=True, user_agent=ua, locale="ko-KR",
        )
        page = ctx.new_page()
        page.goto(URL, wait_until="networkidle")
        page.wait_for_timeout(1200)
        if os.environ.get("QHIDE"):
            page.evaluate("""() => { document.querySelectorAll('.ps-share-bar .ps-kbtn').forEach(b => { if (b.textContent.trim() === '이전 화면') b.hidden = true; }); }""")
            page.wait_for_timeout(150)
        data = page.evaluate(READ)
        bar = page.query_selector(".ps-share-bar")
        if bar:
            bar.scroll_into_view_if_needed()
            page.wait_for_timeout(200)
            shot = f"{OUT}-{name}-bar.png"
            page.screenshot(path=shot)               # 전체 화면
            elshot = f"{OUT}-{name}-baronly.png"
            bar.screenshot(path=elshot)              # 버튼 줄만
            data["shot"] = shot
            data["shotBar"] = elshot
        result[name] = data
        ctx.close()
    browser.close()
if SERVE:
    srv.shutdown()

print(json.dumps(result, ensure_ascii=False, indent=1))
