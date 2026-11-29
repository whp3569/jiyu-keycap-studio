"""카페 홈 탭바·더 보기 카드 검증 (390/360).

python3 tools/cafe_verify.py <tag> [serve_root] [port]
결과: reports/cafe-tabs-2026-11-29/<tag>-<w>-*.png, <tag>-result.json
"""
import asyncio, json, subprocess, sys, time, os
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TAG = sys.argv[1] if len(sys.argv) > 1 else 'after'
SERVE = sys.argv[2] if len(sys.argv) > 2 else ROOT
PORT = int(sys.argv[3]) if len(sys.argv) > 3 else 8141
OUT = os.path.join(ROOT, 'reports/cafe-tabs-2026-11-29')

MEASURE = """
() => {
  const vw = innerWidth, vh = innerHeight, out = {vw, vh};
  const tabs = document.querySelector('.cf-tabs');
  const r = tabs.getBoundingClientRect();
  out.tabs = {top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height),
    pos: getComputedStyle(tabs).position, count: tabs.children.length,
    scrollW: tabs.scrollWidth, clientW: tabs.clientWidth, overflow: tabs.scrollWidth - tabs.clientWidth};
  out.items = Array.from(tabs.children).map(el => {
    const b = el.getBoundingClientRect(), em = el.querySelector('.em').getBoundingClientRect();
    const rr = document.createRange();
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) rr.selectNodeContents(n);
    const lr = rr.getBoundingClientRect ? rr.getBoundingClientRect() : {top: 0, bottom: 0};
    return {txt: el.innerText.replace(/\\n/g,'|'), w: +b.width.toFixed(1), left: Math.round(b.left), right: Math.round(b.right),
      h: Math.round(b.height), fs: getComputedStyle(el).fontSize, gap: getComputedStyle(el).gap,
      clip: el.scrollWidth - el.clientWidth, emTop: Math.round(em.top),
      labTop: lr.height ? Math.round(lr.top) : null, labBottom: lr.height ? Math.round(lr.bottom) : null,
      on: el.classList.contains('on')};
  });
  out.cards = Array.from(document.querySelectorAll('.more-card')).map(c => {
    const b = c.querySelector('b'), p = c.querySelector('p'), s = c.querySelector(':scope > span');
    const br = b.getBoundingClientRect(), pr = p.getBoundingClientRect(), sr = s.getBoundingClientRect(), cr = c.getBoundingClientRect();
    const bs = getComputedStyle(b);
    return {txt: b.innerText.trim(), cardTop: Math.round(cr.top), cardH: Math.round(cr.height),
      bTop: Math.round(br.top), bH: +br.height.toFixed(1), bLh: bs.lineHeight, bW: bs.fontWeight,
      bFont: bs.fontFamily.split(',')[0].replace(/"/g,''), bClip: b.scrollWidth - b.clientWidth,
      pTop: Math.round(pr.top), pLines: Math.round(pr.height / parseFloat(getComputedStyle(p).lineHeight)),
      sTop: Math.round(sr.top), sTopInCard: Math.round(sr.top - cr.top)};
  });
  const sc = document.querySelector('.cf-scroll');
  out.scroll = {top: Math.round(sc.scrollTop), max: sc.scrollHeight - sc.clientHeight, pad: getComputedStyle(sc).paddingBottom};
  const foot = document.querySelector('.cf-foot').getBoundingClientRect();
  out.foot = {top: Math.round(foot.top), bottom: Math.round(foot.bottom)};
  out.pagePad = getComputedStyle(document.querySelector('.cf-page')).paddingBottom;
  return out;
}
"""

FONTCHECK = """
async () => {
  await document.fonts.ready;
  const words = ['파리 노래방','파리 피아노','피아노 교습소','오늘 뭐 먹지','홈페이지 무료 진단','상담·체험 신청','파리 데이터','매장 체험 링크','마이','메뉴·판매','파리 보드','담당자'];
  const check = {}; for (const w of words) check[w] = document.fonts.check('15px Jua', w);
  async function raster(weight) {
    const c = document.createElement('canvas'); c.width = 400; c.height = 60;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0,0,400,60);
    g.fillStyle = '#000'; g.font = weight + ' 30px Jua, sans-serif'; g.textBaseline = 'top';
    g.fillText('파리 노래방 오늘 뭐 먹지', 4, 8);
    return Array.from(g.getImageData(0,0,400,60).data);
  }
  const a = await raster(400), b = await raster(800);
  let diff = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  return {faces: [...document.fonts].map(f => f.family + ' ' + f.weight + ' ' + f.status), check, pixelDiff400vs800: diff};
}
"""

