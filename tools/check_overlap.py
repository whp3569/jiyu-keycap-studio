#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PARIS STUDIO — 겹침·가로 넘침 검사 (v7.3)

1) 하단/상단 고정 바가 본문을 가리는 곳: 360/390/414에서 전 페이지
2) 가로 넘침(scrollWidth > clientWidth + 1): 전 페이지 + 게임 설정 시트 같은 모달

사용: python3 tools/check_overlap.py  →  tools/overlap-result.json
"""
import asyncio, json, os, socket, subprocess, sys, time
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8127
WIDTHS = [360, 390, 414]
PAGES = [
    '/', '/keycap/', '/piano/', '/contest/', '/wallpaper/', '/kiosk/', '/qr/', '/jiyu/', '/install/',
    '/cafe/', '/app/', '/demo/', '/taste/', '/board/', '/shop/', '/feedback/', '/about/',
    '/about/greeting/', '/brand/', '/academy/', '/paris-data/', '/status/', '/changelog/',
    '/products/', '/careers/', '/partners/', '/badge/', '/badge/01081823375/', '/s/01081823375/',
    '/join/', '/card/', '/contact/', '/privacy/', '/terms/', '/credits/', '/en/', '/links/',
    '/admin/', '/multicam/', '/clover/', '/contract/', '/contract/print/', '/guide/sales/',
    '/why/', '/partners/requests/', '/partners/benefits/',
]

MEASURE = """() => {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const doc = document.documentElement;
  const out = { vw, vh, hOver: Math.max(doc.scrollWidth, document.body.scrollWidth) - vw, culprits: [], overlaps: [] };

  // 가로 넘침을 만드는 요소
  if (out.hOver > 1) {
    document.querySelectorAll('body *').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > vw + 1 && getComputedStyle(el).position !== 'fixed') {
        if (out.culprits.length < 6) out.culprits.push({
          tag: el.tagName, cls: String(el.className).slice(0, 40),
          right: Math.round(r.right), w: Math.round(r.width), txt: (el.textContent || '').trim().slice(0, 24)
        });
      }
    });
  }

  const fixed = [];
  document.querySelectorAll('body *').forEach(el => {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed') return;
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
    if (el.getAttribute('aria-hidden') === 'true' && !el.matches('.k6-sheet.on')) return;
    const r = el.getBoundingClientRect();
    if (r.width < 30 || r.height < 20) return;
    if (r.height > vh * 0.75) return;                // 전체 화면 오버레이는 제외
    fixed.push({ el, r });
  });
  if (!fixed.length) return out;

  const bars = fixed.map(f => ({ el: f.el, r: f.r, bottom: f.r.top > vh * 0.5 }));
  const contentSel = 'p,li,h1,h2,h3,h4,img,span,a,button,td,dt,dd,label,input,select,textarea,canvas';
  const hosts = Array.from(document.querySelectorAll(contentSel));
  bars.forEach(bar => {
    const inside = (bar.el.contains.bind(bar.el));
    const limit = 18;
    for (const el of hosts) {
      if (inside(el)) continue;
      if (el.closest('.ps-tabs, .k6-sheet, .k6-result')) continue;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.visibility === 'hidden' || cs.display === 'none') continue;
      const t = (el.textContent || '').trim();
      if (!t && el.tagName !== 'IMG' && el.tagName !== 'INPUT') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      if (r.bottom <= 0 || r.top >= vh) continue;
      const oy = Math.min(r.bottom, bar.r.bottom) - Math.max(r.top, bar.r.top);
      const ox = Math.min(r.right, bar.r.right) - Math.max(r.left, bar.r.left);
      if (oy > 6 && ox > 8) {
        out.overlaps.push({
          bar: String(bar.el.className).slice(0, 32),
          tag: el.tagName, cls: String(el.className).slice(0, 30),
          txt: t.slice(0, 28), oy: Math.round(oy), ox: Math.round(ox),
          top: Math.round(r.top), barTop: Math.round(bar.r.top)
        });
        if (out.overlaps.length >= limit) return;
      }
    }
  });
  return out;
}"""

TAP_CHECK = """() => {
  const out = [];
  const vh = window.innerHeight;
  const els = Array.from(document.querySelectorAll('a[href],button'));
  for (const el of els) {
    if (el.closest('.ps-tabs')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 12 || r.height < 12) continue;
    if (r.bottom < 0 || r.top > vh) continue;
    const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 20);
    if (x < 0 || x > document.documentElement.clientWidth || y < 0 || y > vh) continue;
    const hit = document.elementFromPoint(x, y);
    if (!hit) continue;
    if (hit === el || el.contains(hit)) continue;
    const bar = hit.closest('.ps-tabs, [style*="position: fixed"], .ps-tabs-clear');
    const fixed = (function (n) { while (n && n !== document.body) { if (getComputedStyle(n).position === 'fixed') return n; n = n.parentElement; } return null; })(hit);
    if (fixed) {
      out.push({ tag: el.tagName, txt: (el.textContent || '').trim().slice(0, 24),
                 coveredBy: fixed.className || fixed.id || 'fixed' });
    }
  }
  return out;
}"""

SHEET_CHECK = """() => {
  const card = document.querySelector('.k6-sheet-card');
  if (!card) return null;
  const r = { sw: card.scrollWidth, cw: card.clientWidth, rows: [] };
  card.querySelectorAll('.k6-row').forEach(row => {
    if (row.scrollWidth > row.clientWidth + 1) {
      r.rows.push({ txt: (row.textContent || '').trim().slice(0, 30), sw: row.scrollWidth, cw: row.clientWidth });
    }
  });
  return r;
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
    srv = serve()
    res = {'pages': {}, 'violations': [], 'modals': {}}
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--no-sandbox'])
            for path in PAGES:
                for w in WIDTHS:
                    ctx = await b.new_context(viewport={'width': w, 'height': 844 if w < 800 else 900},
                                              is_mobile=(w < 800), has_touch=(w < 800))
                    pg = await ctx.new_page()
                    errs = []
                    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
                    pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)
                    try:
                        await pg.goto(f'http://127.0.0.1:{PORT}{path}', wait_until='load', timeout=20000)
                        await pg.wait_for_timeout(650)
                        await pg.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                        await pg.wait_for_timeout(350)
                        m = await pg.evaluate(MEASURE)
                        m['tapBlocked'] = await pg.evaluate(TAP_CHECK)
                    except Exception as e:
                        m = {'vw': w, 'hOver': -1, 'culprits': [], 'overlaps': [], 'error': str(e)[:120]}
                    key = f'{path}|{w}'
                    res['pages'][key] = m
                    if m.get('hOver', 0) > 1:
                        res['violations'].append({'page': path, 'w': w, 'type': '가로 넘침', 'px': m['hOver'], 'culprits': m.get('culprits', [])})
                    if m.get('tapBlocked'):
                        res['violations'].append({'page': path, 'w': w, 'type': '탭 가로막힘', 'n': len(m['tapBlocked']), 'items': m['tapBlocked'][:3]})
                    if m.get('overlaps'):
                        res['violations'].append({'page': path, 'w': w, 'type': '고정 바 겹침', 'n': len(m['overlaps']), 'items': m['overlaps'][:3]})
                    await ctx.close()

            # 모달: 게임 설정 시트 (피아노)
            for path in ['/piano/', '/cafe/game.html']:
                for w in [360, 390]:
                    ctx = await b.new_context(viewport={'width': w, 'height': 800}, is_mobile=True, has_touch=True)
                    pg = await ctx.new_page()
                    await pg.goto(f'http://127.0.0.1:{PORT}{path}', wait_until='load')
                    await pg.wait_for_timeout(800)
                    try:
                        await pg.evaluate("document.querySelector('[data-act=\"settings\"]').click()")
                        await pg.wait_for_timeout(450)
                        s = await pg.evaluate(SHEET_CHECK)
                    except Exception as e:
                        s = {'error': str(e)[:120]}
                    res['modals'][f'{path}|{w}'] = s
                    if s and (s.get('sw', 0) > s.get('cw', 0) + 1 or s.get('rows')):
                        res['violations'].append({'page': path, 'w': w, 'type': '설정 시트 넘침', 'detail': s})
                    await ctx.close()
            await b.close()
    finally:
        srv.terminate()
    out = os.path.join(ROOT, 'tools', 'overlap-result.json')
    json.dump(res, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('pages', len(res['pages']), 'violations', len(res['violations']))
    for v in res['violations'][:20]:
        print(json.dumps(v, ensure_ascii=False))
    print('json', out)

asyncio.run(main())
