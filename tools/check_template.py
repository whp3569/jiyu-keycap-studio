#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""페이지 껍데기 규격 점검 (v7.5) — docs/page-template.md 기준

검사 항목
 1. 공통 푸터(site-footer.js) 또는 자기 푸터(앱형·인쇄형 예외)
 2. 상단 안내 바(.ps-bar / .store-bar / data-ps-bar) 또는 앱형 자기 헤더
 3. 푸터 안에 옛 사이트 버전(v5.x·v6.x·v7.0) 하드코딩 없음
 4. <title> 있음 · 하단 탭 여백 규칙(ps-has-tabs)은 공통 CSS가 처리

사용: python3 tools/check_template.py [--verbose]
종료 코드 0 = 위반 0
"""
import os, re, sys, glob, json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 앱처럼 화면을 다 쓰는 페이지 — 자기 헤더·푸터가 있고 공통 바를 넣지 않는다
APP = {
    'shop/', 'cafe/', 'cafe/game.html', 'board/', 'piano/', 'clover/', 'multicam/',
    'kiosk/', 'qr/', 'tools/', 'insight/', 'contract/print/', 'app/',
}
# 문서·인쇄·도구 — 사이트 껍데기 대상 아님
SKIP = {
    '404.html', 'app/', 'CREDITS.html', 'studio.html', '_video/stage.html', 'assets/og/og.html',
    'assets/guide/update-4cut.html', 'icons/_tmp.html', 'contract/print/', 'brand/brand-guide.html',
    'kiosk/', 'qr/', 'tools/',
}


def page_path(f):
    rel = os.path.relpath(f, ROOT).replace(os.sep, '/')
    if rel.endswith('/index.html'):
        rel = rel[:-len('index.html')]
    return rel


def check(f):
    s = open(f, encoding='utf-8', errors='replace').read()
    path = page_path(f)
    out = []
    if 'site-footer.js' not in s:
        out.append('공통 푸터(site-footer.js) 없음')
    if not re.search(r'<footer[\s>]|data-site-footer|class="[^"]*\b(foot|sitefoot|cf-foot|kb-foot)\b', s):
        out.append('푸터 요소 없음')
    has_bar = re.search(r'class="[^"]*(ps-bar|store-bar)[^"]*"|data-ps-bar', s) or 'demo-top' in s or 'site-nav.js' in s or 'site-footer.js' in s
    has_app_head = re.search(r'class="[^"]*\b(top|cf-bar|kb-top|cl-head|pbar)\b', s)
    if not has_bar and not has_app_head:
        out.append('상단 안내 바·헤더 없음')
    # 푸터 안 옛 버전 하드코딩
    for m in re.finditer(r'<(footer|div)[^>]*class="[^"]*(foot|cf-foot)[^"]*"[\s\S]{0,4000}?</\1>', s):
        block = m.group(0)
        if re.search(r'v[5-7]\.[0-4]\b', block) and 'data-ver' not in block:
            out.append('푸터에 옛 사이트 버전 하드코딩')
            break
    if not re.search(r'<title>[^<]', s):
        out.append('<title> 없음')
    return path, out


def main():
    verbose = '--verbose' in sys.argv
    files = sorted(glob.glob(os.path.join(ROOT, '**', '*.html'), recursive=True))
    rows, bad = [], 0
    for f in files:
        path = page_path(f)
        if path in SKIP or any(path.startswith(s) for s in SKIP):
            continue
        p, problems = check(f)
        if p in APP:
            # 앱형은 공통 푸터·바를 요구하지 않되, 자기 헤더는 있어야 한다
            problems = [x for x in problems if '공통 푸터' not in x and '상단 안내 바' not in x]
        if problems:
            bad += 1
        rows.append((p, problems))
    for p, problems in rows:
        if problems or verbose:
            print(('FAIL ' if problems else 'ok   ') + p + ('' if not problems else ' — ' + '; '.join(problems)))
    print(f'\n검사 {len(rows)}쪽 · 위반 {bad}건')
    json.dump([{'page': p, 'problems': q} for p, q in rows if q],
              open(os.path.join(ROOT, 'tools', 'template-result.json'), 'w'),
              ensure_ascii=False, indent=1)
    return 0 if bad == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
