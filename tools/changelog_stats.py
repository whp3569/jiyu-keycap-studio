#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PARIS STUDIO — /changelog/ 요약 숫자 만들기 (v7.4)

읽는 곳(실제 기록만):
  reports/bugs/YYYY-MM-DD.md   오늘의 점검·발견·수정·확인 기록
  tools/audit-result.json      마지막 기계 점검(페이지 로드 수·실패 수)
  reports/qa-*.md              손으로 쓴 점검 리포트

쓰는 곳: data/changelog-stats.json  (화면은 이 파일만 읽는다)

원칙: 없는 횟수를 만들지 않는다. 값이 없으면 null로 두고 화면은 '—'로 표시한다.

사용: python3 tools/changelog_stats.py [--date 2026-11-29]
"""
import argparse, datetime, glob, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def parse_bugs(path):
    runs, items = [], []
    if not os.path.exists(path):
        return runs, items
    cur = None
    section = None
    for line in open(path, encoding='utf-8'):
        s = line.rstrip('\n')
        if s.startswith('## '):
            section = s[3:].strip()
            continue
        if section == '점검':
            m = re.match(r'\s*-\s*(\d{1,2}:\d{2})\s*점검\s*·?\s*(.*)', s)
            if m:
                runs.append({'at': m.group(1), 'detail': m.group(2).strip()})
            continue
        m = re.match(r'\s*-\s*\[(\d{1,2}:\d{2})\]\s*발견\s*·\s*([^·]+)·\s*(.+)', s)
        if m:
            cur = {'found': m.group(1), 'where': m.group(2).strip(), 'what': m.group(3).strip(),
                   'fixed': None, 'checked': None, 'pending': False, 'notes': []}
            items.append(cur)
            continue
        if cur is None:
            continue
        m2 = re.match(r'\s*-\s*(\d{1,2}:\d{2})\s*(수정|라이브 확인|확인 대기)\s*·\s*(.*)', s)
        if m2:
            t, kind, txt = m2.group(1), m2.group(2), m2.group(3).strip()
            if kind == '수정':
                cur['fixed'] = t
            elif kind == '라이브 확인':
                cur['checked'] = t
            else:
                cur['pending'] = True
            cur['notes'].append({'at': t, 'kind': kind, 'text': txt})
    return runs, items


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--date', default=datetime.date.today().isoformat())
    a = ap.parse_args()
    date = a.date

    runs, items = parse_bugs(os.path.join(ROOT, 'reports', 'bugs', f'{date}.md'))

    audit = None
    ap_audit = os.path.join(ROOT, 'tools', 'audit-result.json')
    if os.path.exists(ap_audit):
        try:
            j = json.load(open(ap_audit, encoding='utf-8'))
            checks = j.get('checks') or {}
            audit = {'loads': len(checks), 'fails': len(j.get('fails') or []),
                     'warns': len(j.get('warns') or [])}
        except Exception:
            audit = None

    qa_files = sorted(glob.glob(os.path.join(ROOT, 'reports', 'qa-*.md')))
    qa_today = [f for f in qa_files if os.path.basename(f).startswith(f'qa-{date}')]

    fixed = [i for i in items if i['fixed']]
    checked = [i for i in items if i['checked']]
    pending = [i for i in items if (i['pending'] or not i['checked'])]

    out = {
        'schema': 1,
        'date': date,
        'generated_at': datetime.datetime.now().astimezone().strftime('%Y-%m-%d %H:%M'),
        'note': 'reports/bugs·tools/audit-result.json·reports/qa-*.md 에서 계산한 값. 손으로 적지 않는다. 값이 없으면 null.',
        'runs': len(runs) or None,
        'found': len(items) or None,
        'fixed': len(fixed) or None,
        'pending': len(pending) or None,
        'last_check_at': (runs[-1]['at'] if runs else (items[-1]['checked'] if items and items[-1]['checked'] else None)),
        'audit': audit,
        'qa_reports': len(qa_today) or None,
        'runs_detail': runs,
        'items': [
            {'where': i['where'], 'what': i['what'], 'found': i['found'], 'fixed': i['fixed'],
             'checked': i['checked'], 'state': ('확인 대기' if (i['pending'] or not i['checked']) else '라이브 확인')}
            for i in items
        ],
    }
    dst = os.path.join(ROOT, 'data', 'changelog-stats.json')
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print('wrote', dst, '| 점검', out['runs'], '발견', out['found'], '고침', out['fixed'], '대기', out['pending'])


if __name__ == '__main__':
    main()
