#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PARIS STUDIO — 링크 목적지 검사 (v7.4)

1) 모든 HTML의 href를 모아 로컬 서버에서 상태 코드 확인(404·자기 자신·#·javascript:)
2) 로고/이름 링크(PARIS STUDIO · 파리 스튜디오 · 파리 홈 · 홈)의 목적지를 모아 표로
3) 규칙 위반:
   - 로고(PARIS STUDIO) 링크가 사이트 루트가 아님
   - '파리 피아노' 링크가 /piano/ 가 아님
   - '말랑 키캡' → /keycap/, '공모전' → /contest/, '문의' → /contact/
   - href="#" · javascript:
   - /app/ 로 가는 링크
결과: tools/link-result.json
사용: python3 tools/link_audit.py
"""
import html, json, os, re, socket, subprocess, sys, time, urllib.parse, urllib.request
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8133
BASE = f'http://127.0.0.1:{PORT}'
SITE = 'https://whp3569.github.io/jiyu-keycap-studio/'
LINK_TEXTS = ('PARIS STUDIO', '파리 스튜디오', '파리 홈', '홈', '파리 피아노', '말랑 키캡', '공모전', '문의', '전체 메뉴', '주소 모음')


class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self._stack = []
        self._cur = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'a':
            self._cur = {'href': a.get('href', ''), 'aria': a.get('aria-label', ''), 'text': '', 'imgs': []}
            self._stack.append(tag)
        elif tag == 'img' and self._cur is not None:
            self._cur['imgs'].append(a.get('alt', '') or '')

    def handle_endtag(self, tag):
        if tag == 'a' and self._cur is not None:
            self.links.append(self._cur)
            self._cur = None
        if self._stack and self._stack[-1] == tag:
            self._stack.pop()

    def handle_data(self, data):
        if self._cur is not None:
            self._cur['text'] += data


def pages():
    out = []
    for dp, dn, fn in os.walk(ROOT):
        if '/.git' in dp or dp.startswith(os.path.join(ROOT, 'tools')) or '/assets' in dp:
            continue
        for f in fn:
            if f.endswith('.html'):
                rel = os.path.relpath(os.path.join(dp, f), ROOT).replace(os.sep, '/')
                out.append(rel)
    return sorted(out)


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


def status(u):
    try:
        req = urllib.request.Request(u, method='GET', headers={'User-Agent': 'link-check'})
        with urllib.request.urlopen(req, timeout=8) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        return 0


def main():
    srv = serve()
    rows, issues, names = [], [], []
    cache = {}
    try:
        for rel in pages():
            path = '/' + rel
            if path.startswith('/404.html'):
                path = '/404.html'
            url = BASE + urllib.parse.quote(path)
            src = open(os.path.join(ROOT, rel), encoding='utf-8', errors='ignore').read()
            if not src.lstrip().lower().startswith('<!doctype html') and '<html' not in src.lower():
                continue
            P = LinkParser(); P.feed(src)
            for L in P.links:
                href = (L['href'] or '').strip()
                text = re.sub(r'\s+', ' ', L['text']).strip()
                label = text or L['aria'] or ' '.join(L['imgs']).strip()
                full = urllib.parse.urljoin(SITE + rel.replace('index.html', ''), href) if href else ''
                local = ''
                if full.startswith(SITE):
                    local = '/' + full[len(SITE):]
                st = ''
                if local:
                    if local not in cache:
                        cache[local] = status(BASE + local)
                    st = cache[local]
                row = {'page': path, 'text': label[:40], 'href': href, 'dest': local or full, 'status': st}
                rows.append(row)
                if href in ('#', 'javascript:;', 'javascript:void(0)'):
                    issues.append({'type': '빈 링크', **row})
                if href and not href.startswith('#') and local and '#' not in href \
                        and local.split('#')[0].rstrip('/') == path.rstrip('/').replace('/index.html', ''):
                    issues.append({'type': '자기 자신', **row})
                if st and st >= 400:
                    issues.append({'type': '오류', **row})
                if '/app/' in (local or '') or href.endswith('/app/') or href == 'app/':
                    issues.append({'type': 'app 링크', **row})
                if any(k in label for k in LINK_TEXTS):
                    names.append(row)
    finally:
        srv.terminate()

    # 규칙 검사
    def norm(local):
        return local.rstrip('/') or '/'

    for r in names:
        lab, dest = r['text'], r['dest']
        d = norm(dest) if dest.startswith('/') else dest
        if lab.startswith('PARIS STUDIO') or lab == '파리 스튜디오':
            if not (dest.endswith('/') and norm(dest) == '/'):
                issues.append({'type': '로고가 홈 아님', **r})
        if lab.startswith('파리 피아노') and d != '/piano':
            issues.append({'type': '파리 피아노 목적지', **r})
        if lab.startswith('말랑 키캡') and d != '/keycap':
            issues.append({'type': '말랑 키캡 목적지', **r})
        if lab.startswith('공모전') and d != '/contest':
            issues.append({'type': '공모전 목적지', **r})
        if lab.startswith('문의') and d not in ('/contact',):
            issues.append({'type': '문의 목적지', **r})

    out = {'pages': len(pages()), 'links': len(rows), 'name_links': len(names),
           'issues': issues, 'names': names,
           'note': '로고(PARIS STUDIO)·홈은 사이트 루트, 파리 피아노는 /piano/, 말랑 키캡은 /keycap/, 공모전은 /contest/, 문의는 /contact/.'}
    json.dump(out, open(os.path.join(ROOT, 'tools', 'link-result.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('pages', out['pages'], 'links', out['links'], 'name links', out['name_links'], 'issues', len(issues))
    for i in issues[:25]:
        print(i['type'], i['page'], '|', i['text'], '|', i['href'], '->', i['dest'], i['status'])


if __name__ == '__main__':
    main()
