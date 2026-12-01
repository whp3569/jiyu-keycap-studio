#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""data/partners.json → s/<slug>/index.html (사원증·확인) + badge/<slug>/index.html (명함)
   - slug: 연락처 숫자만(예: 010-8182-3375 → 01081823375). 번호가 없으면 이름 기반으로 대체.
   - consent:true · active:true 인 항목만 페이지를 만든다. 같은 slug가 두 번 오면 마지막 항목으로 덮어쓴다(새 폴더 없음).
   - 두 페이지 모두 noindex. 연락처는 phone_public 이 true면 그대로, 아니면 가림(1탭 공개).
   사용: python3 tools/make_partner_page.py
"""
import json, os, re, shutil, hashlib, html, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data', 'partners.json')
SHORTS = os.path.join(ROOT, 'data', 'short-links.json')
CARD_ID = os.path.join(ROOT, 'assets', 'card-id.js')
SITE = 'https://whp3569.github.io/jiyu-keycap-studio'

# 사번별 짧은 주소(is.gd) — 2026-12-01 사장님 지시: 카드 QR에는 긴 주소 대신 짧은 주소.
# 규칙 is.gd/<사번 소문자>. 이미 잡힌 이름이면 사번 뒤에 숫자를 붙여 다시, 그래도 안 되면 긴 주소로 둔다.
ISGD = 'https://is.gd/'
ALIAS_TRIES = 6


def code_key(slug):
    return re.sub(r'[^A-Z0-9]', '', str(slug or '').upper())


def alias_of(slug, n=0):
    base = re.sub(r'[^a-z0-9_]', '', str(slug or '').lower())
    if not base:
        return ''
    return base + (str(n) if n else '')


def load_shorts():
    try:
        d = json.load(open(SHORTS, encoding='utf-8'))
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}


def save_shorts(d):
    with open(SHORTS, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=2, sort_keys=True)
        f.write('\n')


def isgd_create(alias, target):
    """is.gd 에 별칭을 만든다. 성공하면 짧은 주소, 실패(이미 있음·막힘)는 ''."""
    q = urllib.parse.urlencode({'format': 'json', 'url': target, 'shorturl': alias})
    try:
        with urllib.request.urlopen(ISGD + 'create.php?' + q, timeout=12) as r:
            j = json.loads(r.read().decode('utf-8', 'replace'))
        u = str(j.get('shorturl') or '').strip()
        return u if u.startswith('http') else ''
    except Exception:
        return ''


def ensure_short(slug, target):
    """그 사번 카드의 짧은 주소를 확보한다. 결과는 data/short-links.json 과 card-id.js 에 적는다."""
    key = code_key(slug)
    shorts = load_shorts()
    have = str(shorts.get(key) or '').strip()
    if have.startswith('http'):
        return have
    for i in range(ALIAS_TRIES):
        a = alias_of(slug, i)
        if not a:
            return ''
        u = isgd_create(a, target)
        if u:
            shorts[key] = u
            save_shorts(shorts)
            sync_card_id(shorts)
            return u
    return ''


def sync_card_id(shorts):
    """card-id.js 의 short 표를 data/short-links.json 과 같게 맞춘다(고치는 곳은 한 곳)."""
    try:
        src = open(CARD_ID, encoding='utf-8').read()
    except Exception:
        return
    cur = {}
    for k, v in re.findall(r"'([A-Z0-9_]+)'\s*:\s*'(https?://[^']+)'", src):
        cur[k] = v
    cur.update({k: v for k, v in shorts.items() if str(v).startswith('http')})
    lines = ',\n'.join("    '%s': '%s'" % (k, cur[k]) for k in sorted(cur))
    new = 'short: {\n/* AUTO:START — tools/make_partner_page.py 가 발급할 때 적는다. 손으로 고쳐도 된다. */\n' + lines + '\n    /* AUTO:END */\n  }'
    out, n = re.subn(r"short: \{.*?\n  \}", new, src, count=1, flags=re.S)
    if n:
        open(CARD_ID, 'w', encoding='utf-8').write(out)


def digits(s):
    return re.sub(r'[^0-9]', '', str(s or ''))


def slug_of(p):
    d = digits(p.get('phone'))
    if len(d) >= 8:
        return d
    base = (p.get('en') or '').strip().lower()
    base = re.sub(r'[^a-z0-9]+', '-', base).strip('-')
    if not base:
        base = 'partner-' + hashlib.sha1((p.get('name') or '').encode('utf-8')).hexdigest()[:6]
    return base


def esc(s):
    return html.escape(str(s or ''), quote=True)


def pretty_phone(s):
    d = digits(s)
    if len(d) == 11:
        return f'{d[:3]}-{d[3:7]}-{d[7:]}'
    if len(d) == 10:
        return f'{d[:3]}-{d[3:6]}-{d[6:]}'
    return str(s or '')


def mask_phone(s):
    d = digits(s)
    if len(d) == 11:
        return f'{d[:3]}-****-{d[7:]}'
    if len(d) == 10:
        return f'{d[:3]}-***-{d[6:]}'
    return str(s or '')


CSS = '../../assets/'

HEAD = """<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{title}">
<meta property="og:image" content="{og}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{css}../icons/favicon-32.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Jua&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{css}dark.css">
<link rel="stylesheet" href="{css}badge.css">
<style>
.verify{{display:inline-flex;align-items:center;gap:6px;background:#EAF3EE;border:1px solid #BFD9CB;color:#2F5D4A;
  font-size:11px;font-weight:800;border-radius:999px;padding:6px 11px;margin-top:6px}}