async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=SERVE,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    os.makedirs(OUT, exist_ok=True)
    res = {}
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            for w, h in [(390, 844), (360, 780)]:
                ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=3,
                                          is_mobile=True, has_touch=True,
                                          user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
                pg = await ctx.new_page()
                errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                await pg.goto(f'http://localhost:{PORT}/cafe/', wait_until='networkidle')
                await pg.wait_for_timeout(2500)
                m = {}
                m['top'] = await pg.evaluate(MEASURE)
                m['font'] = await pg.evaluate(FONTCHECK)
                await pg.screenshot(path=f'{OUT}/{TAG}-{w}-01-top.png')
                await pg.locator('.cf-tabs').screenshot(path=f'{OUT}/{TAG}-{w}-02-tabs.png')
                for _ in range(8):
                    await pg.evaluate("() => { const s=document.querySelector('.cf-scroll'); s.scrollTop = 1e7; }")
                    await pg.wait_for_timeout(300)
                m['end'] = await pg.evaluate(MEASURE)
                await pg.screenshot(path=f'{OUT}/{TAG}-{w}-03-end.png')
                await pg.evaluate("() => { const s=document.querySelector('.cf-scroll'); const el=document.querySelector('#sec-more'); s.scrollTop = el.offsetTop - 40; }")
                await pg.wait_for_timeout(700)
                m['more'] = await pg.evaluate(MEASURE)
                await pg.screenshot(path=f'{OUT}/{TAG}-{w}-04-more.png')
                await pg.locator('.more-grid').screenshot(path=f'{OUT}/{TAG}-{w}-05-cards.png')
                await pg.locator('.more-card').first.screenshot(path=f'{OUT}/{TAG}-{w}-05a-card1.png')
                await pg.locator('.more-card').nth(2).screenshot(path=f'{OUT}/{TAG}-{w}-05b-card3.png')
                await pg.locator('.more-card').nth(1).hover()
                await pg.wait_for_timeout(300)
                m['hover'] = await pg.evaluate(MEASURE)
                await pg.locator('.more-grid').screenshot(path=f'{OUT}/{TAG}-{w}-06-cards-hover.png')
                my = pg.locator('.cf-tabs a[href="../contract/my/"]')
                if await my.count():
                    await my.click()
                    await pg.wait_for_timeout(2200)
                    m['myUrl'] = pg.url
                    m['myTitle'] = await pg.title()
                    await pg.screenshot(path=f'{OUT}/{TAG}-{w}-07-my.png')
                m['errors'] = errs[:6]
                res[w] = m
                await ctx.close()
            await b.close()
    finally:
        srv.terminate()
    json.dump(res, open(f'{OUT}/{TAG}-result.json', 'w'), ensure_ascii=False, indent=1)
    for w, m in res.items():
        t = m['top']
        print(f"== {w} tabs={t['tabs']['count']} overflow={t['tabs']['overflow']} pos={t['tabs']['pos']} top={t['tabs']['top']} h={t['tabs']['h']}")
        for i in t['items']:
            print(f"   {i['txt']:<12} w={i['w']:<6} clip={i['clip']} em={i['emTop']} lab={i['labTop']}-{i['labBottom']} gap={i['gap']}")
        print('   end foot', m['end']['foot'], 'tabs', m['end']['tabs']['top'], 'scroll', m['end']['scroll'])
        for c in m['more']['cards'][:4]:
            print(f"   {c['txt']:<16} bTop={c['bTop']} bH={c['bH']} lh={c['bLh']} w={c['bW']} clip={c['bClip']} pTop={c['pTop']} sIn={c['sTopInCard']} cardH={c['cardH']}")
        print('   hover', [(c['bTop'], c['bH'], c['bW'], c['sTopInCard']) for c in m['hover']['cards'][:4]])
        f = m['font']
        print('   font', f['faces'], 'allok', all(f['check'].values()), 'bad', [k for k,v in f['check'].items() if not v], 'pixeldiff', f['pixelDiff400vs800'])
        print('   my', m.get('myUrl'), m.get('myTitle'), 'errors', m['errors'])

asyncio.run(main())
