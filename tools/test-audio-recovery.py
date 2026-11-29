#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""오디오 복구 회귀 테스트 — 통화 뒤 iOS 가 남기는 suspended/interrupted 상태 재현.

쓰는 법:  python3 tools/test-audio-recovery.py
필요:     playwright (chromium)

무엇을 보나
  · /keycap/ · /piano/ · /cafe/game.html · /studio.html 에서
    1) 첫 탭 → AudioContext 가 running 이고 소리 노드가 만들어짐
    2) state 를 'interrupted' 로 강제하고 resume 을 거부시킨 뒤 탭
       → resume 시도가 일어나고, 새 컨텍스트를 만들어 그 위에서 소리가 남
    3) suspend() 후 탭 → 다시 running 으로 돌아오고 소리 노드가 남
  · 콘솔 에러 0
"""
import functools, http.server, os, socketserver, sys, threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("PORT", "8781"))

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(("127.0.0.1", PORT),
                                      functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d" % PORT

INIT = """
(() => {
  const Orig = window.AudioContext || window.webkitAudioContext;
  window.__acs = []; window.__osc = 0; window.__resume = 0;
  const oc = Orig.prototype.createOscillator;
  Orig.prototype.createOscillator = function () { window.__osc++; return oc.call(this); };
  const ors = Orig.prototype.resume;
  Orig.prototype.resume = function () { window.__resume++; return ors.call(this); };
  function W() { const c = new Orig(); window.__acs.push(c); return c; }
  W.prototype = Orig.prototype;
  window.AudioContext = W; window.webkitAudioContext = W;
})();
"""

FAKE = """
(i) => {
  const c = window.__acs[i];
  if (!c) return 'no-ctx';
  window.__fake = 'interrupted';
  Object.defineProperty(c, 'state', { configurable: true, get() { return window.__fake; } });
  c.resume = function () { window.__resume++; return Promise.reject(new Error('interrupted')); };
  return 'ok';
}
"""

SNAP = """() => ({ n: window.__acs.length,
  states: window.__acs.map(c => { try { return c.state } catch (e) { return 'err' } }),
  osc: window.__osc, resumes: window.__resume })"""

from playwright.sync_api import sync_playwright

PAGES = [
    ("keycap", "/keycap/", lambda pg: pg.click(".kp", timeout=8000), (390, 844)),
    ("piano", "/piano/", None, (390, 844)),
    ("cafe_game", "/cafe/game.html", None, (390, 844)),
    ("studio", "/studio.html", lambda pg: pg.click(".swatch[data-color]", timeout=8000), (1280, 900)),
]

def enter_play(pg):
    """피아노·게임은 곡을 골라야 건반이 보인다."""
    row = pg.query_selector(".k6-srow:not(.lock)")
    if row:
        row.click(); pg.wait_for_timeout(2000)
    pg.wait_for_selector(".k6-key", state="visible", timeout=15000)

def close_sheet(pg):
    try:
        pg.evaluate("() => { const s=document.getElementById('sheet'); if(s && s.classList.contains('on')){ const c=document.getElementById('sheetClose'); if(c) c.click(); else s.classList.remove('on'); } }")
    except Exception:
        pass

ok = True
with sync_playwright() as p:
    b = p.chromium.launch()
    for name, path, first, vp in PAGES:
        ctx = b.new_context(viewport={"width": vp[0], "height": vp[1]}, has_touch=True, is_mobile=(vp[0] < 500))
        ctx.add_init_script(INIT)
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)[:120]))
        pg.on("console", lambda m: errs.append(m.text[:100])
              if m.type == "error" and "429" not in m.text and "audio device" not in m.text else None)
        pg.goto(BASE + path, wait_until="load")
        pg.wait_for_timeout(1500)
        tap = first or (lambda page: (enter_play(page), page.click(".k6-key >> nth=0", timeout=8000)))
        try:
            tap(pg); pg.wait_for_timeout(400)
        except Exception as e:
            print("FAIL", name, "첫 입력 실패:", str(e)[:90]); ok = False; ctx.close(); continue
        s1 = pg.evaluate(SNAP)
        pg.evaluate(FAKE, 0)
        close_sheet(pg); pg.wait_for_timeout(150)
        try:
            if pg.query_selector(".k6-key"):
                pg.click(".k6-key >> nth=1", timeout=8000)
            else:
                pg.click(".kp >> nth=1" if name == "keycap" else ".swatch[data-color] >> nth=1", timeout=8000)
            pg.wait_for_timeout(500)
        except Exception as e:
            print("FAIL", name, "interrupted 입력 실패:", str(e)[:90]); ok = False
        s2 = pg.evaluate(SNAP)
        pg.evaluate("() => { const c=window.__acs[window.__acs.length-1]; if(c.suspend) c.suspend(); }")
        pg.wait_for_timeout(300); close_sheet(pg); pg.wait_for_timeout(150)
        try:
            if pg.query_selector(".k6-key"):
                pg.click(".k6-key >> nth=2", timeout=8000)
            else:
                pg.click(".kp >> nth=2" if name == "keycap" else ".swatch[data-color] >> nth=2", timeout=8000)
            pg.wait_for_timeout(500)
        except Exception as e:
            print("FAIL", name, "suspend 입력 실패:", str(e)[:90]); ok = False
        s3 = pg.evaluate(SNAP)
        good = (s1["osc"] > 0
                and s2["n"] > s1["n"] and s2["osc"] > s1["osc"]
                and s3["osc"] > s2["osc"] and not errs)
        print(("PASS" if good else "FAIL"), name,
              "| 첫:", s1["states"], "osc", s1["osc"],
              "| interrupted:", s2["states"], "osc", s2["osc"], "resume", s2["resumes"],
              "| suspend:", s3["states"], "osc", s3["osc"],
              "| 콘솔에러", errs[:2])
        ok = ok and good
        ctx.close()
    b.close()
srv.shutdown()
print("\n결과:", "통과" if ok else "실패")
sys.exit(0 if ok else 1)
