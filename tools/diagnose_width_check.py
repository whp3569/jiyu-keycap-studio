import asyncio, os, threading, functools, http.server, socketserver, json, socket
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = '/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'
LIBDIR = '/workspace/.cache/chromedeps/usr/lib/x86_64-linux-gnu:/workspace/.libs/root/usr/lib/x86_64-linux-gnu'
SAMPLE = """() => Promise.resolve({ok:true,total:88,measured:4,of:4,finalUrl:'https://example.com/',screenshot:null,
 axes:[{key:'mobile',score:92,state:'good',items:[]},{key:'contact',score:88,state:'good',items:[]},
       {key:'goods',score:95,state:'good',items:[]},{key:'speed',score:77,state:'mid',items:[]}]})"""

class S(socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True

async def main():
    s0 = socket.socket(); s0.bind(('127.0.0.1', 0)); port = s0.getsockname()[1]; s0.close()
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    h.log_message = lambda *a, **k: None
    srv = S(('127.0.0.1', port), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'], env=dict(os.environ, LD_LIBRARY_PATH=LIBDIR))
        for w in (360, 390, 430):
            pg = await b.new_page(viewport={'width': w, 'height': 800}, device_scale_factor=2, is_mobile=True, has_touch=True)
            await pg.goto('http://127.0.0.1:%d/diagnose/' % port, wait_until='domcontentloaded')
            await pg.evaluate('window.ParisDiagnose.run = ' + SAMPLE)
            await pg.fill('#url', 'example.com'); await pg.click('#go')
            await pg.wait_for_selector('.scorecard', timeout=8000)
            await pg.wait_for_timeout(200)
            out[w] = await pg.evaluate("""() => {
              const q=(s)=>document.querySelector(s);
              const rect=(e)=>e?e.getBoundingClientRect():null;
              const card=rect(q('.scorecard')), sb=rect(q('#shareBtn')), g=rect(q('.grade'));
              return {overflowX: document.documentElement.scrollWidth - innerWidth,
                      cardBottom: Math.round(card.bottom), shareBottom: Math.round(sb.bottom),
                      gradeTop: Math.round(g.top), scoreW: Math.round(rect(q('.bigscore')).width),
                      weakLines: q('.weak') ? Math.round(rect(q('.weak')).height) : 0,
                      visible: sb.bottom <= innerHeight};
            }""")
            await pg.screenshot(path=os.path.join(ROOT, 'reports/diagnose-share-2026-11-29/w%d-good-88.png' % w))
            await pg.close()
        await b.close()
    srv.shutdown()
    print(json.dumps(out, ensure_ascii=False, indent=1))

asyncio.run(main())