.co{{margin-top:18px;border:1px solid var(--bd-line);border-radius:16px;padding:14px;background:var(--bd-paper)}}
.co b{{font-size:12px;color:var(--bd-deep)}}
.co p{{font-size:11.5px;color:var(--bd-dim);margin:4px 0 10px}}
.co-grid{{display:flex;gap:8px;flex-wrap:wrap}}
.co-grid a{{height:40px;padding:0 13px;border-radius:10px;border:1px solid var(--bd-line2);background:#fff;
  color:var(--bd-ink2);font-size:12px;font-weight:800;display:inline-flex;align-items:center;text-decoration:none}}
.ct{{margin-top:20px;border:1px solid var(--bd-line);border-radius:18px;padding:14px;background:var(--bd-paper)}}
.ct h2{{font-family:var(--bd-serif);font-weight:400;font-size:19px;margin:0 0 2px}}
.ct-lead{{font-size:11.5px;color:var(--bd-dim);margin:0 0 10px}}
.ct-grid{{display:grid;grid-template-columns:1fr;gap:8px}}
@media (min-width:640px){{.ct-grid{{grid-template-columns:repeat(3,1fr)}}}}
.ct-card{{display:block;border:1px solid var(--bd-line2);border-radius:14px;padding:12px;background:#fff;text-decoration:none;color:inherit}}
.ct-card b{{display:block;font-size:12.5px;color:var(--bd-ink)}}
.ct-card span{{display:block;font-size:10.5px;color:var(--bd-dim);margin-top:3px;line-height:1.5}}
.ct-card i{{display:block;font-style:normal;font-size:11px;font-weight:800;color:var(--bd-deep);margin-top:7px}}
.ct-box{{margin-top:12px;border:1px solid var(--bd-line);border-radius:14px;padding:12px;background:#FFFDF8}}
.ct-box>b{{display:block;font-size:12.5px;color:var(--bd-ink)}}
.ct-box p{{font-size:11px;color:var(--bd-dim);line-height:1.6;margin:4px 0 0}}
.ct-acts{{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}}
.ct-acts .bd-btn{{height:40px;font-size:11.5px;padding:0 12px}}
.ct-small{{font-size:10px;color:var(--bd-dim);line-height:1.65;margin-top:8px}}
.warn{{margin-top:16px;background:#FFF6F2;border:1px solid #F0CDBD;border-radius:12px;padding:11px 12px;
  font-size:11.5px;color:#8A4A33;line-height:1.6}}
</style>
</head>
"""

ID_CARD = """    <article class="bd-id" aria-label="사원증">
      <div class="bd-id-head">
        <img class="bd-id-logo" data-bd="id-logo" src="{css}logo-paris-serif.svg" alt="PARIS STUDIO" width="97" height="22">
        <span class="bd-id-kind">EMPLOYEE ID</span>
      </div>
      <div class="bd-main">
        <div class="bd-photo" data-bd="photo"></div>
        <div class="bd-info">
          <div class="bd-name" data-bd="name">{name}</div>
          <div class="bd-role" data-bd="role">{title}</div>
          <div class="bd-co" data-bd="co">PARIS STUDIO · 파리(PARIS)</div>
        </div>
      </div>
      <p class="bd-intro" data-bd="intro">{intro}</p>
      <div class="bd-id-foot">
        <div class="bd-meta">사번<b data-bd="empno">{emp}</b></div>
        <div class="bd-meta">유효<b data-bd="valid">{valid}</b></div>
        <div class="bd-qr-box"><canvas class="bd-qr" data-bd="qr" width="86" height="86" role="img" aria-label="사원증 QR"></canvas>
          <b class="bd-qr-mail" data-bd="mail"></b></div>
      </div>
    </article>
"""

BIZ_CARD = """      <article class="bd-bc" aria-label="명함">
        <div class="bd-bc-l">
          <img class="bd-bc-logo" data-bd="bc-logo" src="{css}logo-paris-serif.svg" alt="PARIS STUDIO" width="83" height="19">
          <div><div class="bd-bc-name" data-bd="bc-name">{name}</div><div class="bd-bc-role" data-bd="bc-role">{title}</div></div>
        </div>
        <div class="bd-bc-r">
          <div class="bd-bc-line em" data-bd="bc-phone"></div>
          <div class="bd-bc-line" data-bd="bc-mail"></div>
          <div class="bd-bc-line" data-bd="bc-addr"></div>
          <div class="bd-qr-box"><canvas class="bd-qr" data-bd="bc-qr" width="56" height="56" role="img" aria-label="명함 QR"></canvas></div>
        </div>
      </article>
"""


def cfg_json(p, qr_url, photo_url, emp):
    c = {
        'name': p['name'], 'title': p.get('title', '영업 파트너'),
        'company': 'PARIS STUDIO · 파리(PARIS)',
        'intro': p.get('intro', ''), 'phone': p.get('phone', ''),
        'email': p.get('email', ''), 'address': p.get('area', ''),
        'photo': photo_url, 'emp_no': emp, 'valid': '2026',
        'phone_public': bool(p.get('phone_public')), 'qr_url': qr_url,
    }
    return json.dumps(c, ensure_ascii=False)


def s_page(p, slug):
    url = f'{SITE}/s/{slug}/'
    ph = digits(p.get('phone'))
    phone = pretty_phone(p.get('phone'))
    public = bool(p.get('phone_public'))
    if phone:
        if public:
            call = (f'<a class="bd-btn pri" href="tel:{ph}" aria-label="{esc(phone)}로 전화">'
                    f'☎ {esc(phone)}로 전화</a>')
        else:
            call = (f'<a class="bd-btn" id="bdCall" href="#" data-tel="{ph}" data-full="{esc(phone)}" '
                    f'data-mask="{esc(mask_phone(phone))}">☎ {esc(mask_phone(phone))} <span style="font-weight:700">(번호 보기)</span></a>'
                    f'<script>(function(){{var b=document.getElementById("bdCall");if(!b)return;'
                    f'b.addEventListener("click",function(e){{e.preventDefault();b.href="tel:"+b.dataset.tel;'
                    f'b.textContent="☎ "+b.dataset.full+"로 전화";b.classList.add("pri");}});}})();</script>')
    else:
        call = ''
    co = ''
    if p.get('company_links', True):
        co = f"""  <section class="co" aria-label="설명 자료" data-story-wrap>
    <b>설명 자료 3장</b>
    <p>영업할 때 이 순서로 보여 주세요. 눌러서 크게 열고, 옆으로 넘깁니다.</p>
    <div data-story data-story-partner="../../badge/{slug}/"></div>
    <div class="co-grid" style="margin-top:10px">
      <a href="../../partners/requests/">맞춤 제작 요청</a>
      <a href="../../why/">만든 이유</a>
      <a href="../../changelog/">변경 내역</a>
    </div>
  </section>

  <section class="co" aria-label="회사 소개">
    <b>PARIS STUDIO 회사 소개</b>
    <p>만들고, 연결하고, 키웁니다 — 작은 가게의 홈페이지·콘텐츠·촬영·교육.</p>
    <div class="co-grid">
      <a href="{SITE}/">홈</a>
      <a href="../../about/">회사 소개</a>
      <a href="../../products/">품목</a>
      <a href="../../academy/">아카데미</a>
      <a href="../../contact/">상담 신청</a>
    </div>
  </section>
"""
    return HEAD.format(title=f'{esc(p["name"])} 사원증 · PARIS STUDIO',
                       desc=f'{p["name"]} — PARIS STUDIO 소속 담당 영업자 사원증. 확인일 {p.get("registered","")}.',
                       site=SITE, css=CSS, og=(photo_url(p, slug) or f'{SITE}/og.png')) + f"""<body class="bd-body">
<div class="bd-wrap">
  <div class="bd-top"><a href="../../partners/">‹ 담당 영업자</a><a href="../../cafe/" style="color:var(--bd-dim);font-weight:700">파리 홈</a>
    <span class="bd-top-r"><a href="../../badge/">명함</a><a href="../../contact/">문의</a></span></div>
  <div class="verify">✓ PARIS STUDIO 소속 담당 영업자 · 확인일 {p.get('registered','')}</div>
  <h1 class="bd-h1">{esc(p['name'])} <span style="font-size:14px;color:var(--bd-deep);font-family:var(--bd-body);font-weight:800">{esc(p.get('title','영업 파트너'))}</span></h1>
  <p class="bd-lead">휴대폰으로 이 화면을 보여 주세요. QR을 찍으면 이 사원증 페이지가 열립니다.</p>

  <div class="bd-stage" style="max-width:430px">
{ID_CARD.format(css=CSS, name=esc(p['name']), title=esc(p.get('title','영업 파트너')), intro=esc(p.get('intro','')), emp=esc(slug[:10]), valid='2026')}    <div class="bd-bcwrap">
      <p class="bd-note">이 파트너의 명함: <a href="../../badge/{slug}/">{SITE.split('//')[1]}/badge/{slug}/</a></p>
    </div>
  </div>

  <div class="bd-acts">
    {call}
    <a class="bd-btn" href="../../badge/{slug}/">명함 보기</a>
    <button class="bd-btn pri" id="bdShare" type="button">카카오톡으로 보내기</button>
    <button class="bd-btn" id="bdShareImg" type="button">이미지 저장</button>
  </div>
  <p class="bd-note" style="margin-top:10px">종이 명함 대신 화면 한 장 — 인쇄도 폐기도 없이, 언제나 최신입니다.</p>

  <section class="ct" aria-label="계약 진행">
    <h2>계약 진행</h2>
    <p class="ct-lead">인쇄 → 서명 → 사진으로 보내기. 세 단계면 끝납니다.</p>
    <div class="ct-grid">
      <a class="ct-card" href="../../contract/?partner={slug}"><b>① 계약서 작성</b><span>담당이 {esc(p['name'])} 님으로 채워진 계약서를 만들고 인쇄합니다.</span><i>작성·인쇄 →</i></a>
      <a class="ct-card" href="#photo"><b>② 서명본 사진 보내기</b><span>종이에 서명한 뒤 사진을 찍어 카톡·메일로 보냅니다.</span><i>보내기 →</i></a>
      <a class="ct-card" href="#status"><b>③ 진행 상태</b><span>접수·발송·서명완료·보관 단계를 확인합니다.</span><i>확인 →</i></a>
    </div>

    <div class="ct-box" id="photo">
      <b>서명본 사진 보내기</b>
      <p>폰 카메라로 찍거나 갤러리에서 골라 주세요. 사진은 보조 기록이고, <b>서명한 종이 원본은 본사로 보내 5년 보관</b>합니다.</p>
      <input id="ctFile" type="file" accept="image/*" capture="environment" style="width:100%;margin:8px 0">
      <div class="ct-acts">
        <button class="bd-btn pri" type="button" id="ctShare">카카오톡으로 보내기</button>
        <a class="bd-btn" id="ctMail" href="mailto:pariscafelive@gmail.com">메일로 보내기</a>
        <a class="bd-btn" href="../../contract/print/">출력용 안내</a>
      </div>
      <p class="ct-small">구글 폼(개인 계정)에는 파일 첨부 기능이 없어, 사진은 카톡·메일로 받습니다. 접수 폼에는 계약 요약만 남깁니다.</p>
      <img id="ctPrev" alt="" hidden style="margin-top:10px;max-width:100%;border:1px solid var(--bd-line);border-radius:10px">
    </div>

    <div class="ct-box" id="status">
      <b>진행 상태</b>
      <div id="ctStatus"><p class="ct-small">불러오는 중…</p></div>
    </div>

    <a class="bd-btn" id="ctHowto" href="../../guide/sales/" style="width:100%;justify-content:center;margin-top:12px">영업 3단계 보기</a>

    <div class="ct-box" id="fb" style="margin-top:12px">
      <b>이 페이지, 써 보니 어땠나요?</b>
      <p>한 번만 눌러 주세요. 의견은 바로 본사에 도착합니다.</p>
      <div id="fbStars" style="display:flex;gap:6px;margin:8px 0">
        <button class="bd-btn" type="button" data-v="1" style="height:38px">별로</button>
        <button class="bd-btn" type="button" data-v="3" style="height:38px">보통</button>
        <button class="bd-btn" type="button" data-v="5" style="height:38px">좋아요</button>
      </div>
      <input id="fbText" maxlength="120" placeholder="한 줄 의견 (선택)" style="width:100%;height:40px;border:1px solid var(--bd-line2);border-radius:10px;padding:0 11px;font:inherit;font-size:12.5px">
      <div class="ct-acts">
        <button class="bd-btn pri" type="button" id="fbSend">보내기</button>
        <a class="bd-btn" id="fbMail" href="mailto:pariscafelive@gmail.com">메일로 보내기</a>
      </div>
      <p class="ct-small" id="fbMsg">이름·연락처는 묻지 않습니다. 담당 영업자 번호와 시각만 함께 기록됩니다.</p>
    </div>

    <p class="ct-small">전자서명도 효력이 인정되지만, 세무·법적 보관 요건은 별도입니다. 「국세기본법」 제85조의3제2항 및 같은 법 시행령 제65조의7제3항에 따라 기명날인·서명한 계약서는 실물 원본 보존 대상일 수 있습니다. 이 화면은 법률 자문이 아닙니다.</p>
  </section>
{co}
  <p class="warn">이 페이지는 {SITE.split('//')[1].split('/')[0]} 에서만 유효합니다. 주소가 다르면 사칭입니다. 확인일 {p.get('registered','')} · 문의는 회사로 주세요.</p>

  <footer class="bd-foot"><span>© 2026 PARIS STUDIO</span><a href="../../privacy/">개인정보처리방침</a><a href="../../partners/">담당 영업자</a><a href="../../join/">명함 신청</a></footer>
</div>
<script src="../../assets/qr.js"></script>
<script>window.BADGE_BASE = '../../'; window.BADGE_CFG = {cfg_json(p, p.get('_qr') or url, photo_url(p, slug), slug[:10])};</script>
<script src="../../assets/badge.js"></script>
<script>
(function(){{
  var f=document.getElementById('ctFile'), pv=document.getElementById('ctPrev');
  var sh=document.getElementById('ctShare'), ml=document.getElementById('ctMail');
  function file(){{ return f && f.files && f.files[0]; }}
  if (f) f.addEventListener('change', function(){{
    var x=file(); if(!x) return;
    pv.src=URL.createObjectURL(x); pv.hidden=false;
    var body='[PARIS STUDIO 서명본] {esc(p['name'])} ({phone}) — 계약 서명본 사진 첨부';
    ml.href='mailto:pariscafelive@gmail.com'+(('{esc(p.get("email",""))}')?(','+'{esc(p.get("email",""))}'):'')+'?subject='+encodeURIComponent('[계약 서명본] {esc(p['name'])}')+'&body='+encodeURIComponent(body);
  }});
  if (sh) sh.addEventListener('click', function(){{
    var x=file();
    if(!x){{ alert('먼저 사진을 고르거나 찍어 주세요.'); return; }}
    var url='https://whp3569.github.io/jiyu-keycap-studio/s/{slug}/';
    if(navigator.canShare && navigator.canShare({{files:[x]}})){{
      navigator.share({{files:[x], title:'계약 서명본', text:'PARIS STUDIO 계약 서명본 · {esc(p['name'])} · '+url}}).catch(function(){{}});
    }} else if(navigator.share){{
      navigator.share({{title:'계약 서명본', text:url}}).catch(function(){{}});
    }} else {{
      var a=document.createElement('a'); a.href=URL.createObjectURL(x); a.download=x.name||'signature.jpg';
      document.body.appendChild(a); a.click(); a.remove();
    }}
  }});
  fetch('../../data/contracts.json',{{cache:'no-store'}}).then(function(r){{return r.ok?r.json():null;}}).then(function(j){{
    var rows=((j&&j.contracts)||[]).filter(function(c){{return String(c.partner_slug||'')==='{slug}';}});
    var box=document.getElementById('ctStatus');
    if(!rows.length){{ box.innerHTML='<p class="ct-small">접수 내역 없음 — 아직 이 영업자로 접수된 계약이 없습니다.</p>'; return; }}
    var st=['접수','발송','서명완료','보관'];
    box.innerHTML=rows.slice(0,5).map(function(c){{
      var idx=st.indexOf(c.status||'접수');
      return '<p class="ct-small" style="margin-top:6px"><b style="color:var(--bd-ink)">'+(c.item||'계약')+'</b> · '+((c.amount||'')+'원')+'<br>'+
        st.map(function(x,i){{return (i<=idx?'●':'○')+x;}}).join(' → ')+'</p>';
    }}).join('');
  }}).catch(function(){{ document.getElementById('ctStatus').innerHTML='<p class="ct-small">상태를 불러오지 못했어요.</p>'; }});

  // 내 평가(비공개 · 이 페이지에서만)
  fetch('../../data/partner_feedback.json',{{cache:'no-store'}}).then(function(r){{return r.ok?r.json():null;}}).then(function(j){{
    var rows=((j&&j.items)||[]).filter(function(x){{return String(x.partner||'')==='{slug}';}});
    var box=document.getElementById('ctStatus');
    if(!box) return;
    if(!rows.length){{ box.insertAdjacentHTML('afterbegin','<p class="ct-small">내 평가 — 아직 없음</p>'); return; }}
    var avg=(rows.reduce(function(a,x){{return a+Number(x.rating||0);}},0)/rows.length).toFixed(1);
    var mgr=((j&&j.items)||[]).filter(function(x){{return String(x.partner||'')==='{slug}' && x.source==='manager';}});
    var mgrLine='';
    if(mgr.length){{ var m=mgr[mgr.length-1]; mgrLine='<br>본사 평가 '+(m.score||m.rating)+'/5'+(m.period?(' ('+m.period+')'):'')+(m.note?(' — '+m.note):''); }}
    box.insertAdjacentHTML('afterbegin','<p class="ct-small"><b style="color:var(--bd-ink)">내 고객 평점 '+avg+' ('+rows.length+'건)</b>'+mgrLine+'<br>고객 신원은 표시하지 않습니다. 이 화면에서만 보입니다.</p>');
  }}).catch(function(){{}});

  // 의견 위젯
  var rate=0, st=document.querySelectorAll('#fbStars [data-v]');
  Array.prototype.forEach.call(st, function(b){{
    b.addEventListener('click', function(){{
      rate=Number(b.dataset.v);
      Array.prototype.forEach.call(st, function(x){{ x.classList.toggle('pri', x===b); }});
    }});
  }});
  function fbMail(r, t){{
    var body=['[영업자 페이지 의견]','담당: {slug}','별점: '+r+'/5',(t?('의견: '+t):'의견: (없음)'),'시각: '+new Date().toISOString()].join(String.fromCharCode(10));
    document.getElementById('fbMail').href='mailto:pariscafelive@gmail.com?subject='+encodeURIComponent('[영업자 의견] {slug} · '+r+'점')+'&body='+encodeURIComponent(body);
  }}
  var send=document.getElementById('fbSend');
  if(send) send.addEventListener('click', function(){{
    if(!rate){{ document.getElementById('fbMsg').textContent='먼저 별점을 골라 주세요.'; return; }}
    var t=document.getElementById('fbText').value.trim();
    try {{ var list=JSON.parse(localStorage.getItem('paris-partner-fb')||'[]'); list.push({{partner:'{slug}',rating:rate,text:t,at:new Date().toISOString()}}); localStorage.setItem('paris-partner-fb',JSON.stringify(list.slice(-50))); }} catch(e){{}}
    fbMail(rate,t);
    document.getElementById('fbMsg').textContent='의견이 접수됐어요. 메일로도 보내실 수 있게 초안을 열었습니다.';
    document.getElementById('fbMail').click();
  }});
}})();
</script>
<script src="../../assets/story-viewer.js"></script>
<script src="../../assets/site-footer.js"></script>
</body>
</html>
"""


def photo_url(p, slug):
    if not p.get('photo'):
        return ''
    return (p['photo'] if str(p['photo']).startswith('http') else f'{SITE}/s/{slug}/photo.jpg')


def badge_page(p, slug):
    s_url = f'{SITE}/s/{slug}/'
    return HEAD.format(title=f'{esc(p["name"])} 명함 · PARIS STUDIO',
                       desc=f'{p["name"]} — PARIS STUDIO 담당 영업자 온라인 명함. QR로 사원증 확인.',
                       site=SITE, css=CSS, og=(photo_url(p, slug) or f'{SITE}/og.png')) + f"""<body class="bd-body">
<div class="bd-wrap">
  <div class="bd-top"><a href="../../partners/">‹ 담당 영업자</a><a href="../../badge/" style="color:var(--bd-dim);font-weight:700">대표 명함</a>
    <span class="bd-top-r"><a href="../../join/">명함 신청</a><a href="../../contact/">문의</a></span></div>

  <h1 class="bd-h1">{esc(p['name'])} 명함</h1>
  <p class="bd-lead">위는 사원증, 아래는 명함입니다. QR은 이 사람의 사원증 페이지로 열립니다.</p>

  <div class="bd-stage">
{ID_CARD.format(css=CSS, name=esc(p['name']), title=esc(p.get('title','영업 파트너')), intro=esc(p.get('intro','')), emp=esc(slug[:10]), valid='2026')}
    <div class="bd-bcwrap">
{BIZ_CARD.format(css=CSS, name=esc(p['name']), title=esc(p.get('title','영업 파트너')))}
      <p class="bd-note">명함 비율 90 × 50 mm · 인쇄해도 같은 배치입니다.</p>
    </div>
  </div>

  <p class="bd-note" style="margin-top:14px">종이 명함 대신 화면 한 장 — 인쇄도 폐기도 없이, 언제나 최신입니다.</p>

  <div class="bd-acts">
    <button class="bd-btn pri" id="bdPresent" type="button">크게 보여 주기</button>
    <button class="bd-btn" id="bdShare" type="button">카카오톡으로 보내기</button>
    <button class="bd-btn" id="bdShareImg" type="button">이미지 저장</button>
    <a class="bd-btn" href="../../contact/">상담 신청</a>
  </div>
  <p class="bd-note">이 명함은 {esc(p['name'])} 님에게 발급된 것입니다. QR을 찍으면 사원증 페이지({SITE.split('//')[1]}/s/{slug}/)가 열립니다.</p>

  <footer class="bd-foot"><span>© 2026 PARIS STUDIO</span><a href="../../privacy/">개인정보처리방침</a><a href="../../partners/">담당 영업자</a><a href="../../join/">명함 신청</a></footer>
</div>
<span class="bd-hint">두 번 누르거나 뒤로 가면 돌아갑니다</span>
<script src="../../assets/qr.js"></script>
<script>window.BADGE_BASE = '../../'; window.BADGE_CFG = {cfg_json(p, p.get('_qr') or s_url, photo_url(p, slug), slug[:10])};</script>
<script src="../../assets/badge.js"></script>
<script src="../../assets/site-footer.js"></script>
</body>
</html>
"""


def inactive_page(p, path_prefix):
    return f"""<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>활동 중이 아닌 담당 영업자 · PARIS STUDIO</title>
<link rel="icon" href="{path_prefix}icons/favicon-32.png">
<link href="https://fonts.googleapis.com/css2?family=Jua&display=swap" rel="stylesheet">
<style>body{{margin:0;background:#FBF4EA;color:#33242C;font-family:-apple-system,"Apple SD Gothic Neo",sans-serif;display:grid;place-items:center;min-height:100vh;padding:20px}}
.c{{max-width:420px;background:#FFFDF8;border:1px solid rgba(180,87,122,.25);border-radius:18px;padding:22px;text-align:center}}
h1{{font-family:Jua,sans-serif;font-weight:400;font-size:24px;margin:8px 0}}p{{font-size:13px;color:#7A6470;line-height:1.7}}
a{{display:inline-block;margin-top:14px;height:42px;line-height:42px;padding:0 16px;border-radius:11px;background:#8F4162;color:#fff;text-decoration:none;font-weight:800;font-size:13px}}</style></head>
<body><div class="c"><div style="font-size:26px">·</div><h1>현재 활동 중이 아닌 담당 영업자입니다</h1>
<p>이 페이지는 더 이상 운영되지 않습니다. 사칭에 주의해 주세요.<br>확인이 필요하면 회사로 문의해 주세요.</p>
<a href="{path_prefix}contact/">회사에 문의</a></div></body></html>"""


def main():
    d = json.load(open(DATA, encoding='utf-8'))
    made, badges, skipped = [], [], []
    seen = {}
    for p in d.get('partners', []):
        if not p.get('consent'):
            skipped.append(p.get('name'))
            continue
        slug = p.get('slug') or slug_of(p)
        p['slug'] = slug
        seen[slug] = p          # 같은 번호 중복 → 마지막 항목으로 덮어쓰기(새 폴더 없음)

    for slug, p in seen.items():
        sdir = os.path.join(ROOT, 's', slug)
        bdir = os.path.join(ROOT, 'badge', slug)
        os.makedirs(sdir, exist_ok=True)
        # 사진 복사(있으면)
        photo = p.get('photo')
        if photo and not str(photo).startswith('http'):
            src = os.path.join(ROOT, photo.lstrip('./'))
            if os.path.exists(src):
                shutil.copyfile(src, os.path.join(sdir, 'photo.jpg'))
        if not p.get('active'):
            open(os.path.join(sdir, 'index.html'), 'w', encoding='utf-8').write(inactive_page(p, '../../'))
            if os.path.isdir(bdir):
                shutil.rmtree(bdir)
            continue
        os.makedirs(bdir, exist_ok=True)
        # 사번 카드 QR이 담을 짧은 주소 — 발급할 때 한 번 만들고, 실패하면 긴 주소로 둔다.
        short = ensure_short(slug, f'{SITE}/s/{slug}/')
        p['_qr'] = short or f'{SITE}/s/{slug}/'
        open(os.path.join(sdir, 'index.html'), 'w', encoding='utf-8').write(s_page(p, slug))
        open(os.path.join(bdir, 'index.html'), 'w', encoding='utf-8').write(badge_page(p, slug))
        made.append(slug)
        badges.append(f'badge/{slug}')
    print(json.dumps({'pages': made, 'badges': badges, 'skipped_no_consent': skipped}, ensure_ascii=False))


if __name__ == '__main__':
    main()
