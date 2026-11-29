#!/usr/bin/env python3
"""Firestore 규칙(firebase/firestore.rules)을 Firebase Rules REST API 로 배포한다.

사용법
  GCP_TOKEN=$(gcloud auth print-access-token) python3 tools/deploy_rules.py
  python3 tools/deploy_rules.py --verify      # 배포 없이 지금 릴리스만 확인

토큰을 주지 않으면 `gcloud auth print-access-token` 을 직접 부른다(Cloud Shell 등).
규칙 파일은 **전체** 규칙이어야 한다(포인트 계정 + 계약 + 진단 + 영업 색인).
"""
import json
import os
import pathlib
import subprocess
import sys
import urllib.error
import urllib.request

PROJ = 'paris-studio-points'
RULES = pathlib.Path(__file__).resolve().parent.parent / 'firebase' / 'firestore.rules'
BASE = 'https://firebaserules.googleapis.com/v1/projects/' + PROJ


def token():
    tok = os.environ.get('GCP_TOKEN', '').strip()
    if tok:
        return tok
    out = subprocess.run(['gcloud', 'auth', 'print-access-token'], capture_output=True, text=True)
    if out.returncode == 0 and out.stdout.strip():
        return out.stdout.strip()
    sys.exit('토큰이 없습니다. GCP_TOKEN 을 주거나 gcloud 로 로그인해 주세요.')


def call(tok, method, url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return r.status, json.loads(r.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw


def main():
    tok = token()
    if '--verify' not in sys.argv:
        content = RULES.read_text(encoding='utf-8')
        st, res = call(tok, 'POST', BASE + '/rulesets',
                       {'source': {'files': [{'name': 'firestore.rules', 'content': content}]}})
        print('create ruleset', st, res.get('name') if isinstance(res, dict) else res)
        if st != 200:
            print(res)
            sys.exit(1)
        name = res['name']
        st, res = call(tok, 'PATCH', BASE + '/releases/cloud.firestore', {
            'name': 'projects/%s/releases/cloud.firestore' % PROJ,
            'release': {'name': 'projects/%s/releases/cloud.firestore' % PROJ,
                        'rulesetName': name},
            'updateMask': 'rulesetName'})
        print('update release', st, res.get('rulesetName') if isinstance(res, dict) else res)
        if st != 200:
            print(res)
            sys.exit(1)

    st, rel = call(tok, 'GET', BASE + '/releases/cloud.firestore')
    print('release', st, rel.get('name'), '->', rel.get('rulesetName'), rel.get('updateTime'))
    if st == 200:
        rid = rel['rulesetName'].split('/')[-1]
        st2, rs = call(tok, 'GET', BASE + '/rulesets/' + rid)
        files = rs.get('source', {}).get('files', []) if isinstance(rs, dict) else []
        txt = files[0].get('content', '') if files else ''
        print('ruleset', st2, 'files', [f['name'] for f in files])
        for key in ('match /contracts/', 'match /accounts/', 'match /diagnoses/', 'match /repIndex/', 'match /owners/'):
            print('  has', key, key in txt)
        print('chars', len(txt))


if __name__ == '__main__':
    main()
