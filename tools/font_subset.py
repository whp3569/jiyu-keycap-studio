#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Jua 서브셋 재생성 — 사이트 텍스트에 쓰인 모든 글자를 담는다.

왜: 2026-11-29 이전 서브셋은 347자뿐이라 '노·방·먹·늘·오' 같은 흔한 글자가 빠졌고,
    같은 제목 안에서 Jua 글자와 시스템 글자가 섞여 글자마다 굵기가 달라 보였다.

사용: python3 tools/font_subset.py
결과: assets/fonts/Jua-subset.woff2 · .woff, multicam/fonts/Jua-subset.woff
필요: pip install fonttools brotli (없으면 --keep-only 로 실패 안내)
"""
import os, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '.fontwork', 'Jua-Regular.ttf')
URL = 'https://github.com/google/fonts/raw/main/ofl/jua/Jua-Regular.ttf'
SKIP = {'reports', '.git', 'node_modules', '.fontwork', 'tool-results', 'assets/vendor', 'downloads'}
EXTS = ('.html', '.js', '.json', '.css', '.md', '.txt', '.svg', '.webmanifest')


def collect():
    chars = set()
    for dp, dn, fn in os.walk(ROOT):
        rel = os.path.relpath(dp, ROOT)
        if any(rel == s or rel.startswith(s + '/') for s in SKIP):
            continue
        for f in fn:
            if not f.lower().endswith(EXTS):
                continue
            p = os.path.join(dp, f)
            if os.path.getsize(p) > 3_000_000:   # vendor 번들 제외
                continue
            try:
                chars.update(open(p, encoding='utf-8').read())
            except (UnicodeDecodeError, OSError):
                pass
    return chars


def main():
    try:
        from fontTools.ttLib import TTFont
        from fontTools.subset import Subsetter, Options
    except ImportError:
        sys.exit('fonttools 가 필요합니다: pip install fonttools brotli')
    os.makedirs(os.path.dirname(SRC), exist_ok=True)
    if not os.path.exists(SRC):
        print('내려받기', URL)
        urllib.request.urlretrieve(URL, SRC)
    cmap = set(TTFont(SRC).getBestCmap().keys())
    chars = collect()
    uni = sorted(ord(c) for c in chars if ord(c) in cmap)
    miss = sorted(c for c in chars if '\uac00' <= c <= '\ud7a3' and ord(c) not in cmap)
    for flavor, out in (('woff2', 'assets/fonts/Jua-subset.woff2'),
                        ('woff', 'assets/fonts/Jua-subset.woff'),
                        ('woff', 'multicam/fonts/Jua-subset.woff')):
        f = TTFont(SRC)
        o = Options(); o.flavor = flavor; o.layout_features = ['*']
        o.notdef_outline = True; o.recalc_bounds = True; o.desubroutinize = True
        s = Subsetter(options=o); s.populate(unicodes=uni); s.subset(f)
        f.flavor = flavor
        f.save(os.path.join(ROOT, out))
        print(f'{out} — {os.path.getsize(os.path.join(ROOT, out)) // 1024}KB')
    print(f'글자 {len(uni)}자 · 글꼴에 없는 한글 {len(miss)}자 {"" if not miss else "".join(miss)}')


if __name__ == '__main__':
    main()
