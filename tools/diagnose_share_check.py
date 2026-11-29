#!/usr/bin/env python3
"""무료 진단 — 100점 카드·카톡 공유 확인 (390 폭).

python3 tools/diagnose_share_check.py
- 로컬 http 서버를 띄우고, 진단 결과는 샘플(가짜)로 그려 화면·문구·링크만 확인한다.
- 실제 점수는 배포 뒤 라이브에서 따로 확인한다(PSI 키가 리퍼러 제한).
"""
import asyncio, json, os, threading, functools, http.server, socketserver
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'reports', 'diagnose-share-2026-11-29')
PORT = 8140
# 이 환경의 chromium 은 시스템 라이브러리 대신 작업 폴더에 풀린 lib 를 쓴다.
CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
LIBDIR = '/workspace/.cache/chromedeps/usr/lib/x86_64-linux-gnu:/workspace/.libs/root/usr/lib/x86_64-linux-gnu'

SAMPLE = """
() => ({
  ok: true,
  total: 64, measured: 4, of: 4,
  finalUrl: 'https://example.com/', input: 'https://example.com/',
  axes: [
    {key:'mobile', score:62, state:'mid', items:[
      {label:'휴대폰 화면 폭 설정(viewport)', value:'있음', ok:true},
      {label:'44px보다 작은 누를 곳', value:'3곳', ok:false},
      {label:'너무 작은 글씨', value:'있음(Google 기준 12px 미만)', ok:false},
      {label:'글자·배경 대비', value:'충분', ok:true}]},
    {key:'contact', score:71, state:'mid', items:[
      {label:'전화 걸기(tel:) 링크', value:'있음', ok:true},
      {label:'문의 폼·메일', value:'메일만 있음', ok:true},
      {label:'첫 화면 안 상담·연락 버튼', value:'없음', ok:false}]},
    {key:'goods', score:66, state:'mid', items:[
      {label:'상품·굿즈 언급', value:'있음(3가지)', ok:true},
      {label:'가격 표시', value:'있음', ok:true},
      {label:'주문·장바구니', value:'없음', ok:false}]},
    {key:'speed', score:57, state:'mid', items:[
      {label:'휴대폰 성능 점수(Google)', value:'52점', ok:false},
      {label:'첫 화면이 뜨는 시간(LCP)', value:'3.4초', ok:false},
      {label:'보안 자물쇠(HTTPS)', value:'있음', ok:true}]}
  ],
  screenshot: null
})
"""

MEASURE = """
() => {
  const q = (s) => document.querySelector(s);
  const r = (el) => el ? el.getBoundingClientRect() : null;
  const out = {vh: innerHeight, vw: innerWidth, scrollH: document.documentElement.scrollHeight};
  const card = q('.scorecard');
  if (card) {
    const b = r(card);
    out.card = {top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height)};
  }
  const score = q('.bigscore b'); if (score) { const b = r(score); out.score = {text: score.textContent, top: Math.round(b.top), bottom: Math.round(b.bottom), fs: getComputedStyle(score).fontSize}; }
  const grade = q('.grade'); if (grade) { const b = r(grade); out.grade = {text: grade.textContent, top: Math.round(b.top), h: Math.round(b.height)}; }
  const sb = q('#shareBtn'); if (sb) { const b = r(sb); out.share = {text: sb.innerText.trim(), top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height), w: Math.round(b.width)}; }
  const ct = q('.ctafree'); if (ct) { const b = r(ct); out.free = {text: ct.innerText.trim(), top: Math.round(b.top), h: Math.round(b.height)}; }
  const weak = q('.weak'); if (weak) out.weak = weak.innerText.trim().split('\\n').filter(Boolean);
  out.og = {
    title: (q('meta[property="og:title"]')||{}).content,
    desc: (q('meta[property="og:description"]')||{}).content,
    image: (q('meta[property="og:image"]')||{}).content,
    w: (q('meta[property="og:image:width"]')||{}).content,
    h: (q('meta[property="og:image:height"]')||{}).content,
    url: (q('meta[property="og:url"]')||{}).content
  };
  return out;
}
"""


