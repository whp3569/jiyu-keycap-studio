#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""이미지 비율 감사 — width/height 속성이 있는 <img>가 컨테이너 폭에서 늘어나지 않는지 검사
   렌더 비율과 원본 비율이 2% 이상 다르면 '틀어짐'으로 보고한다.
   사용: python3 tools/check_images.py [BASE] [WIDTHS]"""
import asyncio, json, subprocess, sys, time, socket
from playwright.async_api import async_playwright

ROOT = '/workspace/work/keycap/v61'
PORT = 8129
BASE = sys.argv[1] if len(sys.argv) > 1 else f'http://127.0.0.1:{PORT}'
WIDTHS = [int(x) for x in (sys.argv[2].split(',') if len(sys.argv) > 2 else ['390'])]
PAGES = ['/', '/cafe/', '/app/', '/cafe/game.html', '/demo/', '/taste/', '/board/', '/shop/', '/feedback/',
         '/about/greeting/', '/about/', '/brand/', '/academy/', '/paris-data/', '/status/', '/changelog/',
         '/products/', '/careers/', '/partners/', '/badge/', '/badge/01081823375/', '/s/01081823375/',
         '/join/', '/card/', '/contact/', '/privacy/', '/terms/', '/credits/', '/en/', '/en/about/',
         '/en/brand/', '/en/data/', '/links/', '/contract/', '/contract/print/', '/guide/sales/', '/multicam/', '/clover/']


def serve():
    p = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        try:
            with socket.create_connection(('127.0.0.1', PORT), 0.2):
                return p
        except OSError:
            time.sleep(0.1)
    raise SystemExit('no server')


async def main():
    bad, total = [], 0
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w in WIDTHS:
            for path in PAGES:
                ctx = await b.new_context(viewport={'width': w, 'height': 900}, is_mobile=w < 500)
                pg = await ctx.new_page()
                try:
                    await pg.goto(BASE + path, wait_until='load', timeout=25000)
                    await pg.wait_for_timeout(700)
                    rows = await pg.evaluate("""() => [...document.images].map(i => {
                        const r = i.getBoundingClientRect();
                        const cs = getComputedStyle(i);
                        return {src: i.currentSrc || i.src, nw: i.naturalWidth, nh: i.naturalHeight,
                                w: Math.round(r.width), h: Math.round(r.height),
                                fit: cs.objectFit, attr: i.getAttribute('width') + 'x' + i.getAttribute('height')};
                    })""")
                except Exception as e:
                    bad.append({'page': path, 'w': w, 'src': 'PAGE', 'why': str(e)[:80]})
                    await ctx.close()
                    continue
                for r in rows:
                    if not r['nw'] or not r['nh'] or not r['w'] or not r['h']:
                        continue
                    total += 1
                    nat = r['nw'] / r['nh']
                    got = r['w'] / r['h']
                    if r.get('fit') in ('cover', 'contain', 'none', 'scale-down'):
                        continue  # 의도된 크롭·맞춤(object-fit)은 비율 틀어짐이 아니다
                    if abs(got - nat) / nat > 0.02:
                        bad.append({'page': path, 'w': w, 'src': r['src'].split('/')[-1], 'attr': r['attr'],
                                    'natural': f"{r['nw']}x{r['nh']}", 'rendered': f"{r['w']}x{r['h']}",
                                    'ratio_err_pct': round((got - nat) / nat * 100, 1)})
                await ctx.close()
        await b.close()
    print(json.dumps({'images': total, 'distorted': len(bad), 'detail': bad[:40]}, ensure_ascii=False, indent=1))


srv = None
if BASE.startswith('http://127.0.0.1'):
    srv = serve()
try:
    asyncio.run(main())
finally:
    if srv:
        srv.terminate()
