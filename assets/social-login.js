/* PARIS STUDIO — 네이버·카카오 로그인 (v1, 2026-11-29)
   ─────────────────────────────────────────────────────────────
   · Firebase Auth 에는 네이버·카카오 provider 가 없다. 그래서 표준 방식은
     각 서비스에서 받은 '이용자 식별자'를 **커스텀 토큰**으로 바꿔 Firebase 에 로그인시키는 것이다.
     커스텀 토큰은 서비스 계정 키로 서명해야 하므로 **서버(Apps Script)에서만** 만든다.
     이 파일은 그 창구에 인가 코드(code)를 넘기고, 돌려받은 토큰으로 로그인하는 일만 한다.
     → 서비스 계정 키·Client Secret 은 이 파일에 절대 오지 않는다(브라우저로 내려보내지 않는다).

   · 설정: data/social-login.config.json
       on            false 면 아무것도 하지 않는다
       naver.client_id / kakao.rest_key  — 공개 키(브라우저에 노출되어도 되는 값)
       endpoint      Apps Script 토큰 창구 주소. **비어 있으면 단추를 그리지 않는다**
                     (키가 없는데 단추만 보이면 눌렀을 때 실패하므로, 준비 전에는 숨김이 원칙)
   · 흐름: 단추 → 각 서비스 인가 화면(state 난수) → Callback(이 페이지) → code·state 확인
           → 창구에 code 전달 → customToken → signInWithCustomToken → 마이페이지가 알아서 열린다.
   · 실패는 조용히 넘기지 않고 그 자리 한 줄로 알린다(어느 단계에서 멈췄는지).
   · 브랜드: 네이버 #03C75A 흰 글자, 카카오 #FEE500 검은 글자 — 각 사 가이드의 색·문구를 그대로 쓴다.
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.ParisSocial) return;

  var SCRIPT = document.currentScript;
  var ROOT = (SCRIPT && SCRIPT.src) ? new URL(SCRIPT.src, location.href).pathname.replace(/assets\/social-login\.js.*$/, '') : '../';
  var K_STATE = 'paris-social-state-v1';
  var S = { cfg: null, busy: false, done: false };

  function log(t) { try { console.log('[소셜로그인] ' + t); } catch (e) {} }
  function getJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function el(id) { return document.getElementById(id); }
  function msg(text, ok) {
    var box = el('authMsg');
    if (!box) return;
    box.textContent = text || '';
    box.classList.toggle('ok', !!ok);
  }

  /* ---------- state (CSRF 방지) ---------- */
  function rand(n) {
    var a = new Uint8Array(n);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  function saveState(v) { try { sessionStorage.setItem(K_STATE, v); } catch (e) {} }

  /* 브라우저 하나를 가리키는 값(bucket) — 창구가 state 를 이 값에 묶어 발급한다.
     남의 인가 코드를 내 브라우저에 끼워 넣는 로그인 CSRF 를 막는 두 번째 자물쇠다
     (첫째는 sessionStorage 의 state 대조). 서버에 저장하는 개인정보는 없다. */
  var K_BUCKET = 'paris-social-bucket-v1';
  function bucket() {
    var v = '';
    try { v = sessionStorage.getItem(K_BUCKET) || localStorage.getItem(K_BUCKET) || ''; } catch (e) { v = ''; }
    if (!/^[a-f0-9]{16,64}$/.test(v)) {
      v = rand(16);
      try { localStorage.setItem(K_BUCKET, v); } catch (e) {}
      try { sessionStorage.setItem(K_BUCKET, v); } catch (e) {}
    }
    return v;
  }

  /* state 는 창구가 서명해 준 값만 쓴다 — 위조·재사용·만료가 서버에서 걸린다. */
  function freshState(provider) {
    return fetch(S.cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'loginState', provider: provider, bucket: bucket() })
    }).then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (j) {
        if (!j || !j.ok || !j.state) throw new Error((j && j.error) || 'state');
        return j.state;
      });
  }
  function takeState() {
    try { var v = sessionStorage.getItem(K_STATE) || ''; sessionStorage.removeItem(K_STATE); return v; } catch (e) { return ''; }
  }

  /* ---------- 인가 URL ---------- */
  function callbackURL() { return location.origin + ROOT + 'contract/my/'; }
  function naverURL(st) {
    var q = [
      'response_type=code',
      'client_id=' + encodeURIComponent(S.cfg.naver.client_id),
      'redirect_uri=' + encodeURIComponent(callbackURL()),
      'state=' + encodeURIComponent(st)
    ];
    return 'https://nid.naver.com/oauth2.0/authorize?' + q.join('&');
  }
  function kakaoURL(st) {
    var q = [
      'response_type=code',
      'client_id=' + encodeURIComponent(S.cfg.kakao.rest_key),
      'redirect_uri=' + encodeURIComponent(callbackURL()),
      'state=' + encodeURIComponent(st)
    ];
    return 'https://kauth.kakao.com/oauth/authorize?' + q.join('&');
  }

  /* ---------- 단추 ---------- */
  var CSS =
    '.psl{margin:16px 0 0}' +
    '.psl .or{display:flex;align-items:center;gap:10px;margin:14px 0;color:var(--dim,#6E5C68);font-size:11.5px;font-weight:700}' +
    '.psl .or:before,.psl .or:after{content:"";flex:1 1 auto;height:1px;background:var(--line,#EFE4DB)}' +
    '.psl .b{position:relative;display:flex;align-items:center;justify-content:center;gap:9px;width:100%;' +
      'min-height:50px;margin:8px 0 0;padding:0 16px;border:0;border-radius:10px;' +
      'font-family:var(--ps-body,-apple-system,BlinkMacSystemFont,sans-serif);font-size:15px;font-weight:700;' +
      'letter-spacing:-.2px;cursor:pointer;-webkit-tap-highlight-color:transparent;text-decoration:none}' +
    '.psl .b:disabled{opacity:.7;cursor:default}' +
    '.psl .b svg{width:18px;height:18px;flex:0 0 18px;display:block}' +
    '.psl .nv{background:#03C75A;color:#fff}' +
    '.psl .nv:active{background:#02b350}' +
    '.psl .kk{background:#FEE500;color:#191600}' +
    '.psl .kk:active{background:#f5dd00}' +
    '.psl .tiny{font-size:11px;line-height:1.6;color:var(--dim,#6E5C68);margin:10px 0 0;text-align:center}' +
    '@media (prefers-color-scheme:dark){.psl .nv{background:#03C75A;color:#08220f}}';

  var NV_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M15.6 3.6H19v16.8h-3.9L8.9 10.2v10.2H5.5V3.6h3.9l6.2 10.3z"/></svg>';
  var KK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3C6.8 3 2.6 6.3 2.6 10.4c0 2.6 1.7 4.9 4.3 6.3l-1 3.6c-.1.3.2.5.5.4l4.2-2.8c.5.1 1 .1 1.4.1 5.2 0 9.4-3.3 9.4-7.6S17.2 3 12 3z"/></svg>';

  function mount() {
    var gate = el('gate');
    if (!gate || el('pslBox')) return false;
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    /* '또는' 선은 페이지에 이미 있으면 그걸 쓰고(이메일 가입 작업이 넣은 .orsep),
       없으면 우리가 하나 그린다. 어느 쪽이든 단추는 그 선 **아래**에 놓는다. */
    var orsep = gate.querySelector('.orsep');
    var box = document.createElement('div');
    box.className = 'psl';
    box.id = 'pslBox';
    var html = orsep ? '' : '<p class="or">또는</p>';
    if (S.cfg.naver && S.cfg.naver.client_id) {
      html += '<button class="b nv" type="button" id="pslNaver">' + NV_SVG + '<span>네이버로 로그인</span></button>';
    }
    if (S.cfg.kakao && S.cfg.kakao.rest_key) {
      html += '<button class="b kk" type="button" id="pslKakao">' + KK_SVG + '<span>카카오로 로그인</span></button>';
    }
    box.innerHTML = html;

    var g = el('google');
    if (orsep && orsep.parentNode) orsep.parentNode.insertBefore(box, orsep.nextSibling);
    else if (g && g.parentNode) g.parentNode.insertBefore(box, g.nextSibling);
    else gate.appendChild(box);

    if (el('pslNaver')) el('pslNaver').addEventListener('click', function () { go('naver', naverURL); });
    if (el('pslKakao')) el('pslKakao').addEventListener('click', function () { go('kakao', kakaoURL); });
    return true;
  }

  function consentOK() {
    var PC = window.ParisContracts;
    try { if (PC && PC.auth && PC.auth.consent && PC.auth.consent.given()) return true; } catch (e) {}
    var box = el('consentBox'), chk = el('consentChk');
    if (!chk) return true;
    if (chk.checked) return true;
    if (box) box.classList.add('bad');
    try { chk.focus(); } catch (e) {}
    msg('위 동의에 체크하면 시작할 수 있어요.');
    return false;
  }

  function setBusy(on) {
    if (el('pslNaver')) el('pslNaver').disabled = !!on;
    if (el('pslKakao')) el('pslKakao').disabled = !!on;
    S.busy = !!on;
  }
  function go(provider, makeURL) {
    if (S.busy) return;
    if (!consentOK()) return;
    setBusy(true);
    msg('로그인 화면을 여는 중이에요…', true);
    freshState(provider).then(function (st) {
      S.state = st;
      saveState(provider + ':' + st);
      msg('', true);
      try { location.assign(makeURL(st)); }
      catch (e) { setBusy(false); msg('로그인 화면을 열지 못했어요. 잠시 뒤 다시 눌러 주세요.'); }
    }).catch(function (err) {
      setBusy(false);
      var why = String((err && err.message) || '');
      msg(why === 'not_configured'
        ? '네이버·카카오 로그인은 준비 중이에요. 조금만 기다려 주세요.'
        : (why === 'too_many' ? '시도가 너무 잦아요. 잠시 뒤 다시 눌러 주세요.'
          : '로그인을 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요.'));
      log('state ' + why);
    });
  }

  /* ---------- 돌아온 결과 처리 ---------- */
  function parseBack() {
    var q = new URLSearchParams(location.search);
    var code = q.get('code') || '';
    var state = q.get('state') || '';
    var err = q.get('error') || q.get('error_description') || '';
    if (!code && !err) return null;
    /* 어느 서비스인지 — state 에 붙여 둔 이름으로 가른다. 없으면 code 형식으로 추정하지 않고 그냥 되돌린다. */
    var saved = '';
    try { saved = sessionStorage.getItem(K_STATE) || ''; } catch (e) {}
    var provider = saved ? saved.split(':')[0] : '';
    return { code: code, state: state, error: err, provider: provider, saved: saved };
  }
  function cleanURL() {
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
  }

  function firebaseConfig() { return getJSON(ROOT + 'data/account.config.json').then(function (j) { return (j && j.firebase) || null; }); }

  function signInWithToken(token) {
    return firebaseConfig().then(function (fb) {
      if (!fb || !fb.apiKey || !fb.projectId) throw new Error('no-firebase');
      var ver = (S.cfg && S.cfg.sdk) || '10.12.2';
      var base = 'https://www.gstatic.com/firebasejs/' + ver + '/';
      return Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js')]).then(function (m) {
        var appM = m[0], authM = m[1], app;
        try { app = appM.getApp(); } catch (e) { app = appM.initializeApp(fb); }
        var auth = authM.getAuth(app);
        return authM.signInWithCustomToken(auth, token).then(function (cred) { return cred && cred.user; });
      });
    });
  }

  function finish(back) {
    if (S.done) return;
    S.done = true;
    if (back.error) {
      cleanURL();
      msg('로그인을 취소했거나 동의가 끝나지 않았어요.');
      try { mount(); } catch (e) {}   /* 단추는 그대로 남긴다 — 바로 다시 누를 수 있게 */
      return;
    }
    var expected = back.provider + ':' + back.state;
    /* 기기에 둔 state 와 돌아온 값이 같은지 본다. 다만 기기 저장이 비어 있는 경우(브라우저가
       탭 저장을 지웠거나 앱에서 돌아올 때)는 창구의 서버 검증에 맡긴다 — 창구는 state 를
       서명·1회용·그 브라우저(bucket) 결속으로 확인하고, 남의 코드를 끼워 넣은 경우도 거기서 막는다. */
    if (!back.saved || back.saved !== expected) {
      var serverCheckable = back.provider && /^p1\.(naver|kakao)\./.test(String(back.state || ''));
      if (!serverCheckable) {
        cleanURL();
        msg('보안 확인(state)이 맞지 않아 로그인하지 않았어요. 처음부터 다시 눌러 주세요.');
        log('state mismatch');
        try { mount(); } catch (e) {}
        return;
      }
      log('state not in storage — 창구 검증에 맡김');
    }
    takeState();
    if (!back.provider) { cleanURL(); return; }
    msg('로그인을 마무리하는 중이에요…');
    setBusy(true);
    fetch(S.cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   /* Apps Script 는 preflight 를 피하려고 text/plain */
      body: JSON.stringify({
        action: 'socialLogin', provider: back.provider, code: back.code,
        state: back.state, redirectUri: callbackURL(), bucket: bucket()
      })
    }).then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (j) {
        if (!j || !j.ok || !j.customToken) {
          var why = (j && j.error) || '';
          cleanURL();
          msg(why === 'not_configured'
            ? '네이버·카카오 로그인은 준비 중이에요. 조금만 기다려 주세요.'
            : (why === 'email_required'
              ? '이메일 제공에 동의해야 가입할 수 있어요. 다시 눌러 이메일까지 동의해 주세요.'
              : (why === 'bad_state' || why === 'state_used' || why === 'state_expired' || why === 'state_bucket'
              ? '보안 확인이 맞지 않아 로그인하지 않았어요. 처음부터 다시 눌러 주세요.'
              : (why === 'too_many' ? '시도가 너무 잦아요. 잠시 뒤 다시 눌러 주세요.'
                : '로그인을 마치지 못했어요. 잠시 뒤 다시 눌러 주세요.'))), why === 'not_configured');
          log('server ' + why);
          setBusy(false);   /* 서버가 거절해도 단추를 다시 누를 수 있게 */
          try { mount(); } catch (e) {}
          return;
        }
        /* 세션은 사이트 공용(계약·지원서·포인트가 함께 보는) 로그인 상태로 만든다.
           창구가 확인한 이메일·이름을 그대로 넘겨, 소셜 계정도 '내 계약'·'내 지원서'가 열린다. */
        var auth = (window.ParisContracts && window.ParisContracts.auth) || null;
        var done = (auth && auth.signInSocial)
          ? auth.signInSocial(j.customToken, {
              email: j.email, name: j.name, via: back.provider,
              emailTrusted: j.email_trusted !== false
            })
          : signInWithToken(j.customToken);
        return done.then(function () {
          cleanURL();
          setBusy(false);
          msg('', true);
        });
      })
      .catch(function (e) {
        cleanURL();
        setBusy(false);
        msg('로그인을 마치지 못했어요(' + ((e && e.message) || '연결 문제') + '). 잠시 뒤 다시 눌러 주세요.');
      });
  }

  /* ---------- 부팅 ---------- */
  function boot() {
    if (!el('gate')) return;                 /* 마이페이지 게이트가 아니면 아무것도 하지 않는다 */
    getJSON(ROOT + 'data/social-login.config.json').then(function (cfg) {
      if (!cfg || cfg.on === false) return;
      S.cfg = cfg;
      var back = parseBack();
      var hasNaver = !!(cfg.naver && cfg.naver.client_id);
      var hasKakao = !!(cfg.kakao && cfg.kakao.rest_key);
      var ready = !!(cfg.endpoint && /^https:\/\//.test(cfg.endpoint));
      /* 돌아온 결과가 있으면 창구가 준비된 경우에만 처리한다(준비 전이면 주소만 조용히 되돌린다) */
      if (back) {
        if (ready && (hasNaver || hasKakao)) { finish(back); return; }
        cleanURL();
        if (back.code) msg('네이버·카카오 로그인은 준비 중이에요. 조금만 기다려 주세요.', true);
        try { mount(); } catch (e) {}
        return;
      }
      if (!ready) return;                    /* 창구 주소가 없으면 단추를 그리지 않는다 */
      if (!hasNaver && !hasKakao) return;
      if (!mount()) return;
    });
  }

  window.ParisSocial = {
    mount: mount,
    config: function () { return S.cfg; },
    callbackURL: callbackURL
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
