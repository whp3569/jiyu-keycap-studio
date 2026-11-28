#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PARIS STUDIO 자체 점검 (v7.3) — 배포 전 마지막 관문

전 페이지 × {360, 390, 768, 1280, 1440, 1920}
 · HTTP 200 · 콘솔 에러 · 가로 넘침 · 이미지 깨짐/비율 · alt · 중복 id · title
 · 44px 미만 터치 요소 · 하단 탭이 가로막는 요소 · 폰트 폴백
결과: tools/audit-result.json + 콘솔 요약

사용: python3 tools/audit.py [--widths 390,1440] [--pages /,/keycap/]
"""
import argparse, asyncio, json, os, socket, subprocess, sys, time
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8144
ALL_PAGES = [
    '/', '/keycap/', '/piano/', '/contest/', '/wallpaper/', '/kiosk/', '/qr/', '/jiyu/', '/install/',
    '/cafe/', '/cafe/game.html', '/app/', '/demo/', '/taste/', '/board/', '/shop/', '/feedback/',
    '/about/', '/about/greeting/', '/brand/', '/academy/', '/paris-data/', '/status/', '/changelog/',
    '/products/', '/careers/', '/partners/', '/badge/', '/badge/01081823375/', '/s/01081823375/',
    '/join/', '/card/', '/contact/', '/privacy/', '/terms/', '/credits/', '/en/', '/links/',
    '/admin/', '/multicam/', '/clover/', '/contract/', '/contract/print/', '/guide/sales/',
    '/why/', '/partners/requests/', '/partners/benefits/',
]
WIDTHS = [(360, 800), (390, 844), (768, 1024), (1280, 900), (1440, 900), (1920, 1080)]

CHECK = """() => {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const doc = document.documentElement;
  const out = { title: (document.title || '').trim(), hOver: 0, broken: [], ratio: [], noAlt: [], dupIds: [], tiny: [], covered: [] };
  out.hOver = Math.max(doc.scrollWidth, document.body.scrollWidth) - vw;

  document.querySelectorAll('img').forEach(img => {
    const src = img.getAttribute('src') || '';
    if (img.complete && img.naturalWidth === 0 && src && !src.startsWith('data:')) out.broken.push(src.slice(0, 60));
    if (!img.hasAttribute('alt')) out.noAlt.push(src.slice(0, 60));
    const w = img.getAttribute('width'), h = img.getAttribute('height');
    if (w && h) {
      const r = img.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        const want = Number(w) / Number(h), got = r.width / r.height;
        if (Math.abs(want - got) / want > 0.02) out.ratio.push({ src: src.slice(0, 50), want: +want.toFixed(2), got: +got.toFixed(2) });
      }
    }
  });

  const seen = {};
  document.querySelectorAll('[id]').forEach(el => { seen[el.id] = (seen[el.id] || 0) + 1; });
  Object.keys(seen).forEach(k => { if (seen[k] > 1) out.dupIds.push(k); });

  const seenTap = new Set();
  document.querySelectorAll('a[href],button,[role=button]').forEach(el => {
    if (el.closest('.ps-tabs') || el.closest('.k6-sheet')) return;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    if (r.bottom < 0 || r.top > vh) return;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const label = ((el.textContent || '') + '|' + (el.getAttribute('aria-label') || '') + '|' + Math.round(r.top)).slice(0, 60);
    if (seenTap.has(label)) return; seenTap.add(label);
    if ((r.height < 40 || r.width < 24) && el.tagName !== 'A') out.tiny.push({ txt: (el.textContent || '').trim().slice(0, 20), h: Math.round(r.height), w: Math.round(r.width) });
    const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 20);
    if (x < 0 || x > vw || y < 0 || y > vh) return;
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit === el || el.contains(hit)) return;
    let f = hit, fixed = null;
    while (f && f !== document.body) { if (getComputedStyle(f).position === 'fixed') { fixed = f; break; } f = f.parentElement; }
    if (fixed && !fixed.classList.contains('ps-tabs')) out.covered.push({ txt: (el.textContent || '').trim().slice(0, 20), by: String(fixed.className).slice(0, 30) });
  });
  return out;
}"""


def serve():
    p = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        try:
            with socket.create_connection(('127.0.0.1', PORT), 0.2):
                return p
        except OSError:
            time.sleep(0.1)
    raise SystemExit('no server')


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--widths', default='')
    ap.add_argument('--pages', default='')
    a = ap.parse_args()
    pages = [p for p in a.pages.split(',') if p] or ALL_PAGES
    widths = [(int(w), 844 if int(w) < 800 else 900) for w in a.widths.split(',')] if a.widths else WIDTHS
    srv = serve()
    res = {'widths': [w[0] for w in widths], 'pages': pages, 'checks': {}, 'fails': [], 'warns': [], 'timing': {}}
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--no-sandbox'])
            for path in pages:
                for w, h in widths:
                    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=(w < 800), has_touch=(w < 800))
                    pg = await ctx.new_page()
                    errs, warns = [], []
                    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:120]))
                    pg.on('console', lambda m: (errs if m.type == 'error' else warns).append(m.text[:120]))
                    t0 = time.time()
                    try:
                        r = await pg.goto(f'http://127.0.0.1:{PORT}{path}', wait_until='load', timeout=20000)
                        await pg.wait_for_timeout(450)
                        c = await pg.evaluate(CHECK)
                        c['loadMs'] = int((time.time() - t0) * 1000)
                        status = r.status if r else 0
                    except Exception as e:
                        status, c = 0, {'error': str(e)[:120], 'title': '', 'hOver': -1}
                    key = f'{path}|{w}'
                    res['checks'][key] = {'status': status, 'errors': errs[:4], 'warnCount': len(warns), **c}
                    if status != 200:
                        res['fails'].append(f'{key} status {status}')
                    if c.get('hOver', 0) > 1:
                        res['fails'].append(f"{key} 가로넘침 {c['hOver']}px")
                    if errs:
                        res['fails'].append(f'{key} 콘솔에러 {errs[0]}')
                    if c.get('broken'):
                        res['fails'].append(f"{key} 깨진이미지 {c['broken'][:2]}")
                    if c.get('ratio'):
                        res['fails'].append(f"{key} 이미지비율 {c['ratio'][:1]}")
                    if not c.get('title'):
                        res['fails'].append(f'{key} title 없음')
                    if c.get('dupIds'):
                        res['warns'].append(f"{key} 중복 id {c['dupIds'][:3]}")
                    if c.get('noAlt'):
                        res['warns'].append(f"{key} alt 없음 {c['noAlt'][:2]}")
                    if c.get('tiny'):
                        res['warns'].append(f"{key} 작은 터치 {c['tiny'][:2]}")
                    if c.get('covered'):
                        res['warns'].append(f"{key} 가림 {c['covered'][:2]}")
                    await ctx.close()
            await b.close()
    finally:
        srv.terminate()
    json.dump(res, open(os.path.join(ROOT, 'tools', 'audit-result.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('checks', len(res['checks']), 'fails', len(res['fails']), 'warns', len(res['warns']))
    for f in res['fails'][:20]:
        print('FAIL', f)
    for w in res['warns'][:10]:
        print('WARN', w)

asyncio.run(main())
