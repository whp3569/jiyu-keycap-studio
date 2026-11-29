#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""지원서 접수·확인 화면 시험 (로컬 서버 + Playwright)

- /careers/ 390·1440: 콘솔 에러 0, 가로 넘침 0, 제출 → 접수 화면 + 확인 주소
- 확인 주소(/careers/status/?t=...): 이름·연락처 가림, 상태·단계 표시
- 틀린 토큰: 아무것도 안 보임
결과: reports/test-apply.json
"""
import asyncio, json, os, socket, subprocess, sys, time
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8791
OUT = os.path.join(ROOT, 'reports')
os.makedirs(OUT, exist_ok=True)

OVER = """() => {
  const doc = document.documentElement;
  const vw = doc.clientWidth;
  const over = Math.max(doc.scrollWidth, document.body.scrollWidth) - vw;
  const tiny = [];
  document.querySelectorAll('a,button,input,select,textarea,label.consent').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    if (r.height < 44 && getComputedStyle(el).visibility !== 'hidden') tiny.push((el.id||el.className||el.tagName)+':'+Math.round(r.height));
  });
  return { over, tiny: tiny.slice(0,6) };
}"""


def serve():
    import urllib.request
    for _ in range(40):
        try:
            with urllib.request.urlopen('http://127.0.0.1:%d/careers/' % PORT, timeout=1) as r:
                if r.status == 200:
                    return None, PORT
        except Exception:
            time.sleep(0.25)
    p = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'],
                         cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        try:
            with urllib.request.urlopen('http://127.0.0.1:%d/careers/' % PORT, timeout=1) as r:
                if r.status == 200:
                    return p, PORT
        except Exception:
            time.sleep(0.25)
    raise SystemExit('server did not start')


async def main():
    srv, port = serve()
    base = 'http://127.0.0.1:%d' % port
    res = {'base': base, 'cases': {}, 'fails': []}
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--no-sandbox'])
            for w, h, tag in [(390, 844, '390'), (1440, 900, '1440')]:
                ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=(w < 800), has_touch=(w < 800))
                pg = await ctx.new_page()
                errs = []
                pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:160]))
                pg.on('console', lambda m: errs.append('console:' + m.text[:160]) if m.type == 'error' else None)
                await pg.goto(base + '/careers/', wait_until='domcontentloaded', timeout=25000)
                await pg.wait_for_timeout(400)
                await pg.wait_for_timeout(500)
                o = await pg.evaluate(OVER)
                await pg.screenshot(path=os.path.join(OUT, f'careers-{tag}.png'), full_page=True)
                res['cases'][f'careers-{tag}'] = {'errors': errs[:5], **o}
                if errs: res['fails'].append(f'careers-{tag} console {errs[0]}')
                if o['over'] > 1: res['fails'].append(f"careers-{tag} overflow {o['over']}")

                # 제출 (가짜 값) — 지원서는 단추를 눌러 시트로 연다
                await pg.click('#qApply')
                await pg.wait_for_selector('#form.sheet', timeout=5000)
                await pg.wait_for_timeout(400)
                await pg.fill('#fName', '버그사냥 점검')
                await pg.fill('#fPhone', '010-0000-0001')
                await pg.fill('#fEmail', 'whp3569+bugtest@gmail.com')
                await pg.fill('#fArea', '목동·양천 점검')
                await pg.fill('#fIntro', '자동 점검용 가짜 지원서입니다')
                await pg.check('#fAgree')
                await pg.check('#fContract')
                await pg.click('#fSubmit')
                try:
                    await pg.wait_for_selector('#receipt.on', timeout=20000)
                except Exception:
                    m = await pg.text_content('#fMsg')
                    res['fails'].append(f'careers-{tag} submit failed: {m}')
                    res['cases'][f'careers-{tag}']['submitMsg'] = m
                    await ctx.close(); continue
                link = await pg.get_attribute('#rLink', 'href')
                iname = await pg.text_content('#kName') if False else await pg.text_content('#rName')
                await pg.screenshot(path=os.path.join(OUT, f'receipt-{tag}.png'), full_page=True)
                o2 = await pg.evaluate(OVER)
                res['cases'][f'receipt-{tag}'] = {'errors': errs[3:], 'link': link, 'name': (iname or '').strip(), **o2}
                if o2['over'] > 1: res['fails'].append(f"receipt-{tag} overflow {o2['over']}")
                if link:
                    res.setdefault('links', []).append(link)
                await ctx.close()

            # 확인 화면 — 받은 주소 그대로
            if res.get('links'):
                url = res['links'][0].replace('http://127.0.0.1:%d' % port, base)
                for w, h, tag in [(390, 844, '390'), (1440, 900, '1440')]:
                    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=(w < 800), has_touch=(w < 800))
                    pg = await ctx.new_page()
                    errs = []
                    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:160]))
                    pg.on('console', lambda m: errs.append('console:' + m.text[:160]) if m.type == 'error' else None)
                    await pg.goto(url, wait_until='load', timeout=25000)
                    await pg.wait_for_timeout(1200)
                    o = await pg.evaluate(OVER)
                    txt = await pg.text_content('body')
                    await pg.screenshot(path=os.path.join(OUT, f'status-{tag}.png'), full_page=True)
                    res['cases'][f'status-{tag}'] = {
                        'errors': errs[:5], **o,
                        'showsView': await pg.is_visible('#view'),
                        'none': await pg.is_visible('#none'),
                        'name': (await pg.text_content('#kName') or '').strip(),
                        'phone': (await pg.text_content('#kPhone') or '').strip(),
                        'badge': (await pg.text_content('#badge') or '').strip(),
                        'hasMailLine': '문자 안내는 연결 전' in txt,
                        'leaksName': '버그사냥 점검' in txt,
                        'leaksPhone': '010-0000-0001' in txt,
                    }
                    if errs: res['fails'].append(f'status-{tag} console {errs[0]}')
                    if o['over'] > 1: res['fails'].append(f"status-{tag} overflow {o['over']}")
                    await ctx.close()

            # 틀린 토큰 → 아무것도 안 보임
            ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
            pg = await ctx.new_page()
            await pg.goto(base + '/careers/status/?t=aaaaaaaaaaaaaaaaaaaaaaaa', wait_until='load')
            await pg.wait_for_timeout(1500)
            res['cases']['status-bad-token'] = {
                'none': await pg.is_visible('#none'),
                'view': await pg.is_visible('#view'),
                'leaks': '버그사냥' in (await pg.text_content('body')),
            }
            await pg.screenshot(path=os.path.join(OUT, 'status-bad-token.png'), full_page=True)
            await ctx.close()

            # 확인 주소 없는 경우
            ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
            pg = await ctx.new_page()
            await pg.goto(base + '/careers/status/', wait_until='load')
            await pg.wait_for_timeout(800)
            res['cases']['status-no-token'] = {'none': await pg.is_visible('#none')}
            await ctx.close()
            await b.close()
    finally:
        if srv: srv.terminate()
    with open(os.path.join(OUT, 'test-apply.json'), 'w', encoding='utf-8') as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    print(json.dumps(res, ensure_ascii=False, indent=1)[:4000])

asyncio.run(main())
