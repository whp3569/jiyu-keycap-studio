"""메인(허브) 첫 화면 캡처·측정 — 390·360·1440.

python3 tools/hero_shot.py before|after
"""
import asyncio, json, subprocess, sys, time, os
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TAG = sys.argv[1] if len(sys.argv) > 1 else 'after'
PORT = 8137

INIT = """
window.__lcp = null;
try {
  new PerformanceObserver((l) => {
    const e = l.getEntries();
    window.__lcp = e[e.length - 1];
  }).observe({type: 'largest-contentful-paint', buffered: true});
} catch (e) {}
"""

MEASURE = """
() => {
  const vh = window.innerHeight, vw = window.innerWidth;
  const out = {vw, vh, scrollW: document.documentElement.scrollWidth};
  out.blocks = [];
  const seen = new Set();
  document.querySelectorAll('body *').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 16) return;
    if (r.top >= vh || r.bottom <= 0) return;
    if (r.left >= vw || r.right <= 0) return;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') return;
    const key = el.className && typeof el.className === 'string' ? el.className.split(' ')[0] : el.tagName;
    if (!key || seen.has(key)) return;
    seen.add(key);
    const txt = (el.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
    const fs = parseFloat(cs.fontSize);
    out.blocks.push({tag: el.tagName, cls: (typeof el.className === 'string' ? el.className : ''), top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width), fs: fs, txt});
  });
  const lcp = window.__lcp;
  out.lcp = lcp ? {el: lcp.element ? (lcp.element.tagName + (lcp.element.className ? '.' + String(lcp.element.className).split(' ')[0] : '')) : '?', size: lcp.size, time: Math.round(lcp.startTime)} : null;
  const h1 = document.querySelector('h1');
  out.h1 = h1 ? {fs: getComputedStyle(h1).fontSize, text: h1.innerText.slice(0, 60), top: Math.round(h1.getBoundingClientRect().top)} : null;
  const v = document.querySelector('video');
  if (v) { const r = v.getBoundingClientRect(); out.video = {w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), paused: v.paused, muted: v.muted, src: v.currentSrc.split('/').pop()}; }
  const body = parseFloat(getComputedStyle(document.body).fontSize);
  const sizes = Array.from(document.querySelectorAll('main p, main li, main a, main button')).map(e => parseFloat(getComputedStyle(e).fontSize)).filter(n => n > 0);
  out.minFont = sizes.length ? Math.min(...sizes) : null;
  out.bodyFont = body;
  return out;
}
"""

async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    results = {}
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            for w, h in [(390, 844), (360, 780), (1440, 900)]:
                ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2)
                pg = await ctx.new_page()
                await pg.add_init_script(INIT)
                errs, bad = [], []
                pg.on('console', lambda m: errs.append(m.type + ':' + m.text) if m.type == 'error' else None)
                pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
                pg.on('response', lambda r: bad.append(str(r.status) + ' ' + r.url) if r.status >= 400 else None)
                await pg.goto(f'http://localhost:{PORT}/', wait_until='networkidle')
                await pg.wait_for_timeout(2500)
                path = f'{ROOT}/shots-main/{TAG}-{w}.png'
                os.makedirs(os.path.dirname(path), exist_ok=True)
                await pg.screenshot(path=path)
                m = await pg.evaluate(MEASURE)
                m['errors'] = errs[:8]
                m['bad'] = bad[:8]
                m['shot'] = path.replace('/workspace/', '')
                results[w] = m
                await ctx.close()
            await b.close()
    finally:
        srv.terminate()
    print(json.dumps(results, ensure_ascii=False, indent=1))

asyncio.run(main())
