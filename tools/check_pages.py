#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""새 화면 정적 점검 — 콘솔 에러·가로 넘침·터치 높이 (로그인 없이 열리는 부분만)"""
import asyncio, json, os, subprocess, sys, time, urllib.request
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8792
OUT = os.path.join(ROOT, 'reports')
os.makedirs(OUT, exist_ok=True)
PAGES = ['/careers/', '/careers/admin/', '/careers/status/', '/contract/my/']

OVER = """() => {
  const doc = document.documentElement, vw = doc.clientWidth;
  const over = Math.max(doc.scrollWidth, document.body.scrollWidth) - vw;
  const tiny = [];
  document.querySelectorAll('a,button,input,select,textarea').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    const t = (el.innerText || el.getAttribute('aria-label') || el.id || el.className || el.tagName).trim().slice(0, 18);
    if (r.height < 43.5) tiny.push(t + ':' + Math.round(r.height));
  });
  return { over, tiny: tiny.slice(0, 8) };
}"""


def serve():
    p = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'],
                         cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        try:
            with urllib.request.urlopen('http://127.0.0.1:%d/careers/' % PORT, timeout=1) as r:
                if r.status == 200:
                    return p
        except Exception:
            time.sleep(0.25)
    raise SystemExit('server did not start')


async def main():
    srv = serve()
    res = {'cases': {}, 'fails': []}
    try:
        async with async_playwright() as pw:
            b = await pw.chromium.launch(args=['--no-sandbox'])
            for path in PAGES:
                for w, h, tag in [(390, 844, '390'), (1440, 900, '1440')]:
                    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=(w < 800), has_touch=(w < 800))
                    pg = await ctx.new_page()
                    errs = []
                    bad = []
                    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:180]))
                    pg.on('console', lambda m: errs.append('console:' + m.text[:180]) if m.type == 'error' else None)
                    pg.on('response', lambda r: bad.append((r.status, r.url[:120])) if r.status >= 400 else None)
                    await pg.goto('http://127.0.0.1:%d%s' % (PORT, path), wait_until='domcontentloaded', timeout=25000)
                    await pg.wait_for_timeout(900)
                    o = await pg.evaluate(OVER)
                    name = path.strip('/').replace('/', '-') or 'root'
                    await pg.screenshot(path=os.path.join(OUT, f'chk-{name}-{tag}.png'), full_page=True)
                    res['cases'][f'{path}|{tag}'] = {'errors': errs[:4], 'bad': bad[:4], **o}
                    if errs: res['fails'].append(f'{path}|{tag} {errs[0]}')
                    if o['over'] > 1: res['fails'].append(f"{path}|{tag} overflow {o['over']}")
                    await ctx.close()
            await b.close()
    finally:
        srv.terminate()
    with open(os.path.join(OUT, 'check-pages.json'), 'w', encoding='utf-8') as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    print(json.dumps(res, ensure_ascii=False, indent=1))

asyncio.run(main())
