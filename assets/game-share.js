/* ==========================================================================
   PARIS STUDIO — 게임 공유 · 초대 포인트 (v1, 2026-11-29)
   쓰는 곳: 놀이 페이지(오목·윷·사다리·노래방·클로버·키캡·피아노·과자성)
     <script src="../assets/points.js"></script>
     <script src="../assets/game-share.js"></script>   ← points.js 다음에

   하는 일
     · 머리말 통계 줄(.play-meta / .cl-meta)에 '카톡 공유 +1,000P' 단추를 붙인다.
     · 공유 주소는 지금 보고 있는 게임 그 자체 — /omok/?via=share&s=<내코드>
       링크를 받은 사람은 안내 화면 없이 그 게임이 바로 열린다(시작 단추가 있는 판은 눌러 준다).
     · 공유한 사람 +1,000P(계정 통틀어 5번까지), 링크로 처음 들어와 게임을 시작한 사람 +1,000P(그 게임 1회).
       포인트는 assets/points.js 의 지갑(localStorage 'paris-points', 하루 100P 상한) 하나만 쓴다.
     · 같은 게임 공유로 하루 3번까지만 적립한다(복사 연타로 포인트를 긁는 일을 막는다).
       초대 적립은 그 게임에서 한 번만.

   카카오톡
     · developers.kakao.com 앱 '파리 스튜디오' (앱 ID 1670934, 등록 2026-11-29)
       JavaScript SDK 도메인 https://whp3569.github.io 등록됨.
       JavaScript 키는 아래 KAKAO_KEY (필요하면 <head> 의
       <meta name="kakao-js-key" content="..."> 로 덮어쓴다).
     · SDK(kakao.min.js)는 공유 단추를 누를 때만 불러온다 — 첫 화면을 무겁게 하지 않으려고.
     · SDK 를 못 불러오면 휴대폰 공유 창(navigator.share), 그것도 없으면 링크 복사로 넘어간다.
   ========================================================================== */
