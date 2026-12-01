/* ==========================================================================
   PARIS STUDIO — 공유 카드 모듈 (v1.0, 2026-12-01)
   ──────────────────────────────────────────────────────────────────────────
   카톡으로 보낼 "견적서·계약서·명함" 같은 종이 한 장을, 어떤 기기에서 눌러도
   잘리지 않고 크게 보이도록 카드 그림까지 만들어 보내는 모듈이다.
   페이지에는 이 파일 하나만 붙이고, mount() 한 번에 데이터만 넘기면 끝난다.

   ── 안쪽 단위(책임 하나씩, 공개 API 도 이 단위로 나뉜다) ───────────────────
   ① device   ParisShareCard.device()      기기가 무엇인지 가른다(iPhone·iPad·
                                            Galaxy·Android태블릿·Mac·PC) + 앱 안인지.
                                            기기 아이콘 SVG 5종도 여기 있다.
   ② image    ParisShareCard.image.*       데이터 → 그림. 카톡용 3:4 카드,
                                            A4 문서, 명함. 캔버스로만 그린다
                                            (외부 라이브러리·CDN 없음).
   ③ kakao    ParisShareCard.kakao.*       카카오 JavaScript SDK 하나만 아는 층.
                                            SDK 불러오기·초기화, uploadImage,
                                            sendDefault(feed 그림 카드 / text 글).
   ④ mount    ParisShareCard.mount(el,d)   버튼을 만들어 꽂고, 누르면 ①②③ 을
                                            순서대로 시도한다(공유 시트 → 카톡
                                            그림 카드 → 글+링크 → 그림 화면).
   (카카오 SDK 도 kakao.min.js 한 파일 안에 Share·Template·Auth 를 나눠 넣는다.
    빌드가 없는 이 사이트에서는 파일을 쪼개는 대신 한 파일 안에서 이렇게 나눈다.
    단위를 갈아 끼울 때는 이 파일 하나만 바꾸면 되고, 공개 API 는 그대로다.)

   ── 붙이는 법 (이 세 줄이 전부) ────────────────────────────────────────────
     <script src="../assets/share/paris-share-card.js" defer></script>
     <script>
       ParisShareCard.mount(document.getElementById('sharebar'), {
         docTitle:'견적서', to:'손문희 이사',
         rows:[{name:'주식 매매 현황판 제작', desc:'…', amount:'440,000원'},
               {name:'가족·지인 할인 25%', desc:'손문희 이사', amount:'-110,000원', kind:'discount'}],
         total:'330,000원', totalNote:'공급가액 300,000원 + 부가세 30,000원',
         info:[{label:'입금 계좌', value:'…'}],
         link:location.href, message:'요청하신 견적서입니다.',
         badge:{name:'손문희', title:'이사', code:'SMHEE', phone:'010-5595-1463'}
       });
     </script>

   ── mount 옵션 (전부 선택, 없는 값은 알아서 빠진다) ────────────────────────
     el            버튼을 꽂을 자리(요소). 이 자리가 position:relative 면 버튼이
                   그 위에 떠오르고, 아니면 그냥 흐름대로 들어간다.
     docTitle      카드 제목 ('견적서')
     docTag        제목 옆 작은 표 ('부가세 포함')
     date          발행일 글자 (없으면 오늘)
     brand/brandSub 머리띠 브랜드 ('PARIS STUDIO' / '홈페이지·실시간 페이지 제작')
     toLabel/to    받는 분
     subtitle      표제 아래 한 줄 설명
     rows[]        {name, desc, amount, kind:'discount'} — 최대 5줄
     totalLabel/totalSub/total
     totalNote     합계 아래 작은 줄
     info[]        {label, value} 회색 상자 안 줄
     memo          안내 글 (카드에서는 세 줄까지만, 넘으면 …)
     footerNote    꼬리 한 줄
     badge         {name,title,emp_no,code,phone,photo} 발행자 명함
     link          카톡 버튼이 열 주소
     message       카톡 글 템플릿 본문
     buttonTitle   카톡 버튼 이름 ('견적서 보기')
     fileName      내려받을 이름 (확장자 없이)
     buttons[]     기본 [카톡 공유]. {id,label,kind:'kakao'|'back'|'image'|'copy'|'fn'}
     status        안내 글을 쓸 요소(없으면 모듈이 만든다)
     a4            A4 그림을 밖에서 만들어 주는 함수(없으면 모듈이 그린다)
     extraFiles    공유 시트에 함께 보낼 파일 함수 목록
     float         true(기본)면 부모 위에 떠 있는 막대, false면 흐름 배치
     onStatus(txt) 안내 글을 직접 처리하고 싶을 때

   ── mount 가 돌려주는 것 ───────────────────────────────────────────────────
     { update(data), share(), image('card'|'a4'|'badge'), device(),
       openImage(), copyLink(), destroy(), el, data }
   ========================================================================== */
