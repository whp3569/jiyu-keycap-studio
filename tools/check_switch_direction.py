#!/usr/bin/env python3
"""스위치(토글) 방향 점검 — 켜기/끄기 스위치는 '세로'만 허용한다.

규칙: docs/toggle-rule.md — 모양은 assets/toggle.css 의 .psw 하나만 쓴다.
  · 스위치류 선택자(.sw, .switch, .psw, .ps-toggle, #k6Set, #k6PClose …)의 규칙 안에
    translateX / left 이동이 있으면 '가로 스위치'로 본다 → 실패.
  · 스위치 트랙이 가로로 긴 모양(width > height, radius 50% 이상)도 실패.
  · 예외: .vws (모바일/PC 화면 전환 — 두 라벨이 붙은 선택 스위치, 토글 아님)
          .k6-bchev / .k6-pclose 는 .psw 를 감싸는 버튼이라 통과.

쓰기: python3 tools/check_switch_direction.py [--quiet]
      위반이 있으면 0이 아닌 값으로 끝난다(배포 전 점검용). 네트워크를 쓰지 않는다.
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'.git', 'contract', 'firebase', 'node_modules', 'work', 'tools', 'data'}
SWITCH_SEL = re.compile(r'(\.psw|\.sw\b|\.switch\b|\.toggle\b|\.tw\b|\.k6-bchev|\.k6-pclose|\.set-sw)', re.I)
ALLOW = re.compile(r'\.vws')
MOVE_X = re.compile(r'translateX\(|translate\(\s*[-\d.]+px')
STATE_X = re.compile(r'\.on\b|aria-checked|checked|\[open\]')
SIZE = re.compile(r'width\s*:\s*(\d+(?:\.\d+)?)px[^;}]*height\s*:\s*(\d+(?:\.\d+)?)px', re.I)


def files():
    for dirpath, dirnames, names in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS and not d.startswith('.')]
        for n in names:
            if n.endswith(('.html', '.css')):
                yield os.path.join(dirpath, n)


def rules(text):
    """아주 단순한 CSS 규칙 분해 — 선택자 { 본문 }"""
    text = re.sub(r'/\*.*?\*/', '', text, flags=re.S)
    for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', text):
        yield m.group(1).strip().replace('\n', ' '), m.group(2)


def main():
    quiet = '--quiet' in sys.argv
    bad = []
    seen = 0
    for path in files():
        rel = os.path.relpath(path, ROOT).replace('\\', '/')
        try:
            text = open(path, encoding='utf-8', errors='ignore').read()
        except Exception:
            continue
        for sel, body in rules(text):
            if not SWITCH_SEL.search(sel) or ALLOW.search(sel):
                continue
            seen += 1
            if 'toggle.css' in rel or '.psw' in sel:
                # 공통 스위치 자체는 세로가 맞는지만 본다
                m = SIZE.search(body)
                if m and float(m.group(1)) >= float(m.group(2)):
                    bad.append((rel, sel, '공통 스위치가 가로로 길다 (width %s ≥ height %s)' % (m.group(1), m.group(2))))
                continue
            if MOVE_X.search(body) or (STATE_X.search(sel) and re.search(r'left\s*:\s*[-\d.]+px', body)):
                bad.append((rel, sel, '가로로 움직이는 스위치 (translateX/left)'))
            m = SIZE.search(body)
            if m and float(m.group(1)) > float(m.group(2)) * 1.15:
                bad.append((rel, sel, '가로로 긴 트랙 (width %s > height %s)' % (m.group(1), m.group(2))))
    if not quiet:
        print('검사한 스위치 규칙: %d개' % seen)
    if bad:
        print('✗ 토글 방향 위반 %d건 — 세로(.psw)로 바꾸세요 (docs/toggle-rule.md)' % len(bad))
        for rel, sel, why in bad:
            print('  · %s :: %s — %s' % (rel, sel[:70], why))
        return 1
    if not quiet:
        print('✓ 모든 스위치가 세로입니다 (예외: .vws 화면 전환 스위치)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