class Server(socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def free_port():
    import socket
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
    s.close()
    return port


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    handler.log_message = lambda *a, **k: None
    httpd = Server(('127.0.0.1', PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


async def run():
    global PORT
    os.makedirs(OUT, exist_ok=True)
    PORT = free_port()
    httpd = serve()
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'],
                                    env=dict(os.environ, LD_LIBRARY_PATH=LIBDIR))
        # 1) 공유 시트(네이티브) 경로 — navigator.share 를 가로채 인자만 확인
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, locale='ko-KR')
        await ctx.add_init_script("""
          Object.defineProperty(navigator, 'share', { value: function (payload) {
            window.__shared = payload; return Promise.resolve();
          }, configurable: true });
        """)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: print('PAGEERROR', e))
        await pg.goto('http://127.0.0.1:%d/diagnose/?ref=P3375' % PORT, wait_until='networkidle')
        await pg.evaluate('window.ParisDiagnose.run = () => Promise.resolve((' + SAMPLE.strip() + ')())')
        await pg.fill('#url', 'example.com')
        await pg.click('#go')
        await pg.wait_for_selector('.scorecard', timeout=5000)
        await pg.wait_for_timeout(400)
        res['result'] = await pg.evaluate(MEASURE)
        await pg.screenshot(path=os.path.join(OUT, '01-result-390.png'), full_page=False)
        await pg.screenshot(path=os.path.join(OUT, '02-result-full.png'), full_page=True)
        await pg.click('#shareBtn')
        await pg.wait_for_timeout(300)
        res['shared_payload'] = await pg.evaluate('window.__shared || null')
        res['share_note'] = await pg.evaluate("(document.querySelector('#shareNote')||{}).textContent")
        await pg.screenshot(path=os.path.join(OUT, '03-share-native-note.png'))

        # 2) 공유 시트가 없을 때 — 복사 경로
        ctx2 = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2,
                                   is_mobile=True, has_touch=True, locale='ko-KR',
                                   permissions=['clipboard-read', 'clipboard-write'])
        await ctx2.add_init_script("Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });")
        pg2 = await ctx2.new_page()
        await pg2.goto('http://127.0.0.1:%d/diagnose/?ref=P3375' % PORT, wait_until='networkidle')
        await pg2.evaluate('window.ParisDiagnose.run = () => Promise.resolve((' + SAMPLE.strip() + ')())')
        await pg2.fill('#url', 'example.com')
        await pg2.click('#go')
        await pg2.wait_for_selector('.scorecard', timeout=5000)
        await pg2.click('#shareBtn')
        await pg2.wait_for_timeout(400)
        res['copy_note'] = await pg2.evaluate("(document.querySelector('#shareNote')||{}).textContent")
        try:
            res['clipboard'] = await pg2.evaluate('navigator.clipboard.readText()')
        except Exception as e:
            res['clipboard'] = 'READ_FAIL ' + str(e)[:120]
        await pg2.screenshot(path=os.path.join(OUT, '04-share-copy-note.png'))

        # 3) 담당 코드 유무에 따른 문구
        res['msg_no_ref'] = await pg2.evaluate("window.ParisDiagnose.shareMessage({total:64, axes:[{key:'mobile',score:62},{key:'contact',score:71},{key:'goods',score:66},{key:'speed',score:57}]}, '')")
        res['msg_unknown_ref'] = await pg2.evaluate("window.ParisDiagnose.shareMessage({total:64, axes:[{key:'mobile',score:62},{key:'contact',score:71},{key:'goods',score:66},{key:'speed',score:57}]}, 'ZZZZ9')")

        # 4) 공유 링크로 들어온 화면
        await pg2.goto('http://127.0.0.1:%d/diagnose/?s=64&g=mid&w=speed.mobile&t=20261129&ref=P3375' % PORT, wait_until='networkidle')
        await pg2.wait_for_selector('.sharedcard', timeout=5000)
        await pg2.wait_for_timeout(300)
        res['shared_view'] = await pg2.evaluate("""() => {
          const c = document.querySelector('.sharedcard');
          const b = c.getBoundingClientRect();
          return {top: Math.round(b.top), bottom: Math.round(b.bottom), text: c.innerText.trim(),
                  lead: document.querySelector('#lead').textContent,
                  formVisible: !document.querySelector('#formCard').classList.contains('hide'),
                  scrollH: document.documentElement.scrollHeight};
        }""")
        await pg2.screenshot(path=os.path.join(OUT, '05-shared-landing-390.png'))

        # 5) 못 잰 축이 있을 때 (total 없음)
        await pg2.goto('http://127.0.0.1:%d/diagnose/' % PORT, wait_until='networkidle')
        await pg2.evaluate("""window.ParisDiagnose.run = () => Promise.resolve({
          ok:true, total:null, measured:0, of:4, finalUrl:'https://example.com/', screenshot:null,
          axes:[{key:'mobile',score:null,state:'unknown',items:[]},{key:'contact',score:null,state:'unknown',items:[]},
                {key:'goods',score:null,state:'unknown',items:[]},{key:'speed',score:null,state:'unknown',items:[]}]})""")
        await pg2.fill('#url', 'example.com')
        await pg2.click('#go')
        await pg2.wait_for_selector('.scorecard', timeout=5000)
        res['no_score'] = await pg2.evaluate("""() => ({
          text: document.querySelector('.scorecard').innerText.trim(),
          hasShare: !!document.querySelector('#shareBtn')})""")
        await pg2.screenshot(path=os.path.join(OUT, '06-no-score-390.png'))

        await b.close()
    httpd.shutdown()
    res['shots'] = sorted(os.listdir(OUT))
    print(json.dumps(res, ensure_ascii=False, indent=1))


asyncio.run(run())
