#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""운영자 화면 레이아웃·동작 시험 — Firestore 응답을 가짜로 돌려 준다(실제 저장 없음).

· 390·1440 카드 목록, 탭, 상태 바꾸기, 면접 일정, 메모, 메일 문구, 삭제 확인
· 실제 데이터는 건드리지 않는다(모든 요청을 가로채 200 응답)
결과: reports/admin-demo.json + reports/admin-*.png
"""
import asyncio, json, os, subprocess, sys, time, urllib.request
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8793
OUT = os.path.join(ROOT, 'reports')
os.makedirs(OUT, exist_ok=True)


def s(v):
    return {'stringValue': str(v)}


def i(v):
    return {'integerValue': str(v)}


def b(v):
    return {'booleanValue': bool(v)}


def arr(items):
    return {'arrayValue': {'values': items}}


def nullv():
    return {'nullValue': None}


ROWS = [
    ('aaaaaaaaaaaaaaaaaaaaaaaa', '김테스트', '010-0000-1111', 'bug1@example.com', '목동·양천', '매장 영업 3년 점검용', True, 'new', None, '', []),
    ('bbbbbbbbbbbbbbbbbbbbbbbb', '박점검', '010-0000-2222', 'bug2@example.com', '서울 서부', '가짜 지원서 두 번째', False, 'interview', '2026-12-02T05:30:00.000Z', '화요일 오후 가능', [{'kind': 'interview', 'atMs': 1796000000000, 'to': 'bug2@example.com'}]),
    ('cccccccccccccccccccccccc', '이합격', '010-0000-3333', '', '인천', '이메일 없는 지원자 점검', False, 'pass', None, '', []),
]


def doc(row):
    tok, name, phone, email, area, intro, want, status, iv, memo, log = row
    return {'document': {'name': 'projects/paris-studio-points/databases/(default)/documents/applications/' + tok, 'fields': {
        'schema': i(1), 'form': s('careers'), 'token': s(tok), 'atMs': i(1796000000000),
        'day': s('2026-11-29'), 'name': s(name), 'phone': s(phone), 'email': s(email),
        'area': s(area), 'intro': s(intro), 'agree': b(True), 'wantAccount': b(want),
        'status': s(status), 'interviewAt': s(iv) if iv else nullv(), 'memo': s(memo),
        'mailLog': arr([{'mapValue': {'fields': {'kind': s(m['kind']), 'atMs': i(m['atMs']), 'to': s(m['to'])}}} for m in log]),
        'createdAt': s('2026-11-29T11:40:00.000Z')
    }}}


AUTH = {'email': 'whp3569@gmail.com', 'idToken': 'stub-token', 'refreshToken': 'stub-refresh', 'exp': 4102444800000}

OVER = """() => {
  const doc = document.documentElement, vw = doc.clientWidth;
  return { over: Math.max(doc.scrollWidth, document.body.scrollWidth) - vw };
}"""


def serve():
    p = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'],
                         cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        try:
            with urllib.request.urlopen('http://127.0.0.1:%d/careers/' % PORT, timeout=1) as r:
                if r.status == 200:
                    return p
        except Exception:
            time.sleep(0.25)
    raise SystemExit('server did not start')


async def main():
    srv = serve()
    res = {'fails': [], 'cases': {}}
    try:
        async with async_playwright() as pw:
            br = await pw.chromium.launch(args=['--no-sandbox'])
            for w, h, tag in [(390, 844, '390'), (1440, 900, '1440')]:
                ctx = await br.new_context(viewport={'width': w, 'height': h}, is_mobile=(w < 800), has_touch=(w < 800))
                await ctx.add_init_script("localStorage.setItem('paris-contract-auth-v1', %s)" % json.dumps(json.dumps(AUTH)))
                pg = await ctx.new_page()
                errs = []
                pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:160]))
                pg.on('console', lambda m: errs.append('console:' + m.text[:160]) if m.type == 'error' else None)

                async def route(route):
                    url = route.request.url
                    if 'documents:runQuery' in url:
                        await route.fulfill(status=200, content_type='application/json', body=json.dumps([doc(r) for r in ROWS]))
                    elif route.request.method in ('PATCH', 'DELETE'):
                        await route.fulfill(status=200, content_type='application/json', body='{}')
                    else:
                        await route.continue_()
                await pg.route('https://firestore.googleapis.com/**', route)

                await pg.goto('http://127.0.0.1:%d/careers/admin/' % PORT, wait_until='domcontentloaded')
                await pg.wait_for_selector('.item', timeout=15000)
                await pg.wait_for_timeout(400)
                o = await pg.evaluate(OVER)
                n = await pg.locator('.item').count()
                counts = await pg.text_content('#count')
                await pg.screenshot(path=os.path.join(OUT, f'admin-{tag}.png'), full_page=True)
                res['cases'][f'admin-{tag}'] = {'items': n, 'count': counts.strip(), 'errors': errs[:3], **o}
                if o['over'] > 1: res['fails'].append(f'admin-{tag} overflow {o["over"]}')

                # 상태 바꾸기
                sel = pg.locator('.item[data-token="aaaaaaaaaaaaaaaaaaaaaaaa"] select[data-act="status"]')
                await sel.select_option('review')
                await pg.wait_for_timeout(500)
                badge = await pg.text_content('.item[data-token="aaaaaaaaaaaaaaaaaaaaaaaa"] .badge')
                if '검토' not in (badge or ''): res['fails'].append(f'admin-{tag} status {badge}')

                # 면접 일정
                await pg.fill('.item[data-token="aaaaaaaaaaaaaaaaaaaaaaaa"] input[data-act="iv"]', '2026-12-05T14:30')
                await pg.click('.item[data-token="aaaaaaaaaaaaaaaaaaaaaaaa"] button[data-act="ivsave"]')
                await pg.wait_for_timeout(500)
                iv = await pg.text_content('.item[data-token="aaaaaaaaaaaaaaaaaaaaaaaa"] .kv div:nth-child(5) dd')
                res['cases'][f'admin-{tag}']['interview'] = (iv or '').strip()

                # 메모
                await pg.fill('.item[data-token="aaaaaaaaaaaaaaaaaaaaaaaa"] textarea[data-act="memo"]', '점검용 메모')
                await pg.click('.item[data-token="aaaaaaaaaaaaaaaaaaaaaaaa"] button[data-act="memosave"]')
                await pg.wait_for_timeout(400)

                # 메일 문구 + 기록
                box = pg.locator('.item[data-token="aaaaaaaaaaaaaaaaaaaaaaaa"] .mailbox')
                await box.locator('select[data-act="mailkind"]').select_option('pass')
                await box.locator('button[data-act="mailprev"]').click()
                await pg.wait_for_timeout(300)
                txtv = await box.locator('textarea[data-act="mailtext"]').input_value()
                res['cases'][f'admin-{tag}']['mailtext'] = txtv[:120]
                if not txtv or '김테스트' not in txtv: res['fails'].append(f'admin-{tag} mail text missing')
                await box.locator('button[data-act="maillog"]').click()
                await pg.wait_for_timeout(500)
                logtxt = await box.locator('.log').first.text_content()
                res['cases'][f'admin-{tag}']['maillog'] = (logtxt or '').strip()

                # 이메일 없는 지원자 — 메일 단추 잠김
                dis = await pg.locator('.item[data-token="cccccccccccccccccccccccc"] button[data-act="mailopen"]').is_disabled()
                if not dis: res['fails'].append(f'admin-{tag} no-email mail button enabled')

                # 삭제 확인 상자
                await pg.click('.item[data-token="bbbbbbbbbbbbbbbbbbbbbbbb"] button[data-act="delopen"]')
                await pg.wait_for_timeout(200)
                vis = await pg.locator('.item[data-token="bbbbbbbbbbbbbbbbbbbbbbbb"] [data-act="delbox"]').is_visible()
                if not vis: res['fails'].append(f'admin-{tag} delete box hidden')
                await pg.screenshot(path=os.path.join(OUT, f'admin-{tag}-after.png'), full_page=True)
                if errs: res['fails'].append(f'admin-{tag} console {errs[0]}')
                await ctx.close()
            await br.close()
    finally:
        srv.terminate()
    with open(os.path.join(OUT, 'admin-demo.json'), 'w', encoding='utf-8') as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    print(json.dumps(res, ensure_ascii=False, indent=1))

asyncio.run(main())
