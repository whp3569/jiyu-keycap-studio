#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PARIS STUDIO — 전체 폭 버튼 '글자 쏠림' 검사 (v7.4)

한쪽만 여백이 크게 남는 버튼(부모 폭 대비 90% 이상인데 좌우 내용 여백 차 40px 이상)을 찾는다.
예: /cafe/ '자세히 보기 →' — 폭 100%인데 글자가 왼쪽에 붙던 문제.

사용: python3 tools/check_align.py [--widths 360,390,1440]
결과: tools/align-result.json
"""
import argparse, asyncio, json, os, socket, subprocess, sys, time
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8131
WIDTHS = [360, 390, 1440]
PAGES = [
    '/', '/keycap/', '/piano/', '/contest/', '/wallpaper/', '/kiosk/', '/qr/', '/jiyu/', '/install/',
    '/cafe/', '/cafe/game.html', '/demo/', '/taste/', '/board/', '/shop/', '/feedback/', '/about/',
    '/about/greeting/', '/brand/', '/academy/', '/paris-data/', '/status/', '/changelog/',
    '/products/', '/careers/', '/partners/', '/badge/', '/badge/01081823375/', '/s/01081823375/',
    '/join/', '/card/', '/contact/', '/privacy/', '/terms/', '/credits/', '/en/', '/links/',
    '/admin/', '/multicam/', '/clover/', '/contract/', '/contract/print/', '/guide/sales/',
    '/why/', '/partners/requests/', '/partners/benefits/',
]

CHECK = r"""() => {
  const vw = document.documentElement.clientWidth;
  const out = [];
  const els = document.querySelectorAll('a,button,[role=button]');
  els.forEach(el => {
    const cs = getComputedStyle(el);
    if (!/(flex|inline-flex|block)$/.test(cs.display)) return;
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const r = el.getBoundingClientRect();
    if (r.width < 180 || r.height < 24 || r.height > 140) return;
    if (r.right > vw + 1 || r.left < -1) return;
    const pw = el.parentElement ? el.parentElement.getBoundingClientRect().width : vw;
    if (pw < 180 || r.width < pw * 0.9) return;
    let L = 1e9, R = -1e9;
    el.childNodes.forEach(n => {
      if (n.nodeType === 3) {
        if (!n.textContent.trim()) return;
        const rg = document.createRange(); rg.selectNodeContents(n);
        const cr = rg.getBoundingClientRect();
        if (cr.width > 0) { L = Math.min(L, cr.left); R = Math.max(R, cr.right); }
      } else if (n.nodeType === 1) {
        const s2 = getComputedStyle(n);
        if (s2.display === 'none' || s2.position === 'absolute') return;
        const cr = n.getBoundingClientRect();
        if (cr.width > 0) { L = Math.min(L, cr.left); R = Math.max(R, cr.right); }
      }
    });
    if (R < L) return;
    const padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0;
    const innerL = r.left + padL, innerR = r.right - padR;
    const gapL = L - innerL, gapR = innerR - R;
    if (Math.abs(gapL - gapR) >= 40) out.push({
      tag: el.tagName, cls: String(el.className).slice(0, 40),
      txt: (el.textContent || '').trim().slice(0, 26),
      gapL: Math.round(gapL), gapR: Math.round(gapR), w: Math.round(r.width),
      justify: cs.justifyContent, display: cs.display
    });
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
    a = ap.parse_args()
    widths = [int(x) for x in a.widths.split(',')] if a.widths else WIDTHS
    srv = serve()
    res = {'widths': widths, 'pages': {}, 'violations': []}
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--no-sandbox'])
            for path in PAGES:
                for w in widths:
                    ctx = await b.new_context(viewport={'width': w, 'height': 844 if w < 800 else 900},
                                              is_mobile=(w < 800), has_touch=(w < 800))
                    pg = await ctx.new_page()
                    try:
                        await pg.goto(f'http://127.0.0.1:{PORT}{path}', wait_until='load', timeout=20000)
                        await pg.wait_for_timeout(600)
                        await pg.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                        await pg.wait_for_timeout(300)
                        hits = await pg.evaluate(CHECK)
                    except Exception as e:
                        hits = [{'error': str(e)[:90]}]
                    key = f'{path}|{w}'
                    res['pages'][key] = hits
                    for h in hits:
                        if 'error' not in h:
                            res['violations'].append({'page': path, 'w': w, **h})
                    await ctx.close()
            await b.close()
    finally:
        srv.terminate()
    json.dump(res, open(os.path.join(ROOT, 'tools', 'align-result.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
    print('pages', len(res['pages']), 'violations', len(res['violations']))
    for v in res['violations'][:30]:
        print(v['page'], v['w'], v['cls'] or v['tag'], '|', v['txt'], '| L', v['gapL'], 'R', v['gapR'], v['justify'])

asyncio.run(main())
