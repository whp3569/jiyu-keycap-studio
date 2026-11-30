#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""없는 id · 중복 id 검사 (배포 전 필수).

페이지 안에서 부르는 id가 HTML에 실제로 있는지 본다.
없는 id를 부르면 그 자리에서 null 참조 오류가 나고, 같은 <script> 안에서
그 뒤에 붙인 버튼 핸들러가 통째로 죽는다.
(2026-11-30: 현황판 새로고침 버튼이 이 때문에 안 눌렸다)

사용:
    python3 tools/check-ids.py                 # 저장소 전체 html
    python3 tools/check-ids.py pos/index.html  # 특정 파일만
    python3 tools/check-ids.py pos quote       # 폴더 이름도 된다

종료 코드: 문제가 있으면 1, 없으면 0. (배포 스크립트가 이 값을 본다)
동적으로 만드는 id는 아래 DYNAMIC 에 적어 둔다.
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 스크립트가 createElement / innerHTML 밖에서 만드는 id (정적으로 못 찾는 것)
DYNAMIC = {
    'otheracc',
}

# 일부러 남겨 둔 참조. 형식: <파일경로 또는 *> <#id> <이유>
# 없는 id라도 그 자리에서 바로 죽지 않는다고 확인한 것만 적는다.
IGNORE_FILE = os.path.join(ROOT, 'tools', 'check-ids.ignore')

SKIP_DIRS = {'.git', 'node_modules', 'reports'}

# --- 정의: id="x" (JS 문자열 안의 이스케이프 \"x\" 포함) -------------------
DEFS = [
    r"""\bid\s*=\s*\\?["']([A-Za-z][A-Za-z0-9_-]*)\\?["']""",
    r"""\.id\s*=\s*['"]([A-Za-z][A-Za-z0-9_-]*)['"]""",
    r"""setAttribute\(\s*['"]id['"]\s*,\s*['"]([A-Za-z][A-Za-z0-9_-]*)['"]""",
]

# --- 호출: 코드에서 쓰는 id ------------------------------------------------
CALLS = [
    r"""(?<!\$)\$\(\s*['"]#?([A-Za-z][A-Za-z0-9_-]*)['"]\s*[,)]""",     # $('x') / $('#x')  ($$ 는 제외)
    r"""getElementById\(\s*['"]([A-Za-z][A-Za-z0-9_-]*)['"]\s*\)""",
    r"""querySelector(?:All)?\(\s*['"]#([A-Za-z][A-Za-z0-9_-]*)['"]\s*\)""",
    r"""data-target\s*=\s*\\?['"]#([A-Za-z][A-Za-z0-9_-]*)""",
    r"""aria-controls\s*=\s*\\?['"]([A-Za-z][A-Za-z0-9_-]*)""",
    r"""aria-labelledby\s*=\s*\\?(?:['"]([A-Za-z][A-Za-z0-9_-]*)['"])""",
]

# --- 앵커: href="#x" (페이지 안 이동, 없으면 그냥 안 움직인다) --------------
ANCHORS = [
    r"""href\s*=\s*\\?['"]#([A-Za-z][A-Za-z0-9_-]*)['"]""",
    r"""\bfor\s*=\s*\\?['"]([A-Za-z][A-Za-z0-9_-]*)['"]""",
]


def line_of(text, pos):
    return text.count('\n', 0, pos) + 1


def markup_only(text):
    """<script>/<style> 안을 지운 사본 (길이·줄 위치는 그대로)."""
    out = list(text)
    for m in re.finditer(r'<(script|style)\b[^>]*>(.*?)</\1>', text, re.S | re.I):
        for i in range(m.start(2), m.end(2)):
            if out[i] != '\n':
                out[i] = ' '
    return ''.join(out)


def scan(path):
    with open(path, encoding='utf-8', errors='replace') as f:
        text = f.read()
    markup = markup_only(text)

    defined = {}
    for pat in DEFS:
        for m in re.finditer(pat, text):
            defined.setdefault(m.group(1), []).append(line_of(text, m.start()))
    # 중복 id는 HTML 마크업 안에서만 문제다 (스크립트가 .id= 로 여러 번 넣는 건 정상)
    in_markup = {}
    for pat in DEFS:
        for m in re.finditer(pat, markup):
            in_markup.setdefault(m.group(1), []).append(line_of(text, m.start()))
    dups = {i: ls for i, ls in in_markup.items() if len(ls) > 1}

    def concat_prefix(m):
        """'... #sec-' + k 처럼 이어 붙이는 문자열은 id가 아니다"""
        return text[m.end():m.end() + 3].lstrip().startswith('+')

    missing, anchors = [], []
    for pat in CALLS:
        for m in re.finditer(pat, text):
            i = m.group(1)
            if i not in defined and i not in DYNAMIC and not concat_prefix(m):
                missing.append((i, line_of(text, m.start())))
    for pat in ANCHORS:
        for m in re.finditer(pat, text):
            i = m.group(1)
            if i not in defined and i not in DYNAMIC and not concat_prefix(m):
                anchors.append((i, line_of(text, m.start())))

    return defined, dups, missing, anchors


def html_files(args):
    if args:
        out = []
        for a in args:
            p = a if os.path.isabs(a) else os.path.join(ROOT, a)
            if os.path.isdir(p):
                for dp, dn, fn in os.walk(p):
                    dn[:] = [d for d in dn if d not in SKIP_DIRS]
                    out += [os.path.join(dp, f) for f in sorted(fn) if f.endswith('.html')]
            elif os.path.isfile(p):
                out.append(p)
            else:
                print('  (없는 경로: %s)' % a)
        return sorted(set(out))
    out = []
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in SKIP_DIRS]
        out += [os.path.join(dp, f) for f in sorted(fn) if f.endswith('.html')]
    return sorted(out)


def load_ignore():
    """tools/check-ids.ignore → {(파일, id)} 집합. 파일이 '* '이면 모든 페이지."""
    out = set()
    if not os.path.exists(IGNORE_FILE):
        return out
    with open(IGNORE_FILE, encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            bits = line.split(None, 2)
            if len(bits) < 2:
                continue
            out.add((bits[0], bits[1].lstrip('#')))
    return out


def main():
    files = html_files(sys.argv[1:])
    if not files:
        print('검사할 html이 없습니다')
        return 1

    ignore = load_ignore()
    bad = 0
    warn = 0
    for path in files:
        rel = os.path.relpath(path, ROOT)
        defined, dups, missing, anchors = scan(path)

        def ignored(i):
            return (rel, i) in ignore or ('*', i) in ignore

        if dups:
            bad += 1
            for i, ls in sorted(dups.items()):
                print('[중복 id] %s:%s  #%s 가 %d번 정의됨' % (rel, ls[0], i, len(ls)))
        miss = [(i, ln) for i, ln in missing if not ignored(i)]
        if miss:
            bad += 1
            for i, ln in miss:
                print('[없는 id] %s:%s  #%s 를 부르는데 HTML에 없음' % (rel, ln, i))
        anch = [(i, ln) for i, ln in anchors if not ignored(i)]
        if anch:
            warn += 1
            for i, ln in anch:
                print('[없는 앵커] %s:%s  #%s (경고)' % (rel, ln, i))

    print('---')
    print('검사 %d쪽 · 오류 %d · 경고 %d' % (len(files), bad, warn))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
