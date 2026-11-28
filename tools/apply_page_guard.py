#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""assets/page-guard.js 를 모든 HTML 페이지의 </body> 앞에 한 줄씩 넣는다.

- 비공개 자산(assets/og/og.html, icons/_tmp.html)은 화면이 아니라서 뺀다.
- 상대 경로는 파일 깊이에 맞춰 ./ · ../ · ../../ 로 계산한다.
- 이미 들어 있으면 두 번 넣지 않는다.
사용: python3 tools/apply_page_guard.py [--check]
"""
import os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = {'assets/og/og.html', 'icons/_tmp.html'}
TAG = '<script src="{p}assets/page-guard.js" defer></script>'


def rel_prefix(rel):
    depth = rel.count('/')
    return '../' * depth if depth else './'


def main():
    check = '--check' in sys.argv
    touched, already, missing_body = [], [], []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        if '.git' in dirnames:
            dirnames.remove('.git')
        for fn in filenames:
            if not fn.endswith('.html'):
                continue
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, ROOT).replace(os.sep, '/')
            if rel in SKIP:
                continue
            s = open(full, encoding='utf-8', errors='replace').read()
            if 'assets/page-guard.js' in s:
                already.append(rel)
                continue
            if '</body>' not in s:
                missing_body.append(rel)
                continue
            tag = TAG.format(p=rel_prefix(rel))
            idx = s.rfind('</body>')
            new = s[:idx] + tag + '\n' + s[idx:]
            if not check:
                open(full, 'w', encoding='utf-8').write(new)
            touched.append(rel)
    print(f"{'확인' if check else '적용'}: {len(touched)}개 / 이미 있음 {len(already)}개 / </body> 없음 {len(missing_body)}개")
    for r in touched:
        print('  +', r)
    if missing_body:
        print('  ! </body> 없음:', missing_body)
    return 0


if __name__ == '__main__':
    sys.exit(main())