(function () {
  'use strict';

  /* 사이트 뿌리 — GitHub Pages 는 /jiyu-keycap-studio/ 아래, 넷리파이(파리스KR)는 루트에서 서빙한다.
     공유 링크·OG 그림 주소가 어느 주소에서 열려도 맞게 나오도록 지금 주소에서 알아낸다(2026-12-01). */
  var BASE = location.pathname.indexOf('/jiyu-keycap-studio/') === 0 ? '/jiyu-keycap-studio/' : '/';
  var KEY = 'paris-share-v2';
  var SHARE_REWARD = 1000;   /* 공유 보너스 — 한 번에 1,000P, 계정 통틀어 5번까지 */
  var INVITE_REWARD = 1000;  /* 초대받아 처음 들어와 게임을 시작한 사람 — 그 게임에서 1회 */
  var MAX_SHARE = 5;        /* 공유 혜택을 받을 수 있는 전체 횟수(계정 기준, 2026-11-29 결정) */

  /* 사이트 전체 공유 보상 상한 — 명함·게임 어느 쪽으로 받았든 한 사람(이 기기) 5,000P까지.
     badge-share.js 와 같은 저장 키를 쓴다. */
  var POOL_KEY = 'paris-share-pool-v1';
  var POOL_MAX = 5000;
  function poolUsed() { try { return Number(localStorage.getItem(POOL_KEY)) || 0; } catch (e) { return 0; } }
  function poolLeft() { var l = POOL_MAX - poolUsed(); return l > 0 ? l : 0; }
  function poolAdd(n) { try { localStorage.setItem(POOL_KEY, String(poolUsed() + n)); } catch (e) {} }
  var KAKAO_KEY = '44690e699bc89fb784b41b60d02aeb84';   /* 카카오 JavaScript 키 — 파리 스튜디오 (앱 ID 1670934)
                               SDK 도메인: https://whp3569.github.io 등록됨(2026-11-29)
                               키를 바꾸려면 <meta name="kakao-js-key" content="..."> 로 덮어쓸 수 있다. */

  var GAMES = {
    omok:    { name: '오목', em: '⚫', desc: '한 기기에서 둘이 번갈아 두는 15×15 오목' },
    yut:     { name: '윷놀이', em: '🪵', desc: '한 기기에서 2~4명, 윷을 던져 먼저 들어오기' },
    ladder:  { name: '사다리게임', em: '🎢', desc: '이름만 넣으면 밥 사기가 정해지는 사다리' },
    karaoke: { name: '파리 노래방', em: '🎤', desc: '유튜브 반주로 한 곡, 설치 없이' },
    clover:  { name: '파리 클로버', em: '🍀', desc: '키우는 클로버 다마고치' },
    keycap:  { name: '말랑 키캡', em: '🍓', desc: '누르면 말랑한 키캡 놀이' },
    piano:   { name: '파리 피아노', em: '🎹', desc: '떨어지는 건반에 맞춰 두드리는 리듬 게임' },
    candy:   { name: '마법 과자성', em: '🏰', desc: '아이랑 같이 푸는 방탈출' }
  };

  /* ---------------- 작은 도구 ---------------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function qs(name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(location.search);
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }

  /* ---------------- 지금 페이지의 게임 ---------------- */
  function gamePath() {
    var p = location.pathname;
    var i = p.indexOf(BASE);
    var rest = i >= 0 ? p.slice(i + BASE.length) : p.replace(/^\//, '');
    var seg = rest.split('/')[0].toLowerCase();
    return seg ? seg + '/' : '';
  }
  function gameInfo(path) {
    var k = String(path || gamePath()).replace(/\/$/, '');
    var g = GAMES[k];
    if (g) { g.key = k; return g; }
    var h1 = document.querySelector('h1');
    var t = (h1 && h1.textContent || document.title || '').split('·')[0].trim();
    return { name: t || '파리 놀이', em: '🎲', desc: 'PARIS STUDIO 놀이 마당' };
  }

  /* ---------------- 저장 (이 기기) ---------------- */
  function readState() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    if (!s || typeof s !== 'object') s = {};
    if (!s.sid) {
      s.sid = 'S' + Math.random().toString(36).slice(2, 7).toUpperCase();
      writeState(s);
    }
    if (!s.days || typeof s.days !== 'object') s.days = {};
    if (!s.inv || typeof s.inv !== 'object') s.inv = {};
    return s;
  }
  function writeState(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }

  function shareUrl(path) {
    var s = readState();
    return location.origin + BASE + (path || gamePath()) + '?via=share&s=' + encodeURIComponent(s.sid);
  }
  /* 제목 — 게임 이름에 이미 '파리'가 들어 있으면 또 붙이지 않는다('파리 파리 피아노' 방지) */
  function shareTitle(g) {
    var n = String(g.name || '').trim();
    return /^파리(\s|$)/.test(n) ? n : '파리 ' + n;
  }
  function shareText(g) { return g.em + ' ' + g.name + ' — ' + g.desc; }
  /* 그림 — 게임마다 자기 카드(assets/og/<게임>.png), 없으면 사이트 공통 og.png */
  function shareImage(g) {
    var k = g && g.key ? String(g.key).replace(/[^a-z0-9]/g, '') : '';
    return location.origin + BASE + 'assets/og/' + (k ? k + '.png' : 'og.png');
  }

  /* ---------------- 알림 ---------------- */
  function toast(msg, hold) {
    var t = document.getElementById('gsToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'gsToast';
      t.setAttribute('role', 'status');
      t.setAttribute('aria-live', 'polite');
      t.style.cssText = 'position:fixed;left:50%;bottom:calc(64px + env(safe-area-inset-bottom));transform:translate(-50%,10px);' +
        'z-index:100000;max-width:calc(100vw - 32px);padding:11px 16px;border-radius:14px;background:#33242C;color:#fff;' +
        'font:800 12.5px/1.45 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;text-align:center;' +
        'box-shadow:0 12px 26px -14px rgba(50,20,40,.8);opacity:0;pointer-events:none;transition:opacity .2s,transform .2s';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    requestAnimationFrame(function () { t.style.opacity = '1'; t.style.transform = 'translate(-50%,0)'; });
    clearTimeout(t._h);
    t._h = setTimeout(function () {
      t.style.opacity = '0'; t.style.transform = 'translate(-50%,10px)';
    }, hold || 2600);
  }

  /* ---------------- 포인트 ---------------- */
  function wallet() { return window.ParisPoints || null; }

  function rewardShare(path, g) {
    var w = wallet();
    if (!w) return 0;
    var st = readState();
    /* 공유 혜택은 계정 통틀어 MAX_SHARE번까지 — 넘으면 알리고 적립하지 않는다. */
    var used = st.shared | 0;
    if (used >= MAX_SHARE) {
      toast('공유 혜택은 ' + MAX_SHARE + '번까지예요 · 고마워요!');
      return 0;
    }
    var left = poolLeft();
    if (left <= 0) {
      toast('공유 혜택은 여기까지예요 · 고마워요!');
      return 0;
    }
    var amount = left < SHARE_REWARD ? left : SHARE_REWARD;
    var got = 0;
    try {
      var give = w.bonus || w.earn;   /* 하루 상한과 상관없이 들어가는 보너스 적립 */
      got = give.call(w, amount, path.replace(/\/$/, ''), '게임 공유') || 0;
    } catch (e) { got = 0; }
    if (got > 0) {
      st.shared = used + 1;
      writeState(st);
      poolAdd(got);
      toast('공유 고마워요 · +' + got + 'P (' + st.shared + '/' + MAX_SHARE + ')', 2200);
      try { if (window.ParisStats) window.ParisStats.share(String(path || '').replace(/\/$/, '')); } catch (e) {}
    } else {
      toast('포인트를 넣지 못했어요 · 잠시 뒤 다시 해 주세요');
    }
    return got;
  }

  /* ---------------- 카카오 ---------------- */
  function kakaoKey() {
    if (KAKAO_KEY) return KAKAO_KEY;
    var m = document.querySelector('meta[name="kakao-js-key"]');
    return m ? String(m.getAttribute('content') || '').trim() : '';
  }
  var SDK_URL = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js';
  var sdkState = 0;   /* 0 없음 · 1 불러오는 중 · 2 준비됨 · 3 실패 */

  function kakaoReady() {
    var K = window.Kakao;
    return !!(kakaoKey() && K && K.Share && K.isInitialized && K.isInitialized());
  }
  /* 누를 때만 SDK 를 불러온다 — 첫 화면을 무겁게 하지 않으려고 */
  function loadKakao(cb) {
    if (kakaoReady()) { sdkState = 2; return cb(true); }
    if (!kakaoKey()) { sdkState = 3; return cb(false); }
    if (sdkState === 2) return cb(true);
    if (sdkState === 3) return cb(false);
    var waiting = [];
    if (sdkState === 1) { waiting.push(cb); return; }
    sdkState = 1;
    waiting.push(cb);
    var done = function (ok) {
      sdkState = ok ? 2 : 3;
      var list = waiting; waiting = [];
      for (var i = 0; i < list.length; i++) { try { list[i](ok); } catch (e) {} }
    };
    try {
      if (window.Kakao && window.Kakao.init) {
        if (!window.Kakao.isInitialized()) window.Kakao.init(kakaoKey());
        return done(kakaoReady());
      }
      var s = document.createElement('script');
      s.src = SDK_URL;
      s.async = true;
      s.onload = function () {
        try { if (window.Kakao && !window.Kakao.isInitialized()) window.Kakao.init(kakaoKey()); } catch (e) {}
        done(kakaoReady());
      };
      s.onerror = function () { done(false); };
      document.head.appendChild(s);
      setTimeout(function () { if (sdkState === 1) done(false); }, 6000);
    } catch (e) { done(false); }
  }
  /* 카카오 기본 템플릿 payload — feed(카드형) 가 기본, 막히면 list 로 한 번 더 */
  function kakaoPayload(g, url) {
    var link = { mobileWebUrl: url, webUrl: url };
    return {
      objectType: 'feed',
      content: {
        title: shareTitle(g),
        description: shareText(g),
        imageUrl: shareImage(g),
        imageWidth: 1200,
        imageHeight: 630,
        link: link
      },
      buttons: [{ title: '바로 놀기', link: link }]
    };
  }
  function listPayload(g, url) {
    var link = { mobileWebUrl: url, webUrl: url };
    return {
      objectType: 'list',
      headerTitle: shareTitle(g),
      headerLink: link,
      contents: [{ title: shareTitle(g), description: shareText(g), imageUrl: shareImage(g), link: link }],
      buttons: [{ title: '바로 놀기', link: link }]
    };
  }
  function kakaoShare(g, path, fallback) {
    var url = shareUrl(path);
    loadKakao(function (ok) {
      if (!ok) {
        if (fallback) fallback();
        else toast('카카오톡 연결이 안 돼요 · 링크 복사를 써 주세요');
        return;
      }
      var payload = kakaoPayload(g, url);
      var p = null;
      try { p = window.Kakao.Share.sendDefault(payload); }
      catch (e1) {
        try { p = window.Kakao.Share.sendDefault(listPayload(g, url)); }
        catch (e2) {
          if (fallback) fallback();
          else toast('카카오톡 창이 열리지 않았어요 · 링크 복사를 써 주세요');
          return;
        }
      }
      /* 카카오 기본 템플릿(feed): content + buttons(1~2개). 버튼 title 은 8자 이내여야 카드에 나온다. */

      /* 카카오톡으로 넘긴 시점에 적립한다.
         휴대폰에서는 카카오톡이 열리며 이 화면이 잠들어 약속(promise)이 끝나지 않기 때문. */
      rewardShare(path, g);
      if (p && typeof p.then === 'function') {
        p.catch(function () { });   /* 사용자가 취소해도 이미 준 포인트는 그대로 둔다 */
      }
    });
  }

  /* ---------------- 휴대폰 공유 창 ---------------- */
  function nativeShare(g, path) {
    var url = shareUrl(path);
    navigator.share({ title: shareTitle(g), text: shareText(g), url: url })
      .then(function () { rewardShare(path, g); })
      .catch(function (err) {
        if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) return;
        sheet(g, path);
      });
  }

  /* ---------------- 링크 복사 ---------------- */
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function copyLink(g, path) {
    var url = shareUrl(path);
    var done = function (ok) {
      if (!ok) { toast('복사가 안 됐어요 · 주소창의 주소를 길게 눌러 복사해 주세요'); return; }
      rewardShare(path, g);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(legacyCopy(url)); });
    } else {
      done(legacyCopy(url));
    }
  }

  /* ---------------- 시트(펼침 창) ---------------- */
  function closeSheet() {
    var el = document.getElementById('gsSheet');
    if (el) el.remove();
    document.documentElement.classList.remove('gs-lock');
  }
  function sheet(g, path) {
    closeSheet();
    var url = shareUrl(path);
    var canNative = !!navigator.share;
    var wrap = document.createElement('div');
    wrap.id = 'gsSheet';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', g.name + ' 공유하기');
    wrap.innerHTML =
      '<div class="gs-dim" data-gs="close"></div>' +
      '<div class="gs-card">' +
        '<div class="gs-handle" aria-hidden="true"></div>' +
        '<b class="gs-tt">' + esc(g.em) + ' ' + esc(g.name) + ' <span>친구에게 보내기</span></b>' +
        '<p class="gs-sub">공유한 사람도, 링크로 처음 들어온 사람도 <b>+1,000P</b><br>링크를 누르면 그 게임이 바로 열려요.<br>공유 혜택은 사이트 전체에서 <b>5,000P</b>까지예요.</p>' +
        '<button class="gs-row gs-kakao" type="button" data-gs="kakao"' + (kakaoKey() ? '' : ' aria-disabled="true"') + '>' +
          '<span class="gs-ic">💬</span><span class="gs-lb">카카오톡으로 보내기</span>' +
          (kakaoKey() ? '<span class="gs-p">+1,000P</span>' : '<span class="gs-now">준비 중</span>') +
        '</button>' +
        (canNative ?
        '<button class="gs-row" type="button" data-gs="native">' +
          '<span class="gs-ic">📤</span><span class="gs-lb">휴대폰 공유 창에서 보내기</span><span class="gs-p">+1,000P</span>' +
        '</button>' : '') +
        '<button class="gs-row" type="button" data-gs="copy">' +
          '<span class="gs-ic">🔗</span><span class="gs-lb">링크 복사</span><span class="gs-p">+1,000P</span>' +
        '</button>' +
        (kakaoKey() ? '' : '<p class="gs-note">카카오톡 앱 등록을 준비하고 있어요. 지금은 위 방법으로 보내면 카카오톡에서도 링크가 열려요.</p>') +
        '<p class="gs-url">' + esc(url.replace(/^https?:\/\//, '')) + '</p>' +
        '<button class="gs-close" type="button" data-gs="close">닫기</button>' +
      '</div>';
    document.body.appendChild(wrap);
    document.documentElement.classList.add('gs-lock');

    wrap.addEventListener('click', function (e) {
      var b = e.target.closest('[data-gs]');
      if (!b) return;
      var a = b.getAttribute('data-gs');
      if (a === 'close') { closeSheet(); return; }
      if (a === 'kakao') {
        closeSheet();
        if (kakaoKey()) {
          kakaoShare(g, path, function () {
            if (canNative) nativeShare(g, path);
            else toast('카카오톡 연결이 안 돼요 · 링크 복사를 써 주세요');
          });
        } else if (canNative) nativeShare(g, path);
        else toast('카카오톡 보내기는 준비 중이에요 · 링크 복사를 써 주세요');
        return;
      }
      if (a === 'native') { closeSheet(); nativeShare(g, path); return; }
      if (a === 'copy') { closeSheet(); copyLink(g, path); }
    });
  }

  /* ---------------- 초대받아 들어옴 ---------------- */
  var invitedPath = '';

  function claimInvite() {
    if (!invitedPath) return;
    var path = invitedPath;
    invitedPath = '';
    var w = wallet();
    if (!w) return;
    var st = readState();
    if (st.inv[path]) return;
    var got = 0;
    try {
      var give = w.bonus || w.earn;
      got = give.call(w, INVITE_REWARD, path.replace(/\/$/, ''), '초대 링크로 게임 시작') || 0;
    } catch (e) { got = 0; }
    if (got > 0) {
      st.inv[path] = new Date().toISOString();
      writeState(st);
      poolAdd(got);
      toast('초대 포인트 +' + got + 'P · 고마워요!', 2600);
      try { if (window.ParisStats) window.ParisStats.play(String(path || '').replace(/\/$/, '')); } catch (e) {}
    }
  }

  function watchStart() {
    var on = function () {
      claimInvite();
      document.removeEventListener('pointerdown', on, true);
      document.removeEventListener('keydown', on, true);
      document.removeEventListener('touchstart', on, true);
    };
    document.addEventListener('pointerdown', on, true);
    document.addEventListener('keydown', on, true);
    document.addEventListener('touchstart', on, true);
  }

  /* ---------------- 단추 ---------------- */
  function css() {
    if (document.getElementById('gsStyle')) return;
    var st = document.createElement('style');
    st.id = 'gsStyle';
    st.textContent =
      '.gs-pill{display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:0 12px;border:1px solid #E6CE3E;' +
        'border-radius:999px;background:#FEE500;color:#3C1E1E;font-family:inherit;font-size:12px;font-weight:800;' +
        'white-space:nowrap;cursor:pointer;line-height:1;-webkit-tap-highlight-color:transparent}' +
      '.gs-pill:active{transform:translateY(1px)}' +
      '.gs-pill.gs-compact{padding:0 9px;gap:4px}' +
      '@media (max-width:360px){.gs-pill .gs-word{display:none}.gs-pill{padding:0 10px}}' +
      '.gs-pill .gs-plus{font-size:10.5px;font-weight:800;color:#8A6D00;letter-spacing:-.2px}' +
      '.gs-pill svg{width:14px;height:14px;flex:none}' +
      '#gsSheet{position:fixed;inset:0;z-index:99990;display:flex;align-items:flex-end;justify-content:center}' +
      '#gsSheet .gs-dim{position:absolute;inset:0;background:rgba(40,20,32,.42);backdrop-filter:blur(2px)}' +
      '#gsSheet .gs-card{position:relative;width:100%;max-width:440px;margin:0 10px calc(10px + env(safe-area-inset-bottom));' +
        'background:#FFFDF8;border:1px solid rgba(180,87,122,.22);border-radius:20px;padding:10px 16px 16px;' +
        'box-shadow:0 -12px 40px -18px rgba(60,25,45,.5);font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;' +
        'color:#33242C;animation:gsUp .22s ease-out}' +
      '@keyframes gsUp{from{transform:translateY(18px);opacity:.4}to{transform:translateY(0);opacity:1}}' +
      '#gsSheet .gs-handle{width:38px;height:4px;border-radius:2px;background:#E6D8DE;margin:2px auto 10px}' +
      '#gsSheet .gs-tt{margin:0 0 4px;font-size:15px;font-weight:800;letter-spacing:-.3px;display:block}' +
      '#gsSheet .gs-tt span{font-weight:700;color:#7A6470;font-size:12px;margin-left:2px}' +
      '#gsSheet .gs-sub{margin:0 0 12px;font-size:11.5px;line-height:1.5;color:#7A6470}' +
      '#gsSheet .gs-sub b{color:#8F4162}' +
      '#gsSheet .gs-row{display:flex;align-items:center;gap:9px;width:100%;min-height:50px;margin:0 0 8px;padding:0 14px;' +
        'border:1px solid rgba(180,87,122,.2);border-radius:14px;background:#fff;color:#33242C;font-family:inherit;' +
        'font-size:13.5px;font-weight:800;cursor:pointer;text-align:left}' +
      '#gsSheet .gs-kakao{background:#FEE500;border-color:#E6CE3E;color:#3C1E1E}' +
      '#gsSheet .gs-kakao[aria-disabled="true"]{opacity:.72}' +
      '#gsSheet .gs-ic{font-size:15px;line-height:1}' +
      '#gsSheet .gs-lb{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '#gsSheet .gs-p{font-size:11px;font-weight:800;color:#8F4162;background:rgba(180,87,122,.1);padding:3px 7px;border-radius:999px}' +
      '#gsSheet .gs-now{font-size:10.5px;font-weight:800;color:#8A6D00;background:rgba(60,30,30,.1);padding:3px 7px;border-radius:999px}' +
      '#gsSheet .gs-note{margin:2px 0 8px;font-size:10.5px;line-height:1.5;color:#8A7480}' +
      '#gsSheet .gs-url{margin:2px 0 12px;font-size:10px;color:#A894A0;word-break:break-all;line-height:1.4}' +
      '#gsSheet .gs-close{width:100%;min-height:44px;border:0;border-radius:13px;background:#F3E7EC;color:#5A3A48;' +
        'font-family:inherit;font-size:13px;font-weight:800;cursor:pointer}' +
      'html.gs-lock{overflow:hidden}' +
      'html.gs-lock #pgExit{display:none !important}' +
      '.gs-note-line{margin:7px 0 0;font-size:11px;line-height:1.5;font-weight:700;color:#7A6470}' +
      '.gs-note-line b{color:#8F4162;font-weight:800}';
    document.head.appendChild(st);
  }

  function pill(g, path, compact) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'gs-pill' + (compact ? ' gs-compact' : '');
    b.setAttribute('data-game-share', '');
    b.setAttribute('aria-label', g.name + '을(를) 카카오톡으로 공유하고 1,000포인트 받기');
    b.title = '공유하면 +1,000P(5번까지 · 사이트 전체 5,000P까지) · 링크로 처음 온 사람도 +1,000P';
    var narrow = (window.innerWidth || 390) <= 404;
    var word = compact ? '공유' : (narrow ? '카톡' : '카톡 공유');
    b.innerHTML = '<span aria-hidden="true">💬</span><span class="gs-word">' + word + '</span> <i class="gs-plus">+1,000P</i>';
    b.addEventListener('click', function (e) {
      e.preventDefault();
      if (kakaoKey()) {
        return kakaoShare(g, path, function () {
          if (navigator.share) nativeShare(g, path);
          else sheet(g, path);
        });
      }
      if (navigator.share) return nativeShare(g, path);
      sheet(g, path);
    });
    return b;
  }

  function placePill(g, path) {
    if (document.querySelector('[data-game-share]')) return;
    var slot = document.querySelector('[data-share-host]');
    var meta = slot || document.querySelector('.play-meta') || document.querySelector('.cl-meta');
    if (!meta) return;
    var compact = !!(slot && (slot.getAttribute('data-share-host') === 'compact' || slot.hasAttribute('data-compact')));
    var btn = pill(g, path, compact);
    /* 통계 줄 맨 앞에 — 공유를 앞쪽으로 (2026-11-29 요청). 오른쪽 좋아요는 그대로 끝에 남는다. */
    meta.insertBefore(btn, meta.firstChild);
  }

  /* "공유하면 나도 +1,000P, 친구도 +1,000P" 한 줄 — 놀이 페이지 머리말 아래 */
  function rewardNote() {
    if (document.querySelector('[data-gs-note]')) return;
    if (document.querySelector('[data-share-host]')) return;    /* 피아노는 머리말에 이미 단추가 있다 */
    var meta = document.querySelector('.play-meta') || document.querySelector('.cl-meta');
    if (!meta) return;
    var p = document.createElement('p');
    p.className = 'gs-note-line';
    p.setAttribute('data-gs-note', '');
    p.innerHTML = '<b>공유하면 나도 +1,000P</b> · 링크로 처음 온 친구도 +1,000P';
    meta.insertAdjacentElement('afterend', p);
  }

  /* ---------------- 시작 ---------------- */
  function boot() {
    var path = gamePath();
    if (!GAMES[String(path).replace(/\/$/, '')]) { delegate(); return; }   /* 다른 페이지에서는 놀이 공유 단추만 받는다 */
    var g = gameInfo(path);
    css();
    placePill(g, path);
    rewardNote();
    delegate();

    var via = qs('via');
    if (via === 'share') {
      var st = readState();
      var from = qs('s');
      document.documentElement.classList.add('gs-invited');
      var first = !(from && from === st.sid) && !st.inv[path];
      if (first) {
        invitedPath = path;
        watchStart();
      }
      /* 시작 단추가 있는 판(윷·사다리)은 안내 화면 없이 바로 시작 상태로 */
      var gate = document.getElementById('startBtn');
      setTimeout(function () {
        if (gate && !gate.disabled) {
          try { gate.click(); } catch (e) {}
          setTimeout(claimInvite, 200);   /* 판이 열렸으니 초대 포인트 */
        } else if (invitedPath) {
          toast('초대 링크로 들어왔어요 · 게임을 시작하면 +1,000P', 3200);
        }
        try {
          document.dispatchEvent(new CustomEvent('paris-share-autostart', { detail: { game: path } }));
        } catch (e) {}
      }, 700);
    }
  }

  /* 다른 페이지(통합 홈)에서도 [data-ps-share="피아노"] 단추를 누르면 그 놀이 공유 창이 열린다 */
  function delegate() {
    if (window.__gsDelegated) return;
    window.__gsDelegated = true;
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-ps-share]') : null;
      if (!b) return;
      var k = String(b.getAttribute('data-ps-share') || '').toLowerCase();
      if (!GAMES[k]) return;
      e.preventDefault();
      css();
      sheet(GAMES[k], k + '/');
    }, false);
  }

  window.ParisGameShare = {
    key: KEY,
    url: shareUrl,
    game: function () { return gamePath(); },
    open: function () { sheet(gameInfo(gamePath()), gamePath()); },
    openFor: function (k) {
      k = String(k || '').toLowerCase();
      if (!GAMES[k]) return false;
      css(); sheet(GAMES[k], k + '/');
      return true;
    },
    claimInvite: claimInvite,
    kakaoReady: kakaoReady,
    payload: function () { var g = gameInfo(gamePath()); return { title: shareTitle(g), image: shareImage(g), feed: kakaoPayload(g, shareUrl()), list: listPayload(g, shareUrl()) }; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
