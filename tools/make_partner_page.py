#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""data/partners.json → s/<slug>/index.html + QR PNG + 명함 이미지/PDF.
   consent:true · active:true 인 항목만 만든다. 동의가 없으면 페이지를 만들지 않는다."""
import json, os, sys, shutil, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data', 'partners.json')
SITE = 'https://whp3569.github.io/jiyu-keycap-studio'

def qr_png(url, path):
    import qrcode
    img = qrcode.make(url, box_size=12, border=2)
    img.save(path)


def phone_block(p):
    if not (p.get('phone_public') and p.get('phone')):
        return ''
    ph = p['phone']
    digits = ''.join(ch for ch in ph if ch.isdigit())
    parts = ph.split('-')
    masked = (parts[0] + '-****-' + parts[-1]) if len(parts) == 3 else (ph[:3] + '-****-' + ph[-4:])
    return f"""
  <div class="phone">
    <div class="plabel">이 파트너의 연락처</div>
    <div class="pnum" id="phNum" data-full="{ph}" data-tel="{digits}">{masked}</div>
    <button class="prev" id="phShow" type="button">번호 보기</button>
    <p class="pnote">회사 대표 번호와 다릅니다. 이 파트너에게 직접 연락하는 번호입니다.</p>
  </div>
  <script>
  (function(){{var b=document.getElementById('phShow'),n=document.getElementById('phNum');
    b.addEventListener('click',function(){{var full=n.dataset.full,tel=n.dataset.tel;
      n.innerHTML='<a href="tel:'+tel+'">'+full+'</a>'; b.remove();}});}})();
  </script>
"""

def page(p):
    url = f"{SITE}/s/{p['slug']}/"
    return f"""<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{p['name']} · PARIS STUDIO 영업 파트너</title>
<meta name="description" content="{p['name']} — PARIS STUDIO 공식 영업 파트너. 확인일 {p['registered']}.">
<link rel="canonical" href="{url}">
<meta name="robots" content="index,follow">
<meta property="og:title" content="{p['name']} · PARIS STUDIO 영업 파트너">
<meta property="og:image" content="{SITE}/og.png">
<link rel="icon" href="../../icons/favicon-32.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Jua&display=swap" rel="stylesheet">
<style>
:root{{--cream:#FBF4EA;--paper:#FFFDF8;--ink:#33242C;--ink2:#4A3A44;--dim:#7A6470;--deep:#8F4162;--line:rgba(180,87,122,.2);
 --disp:"Jua",-apple-system,sans-serif;--body:-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif}}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--cream);color:var(--ink);font-family:var(--body);line-height:1.7;word-break:keep-all;
 background-image:radial-gradient(700px 420px at 88% -8%,rgba(255,236,214,.7),transparent 62%)}}
.wrap{{max-width:640px;margin:0 auto;padding:18px 18px 40px}}
.top{{display:flex;align-items:center;gap:10px;font-size:12px;padding:6px 0 14px}}
.top a{{color:var(--deep);font-weight:800;text-decoration:none}}
.card{{background:var(--paper);border:1px solid var(--line);border-radius:20px;padding:20px;box-shadow:0 18px 40px -34px rgba(80,40,55,.8)}}
.badge{{display:inline-flex;align-items:center;gap:6px;background:#EAF3EE;border:1px solid #BFD9CB;color:#2F5D4A;
 font-size:11px;font-weight:800;border-radius:999px;padding:5px 10px}}
.avatar{{width:96px;height:96px;border-radius:24px;object-fit:cover;background:#F3E6EE;display:grid;place-items:center;
 font-family:var(--disp);font-size:36px;color:var(--deep);margin:14px 0 10px}}
