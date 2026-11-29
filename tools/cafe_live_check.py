"""배포된 카페 홈을 실제 주소로 확인 (390/360)."""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'reports/cafe-tabs-2026-11-29')
BASE = 'https://whp3569.github.io/jiyu-keycap-studio/cafe/'

MEASURE = """
() => {
  const tabs = document.querySelector('.cf-tabs'); const r = tabs.getBoundingClientRect();
  const out = {count: tabs.children.length, overflow: tabs.scrollWidth - tabs.clientWidth,
    pos: getComputedStyle(tabs).position, top: Math.round(r.top), h: Math.round(r.height),
    items: Array.from(tabs.children).map(el => ({t: el.innerText.replace(/\\n/g,'|'), w: +el.getBoundingClientRect().width.toFixed(1), clip: el.scrollWidth - el.clientWidth}))};
  const cards = Array.from(document.querySelectorAll('.more-card'));
  out.cards = cards.slice(0,4).map(c => {
    const b = c.querySelector('b'), s = c.querySelector(':scope > span'), cr = c.getBoundingClientRect();
    return {t: b.innerText.trim(), bTop: Math.round(b.getBoundingClientRect().top), bH: +b.getBoundingClientRect().height.toFixed(1),
      w: getComputedStyle(b).fontWeight, cta: Math.round(s.getBoundingClientRect().top - cr.top)};
  });
  const f = document.querySelector('.cf-foot').getBoundingClientRect();
  out.foot = {top: Math.round(f.top), bottom: Math.round(f.bottom)};
  return out;
}
"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        res = {}
        for w, h in [(390, 844), (360, 780)]:
            ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=3,
                                      is_mobile=True, has_touch=True,
                                      user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
            pg = await ctx.new_page()
            await pg.goto(BASE, wait_until='networkidle')
            await pg.wait_for_timeout(2500)
            m = {'top': await pg.evaluate(MEASURE)}
            m['font'] = await pg.evaluate("""async () => { await document.fonts.ready;
              const ok = document.fonts.check('15px Jua', '파리 노래방 오늘 뭐 먹지');
              async function r(w){const c=document.createElement('canvas');c.width=400;c.height=60;const g=c.getContext('2d');
                g.fillStyle='#fff';g.fillRect(0,0,400,60);g.fillStyle='#000';g.font=w+' 30px Jua,sans-serif';g.textBaseline='top';
                g.fillText('파리 노래방',4,8);return Array.from(g.getImageData(0,0,400,60).data);}
              const a=await r(400), b=await r(800); let d=0; for(let i=0;i<a.length;i++) if(a[i]!==b[i]) d++;
              return {coverage: ok, pixelDiff: d, face: [...document.fonts].map(f=>f.family+':'+f.weight+':'+f.status)}; }""")
            await pg.screenshot(path=f'{OUT}/live-{w}-01-top.png')
            await pg.locator('.cf-tabs').screenshot(path=f'{OUT}/live-{w}-02-tabs.png')
            await pg.evaluate("() => { const s=document.querySelector('.cf-scroll'); const el=document.querySelector('#sec-more'); s.scrollTop = el.offsetTop - 40; }")
            await pg.wait_for_timeout(700)
            m['more'] = await pg.evaluate(MEASURE)
            await pg.locator('.more-grid').screenshot(path=f'{OUT}/live-{w}-05-cards.png')
            for _ in range(8):
                await pg.evaluate("() => { const s=document.querySelector('.cf-scroll'); s.scrollTop = 1e7; }")
                await pg.wait_for_timeout(280)
            m['end'] = await pg.evaluate(MEASURE)
            await pg.screenshot(path=f'{OUT}/live-{w}-03-end.png')
            await pg.locator('.cf-tabs a[href="../contract/my/"]').click()
            await pg.wait_for_timeout(2500)
            m['my'] = [pg.url, await pg.title()]
            res[w] = m
            await ctx.close()
        await b.close()
    json.dump(res, open(f'{OUT}/live-result.json', 'w'), ensure_ascii=False, indent=1)
    for w, m in res.items():
        t = m['top']
        print(f"== live {w}: tabs={t['count']} overflow={t['overflow']} pos={t['pos']} top={t['top']} h={t['h']}")
        print('   widths', [(i['t'].split('|')[-1], i['w'], i['clip']) for i in t['items']])
        print('   cards', [(c['t'], c['bTop'], c['bH'], c['w'], c['cta']) for c in m['more']['cards']])
        print('   font', m['font'])
        print('   end foot', m['end']['foot'], 'tabs top', m['end']['top'], 'my', m['my'])

asyncio.run(main())