(function (root) {
  'use strict';

  /* ── 단위 ① 기기 판별 ─────────────────────────────────────────────────── */
  var UA = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  var TOUCH = (typeof navigator !== 'undefined' && navigator.maxTouchPoints) || 0;
  var MACLIKE = /Macintosh|Mac OS X/i.test(UA) && !/iPhone|iPad|iPod/i.test(UA);
  var IS_IPAD = /iPad/i.test(UA) || (MACLIKE && TOUCH > 1);
  var IS_IPHONE = !IS_IPAD && /iPhone|iPod/i.test(UA);
  var IS_IOS = IS_IPHONE || IS_IPAD;
  var IS_ANDROID = /Android/i.test(UA);
  var IS_ANDROID_TABLET = IS_ANDROID && !/Mobile/i.test(UA);
  var IS_MAC = !IS_IPAD && MACLIKE && TOUCH < 2;
  var INAPP = /KAKAOTALK|FBAN|FBAV|Instagram|Line\//i.test(UA);

  function device() {
    var kind = 'pc';
    if (IS_IPHONE) kind = 'iphone';
    else if (IS_IPAD) kind = 'ipad';
    else if (IS_ANDROID_TABLET) kind = 'android-tablet';
    else if (IS_ANDROID) kind = 'android';
    else if (IS_MAC) kind = 'mac';
    return {
      kind: kind, ios: IS_IOS, android: IS_ANDROID, tablet: IS_IPAD || IS_ANDROID_TABLET,
      desktop: kind === 'mac' || kind === 'pc', inapp: INAPP, touch: TOUCH
    };
  }

  /* 기기 아이콘 5종 — 액정 음영·카메라·측면 버튼까지 실루엣으로 구분한다 */
  var ICONS = {
    iphone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">'
      + '<rect x="6.5" y="1.8" width="11" height="20.4" rx="3.2"/>'
      + '<rect x="7.7" y="3" width="8.6" height="18" rx="2.1" fill="currentColor" fill-opacity=".12" stroke="none"/>'
      + '<path d="M8.8 15.8l5.8-8.2" stroke-opacity=".22" stroke-width="1.2"/>'
      + '<rect x="9.6" y="3.7" width="4.8" height="1.7" rx=".85" fill="currentColor" stroke="none"/>'
      + '<circle cx="13.2" cy="4.55" r=".45" fill="#FEE500" stroke="none"/>'
      + '<path d="M5.6 6.4v1.8M5.6 9.3v2.3M18.4 7.6v3.1" stroke-width="1.4"/>'
      + '<path d="M10.1 19.6h3.8" stroke-width="1.4"/></svg>',
    galaxy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">'
      + '<rect x="6.2" y="1.8" width="11.6" height="20.4" rx="1.4"/>'
      + '<rect x="7.1" y="2.8" width="9.8" height="18.4" rx=".8" fill="currentColor" fill-opacity=".12" stroke="none"/>'
      + '<path d="M8.4 16.4l6.4-9" stroke-opacity=".22" stroke-width="1.2"/>'
      + '<path d="M10.6 2.5h2.8" stroke-width=".9" stroke-opacity=".6"/>'
      + '<circle cx="12" cy="4.2" r=".95" fill="currentColor" stroke="none"/>'
      + '<path d="M18.6 6.2v3.2M18.6 10.6v2.1" stroke-width="1.4"/>'
      + '<path d="M10.2 19.8h3.6" stroke-width="1.3"/></svg>',
    pc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">'
      + '<rect x="2.2" y="3.4" width="19.6" height="13.2" rx="1.7"/>'
      + '<rect x="3.5" y="4.7" width="17" height="9.4" rx=".7" fill="currentColor" fill-opacity=".12" stroke="none"/>'
      + '<circle cx="12" cy="4.1" r=".5" fill="currentColor" stroke="none"/>'
      + '<path d="M2.2 14.5h19.6" stroke-opacity=".45" stroke-width="1.1"/>'
      + '<path d="M10.5 16.6l-.5 3.6M13.5 16.6l.5 3.6M8.2 20.4h7.6"/></svg>',
    tablet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">'
      + '<rect x="4" y="2" width="16" height="20" rx="2.2"/>'
      + '<rect x="5.3" y="3.3" width="13.4" height="17.4" rx="1.2" fill="currentColor" fill-opacity=".12" stroke="none"/>'
      + '<circle cx="12" cy="2.65" r=".48" fill="currentColor" stroke="none"/>'
      + '<path d="M10 19.4h4" stroke-width="1.3"/></svg>',
    laptop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">'
      + '<rect x="4" y="4" width="16" height="11" rx="1.4"/>'
      + '<rect x="5.1" y="5.1" width="13.8" height="8.8" rx=".6" fill="currentColor" fill-opacity=".12" stroke="none"/>'
      + '<path d="M10.6 5.1h2.8v.8a.4.4 0 0 1-.4.4h-2a.4.4 0 0 1-.4-.4z" fill="currentColor" stroke="none"/>'
      + '<path d="M2 18.4h20l-1.5-2.6H3.5z" fill="currentColor" fill-opacity=".1"/>'
      + '<path d="M10.2 16.8h3.6" stroke-width="1.1"/></svg>'
  };
  var ICON_FOR = {
    iphone: [ICONS.iphone, '아이폰'], ipad: [ICONS.tablet, '아이패드'],
    'android-tablet': [ICONS.tablet, '안드로이드 태블릿'], android: [ICONS.galaxy, '갤럭시'],
    mac: [ICONS.laptop, '맥'], pc: [ICONS.pc, 'PC']
  };

  /* ── 단위 ② 그림 (데이터 → 캔버스) ────────────────────────────────────── */
  var INK = '#14181f', DIM = '#6b7280', FAINT = '#98a2b3', LINE = '#dfe3ea',
      SOFT_LINE = '#eef1f5', PANEL = '#f7f9fb', ACC = '#1659b8',
      FONT = 'PSShare, Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

  function el(tag, cls, css) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (css) n.style.cssText = css;
    return n;
  }
  function wonText(n) {
    if (typeof n === 'string') return n;
    return Number(n).toLocaleString('ko-KR') + '원';
  }
  function dateText(d) {
    var t = d ? new Date(d) : new Date();
    if (isNaN(t.getTime())) return String(d || '');
    return t.getFullYear() + '. ' + (t.getMonth() + 1) + '. ' + t.getDate() + '.';
  }
  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }
  function setFont(g, size, weight, color) {
    g.font = (weight || 400) + ' ' + size + 'px ' + FONT;
    g.fillStyle = color || INK;
    g.textBaseline = 'alphabetic';
  }
  function cut(g, text, maxW) {
    var s = String(text == null ? '' : text);
    if (g.measureText(s).width <= maxW) return s;
    while (s.length > 1 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s.replace(/\s+$/, '') + '…';
  }
  /* 글을 폭에 맞춰 줄바꿈. limit 줄을 넘으면 마지막 줄을 …로 끝낸다 */
  function wrap(g, text, maxW, limit) {
    var out = [], para = String(text == null ? '' : text).split(/\n/);
    for (var p = 0; p < para.length; p++) {
      var words = para[p].split(/\s+/), line = '';
      for (var i = 0; i < words.length; i++) {
        var tryLine = line ? line + ' ' + words[i] : words[i];
        if (g.measureText(tryLine).width <= maxW || !line) {
          line = tryLine;
        } else {
          out.push(line); line = words[i];
        }
      }
      out.push(line);
    }
    if (limit && out.length > limit) {
      out = out.slice(0, limit);
      g.fillStyle = g.fillStyle;
      var last = out[limit - 1];
      while (last.length > 1 && g.measureText(last + '…').width > maxW) last = last.slice(0, -1);
      out[limit - 1] = last.replace(/\s+$/, '') + '…';
    }
    return out;
  }
  function spaced(g, text, x, y, ls) {
    var cx = x, s = String(text || '');
    for (var i = 0; i < s.length; i++) { g.fillText(s[i], cx, y); cx += g.measureText(s[i]).width + ls; }
    return cx - x;
  }
  function blobOf(cv, type, q) {
    return new Promise(function (res) {
      try {
        cv.toBlob(function (b) { res(b); }, type || 'image/jpeg', q == null ? 0.94 : q);
      } catch (e) { res(null); }
    });
  }
  function dataUrlOf(cv, type, q) {
    try { return cv.toDataURL(type || 'image/jpeg', q == null ? 0.94 : q); } catch (e) { return ''; }
  }
  function loadImage(src, cors) {
    return new Promise(function (res) {
      if (!src) return res(null);
      var i = new Image();
      if (cors) i.crossOrigin = 'anonymous';
      var done = false;
      i.onload = function () { if (!done) { done = true; res(i); } };
      i.onerror = function () { if (!done) { done = true; res(null); } };
      i.src = src;
      setTimeout(function () { if (!done) { done = true; res(null); } }, 4000);
    });
  }
  /* 발행자 명함 — 사진이 있으면 사진, 없으면 글자만.
     카드 꼬리·A4 아래·PDF·/s/ 명함 저장이 같은 그림을 쓴다.
     기준: 과한 장식 없이 여백과 타이포 위계로, 포인트는 로즈 한 색만.
     (네이버·카카오 사원증처럼 흰 바탕 + 헤어라인 + 이름 크게 + 연락처 작게) */
  function badgeCanvas(s, W, H) {
    W = Math.round(W || 900); H = Math.round(H || 470);
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    var K = H / 470;                          /* 세로 기준으로 모든 치수를 맞춘다 */
    var M = Math.round(46 * K);

    /* 바탕 — 아주 옅은 종이빛, 위에서 아래로만 살짝 */
    var gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#FFFFFF'); gr.addColorStop(1, '#FBF8F3');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#E7E1D8'; g.lineWidth = Math.max(1, 1.2 * K);
    g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, W - g.lineWidth, H - g.lineWidth);
    /* 왼쪽 로즈 헤어라인 — 유일한 포인트 */
    g.fillStyle = '#8F4162'; g.fillRect(0, 0, Math.max(4, Math.round(6 * K)), H);

    var right = W - M;
    var hasPhoto = !!(s && s._img);
    /* 엠블럼 — 직원별 선화 초상(SH·HP). 없으면 로고 글자만. */
    var markD = (s && s._mark) ? Math.round(78 * K) : 0;
    var photoW = hasPhoto ? Math.round(178 * K) : 0;
    var contentRight = hasPhoto ? right - photoW - Math.round(34 * K) : right;

    /* 워드마크 — 로고(assets/logo-paris-serif.svg)와 같은 세리프 조판을 캔버스로 */
    var wmX = M;
    if (markD) {
      var mr = markD / 2, mcx = M + mr, mcy = M - 2 * K + mr;
      g.save();
      g.beginPath(); g.arc(mcx, mcy, mr, 0, Math.PI * 2); g.clip();
      g.fillStyle = '#FFFFFF'; g.fillRect(M, mcy - mr, markD, markD);
      g.drawImage(s._mark, M, mcy - mr, markD, markD);
      g.restore();
      g.beginPath(); g.arc(mcx, mcy, mr, 0, Math.PI * 2);
      g.strokeStyle = '#E2D8CE'; g.lineWidth = Math.max(1, 1.1 * K); g.stroke();
      wmX = M + markD + Math.round(18 * K);
    }
    var wmF = Math.max(13, Math.round(27 * K));
    g.fillStyle = '#2A2027';
    g.font = '700 ' + wmF + 'px Georgia, "Times New Roman", serif';
    var wmW = spaced(g, 'PARIS STUDIO', wmX, M + wmF, Math.max(2, 6.5 * K));
    g.fillStyle = '#B4577A'; g.fillRect(wmX + 1, M + wmF + 7 * K, Math.max(18, 58 * K), Math.max(1, 1.2 * K));
    g.fillStyle = '#8F4162'; g.font = 'italic 400 ' + Math.max(9, Math.round(14 * K)) + 'px Georgia, serif';
    g.fillText('maison de café', wmX + wmW + 10 * K, M + wmF + 6 * K);

    /* 오른쪽 위 — 사번 배지 */
    var pillF = Math.max(9, Math.round(15 * K));
    g.font = '700 ' + pillF + 'px ' + FONT;
    var pillTxt = (s && s.code) ? s.code : (s && s.emp_no) ? s.emp_no : 'PARIS';
    var pillW = g.measureText(pillTxt).width + 26 * K;
    g.strokeStyle = '#DCCFC6'; g.lineWidth = Math.max(1, 1.2 * K);
    rr(g, H > W ? right - pillW : right - pillW, M - 3 * K, pillW, 30 * K, 999); g.stroke();
    g.fillStyle = '#8F4162'; g.textAlign = 'center';
    g.fillText(pillTxt, right - pillW / 2, M + 18 * K);
    g.textAlign = 'left';

    /* 이름 · 직함 · 소속 */
    var nameF = Math.max(19, Math.round(hasPhoto ? 56 * K : 62 * K));
    var roleF = Math.max(10, Math.round(19 * K));
    var coF = Math.max(9, Math.round(13.5 * K));
    var nameY = M + wmF + Math.round(hasPhoto ? 128 * K : 96 * K);
    g.fillStyle = '#171417';
    g.font = '800 ' + nameF + 'px ' + FONT;
    g.fillText(cut(g, (s && s.name) || '', contentRight - M), M, nameY);

    g.fillStyle = '#8F4162';
    g.font = '700 ' + roleF + 'px ' + FONT;
    var role = (s && s.title) || '';
    g.fillText(cut(g, role, contentRight - M), M, nameY + Math.round(roleF * 1.7));
    g.fillStyle = '#7A7480';
    g.font = '400 ' + coF + 'px ' + FONT;
    g.fillText(cut(g, 'PARIS STUDIO · 파리(PARIS)', contentRight - M), M, nameY + Math.round(roleF * 1.7 + coF * 2));

    /* 사진 — 있으면 오른쪽 위에 조용히 */
    if (hasPhoto) {
      var ph = Math.round(232 * K), pw = Math.round(photoW), px = right - pw, py = Math.round(96 * K);
      rr(g, px, py, pw, ph, Math.round(8 * K)); g.save(); g.clip();
      var ir = s._img.width / s._img.height, r2 = pw / ph, sw, sh, sx, sy;
      if (ir > r2) { sh = s._img.height; sw = sh * r2; sx = (s._img.width - sw) / 2; sy = 0; }
      else { sw = s._img.width; sh = sw / r2; sx = 0; sy = (s._img.height - sh) * 0.16; }
      g.drawImage(s._img, sx, sy, sw, sh, px, py, pw, ph);
      g.restore();
      g.strokeStyle = '#E7E1D8'; g.lineWidth = Math.max(1, 1.2 * K);
      rr(g, px, py, pw, ph, Math.round(8 * K)); g.stroke();
    } else {
      /* 사진이 없을 때 — 큰 세리프 P 를 아주 옅게. 빈 칸이 아니라 여백으로 보이게 */
      g.fillStyle = '#F3EEE6';
      g.font = '700 ' + Math.round(210 * K) + 'px Georgia, "Times New Roman", serif';
      g.textAlign = 'right';
      g.fillText('P', right, H * 0.62);
      g.textAlign = 'left';
    }

    /* 아래 — 헤어라인, 연락처 */
    var lineY = H - Math.round(112 * K);
    g.fillStyle = '#EDE7DE'; g.fillRect(M, lineY, W - M * 2, Math.max(1, 1.2 * K));
    var metaF = Math.max(9, Math.round(14 * K));
    var smallF = Math.max(8, Math.round(12 * K));
    var y1 = lineY + Math.round(34 * K);
    g.fillStyle = '#2A2027'; g.font = '700 ' + Math.round(17 * K) + 'px ' + FONT;
    if (s && s.phone) g.fillText(prettyPhone(s.phone), M, y1);
    if (s && s.email) {
      g.fillStyle = '#5D5763'; g.font = '400 ' + metaF + 'px ' + FONT;
      g.fillText(cut(g, s.email, W * 0.46), M + Math.round(W * 0.30), y1);
    }
    g.fillStyle = '#8F4162'; g.textAlign = 'right'; g.font = '700 ' + smallF + 'px ' + FONT;
    var tag = [];
    if (s && s.emp_no) tag.push('사번 ' + s.emp_no);
    g.fillText(tag.join(' · '), right, y1);
    g.textAlign = 'left';
    g.fillStyle = '#7A7480'; g.font = '400 ' + smallF + 'px ' + FONT;
    g.fillText(cut(g, (s && s.address) || '서울 양천구 목동중앙북로 33-20, 1층 2호', W - M * 2), M, lineY + Math.round(64 * K));
    return cv;
  }

  function prettyPhone(s) {
    var d = String(s || '').replace(/[^0-9]/g, '');
    if (d.length === 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    if (d.length === 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    return s || '';
  }

  /* 3:4 카드 — 카톡 말풍선이 받아 주는 가장 긴 세로 비율(2:1~3:4)의 끝.
     같은 폭에서 가장 크게 보이고, 1:1로 잘려도 품목·금액이 살아남는다. */
  var CARD_W = 900, CARD_H = 1200, CARD_SCALE = 1.5;
  var BADGE_W = 900, BADGE_H = 470;   /* 명함은 따로 한 장 — 견적서 카드에 합치지 않는다 */
  function cardCanvas(data) {
    var d = data || {};
    /* 두 번 그린다 — ① 빈틈 없이 그려 끝 위치를 재고 ② 남는 세로 공간을 사이사이에 고르게 나눠
       카드가 위에 몰리거나 아래가 비지 않게 한다. */
    var probe = document.createElement('canvas');
    probe.width = 9; probe.height = 12;
    var endY = drawCardBody(probe.getContext('2d'), d, 0, true);
    var footerH = d.badge ? 196 : 150;
    var spare = Math.max(0, (CARD_H - footerH - 28) - endY);
    var gaps = Math.min(46, spare / 5);

    var cv = document.createElement('canvas');
    cv.width = Math.round(CARD_W * CARD_SCALE);
    cv.height = Math.round(CARD_H * CARD_SCALE);
    var g = cv.getContext('2d');
    g.scale(CARD_SCALE, CARD_SCALE);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, CARD_W, CARD_H);
    drawCardBody(g, d, gaps, false);
    drawCardFooter(g, d, footerH);
    return cv;
  }

  function drawCardFooter(g, d, footerH) {
    var M = 56, W = CARD_W;
    var fy = CARD_H - footerH;
    g.fillStyle = PANEL; g.fillRect(0, fy, W, footerH);
    g.fillStyle = LINE; g.fillRect(0, fy, W, 1);
    if (d.badge && d.badgeInCard) {
      var b = d.badge || {};
      var bx = M, rowY = fy + 30;
      if (b._img) {
        var iw = 66, ih = 82;
        rr(g, bx, rowY, iw, ih, 10); g.save(); g.clip();
        var ir = b._img.width / b._img.height, r2 = iw / ih, sw, sh, sx, sy;
        if (ir > r2) { sh = b._img.height; sw = sh * r2; sx = (b._img.width - sw) / 2; sy = 0; }
        else { sw = b._img.width; sh = sw / r2; sx = 0; sy = (b._img.height - sh) * 0.18; }
        g.drawImage(b._img, sx, sy, sw, sh, bx, rowY, iw, ih);
        g.restore();
        g.strokeStyle = LINE; g.lineWidth = 1; rr(g, bx, rowY, iw, ih, 10); g.stroke();
        bx += iw + 16;
      }
      setFont(g, 26, 700, INK);
      g.fillText(cut(g, b.name || '', 400), bx, rowY + 32);
      setFont(g, 15, 700, '#8F4162');
      g.fillText(cut(g, b.title || '', 400), bx, rowY + 56);
      setFont(g, 14, 400, DIM);
      var bits = [];
      if (b.emp_no) bits.push('사번 ' + b.emp_no);
      if (b.code) bits.push(b.code);
      g.fillText(cut(g, bits.join(' · '), 400), bx, rowY + 78);
      if (b.phone) {
        setFont(g, 17, 700, INK); g.textAlign = 'right';
        g.fillText(prettyPhone(b.phone), W - M, rowY + 38); g.textAlign = 'left';
      }
    } else {
      setFont(g, 22, 700, INK); spaced(g, d.brand || 'PARIS STUDIO', M, fy + 46, 1.6);
      setFont(g, 15, 400, '#4a5260'); g.textAlign = 'right';
      g.fillText(cut(g, d.contact || '', W / 2), W - M, fy + 44); g.textAlign = 'left';
    }
    if (d.footerNote) {
      setFont(g, 14.5, 400, FAINT);
      g.fillText(cut(g, d.footerNote, W - M * 2), M, fy + footerH - 26);
    }
  }

  /* 본문 — 빈틈(gap)을 인자로 받아 같은 그림을 두 번 그릴 수 있게 한다 */
  function drawCardBody(g, d, gap, measureOnly) {
    var M = 56, W = CARD_W;
    g.fillStyle = '#ffffff'; if (!measureOnly) g.fillRect(0, 0, W, CARD_H);

    /* 머리띠 */
    g.fillStyle = INK; g.fillRect(0, 0, W, 132);
    setFont(g, 31, 700, '#ffffff');
    spaced(g, d.brand || 'PARIS STUDIO', M, 62, 2.4);
    setFont(g, 15, 400, FAINT); g.fillText(cut(g, d.brandSub || '', 380), M, 92);
    /* 오른쪽 글자는 끝을 오른쪽 여백에 맞춘다 */
    var qw = 0;
    setFont(g, 17, 700, '#dfe3ea');
    for (var qi = 0; qi < 'QUOTATION'.length; qi++) qw += g.measureText('QUOTATION'[qi]).width + 3;
    (function () {
      var x = W - M - qw + 3, s2 = 'QUOTATION';
      for (var i = 0; i < s2.length; i++) { g.fillText(s2[i], x, 54); x += g.measureText(s2[i]).width + 3; }
    })();
    setFont(g, 15, 400, FAINT); g.textAlign = 'right';
    g.fillText('발행일 ' + dateText(d.date), W - M, 90); g.textAlign = 'left';

    var y = 132;
    y += 78 + gap * 0.6;
    /* 제목 */
    setFont(g, 62, 700, INK); g.fillText(d.docTitle || '견적서', M, y);
    if (d.docTag) {
      setFont(g, 16, 700, ACC);
      var tagW = g.measureText(d.docTag).width + 32;
      g.fillStyle = '#f1f7fe'; rr(g, W - M - tagW, y - 30, tagW, 34, 999); g.fill();
      g.strokeStyle = '#d6e6fa'; g.lineWidth = 1.5; rr(g, W - M - tagW, y - 30, tagW, 34, 999); g.stroke();
      g.fillStyle = ACC; g.textAlign = 'center';
      g.fillText(d.docTag, W - M - tagW / 2, y - 7);
      g.textAlign = 'left';
    }
    y += 20;
    g.fillStyle = INK; g.fillRect(M, y, W - M * 2, 2);

    /* 받는 분 */
    y += 44;
    if (d.to) {
      setFont(g, 17, 700, DIM); g.fillText(d.toLabel || '받는 분', M, y);
      setFont(g, 32, 700, INK); g.fillText(cut(g, d.to, W - M * 2 - 110), M + 108, y);
      y += 36;
    }
    if (d.subtitle) {
      setFont(g, 16.5, 400, DIM);
      var sub = wrap(g, d.subtitle, W - M * 2, 2);
      for (var s = 0; s < sub.length; s++) { g.fillText(sub[s], M, y); y += 24; }
    }

    /* 품목 표 */
    y += 26 + gap * 0.4;
    setFont(g, 16, 700, DIM);
    g.fillText('품목', M, y);
    g.textAlign = 'right'; g.fillText('금액', W - M, y); g.textAlign = 'left';
    y += 10;
    g.fillStyle = LINE; g.fillRect(M, y, W - M * 2, 1);
    y += 6;

    var rows = (d.rows || []).slice(0, 5);
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r] || {};
      var disc = row.kind === 'discount';
      y += (disc ? 26 : 34) + gap * 0.25;
      setFont(g, disc ? 23 : 29, 700, disc ? ACC : INK);
      g.fillText(cut(g, row.name, W - M * 2 - 210), M, y);
      g.textAlign = 'right'; g.fillText(cut(g, row.amount, 200), W - M, y); g.textAlign = 'left';
      if (row.desc) {
        y += disc ? 22 : 28;
        setFont(g, disc ? 15.5 : 17, 400, disc ? '#7b8aa0' : DIM);
        var lines = wrap(g, row.desc, W - M * 2 - 140, 2);
        for (var l = 0; l < lines.length; l++) { g.fillText(lines[l], M, y); if (l < lines.length - 1) y += 24; }
      }
      y += 14 + gap * 0.2;
      if (!disc) { g.fillStyle = SOFT_LINE; g.fillRect(M, y, W - M * 2, 1); }
    }

    /* 합계 */
    y += 26 + gap * 0.6;
    g.fillStyle = INK; g.fillRect(M, y - 18, W - M * 2, 2);
    y += 14;
    setFont(g, 20, 700, INK); g.fillText(d.totalLabel || '합계', M, y);
    var amt = wonText(d.total);
    setFont(g, 60, 700, INK);
    var amtW = g.measureText(amt).width, amtSize = 62;
    if (amtW > W - M * 2 - 220) { amtSize = Math.max(34, Math.floor(60 * (W - M * 2 - 220) / amtW)); setFont(g, amtSize, 700, INK); }
    g.textAlign = 'right'; g.fillText(amt, W - M - 6, y + 22); g.textAlign = 'left';
    y += 44;
    if (d.totalSub) { setFont(g, 16, 400, DIM); g.fillText(d.totalSub, M, y + 4); }
    y += 30;
    if (d.totalNote) {
      setFont(g, 16.5, 400, DIM); g.textAlign = 'right';
      g.fillText(cut(g, d.totalNote, W - M * 2), W - M, y); g.textAlign = 'left';
    }

    /* 회색 안내 상자 */
    if (d.info && d.info.length) {
      y += 30 + gap * 0.4;
      var boxH = 20 + d.info.length * 30 + 6;
      g.fillStyle = PANEL; rr(g, M, y, W - M * 2, boxH, 14); g.fill();
      g.strokeStyle = SOFT_LINE; g.lineWidth = 1; rr(g, M, y, W - M * 2, boxH, 14); g.stroke();
      var iy = y + 34;
      for (var k = 0; k < d.info.length; k++) {
        var it = d.info[k] || {};
        setFont(g, 14.5, 700, DIM); g.fillText(cut(g, it.label || '', 92), M + 22, iy);
        setFont(g, 17, 400, '#333b47');
        g.fillText(cut(g, it.value || '', W - M * 2 - 130), M + 114, iy);
        iy += 30;
      }
      y += boxH;
    }

    /* 안내 글 — 남는 자리에 맞춰 세 줄까지만 */
    if (d.memo) {
      var room = (CARD_H - 150 - 20) - (y + 26);
      var maxLines = Math.max(0, Math.min(3, Math.floor((room - 22) / 25)));
      if (maxLines > 0) {
        y += 26 + gap * 0.5;
        g.fillStyle = SOFT_LINE; g.fillRect(M, y - 18, W - M * 2, 1);
        setFont(g, 17, 700, INK); g.fillText('안내', M, y + 8);
        setFont(g, 17, 400, '#4a5260');
        var memo = wrap(g, d.memo, W - M * 2, maxLines);
        var my = y + 34;
        for (var m = 0; m < memo.length; m++) { g.fillText(memo[m], M, my); my += 27; }
        y = my;
      }
    }
    return y;
  }

  /* A4 문서 — 아이폰 공유 시트·이미지 저장·PDF 대신 쓰는 원본 그림.
     좌표는 A4 비율(930×1316)로 잡고 2배로 그려 선명하게 내보낸다. */
  var A4_W = 930, A4_H = 1316, A4_SCALE = 2;
  function a4Canvas(data) {
    var d = data || {};
    var cv = document.createElement('canvas');
    cv.width = A4_W * A4_SCALE; cv.height = A4_H * A4_SCALE;
    var g = cv.getContext('2d');
    g.scale(A4_SCALE, A4_SCALE);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, A4_W, A4_H);

    var M = 64, W = A4_W, right = W - M, CW = W - M * 2, y = 70;
    setFont(g, 22, 700, INK); spaced(g, d.brand || 'PARIS STUDIO', M, y, 1.4);
    setFont(g, 11, 400, DIM); g.fillText(d.brandSub || '', M, y + 18);
    /* 오른쪽 글자는 폭을 재서 오른쪽 여백에 끝을 맞춘다 */
    setFont(g, 12, 700, DIM);
    var qw2 = 0, QS = 'QUOTATION';
    for (var qq = 0; qq < QS.length; qq++) qw2 += g.measureText(QS[qq]).width + 2;
    (function () { var x = right - qw2 + 2; for (var i = 0; i < QS.length; i++) { g.fillText(QS[i], x, y - 4); x += g.measureText(QS[i]).width + 2; } })();
    g.textAlign = 'right';
    setFont(g, 11, 400, DIM); g.fillText('발행일 ' + dateText(d.date), right, y + 14);
    g.textAlign = 'left';
    y += 36; g.fillStyle = INK; g.fillRect(M, y, CW, 2);

    /* 받는 분 / 보내는 분 */
    y += 34;
    setFont(g, 11, 400, DIM); g.fillText(d.toLabel || '받는 분', M, y);
    setFont(g, 18, 700, INK); g.fillText(d.to || '받는 분 성함', M + 72, y + 1);
    y += 22;
    var meta = d.meta || [];
    for (var i = 0; i < meta.length; i++) {
      var mt = meta[i] || {};
      setFont(g, 11, 400, DIM); g.fillText(mt.label || '', M, y);
      setFont(g, 12, 400, INK); g.fillText(cut(g, mt.value || '', CW - 80), M + 72, y);
      y += 18;
    }

    /* 표제 */
    y += 24;
    setFont(g, 26, 700, INK); g.fillText(d.docTitleFull || d.docTitle || '견적서', M, y);
    y += 22;
    if (d.subtitle) { setFont(g, 12, 400, DIM); g.fillText(cut(g, d.subtitle, CW), M, y); y += 10; }

    /* 품목 표 */
    y += 12;
    g.fillStyle = '#f4f7fb'; g.fillRect(M, y, CW, 24);
    setFont(g, 11, 700, DIM);
    g.fillText('품목', M + 10, y + 16);
    g.textAlign = 'right'; g.fillText('금액', right - 10, y + 16); g.textAlign = 'left';
    y += 24;
    var rows = d.rows || [];
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r] || {}, disc = row.kind === 'discount';
      y += 22;
      setFont(g, disc ? 12 : 14, disc ? 400 : 700, disc ? ACC : INK);
      g.fillText(cut(g, row.name, CW - 200), M + 10, y);
      g.textAlign = 'right'; g.fillText(cut(g, row.amount, 190), right - 10, y); g.textAlign = 'left';
      if (row.desc) {
        y += 15;
        setFont(g, 11, 400, DIM);
        var lines = wrap(g, row.desc, CW - 230, 3);
        for (var l = 0; l < lines.length; l++) { g.fillText(lines[l], M + 10, y); if (l < lines.length - 1) y += 15; }
      }
      y += 8;
      g.fillStyle = LINE; g.fillRect(M, y, CW, 1);
    }

    /* 합계 */
    y += 30;
    setFont(g, 12, 400, DIM); g.fillText(d.totalLabel || '합계 (부가세 포함)', M, y);
    setFont(g, 26, 700, INK); g.textAlign = 'right';
    g.fillText(wonText(d.total), right, y + 3); g.textAlign = 'left';
    y += 22;
    if (d.totalNote) { setFont(g, 11, 400, DIM); g.fillText(cut(g, d.totalNote, CW), M, y); y += 16; }
    if (d.info && d.info.length) {
      for (var k = 0; k < d.info.length; k++) {
        var it = d.info[k] || {};
        setFont(g, 11, 400, DIM); g.fillText((it.label || '') + '  ', M, y);
        setFont(g, 11, 400, '#3c4350'); g.fillText(cut(g, it.value || '', CW - 120), M + 66, y);
        y += 16;
      }
    }

    /* 안내 */
    if (d.memo) {
      y += 14; setFont(g, 12, 700, INK); g.fillText('안내', M, y);
      y += 16; setFont(g, 12, 400, '#3c4350');
      var memo = wrap(g, d.memo, CW, 6);
      for (var m2 = 0; m2 < memo.length; m2++) { g.fillText(memo[m2], M, y); y += 17; }
    }

    /* 유의 문구 */
    var notes = d.notes || [];
    if (notes.length) {
      y += 16; g.fillStyle = LINE; g.fillRect(M, y, CW, 1); y += 20;
      for (var n = 0; n < notes.length; n++) {
        var nt = notes[n] || {};
        setFont(g, 10.5, 700, INK); g.fillText(nt.title || '', M, y); y += 14;
        setFont(g, 9.5, 400, '#5b6270');
        var nl = wrap(g, nt.body || '', CW, 4);
        for (var q = 0; q < nl.length; q++) { g.fillText(nl[q], M, y); y += 13; }
        y += 10;
      }
    }

    /* 발행자 한 줄 — 명함 그림은 따로 보내므로 여기엔 글자로만 */
    if (d.badge) {
      var b1 = d.badge, tag = [];
      if (b1.name) tag.push(b1.name + (b1.title ? ' ' + b1.title : ''));
      if (b1.emp_no) tag.push('사번 ' + b1.emp_no);
      if (b1.code) tag.push(b1.code);
      if (b1.phone) tag.push(prettyPhone(b1.phone));
      setFont(g, 11, 400, '#5b6270');
      g.fillText(cut(g, '발행자  ' + tag.join(' · '), CW), M, A4_H - 118);
    }

    /* 꼬리 */
    var fy = A4_H - 96;
    g.fillStyle = LINE; g.fillRect(M, fy, CW, 1);
    setFont(g, 11, 700, INK); g.fillText(d.brand || 'PARIS STUDIO', M, fy + 22);
    setFont(g, 10, 400, DIM); g.fillText(cut(g, d.contact || '', CW), M, fy + 38);
    g.textAlign = 'right'; setFont(g, 10, 400, DIM);
    g.fillText(cut(g, d.contactRight || '', CW / 2), right, fy + 22); g.textAlign = 'left';

    /* 발행자 명함 — 따로 보내는 경우가 많아 기본은 넣지 않는다(badgeInA4:true 로만) */
    if (d.badge && d.badgeInA4) {
      var bc = badgeCanvas(d.badge, 900, 470);
      var biw = CW, bih = biw * (470 / 900);
      if (fy - 40 - bih > y + 10) {
        setFont(g, 9.5, 400, DIM);
        g.fillText('발행자 명함 — 이 견적서는 사번 ' + ((d.badge.emp_no || '') + (d.badge.code ? '·' + d.badge.code : '')) + ' 로 발행했습니다.',
          M, fy - 26 - bih - 10);
        g.drawImage(bc, M, fy - 24 - bih, biw, bih);
        g.strokeStyle = LINE; g.lineWidth = 1; g.strokeRect(M, fy - 24 - bih, biw, bih);
      }
    }
    return cv;
  }

  /* 사진을 받아 두는 층 — 캔버스에 넣기 전에 미리 불러 둔다(CORS 실패하면 사진만 뺀다) */
  async function withImages(data) {
    var d = Object.assign({}, data || {});
    if (d.badge) {
      var b = Object.assign({}, d.badge);
      if (b.photo && !b._img) b._img = await loadImage(b.photo, true);
      if (b.mark && !b._mark) b._mark = await loadImage(b.mark, false);
      d.badge = b;
    }
    return d;
  }
  /* 글꼴 — 페이지가 쓰는 한글 글꼴을 캔버스에도 그대로 쓴다.
     fontUrl: 'x.woff' 또는 {regular:'x.woff', bold:'y.woff'} */
  async function ensureFont(src) {
    if (!src || !document.fonts) return;
    var reg = typeof src === 'string' ? src : (src.regular || src.bold || '');
    var bold = typeof src === 'string' ? src : (src.bold || src.regular || '');
    try {
      var st = document.getElementById('ps-share-font');
      if (!st) {
        st = document.createElement('style'); st.id = 'ps-share-font';
        st.textContent = (reg ? '@font-face{font-family:PSShare;src:url("' + reg + '") format("woff");font-weight:400;font-display:swap}' : '')
          + (bold ? '@font-face{font-family:PSShare;src:url("' + bold + '") format("woff");font-weight:700;font-display:swap}' : '');
        document.head.appendChild(st);
      }
      await Promise.race([
        Promise.all([document.fonts.load('700 20px PSShare'), document.fonts.load('400 20px PSShare')]),
        new Promise(function (r) { setTimeout(r, 1500); })
      ]);
    } catch (e) {}
  }

  var IMG = {
    card: async function (data) {
      var d = await withImages(data);
      return blobOf(cardCanvas(d), 'image/jpeg', 0.94);
    },
    cardCanvas: cardCanvas,
    a4: async function (data) {
      var d = await withImages(data);
      return blobOf(a4Canvas(d), 'image/jpeg', 0.92);
    },
    a4Canvas: a4Canvas,
    badge: async function (staff) {
      var s = Object.assign({}, staff || {});
      if (s.photo && !s._img) s._img = await loadImage(s.photo, true);
      if (s.mark && !s._mark) s._mark = await loadImage(s.mark, false);
      return blobOf(badgeCanvas(s, BADGE_W, BADGE_H), 'image/jpeg', 0.94);
    },
    badgeDataUrl: function (staff, w, h) {
      var s = Object.assign({}, staff || {});
      if (s.photo && !s._img) {
        var img = new Image(); img.crossOrigin = 'anonymous';
        try { img.src = s.photo; } catch (e) {}
        if (img.complete && img.naturalWidth) s._img = img;
      }
      return dataUrlOf(badgeCanvas(s, w || 1200, h || 240));
    },
    cutA4: function (blob) {           /* A4 그림을 3:4 안에 통째로 넣는다(자르지 않음) */
      return new Promise(function (res) {
        loadImage(URL.createObjectURL(blob), false).then(function (im) {
          if (!im) return res(null);
          var cv = document.createElement('canvas');
          cv.width = Math.round(CARD_W * CARD_SCALE); cv.height = Math.round(CARD_H * CARD_SCALE);
          var g = cv.getContext('2d');
          g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height);
          var k = Math.min(cv.width / im.width, cv.height / im.height);
          var w = im.width * k, h = im.height * k;
          g.imageSmoothingQuality = 'high';
          g.drawImage(im, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
          blobOf(cv, 'image/jpeg', 0.94).then(res);
        });
      });
    }
  };

  /* ── 단위 ③ 카카오 (SDK 하나만 아는 층) ──────────────────────────────── */
  var KAKAO_KEY = '44690e699bc89fb784b41b60d02aeb84';   /* 파리 스튜디오 앱 1670934 — 공개돼도 되는 JavaScript 키 */
  var KAKAO_SDK = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js';
  var KQ = [], KBUSY = false;

  function kakaoKey(opt) {
    try { if (opt && opt.key) return String(opt.key); } catch (e) {}
    try { if (root.PARIS_KAKAO_KEY) return String(root.PARIS_KAKAO_KEY); } catch (e) {}
    var m = document.querySelector('meta[name="kakao-js-key"]');
    if (m) return String(m.getAttribute('content') || '').trim();
    return KAKAO_KEY;
  }
  function kakaoReady() {
    var K = root.Kakao;
    return !!(K && K.Share && K.isInitialized && K.isInitialized());
  }
  function loadKakao(cb, opt) {
    cb = cb || function () {};
    if (kakaoReady()) return cb(true);
    var sdk = (opt && opt.sdk) || KAKAO_SDK;
    KQ.push(cb);
    if (KBUSY) return;
    KBUSY = true;
    function finish(ok) {
      var list = KQ; KQ = []; KBUSY = false;
      for (var i = 0; i < list.length; i++) { try { list[i](ok); } catch (e) {} }
    }
    function init() {
      try { if (root.Kakao && !root.Kakao.isInitialized()) root.Kakao.init(kakaoKey(opt)); } catch (e) {}
      finish(kakaoReady());
    }
    if (root.Kakao) return init();
    var t = document.createElement('script');
    t.src = sdk; t.async = true;
    t.onload = init;
    t.onerror = function () { finish(false); };
    document.head.appendChild(t);
    setTimeout(function () { if (KBUSY) finish(kakaoReady()); }, 7000);
  }
  /* 그림을 카카오 서버에 올리고 주소를 받는다. SDK 는 file 을 목록으로 받는다 —
     하나만 넘기면 'there is nothing to upload' 로 거절된다. */
  function upload(blob, name) {
    return new Promise(function (res, rej) {
      if (!(root.Kakao && root.Kakao.Share && root.Kakao.Share.uploadImage)) return rej(new Error('no uploadImage'));
      var f;
      try { f = new File([blob], (name || 'card') + '.jpg', { type: 'image/jpeg' }); }
      catch (e) { return rej(e); }
      root.Kakao.Share.uploadImage({ file: [f] }).then(function (r) {
        var o = r && r.infos && r.infos.original ? r.infos.original : null;
        if (!o || !o.url) return rej(new Error('no url'));
        res(o);
      })['catch'](rej);
    });
  }
  /* 그림 카드(feed) — 그림의 실제 가로·세로를 반드시 같이 넘긴다.
     카톡은 이 값으로 카드 비율을 정하고, 없으면 1:1로 보고 가운데를 잘라 낸다. */
  function sendFeed(o, w, h, d) {
    var link = { mobileWebUrl: d.link, webUrl: d.link };
    var payload = {
      objectType: 'feed',
      content: {
        title: d.cardTitle || ((d.docTitle || '문서') + ' · ' + (d.brand || 'PARIS STUDIO')),
        description: d.cardDesc || d.message || '',
        imageUrl: o.url,
        imageWidth: Math.round(w || o.width || CARD_W),
        imageHeight: Math.round(h || o.height || CARD_H),
        link: link
      },
      buttons: [{ title: d.buttonTitle || '자세히 보기', link: link }]
    };
    log('kakao-feed', { imageUrl: payload.content.imageUrl, imageWidth: payload.content.imageWidth, imageHeight: payload.content.imageHeight, description: payload.content.description });
    root.Kakao.Share.sendDefault(payload);
  }
  /* 명함 한 장을 따로 보낸다 — 견적서 카드에 작게 합치지 않고 크게 한 장 */
  function sendBadgeFeed(o, w, h, d) {
    var link = { mobileWebUrl: d.badgeLink || d.link, webUrl: d.badgeLink || d.link };
    var b = d.badge || {};
    var payload = {
      objectType: 'feed',
      content: {
        title: (((b.name || '') + ' ' + (b.title || '')).trim() || '명함') + ' · PARIS STUDIO',
        description: '연락처와 사번이 담긴 명함입니다.' + (b.phone ? ' ' + b.phone : ''),
        imageUrl: o.url,
        imageWidth: Math.round(w || o.width || BADGE_W),
        imageHeight: Math.round(h || o.height || BADGE_H),
        link: link
      },
      buttons: [{ title: '명함 보기', link: link }]
    };
    log('kakao-badge', { imageUrl: payload.content.imageUrl, w: payload.content.imageWidth, h: payload.content.imageHeight });
    root.Kakao.Share.sendDefault(payload);
  }
  function sendText(d) {
    var link = { mobileWebUrl: d.link, webUrl: d.link };
    var payload = {
      objectType: 'text',
      text: d.message || '',
      link: link,
      buttons: [{ title: d.buttonTitle || '자세히 보기', link: link }]
    };
    log('kakao-text', { text: payload.text });
    root.Kakao.Share.sendDefault(payload);
  }
  function log(kind, payload) {
    try {
      (root.__psShareLog = root.__psShareLog || []).push(Object.assign({ kind: kind, at: Date.now() }, payload));
    } catch (e) {}
  }

  /* ── 단위 ④ 붙이기 (버튼 + 순서 + 폴백) ──────────────────────────────── */
  var CSS_ID = 'ps-share-css';
  function injectCss() {
    if (document.getElementById(CSS_ID)) return;
    var s = document.createElement('style');
    s.id = CSS_ID;
    s.textContent = [
      '.ps-share-bar{display:flex;gap:8px;justify-content:flex-end;align-items:center}',
      '.ps-share-bar.float{position:absolute;right:0;bottom:calc(100% + 10px);z-index:30}',
      '.ps-kbtn{height:38px;display:inline-flex;align-items:center;justify-content:center;padding:0 16px;',
      '  border-radius:999px;border:0;cursor:pointer;background:' + INK + ';color:#fff;font:inherit;',
      '  font-size:12px;font-weight:800;letter-spacing:-.2px;box-shadow:0 2px 10px rgba(17,24,39,.16);',
      '  white-space:nowrap;-webkit-tap-highlight-color:transparent}',
      '.ps-kbtn:active{transform:translateY(1px)}',
      '.ps-kbtn[disabled]{opacity:.7}',
      '.ps-kbtn.ghost{background:#fff;color:#333B47;border:1px solid #E6E9EE;box-shadow:none}',
      '.ps-kbtn .dev{display:inline-flex;align-items:center;margin-right:7px}',
      '.ps-kbtn .dev svg{width:19px;height:19px;display:block}',
      '.ps-share-status{font-size:11px;letter-spacing:-.1px;color:#14609F;min-height:16px;margin:8px 0 0;text-align:center}',
      '@media (max-width:520px){.ps-share-bar.float{position:static;margin:0 0 8px}',
      '  .ps-share-bar{width:100%}.ps-share-bar .ps-kbtn{flex:1;width:auto;padding:0 8px}}',
      'body.view .ps-kbtn.main{display:none}',
      '@media print{.ps-share-bar,.ps-share-status{display:none!important}}',
      /* 그림 보기 — 카톡 안에서는 파일 저장이 막혀 있어 화면에 띄워 길게 눌러 저장한다 */
      '.ps-view{position:fixed;inset:0;z-index:80;background:rgba(17,22,29,.92);display:flex;align-items:flex-start;',
      '  justify-content:center;padding:calc(env(safe-area-inset-top) + 14px) 12px calc(env(safe-area-inset-bottom) + 14px);overflow:auto}',
      '.ps-view[hidden]{display:none}',
      '.ps-view .box{width:100%;max-width:520px;background:#fff;border-radius:14px;padding:12px 12px 14px}',
      '.ps-view .t{font-size:11px;font-weight:800;letter-spacing:.4px;color:#6B7583;margin:0 0 8px;text-align:center}',
      '.ps-view img{display:block;width:100%;height:auto;border:1px solid #E6E9EE;border-radius:8px;background:#fff;',
      '  -webkit-touch-callout:default;-webkit-user-select:auto}',
      '.ps-view .d{font-size:11.5px;line-height:1.7;color:#333B47;letter-spacing:-.2px;margin:10px 0 0;text-align:center;word-break:keep-all}',
      '.ps-view .row{display:flex;gap:8px;margin:10px 0 0}',
      '.ps-view .row button{flex:1;height:44px;border-radius:10px;border:1px solid #C9D0DA;background:#fff;color:#333B47;',
      '  font:inherit;font-size:13px;font-weight:800;letter-spacing:-.2px;cursor:pointer}',
      '.ps-view .row button.main{background:#11161D;border-color:#11161D;color:#fff}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function mount(host, data) {
    if (!host) throw new Error('ParisShareCard.mount: 붙일 자리(el)가 없습니다');
    injectCss();
    var d = Object.assign({}, data || {});
    var dev = device();
    var opts = d;

    /* 자리 만들기 — 부모가 position:relative 면 버튼이 문서 위에 뜬다 */
    var bar = el('div', 'ps-share-bar');
    if (d.float !== false) {
      var pcs = root.getComputedStyle ? root.getComputedStyle(host).position : '';
      if (pcs === 'static' || !pcs) {
        try { host.style.position = 'relative'; } catch (e) {}
      }
      bar.className = 'ps-share-bar float';
    }
    /* 좁은 화면에서는 버튼이 문서 위에 오도록 자리 맨 앞에 꽂는다(넓은 화면은 absolute 로 떠 있다) */
    host.insertBefore(bar, host.firstChild);

    var statusEl = null;
    if (d.status) statusEl = typeof d.status === 'string' ? document.querySelector(d.status) : d.status;
    if (!statusEl) {
      statusEl = el('p', 'ps-share-status');
      statusEl.setAttribute('role', 'status');
      statusEl.setAttribute('aria-live', 'polite');
      host.appendChild(statusEl);
    }
    var msgTimer = null;
    function msg(t, ms) {
      if (d.onStatus) { try { d.onStatus(t || '', ms); } catch (e) {} }
      if (!statusEl) return;
      statusEl.textContent = t || '';
      clearTimeout(msgTimer);
      if (t) msgTimer = setTimeout(function () { statusEl.textContent = ''; }, ms || 6000);
    }

    /* 버튼 — 기기마다 아이콘과 문구가 다르고, 문구는 모두 '카톡 공유' */
    var defs = d.buttons || [{ id: 'kakao', label: '카톡 공유', kind: 'kakao' }];
    var btns = {};
    defs.forEach(function (def) {
      if (def.hidden) return;
      var b = el('button', 'ps-kbtn' + (def.ghost ? ' ghost' : ' main') + (def.cls ? ' ' + def.cls : ''));
      b.type = 'button';
      var icon = def.kind === 'kakao' ? (ICON_FOR[dev.kind] || [ICONS.pc, 'PC']) : null;
      if (icon) {
        var s = el('span', 'dev');
        s.setAttribute('aria-hidden', 'true');
        s.innerHTML = icon[0];
        b.appendChild(s);
        b._psIcon = icon[0];
        b.title = icon[1];
      }
      b.appendChild(document.createTextNode(def.label || '카톡 공유'));
      b._psLabel = (b.textContent || '').trim();
      b.addEventListener('click', function () {
        if (b.disabled) return;
        if (def.kind === 'kakao') return shareFrom(b);
        if (def.kind === 'badge') return shareBadge(b);
        if (def.kind === 'back') return back(b);
        if (def.kind === 'image') return controller.openImage();
        if (def.kind === 'copy') return controller.copyLink();
        if (def.kind === 'fn' && typeof def.onClick === 'function') { try { def.onClick(controller, b); } catch (e) {} }
      });
      bar.appendChild(b);
      if (def.needBadge) b.hidden = true;
      btns[def.id || def.kind] = b;
    });

    function setLabel(b, txt) {
      if (!b) return;
      b.innerHTML = '';
      if (b._psIcon) { var s = el('span', 'dev'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = b._psIcon; b.appendChild(s); }
      b.appendChild(document.createTextNode(txt == null ? b._psLabel : txt));
    }

    function back(b) {
      if (history.length > 1) { history.back(); return; }
      msg('돌아갈 화면이 없어요.');
    }

    var CACHE = {};
    function payload() {
      /* 값이 바뀌었을 수 있으니 누를 때마다 최신 데이터를 받는다 */
      try { if (typeof d.data === 'function') return Object.assign({}, d, d.data()); } catch (e) {}
      return d;
    }
    function current() {
      var p = payload();
      p.link = p.link || (location.origin + location.pathname + location.search);
      return p;
    }
    function makeImage(kind, p) {
      var key = kind;
      if (CACHE[key]) return CACHE[key];
      var pr;
      if (kind === 'a4' && typeof d.a4 === 'function') pr = Promise.resolve().then(function () { return d.a4(p); });
      else if (typeof d[kind] === 'function') pr = Promise.resolve().then(function () { return d[kind](p); });
      else if (kind === 'badge') pr = IMG.badge(p.badge || {});
      else pr = IMG[kind] ? IMG[kind](p) : null;
      CACHE[key] = pr;
      if (pr && pr['catch']) pr['catch'](function () { CACHE[key] = null; });
      return pr;
    }

    /* 순서 — ① 공유 시트(사진 그대로) ② 카톡 그림 카드 ③ 글+링크 ④ 그림 화면 */
    async function shareFrom(b) {
      var p = current();
      setLabel(b, '만드는 중…'); b.disabled = true;
      msg('문서를 만드는 중이에요…', 20000);
      try {
        await ensureFont(p.fontUrl);
        var cardBlob = null, a4blob = null;

        /* ① 휴대폰 공유 시트 — 사진 파일이 그대로 들어간다(카톡에서는 '사진'으로 전송).
           아이폰·아이패드는 늘 되고, 안드로이드도 카톡 밖 브라우저(크롬)에서는 된다.
           안드로이드 카톡 인앱은 안드로이드 웹뷰라 navigator.share 가 없다(카카오 데브톡 확인).
           그래도 '있다고 하면 먼저 시도'한다 — 되는 기기에서는 순수 사진이 먼저 가고,
           막히면(없거나 canShare=false) 아래 ② 카톡 그림 카드로 떨어진다. */
        var wantFile = (dev.ios || dev.android) && !!(navigator.canShare || navigator.share);
        if (wantFile) {
          a4blob = await makeImage('a4', p)['catch'](function () { return null; });
          if (a4blob) {
            var files = [new File([a4blob], (p.fileName || 'paris-doc') + '.jpg', { type: 'image/jpeg' })];
            if (typeof p.extraFiles === 'function') {
              var extra = await Promise.resolve(p.extraFiles(p)).catch(function () { return []; });
              (extra || []).forEach(function (f) { if (f) files.push(f); });
            }
            var can = navigator.canShare ? navigator.canShare({ files: files }) : false;
            if (!can && files.length > 1) { files = [files[0]]; can = navigator.canShare && navigator.canShare({ files: files }); }
            /* canShare 가 없는데 share 만 있는 웹뷰도 있다 — 그때는 한 번 시도해 보고 막히면 카드로 */
            if (!can && !navigator.canShare && navigator.share) can = true;
            if (can) {
              try {
                await navigator.share({ files: files, text: p.message || '' });
                log('share', { files: files.length });
                msg(''); return;
              } catch (e) {
                if (e && e.name === 'AbortError') { msg(''); return; }
              }
            }
          }
        }

        /* ② 카톡 그림 카드 — 3:4 로 그려 올리고, 그림 크기를 같이 넘겨 잘리지 않게 */
        var ok = await new Promise(function (res) { loadKakao(res, p.kakao); });
        if (ok) {
          cardBlob = await makeImage('card', p)['catch'](function () { return null; });
          if (!cardBlob && a4blob) cardBlob = await IMG.cutA4(a4blob);   /* 카드가 안 되면 A4를 3:4 안에 통째로 */
          if (cardBlob) {
            try {
              var o = await upload(cardBlob, p.fileName || 'paris-doc');
              var w = o.width || Math.round(CARD_W * CARD_SCALE), h = o.height || Math.round(CARD_H * CARD_SCALE);
              root.__lastKakaoImg = { url: o.url, width: w, height: h };
              sendFeed(o, w, h, p);
              msg(p.badge ? '견적서를 보냅니다. 보낼 분을 고르세요. 명함은 ‘명함 보내기’로 따로 보낼 수 있어요.' : '카카오톡에서 보낼 분을 고르세요.', 9000); return;
            } catch (e) {
              try { sendText(p); msg('카카오톡에서 보낼 분을 고르세요.'); return; } catch (e2) {}
            }
          }
          /* 그림을 아예 못 만들면 글+링크 */
          try { sendText(p); msg('카카오톡에서 보낼 분을 고르세요.'); return; } catch (e3) {}
        }

        /* ④ 마지막 — 그림을 화면에 띄워 길게 눌러 저장(카톡 인앱은 파일 저장이 막혀 있다) */
        var last = cardBlob || a4blob || await makeImage('a4', p)['catch'](function () { return null; });
        if (last) openViewer(last, p); else msg('그림을 만들지 못했어요. 잠시 뒤 다시 눌러 주세요.');
      } catch (e) {
        msg('공유를 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 8000);
      } finally {
        setLabel(b, null); b.disabled = false;
      }
    }

    /* 명함만 따로 — 견적서와 별개 한 장으로 크게 간다 */
    async function shareBadge(b) {
      var p = current();
      if (!p.badge) { msg('발행자 사번이 걸려 있어야 명함이 함께 갑니다.'); return; }
      setLabel(b, '명함 준비 중…'); b.disabled = true;
      msg('명함을 준비하는 중이에요…', 12000);
      try {
        await ensureFont(p.fontUrl);
        var blob = await makeImage('badge', p)['catch'](function () { return null; });
        if (!blob) { msg('명함을 만들지 못했어요.'); return; }
        var ok = await new Promise(function (res) { loadKakao(res, p.kakao); });
        if (!ok) { openViewer(blob, p); return; }
        var o = await upload(blob, '명함_' + ((p.badge && (p.badge.name || p.badge.code)) || 'paris'));
        sendBadgeFeed(o, o.width, o.height, p);
        msg('명함을 카카오톡으로 보냅니다. 보낼 분을 고르세요.');
      } catch (e) {
        msg('명함을 보내지 못했어요. 잠시 뒤 다시 눌러 주세요.', 8000);
      } finally {
        setLabel(b, null); b.disabled = false;
      }
    }

    /* 그림 화면(보기) — 길게 눌러 저장, 카톡 글+링크, 링크 복사 */
    var viewer = null;
    function openViewer(blob, p) {
      if (!viewer) {
        viewer = el('div', 'ps-view');
        viewer.hidden = true;
        viewer.innerHTML = '<div class="box"><p class="t">문서 이미지</p>'
          + '<img alt="PARIS STUDIO 문서 이미지">'
          + '<p class="d"></p>'
          + '<div class="row"><button class="main" type="button" data-a="close">닫기</button>'
          + '<button type="button" data-a="kakao">카톡 글+링크</button>'
          + '<button type="button" data-a="copy">링크 복사</button></div></div>';
        document.body.appendChild(viewer);
        viewer.addEventListener('click', function (ev) {
          var a = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-a');
          if (!a) return;
          if (a === 'close') closeViewer();
          if (a === 'kakao') { var pp = current(); loadKakao(function (ready) { if (ready) { try { sendText(pp); } catch (e) {} } }, pp.kakao); }
          if (a === 'copy') copyLink();
        });
      }
      var img = viewer.querySelector('img');
      try { img.src = URL.createObjectURL(blob); } catch (e) {
        var fr = new FileReader();
        fr.onload = function () { img.src = String(fr.result); };
        fr.readAsDataURL(blob);
      }
      viewer.querySelector('.d').innerHTML = '사진을 <b>길게 눌러</b> ‘사진에 저장’을 고른 뒤 카카오톡에 보내 주세요.';
      viewer.hidden = false;
      document.body.style.overflow = 'hidden';
      msg('');
    }
    function closeViewer() {
      if (!viewer) return;
      viewer.hidden = true;
      document.body.style.overflow = '';
      var img = viewer.querySelector('img');
      if (img && img.src && img.src.indexOf('blob:') === 0) { try { URL.revokeObjectURL(img.src); } catch (e) {} img.removeAttribute('src'); }
    }

    function copyLink() {
      var u = current().link || location.href;
      function fallback() {
        var t = document.createElement('textarea');
        t.value = u; t.style.position = 'fixed'; t.style.left = '-9999px';
        document.body.appendChild(t); t.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        t.remove();
        msg(ok ? '링크를 복사했어요. 카톡에 붙여넣으면 됩니다.' : '길게 눌러 링크를 복사해 주세요.');
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(u).then(function () { msg('링크를 복사했어요. 카톡에 붙여넣으면 됩니다.'); }, fallback);
        return;
      }
      fallback();
    }

    var controller = {
      el: host, bar: bar, data: d,
      device: device,
      share: function () { var b = btns.kakao || bar.querySelector('.ps-kbtn'); if (b) return shareFrom(b); },
      image: function (kind) { return makeImage(kind || 'card', current()); },
      openImage: async function () {
        msg('문서를 만드는 중이에요…', 20000);
        await ensureFont(current().fontUrl);
        var p = current();
        var blob = await makeImage('a4', p)['catch'](function () { return null; });
        if (!blob) { msg('이미지를 만들지 못했어요.'); return null; }
        var f = null;
        try { f = new File([blob], (p.fileName || 'paris-doc') + '.jpg', { type: 'image/jpeg' }); } catch (e) {}
        if (!dev.inapp && navigator.canShare && navigator.canShare({ files: [f] })) {
          try { await navigator.share({ files: [f], text: p.message || '' }); msg(''); return blob; }
          catch (e) { if (e && e.name === 'AbortError') return blob; }
        }
        openViewer(blob, p); return blob;
      },
      shareBadge: function () { var b = btns.badge; if (b && !b.hidden) return shareBadge(b); },
      refresh: function () {
        defs.forEach(function (def) {
          var b = btns[def.id || def.kind];
          if (!b) return;
          if (def.needBadge) b.hidden = !current().badge;
        });
      },
      copyLink: copyLink,
      openViewer: openViewer,
      closeViewer: closeViewer,
      msg: msg,
      clearCache: function () { CACHE = {}; },
      update: function (patch) { d = Object.assign({}, d, patch || {}); CACHE = {}; },
      setButtons: function () {},
      destroy: function () {
        try { bar.remove(); } catch (e) {}
        if (viewer) { try { viewer.remove(); } catch (e) {} viewer = null; }
        if (statusEl && statusEl.parentNode === host) { try { statusEl.remove(); } catch (e) {} }
      }
    };
    return controller;
  }

  var API = {
    version: '1.0.0',
    device: device,
    icons: ICONS,
    image: IMG,
    kakao: {
      ready: kakaoReady, load: loadKakao, upload: upload,
      sendFeed: sendFeed, sendText: sendText, key: kakaoKey
    },
    mount: mount
  };

  if (typeof module === 'object' && module.exports) module.exports = API;
  root.ParisShareCard = API;
})(typeof window !== 'undefined' ? window : this);