h1{{font-family:var(--disp);font-weight:400;font-size:30px;margin:6px 0 2px}}
.role{{font-size:12.5px;color:var(--deep);font-weight:800}}
.intro{{font-size:14px;color:var(--ink2);margin-top:10px}}
.rows{{margin-top:14px;font-size:12.5px;color:var(--ink2)}}
.rows div{{display:flex;gap:10px;padding:7px 0;border-top:1px solid var(--line)}}
.rows b{{width:84px;flex:none;color:var(--dim);font-weight:700}}
.qr{{display:flex;gap:14px;align-items:center;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}}
.qr img{{width:112px;height:112px;border-radius:10px;background:#fff;padding:6px;border:1px solid var(--line)}}
.qr p{{font-size:11px;color:var(--dim);line-height:1.6}}
.url{{font-size:12px;font-weight:800;color:var(--deep);word-break:break-all}}
.warn{{margin-top:16px;background:#FFF6F2;border:1px solid #F0CDBD;border-radius:12px;padding:11px 12px;font-size:11.5px;color:#8A4A33;line-height:1.6}}
.phone{{margin-top:16px;padding:12px 13px;border:1px solid var(--line);border-radius:14px;background:#FFF9F7}}
.plabel{{font-size:10.5px;font-weight:800;letter-spacing:.04em;color:var(--dim)}}
.pnum{{font-family:var(--disp);font-size:22px;color:var(--deep);margin-top:2px;letter-spacing:.02em}}
.pnum a{{color:inherit;text-decoration:none}}
.prev{{margin-top:6px;height:34px;padding:0 12px;border-radius:9px;border:1px solid var(--line);background:#fff;font-size:12px;font-weight:800;color:var(--deep)}}
.pnote{{font-size:10.5px;color:var(--dim);margin-top:6px}}
.acts{{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}}
.acts a{{height:44px;padding:0 16px;border-radius:12px;display:inline-flex;align-items:center;font-size:13px;font-weight:800;
 background:linear-gradient(160deg,#C56687,#8F4162);color:#fff;text-decoration:none}}
.acts a.alt{{background:#fff;color:var(--ink2);border:1px solid var(--line)}}
.foot{{margin-top:18px;font-size:11px;color:var(--dim);display:flex;gap:10px;flex-wrap:wrap}}
.foot a{{color:var(--deep);font-weight:700}}
</style></head>
<body><div class="wrap">
<div class="top"><a href="../../partners/">‹ 파트너 찾기</a><a href="../../cafe/" style="margin-left:auto;color:#7A6470">파리 홈</a></div>
<div class="card">
  <span class="badge">✓ PARIS STUDIO 공식 영업 파트너</span>
  {('<img class="avatar" src="photo.jpg" alt="' + p['name'] + '">') if p.get('photo') else ('<div class="avatar">' + p['name'][0] + '</div>')}
  <h1>{p['name']}</h1>
  <div class="role">{p.get('title','영업 파트너')}</div>
  <p class="intro">{p.get('intro','')}</p>
  <div class="rows">
    <div><b>확인일</b><span>{p['registered']}</span></div>
    <div><b>소속</b><span>파리(PARIS) 목동점 · PARIS STUDIO</span></div>
    <div><b>담당</b><span>{p.get('area','매장·소상공인 제안')}</span></div>
  </div>
  <div class="qr">
    <img src="qr.png" alt="이 페이지 주소 QR">
    <p><span class="url">{url}</span><br>휴대폰 카메라로 QR을 찍으면 이 페이지가 열립니다.</p>
  </div>
  {phone_block(p)}
  <div class="acts">
    <a class="alt" href="../../contact/">회사에 직접 문의</a>
  </div>
  <p class="warn">이 페이지는 {SITE.split('//')[1].split('/')[0]} 에서만 유효합니다. 주소가 다르면 사칭입니다. 확인일 {p['registered']}.</p>
</div>
<div class="foot"><span>© 2026 PARIS STUDIO</span><a href="../../privacy/">개인정보처리방침</a><a href="../../partners/">파트너 목록</a></div>
</div></body></html>"""

def inactive_page(p):
    return f"""<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>활동 중이 아닌 파트너 · PARIS STUDIO</title>
<link rel="icon" href="../../icons/favicon-32.png">
<link href="https://fonts.googleapis.com/css2?family=Jua&display=swap" rel="stylesheet">
<style>body{{margin:0;background:#FBF4EA;color:#33242C;font-family:-apple-system,"Apple SD Gothic Neo",sans-serif;display:grid;place-items:center;min-height:100vh;padding:20px}}
.c{{max-width:420px;background:#FFFDF8;border:1px solid rgba(180,87,122,.25);border-radius:18px;padding:22px;text-align:center}}
h1{{font-family:Jua,sans-serif;font-weight:400;font-size:24px;margin:8px 0}}p{{font-size:13px;color:#7A6470;line-height:1.7}}
a{{display:inline-block;margin-top:14px;height:42px;line-height:42px;padding:0 16px;border-radius:11px;background:#8F4162;color:#fff;text-decoration:none;font-weight:800;font-size:13px}}</style></head>
<body><div class="c"><div style="font-size:26px">·</div><h1>현재 활동 중이 아닌 파트너입니다</h1>
<p>이 페이지는 더 이상 운영되지 않습니다. 사칭에 주의해 주세요.<br>확인이 필요하면 회사로 문의해 주세요.</p>
<a href="../../contact/">회사에 문의</a></div></body></html>"""


def main():
    d = json.load(open(DATA, encoding='utf-8'))
    made = []
    for p in d.get('partners', []):
        if not p.get('consent'): continue
        out = os.path.join(ROOT, 's', p['slug'])
        os.makedirs(out, exist_ok=True)
        if not p.get('active'):
            open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(inactive_page(p))
            if os.path.exists(os.path.join(out, 'qr.png')): os.remove(os.path.join(out, 'qr.png'))
            continue
        open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(page(p))
        qr_png(f"{SITE}/s/{p['slug']}/", os.path.join(out, 'qr.png'))
        made.append(p['slug'])
    print(json.dumps({'made': made}, ensure_ascii=False))

if __name__ == '__main__':
    main()
