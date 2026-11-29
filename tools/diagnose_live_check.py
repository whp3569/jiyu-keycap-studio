#!/usr/bin/env python3
"""배포된 /diagnose/ 를 390 폭에서 실제로 눌러 확인한다.

python3 tools/diagnose_live_check.py
- 실제 진단은 파리 스튜디오 공개 주소(whp3569.github.io/jiyu-keycap-studio)로만 한다(고객 정보 없음).
- 공유: 공유 시트가 있는 기기(스텁)와 없는 기기(복사) 두 경우를 모두 확인한다.
"""
import asyncio, json, os
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'reports', 'diagnose-share-2026-11-29')
CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
LIBDIR = '/workspace/.cache/chromedeps/usr/lib/x86_64-linux-gnu:/workspace/.libs/root/usr/lib/x86_64-linux-gnu'
BASE = 'https://whp3569.github.io/jiyu-keycap-studio'
TARGET = 'whp3569.github.io/jiyu-keycap-studio'


async def main():
    os.makedirs(OUT, exist_ok=True)
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'],
                                    env=dict(os.environ, LD_LIBRARY_PATH=LIBDIR))

        # 1) 공유 시트가 있는 기기 — 진단부터 공유 인자까지
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale='ko-KR',
                                  permissions=['clipboard-read', 'clipboard-write'])
        await ctx.add_init_script("""
          Object.defineProperty(navigator, 'share', { value: function (payload) {
            window.__shared = payload; return Promise.resolve();
          }, configurable: true });
        """)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/diagnose/?ref=P3375', wait_until='domcontentloaded')
        out['og'] = await pg.evaluate("""() => {
          const g = (n) => (document.querySelector('meta[property="'+n+'"]')||{}).content || null;
          return {title: g('og:title'), desc: g('og:description'), image: g('og:image'), url: g('og:url'),
                  site: g('og:site_name'),
                  twitter: (document.querySelector('meta[name="twitter:card"]')||{}).content || null};
        }""")
        await pg.fill('#url', TARGET)
        await pg.click('#go')
        await pg.wait_for_selector('.scorecard', timeout=120000)
        await pg.wait_for_timeout(600)
        out['live_result'] = await pg.evaluate("""() => {
          const t = (s) => { const e = document.querySelector(s); return e ? e.innerText.trim() : null; };
          const card = document.querySelector('.scorecard').getBoundingClientRect();
          const sb = document.querySelector('#shareBtn').getBoundingClientRect();
          return {score: t('.bigscore b'), of: t('.bigscore .of'), grade: t('.grade'), line: t('.gradeline'),
                  measure: t('.scorenums .chip'), weak: t('.weak'), card: {top: Math.round(card.top), bottom: Math.round(card.bottom)},
                  shareBtn: {top: Math.round(sb.top), bottom: Math.round(sb.bottom), h: Math.round(sb.height)},
                  vh: innerHeight, scrollH: document.documentElement.scrollHeight};
        }""")
        await pg.screenshot(path=os.path.join(OUT, 'live-01-result-390.png'))
        await pg.click('#shareBtn')
        await pg.wait_for_timeout(400)
        out['live_share_payload'] = await pg.evaluate('window.__shared || null')
        out['live_share_note'] = await pg.evaluate("(document.querySelector('#shareNote')||{}).textContent")
        await pg.screenshot(path=os.path.join(OUT, 'live-02-share-note-390.png'))

        # 2) 공유 링크로 들어온 화면(방금 만든 링크)
        link = (out['live_share_payload'] or {}).get('url')
        out['share_url'] = link
        if link:
            pg2 = await ctx.new_page()
            await pg2.goto(link, wait_until='domcontentloaded')
            await pg2.wait_for_selector('.sharedcard', timeout=15000)
            await pg2.wait_for_timeout(300)
            out['shared_landing'] = await pg2.evaluate("""() => ({
              text: document.querySelector('.sharedcard').innerText.trim(),
              top: Math.round(document.querySelector('.sharedcard').getBoundingClientRect().top),
              form: !document.querySelector('#formCard').classList.contains('hide')})""")
            await pg2.screenshot(path=os.path.join(OUT, 'live-03-shared-link-390.png'))

        # 3) 공유 시트가 없는 브라우저 — 복사 경로(같은 진단 결과 재사용)
        ctx2 = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2,
                                   is_mobile=True, has_touch=True, locale='ko-KR',
                                   permissions=['clipboard-read', 'clipboard-write'])
        await ctx2.add_init_script("Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });")
        pg3 = await ctx2.new_page()
        await pg3.goto(BASE + '/diagnose/', wait_until='domcontentloaded')
        await pg3.fill('#url', TARGET)
        await pg3.click('#go')
        await pg3.wait_for_selector('.scorecard', timeout=120000)
        await pg3.click('#shareBtn')
        await pg3.wait_for_timeout(500)
        out['copy_note'] = await pg3.evaluate("(document.querySelector('#shareNote')||{}).textContent")
        try:
            out['clipboard'] = await pg3.evaluate('navigator.clipboard.readText()')
        except Exception as e:
            out['clipboard'] = 'READ_FAIL ' + str(e)[:100]
        await pg3.screenshot(path=os.path.join(OUT, 'live-04-copy-fallback-390.png'))

        # 4) OG 이미지 실물
        r = await ctx.request.get(BASE + '/assets/og/diagnose.jpg')
        out['og_image'] = {'status': r.status, 'type': r.headers.get('content-type'),
                           'bytes': len(await r.body())}

        out['pageerrors'] = errs
        await b.close()
    print(json.dumps(out, ensure_ascii=False, indent=1))


asyncio.run(main())
