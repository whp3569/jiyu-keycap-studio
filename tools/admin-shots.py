#!/usr/bin/env python3
"""관리자 화면 390px·카톡 인앱 UA 모의 캡처 — 목록은 시험용 가짜 값(개인정보 아님).

실행: LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tools/admin-shots.py
- `_before.html`: 지금 배포 전(1e313bc) 화면, `_after.html`: 지금 작업본
- 로그인 게이트만 건너뛰고(운영자 세션이 없으므로) 목록·카드 렌더는 실제 코드 그대로 쓴다.
- 캡처: downloads/admin-before-390.png, downloads/admin-after-390.png
"""
import http.server, socketserver, threading, pathlib, subprocess, sys, functools

ROOT = pathlib.Path(__file__).resolve().parent.parent
PORT = 8917
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.5")

MOCK_BOOT = """  (async function () {
    show('loading');
    await AP.init();
    var now = Date.now();
    DATA.rows = [
      {_id: 'aaaa1111bbbb2222cccc3333', name: '김민수', phone: '010-2345-6789', email: 'kms@example.com',
       area: '목동', intro: '과일 가게를 5년 했습니다.', status: 'new', atMs: now - 5400000, photo: '', interviewAt: null, memo: ''},
      {_id: 'dddd4444eeee5555ffff6666', name: '손문희', phone: '010-5595-1463', email: 'smhee14@nate.com',
       area: '양천', intro: '마케팅 기획 20년', status: 'pass', staffCode: 'SMHEE', empNo: 'SMHEE',
       _staffTitle: '이사', atMs: now - 86400000 * 2, photo: '', interviewAt: null, memo: '',
       mailLog: [{kind: 'staff', atMs: now - 86400000 * 2 + 600000, to: 'smhee14@nate.com'}]},
      {_id: 'gggg7777hhhh8888iiii9999', name: '박영업', phone: '010-9876-5432', email: 'py@example.com',
       area: '강서', intro: '영업 3년', status: 'fail', atMs: now - 86400000 * 4, photo: '', interviewAt: null, memo: ''}
    ];
    show('panel');
    $('who').textContent = 'whp3569@gmail.com';
    render();
    window.__ready = true;
  })();"""

BOOT_START = "  (async function () {\n    show('loading');"


def build(src_html: str, out: pathlib.Path):
    s = pathlib.Path(src_html).read_text(encoding='utf-8')
    i = s.index(BOOT_START)
    j = s.index("})();\n})();", i)
    s = s[:i] + MOCK_BOOT + "\n})();" + s[j + len("})();\n})();"):]
    out.write_text(s, encoding='utf-8')
    return out


def main():
    before_src = subprocess.run(['git', 'show', '1e313bc:careers/admin/index.html'],
                                cwd=ROOT, capture_output=True, text=True, check=True).stdout
    tmp = ROOT / 'tmp'
    tmp.mkdir(exist_ok=True)
    b0 = tmp / 'admin-before.html'
    b0.write_text(before_src, encoding='utf-8')
    before = build(str(b0), ROOT / 'careers/admin/_before.html')
    after = build(str(ROOT / 'careers/admin/index.html'), ROOT / 'careers/admin/_after.html')

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    outdir = pathlib.Path('/workspace/downloads')
    outdir.mkdir(exist_ok=True)
    from playwright.sync_api import sync_playwright
    report = {}
    try:
        with sync_playwright() as p:
            br = p.chromium.launch(args=['--no-sandbox'])
            for tag, page_file in (('before', before), ('after', after)):
                ctx = br.new_context(viewport={'width': 390, 'height': 844}, user_agent=UA, device_scale_factor=2)
                pg = ctx.new_page()
                errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto('http://127.0.0.1:%d/careers/admin/%s' % (PORT, page_file.name), timeout=45000)
                pg.wait_for_function('window.__ready === true', timeout=20000)
                pg.wait_for_timeout(1200)
                h = pg.evaluate("document.documentElement.scrollHeight")
                cards = pg.evaluate("document.querySelectorAll('article.item').length")
                first = pg.evaluate("document.querySelector('article.item').getBoundingClientRect().height")
                pg.screenshot(path=str(outdir / ('admin-%s-390.png' % tag)), full_page=True)
                report[tag] = {'scrollHeight': h, 'cards': cards, 'firstCardHeight': round(first), 'errors': errs}
                ctx.close()
            br.close()
    finally:
        httpd.shutdown()
        for f in (before, after, b0):
            try:
                f.unlink()
            except OSError:
                pass
    print(report)


if __name__ == '__main__':
    main()
