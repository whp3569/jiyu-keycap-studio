/* PARIS STUDIO — 계약서 보관·열람 (v1, 2026-11-29)
   ─────────────────────────────────────────────────────────────
   · 계약서를 만들면 계약/견 적 두 문서를 Firestore 에 저장하고, 각각 추측할 수 없는
     32자 토큰 링크를 만든다. 링크를 아는 사람은 그 문서 하나를 열 수 있다(목록은 없다).
   · 열람은 고객이 서명할 때 정한 6자리 비밀번호로 잠근다. 서버에는 pinHash(SHA-256)만 둔다.
   · 구글 로그인(기본) 또는 이메일 매직링크(보조)로 로그인한 본인(ownerEmail)은
     /contract/my/ 에서 자기 계약만 본다. 구글 세션은 포인트 계정(assets/account.js)과 같다.
   · 저장·출력·공유 횟수는 contracts/{token} 의 카운터와 events 하위 컬렉션에 남긴다.
     (클라이언트 기록이라 조작될 수 있다 — 화면에는 '기록은 참고용'으로 적는다.)
   설정: data/account.config.json 의 firebase(같은 프로젝트), data/contract.config.json 의 send.
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.ParisContracts) return;

  var SCRIPT = document.currentScript;
  var ROOT = (SCRIPT && SCRIPT.src) ? new URL(SCRIPT.src, location.href).pathname.replace(/assets\/contract-store\.js.*$/, '') : '../';
  var K = 'paris-contract-auth-v1';
  var STORE = { cfg: null, fb: null, send: null, ready: null, user: null, err: null };

  /* ---------- 작은 도구 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }
  function won(n) { var v = Number(n) || 0; return (v < 0 ? '-' : '') + Math.abs(v).toLocaleString('ko-KR'); }
  function digits(s) { return String(s || '').replace(/[^0-9]/g, ''); }
  function maskEmail(e) {
    var s = String(e || '');
    var at = s.indexOf('@');
    if (at < 1) return s ? s.slice(0, 2) + '***' : '비회원';
    var name = s.slice(0, at), host = s.slice(at);
    return (name.length <= 3 ? name.slice(0, 1) + '***' : name.slice(0, 3) + '***') + host;
  }
  function hex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function randomToken() {
    var a = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return hex(a);
  }
  async function sha256(s) {
    if (!window.crypto || !crypto.subtle) throw new Error('이 브라우저에서는 잠금을 쓸 수 없어요.');
    var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return hex(buf);
  }
  function pinProblem(pin) {
    var p = String(pin || '');
    if (!/^[0-9]{6}$/.test(p)) return '6자리 숫자로 정해 주세요.';
    if (/^(\d)\1{5}$/.test(p)) return '너무 쉬운 번호예요. 다른 번호를 정해 주세요.';
    var seq = '';
    for (var s = 0; s <= 9; s++) { for (var i = 0; i < 6; i++) seq += (s + i) % 10; }
    var seq2 = '';
    for (var s2 = 9; s2 >= 0; s2--) { for (var i2 = 0; i2 < 6; i2++) seq2 += (s2 - i2 + 10) % 10; }
    if (seq.indexOf(p) >= 0 || seq2.indexOf(p) >= 0) return '너무 쉬운 번호예요. 다른 번호를 정해 주세요.';
    return '';
  }
  function ts(v) { return v ? String(v).replace('T', ' ').slice(0, 16) : ''; }
  function ymd(d) {
    var p = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  /* ---------- 설정 ---------- */
  function loadJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function init() {
    if (STORE.ready) return STORE.ready;
    STORE.ready = Promise.all([loadJSON(ROOT + 'data/account.config.json'), loadJSON(ROOT + 'data/contract.config.json')])
      .then(function (r) {
        var acc = r[0] || {}, cc = r[1] || {};
        STORE.fb = (acc.on !== false && acc.firebase && acc.firebase.projectId && acc.firebase.apiKey) ? acc.firebase : null;
        STORE.send = (cc.send || {});
        STORE.cfg = cc;
        STORE.acc = acc;
        STORE.user = readAuth();
        return STORE;
      });
    return STORE.ready;
  }
  function project() { return STORE.fb ? STORE.fb.projectId : ''; }
  function key() { return STORE.fb ? STORE.fb.apiKey : ''; }
  function fsURL(path) {
    /* path 에 이미 쿼리(updateMask 등)가 있으면 & 로 잇는다 — ? 를 두 번 쓰면 key 가 마지막 값에 붙어 400 */
    var sep = path.indexOf('?') >= 0 ? '&' : '?';
    return 'https://firestore.googleapis.com/v1/projects/' + project() + '/databases/(default)/documents/' + path + sep + 'key=' + encodeURIComponent(key());
  }
  function authHeader() {
    var u = STORE.user;
    return (u && u.idToken && u.exp > Date.now() + 30000) ? { Authorization: 'Bearer ' + u.idToken } : {};
  }

  /* ---------- Firestore 값 변환 ---------- */
  function enc(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'string') return { stringValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
    if (typeof v === 'object') {
      var f = {};
      Object.keys(v).forEach(function (k) { f[k] = enc(v[k]); });
      return { mapValue: { fields: f } };
    }
    return { stringValue: String(v) };
  }
  function dec(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('booleanValue' in v) return !!v.booleanValue;
    if ('nullValue' in v) return null;
    if ('timestampValue' in v) return v.timestampValue;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(dec);
    if ('mapValue' in v) {
      var o = {}, f = v.mapValue.fields || {};
      Object.keys(f).forEach(function (k) { o[k] = dec(f[k]); });
      return o;
    }
    return null;
  }
  function docData(doc) {
    if (!doc || !doc.fields) return null;
    var o = {}, f = doc.fields;
    Object.keys(f).forEach(function (k) { o[k] = dec(f[k]); });
    return o;
  }

  /* ---------- 인증 ----------
     구글 로그인이 유일한 로그인 수단이다 — 포인트 계정(assets/account.js)과 같은 프로젝트·같은 브라우저 저장소를
     쓰므로 한쪽에서 로그인하면 다른 쪽도 로그인된 상태가 된다.
     세션 모양: { kind:'google', uid, email, name, photo, idToken, exp }.
     (예전 이메일 매직링크 세션은 읽기만 남겨 둔다 — 그 세션으로 로그인한 사람이 갑자기
       로그아웃되지 않게. 새로 만들지는 않는다.) */
  var FB = { promise: null, mod: null, app: null, auth: null, user: null };
  var AUTH_SUBS = [];

  function fireAuth() {
    for (var i = 0; i < AUTH_SUBS.length; i++) { try { AUTH_SUBS[i](STORE.user); } catch (e) {} }
  }
  function readAuth() {
    try {
      var o = JSON.parse(localStorage.getItem(K) || 'null');
      if (!o || !o.email) return null;
      return o;
    } catch (e) { return null; }
  }
  function writeAuth(o) {
    try { o ? localStorage.setItem(K, JSON.stringify(o)) : localStorage.removeItem(K); } catch (e) {}
    STORE.user = o;
  }
  function itURL(method) {
    return 'https://identitytoolkit.googleapis.com/v1/accounts:' + method + '?key=' + encodeURIComponent(key());
  }

  /* ── Firebase SDK (모듈 빌드, gstatic) — 구글 로그인용 ── */
  function loadFB() {
    if (!STORE.fb) return Promise.reject(new Error('로그인 연결이 아직 없어요.'));
    if (FB.promise) return FB.promise;
    var ver = (STORE.acc && STORE.acc.sdk) || '10.12.2';
    var base = 'https://www.gstatic.com/firebasejs/' + ver + '/';
    FB.promise = Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js')])
      .then(function (m) {
        var appM = m[0], authM = m[1];
        var app;
        try { app = appM.getApp(); } catch (e) { app = appM.initializeApp(STORE.fb); }
        var auth = authM.getAuth(app);
        try { auth.languageCode = 'ko'; } catch (e) {}
        FB.mod = authM; FB.app = app; FB.auth = auth;
        authM.onAuthStateChanged(auth, onFbUser, function () {});
        /* 리디렉션으로 돌아온 결과 — 이게 없으면 돌아와도 로그인 상태가 안 붙는 경우가 있다 */
        authM.getRedirectResult(auth).then(function (r) {
          if (r && r.user) onFbUser(r.user);
        }).catch(function (e) {
          STORE.redirectErr = (e && e.code) || 'redirect';
          fireAuth();
        });
        return FB;
      })
      .catch(function (e) { FB.promise = null; throw e; });
    return FB.promise;
  }
  function preload() { return loadFB().then(function () { return null; }).catch(function () { return null; }); }

  function expOf(t) {
    try {
      var p = String(t || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      var j = JSON.parse(atob(p));
      return (Number(j.exp) || 0) * 1000;
    } catch (e) { return Date.now() + 1800000; }
  }
  /* ── 소셜 로그인 기억 (v8.18) ──
     네이버·카카오 계정은 Firebase 사용자 레코드에 email·displayName 이 없다. 로그인 직후에는
     창구가 준 이름·이메일이 세션에 있지만, 앱을 다시 열면 Firebase 가 복원한 사용자만 남아
     '내 계정'으로 보이고 '확인 메일 다시 받기' 줄이 헛되이 떴다. 이 기기(localStorage)에
     uid 별로 이름·이메일·들어온 길만 남겨 다시 열 때 그대로 되살린다. 로그아웃하면 지운다. */
  var K_SOCIAL = 'paris-social-session-v1';
  function socialMap() { try { return JSON.parse(localStorage.getItem(K_SOCIAL) || '{}') || {}; } catch (e) { return {}; } }
  function saveSocial(uid, o) {
    if (!uid) return;
    /* email 은 **서비스가 확인해 준 값**만 남긴다. 네이버 프로필 주소처럼 확인되지 않은 값은
       contact 로만 두어, 다시 열었을 때 신원(이메일)처럼 쓰이지 않게 한다. */
    try { var m = socialMap(); m[uid] = { email: String((o && o.email) || ''), contact: String((o && o.contact) || ''),
      name: String((o && o.name) || ''), via: String((o && o.via) || '') };
      localStorage.setItem(K_SOCIAL, JSON.stringify(m)); } catch (e) {}
  }
  function readSocial(uid) { var m = socialMap(); return (uid && m[uid]) || null; }
  function forgetSocial(uid) {
    if (!uid) return;
    try { var m = socialMap(); delete m[uid]; localStorage.setItem(K_SOCIAL, JSON.stringify(m)); } catch (e) {}
  }

  function onFbUser(u) {
    if (!u) {
      FB.user = null;
      if (STORE.user && STORE.user.kind === 'google') { STORE.user = null; fireAuth(); }
      return;
    }
    FB.user = u;
    var prev = (STORE.user && STORE.user.uid === u.uid) ? STORE.user : null;
    var soc = prev ? null : readSocial(u.uid);
    STORE.user = {
      kind: 'google', uid: u.uid,
      /* 소셜 로그인(네이버·카카오) 계정은 Firebase 사용자 레코드에 email 이 없다.
         로그인한 계정의 이메일을 창구에서 받아 세션에 넣었으므로, 세션이 다시 그려질 때
         그 값을 잃지 않게 이어받는다(계약 목록·지원서가 이메일 기준이라 반드시 필요). */
      email: String(u.email || (prev && prev.email) || (soc && soc.email) || '').toLowerCase(),
      name: u.displayName || ((STORE.user && STORE.user.uid === u.uid && STORE.user.name) || (soc && soc.name) || ''),
      photo: u.photoURL || '', idToken: '', exp: 0,
      /* 어느 길로 들어왔는지 — 구글 단추는 'google', 이메일·비밀번호는 'email'.
         세션 자체는 구글과 같은 모양(kind:'google')을 그대로 둔다 — 이 세션을 읽는 화면
         (지원서·포인트·계약)이 분기 없이 동작하게. */
      via: (STORE.user && STORE.user.uid === u.uid && STORE.user.via) || (soc && soc.via) || 'google',
      contactEmail: (prev && prev.contactEmail) || (soc && soc.contact) || '',
      phone: (STORE.user && STORE.user.uid === u.uid && STORE.user.phone) || '',
      /* 이메일 확인 여부 — 구글 계정은 늘 true, 비밀번호 계정은 확인 메일을 누른 뒤에 true.
         계약서 자동 연결(claim)이 서버에서 이 값을 본다. */
      emailVerified: !!u.emailVerified
    };
    fireAuth();
    primeToken();
  }
  function primeToken() {
    if (!FB.user) return;
    FB.user.getIdToken().then(function (t) {
      if (!STORE.user || STORE.user.kind !== 'google') return;
      STORE.user.idToken = t; STORE.user.exp = expOf(t);
      fireAuth();
    }).catch(function () {});
  }
  /* 카톡·인스타 같은 인앱 브라우저 — 팝업이 안 뜨므로 처음부터 리디렉션.
     이름이 붙지 않은 일반 인앱 웹뷰도 있다: iOS 는 Safari 토큰이 없고,
     안드로이드는 '; wv)' 가 붙는다. (account.js 의 isInApp 과 같은 모양을 유지한다) */
  function isInApp() {
    var ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    if (/KAKAOTALK|Instagram|FBAN|FBAV|FBIOS|Line\/|NAVER\(inapp|DaumApps|Twitter|Snapchat|Pinterest/i.test(ua)) return true;
    if (/iPhone|iPad|iPod/i.test(ua) && !/Safari\//i.test(ua)) return true;
    if (/;\s*wv\)/i.test(ua)) return true;
    return false;
  }
  function waitUser(ms) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() {
        if (STORE.user) return resolve(true);
        if (Date.now() - t0 > ms) return resolve(false);
        setTimeout(tick, 250);
      })();
    });
  }

  /* 구글 로그인 — 누르면 바로 계정 선택 창. 팝업이 막히면 조용히 리디렉션. */
  async function signInGoogle() {
    await init();
    if (!STORE.fb) throw new Error('로그인 연결이 아직 없어요.');
    var fb = await loadFB();
    var authM = fb.mod, auth = fb.auth;
    var provider = new authM.GoogleAuthProvider();
    try { provider.setCustomParameters({ prompt: 'select_account' }); } catch (e) {}
    if (isInApp()) { await authM.signInWithRedirect(auth, provider); return { redirect: true }; }
    try {
      await authM.signInWithPopup(auth, provider);
      return { ok: true };
    } catch (err) {
      var code = (err && err.code) || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        if (await waitUser(2500)) return { ok: true };
        return { cancelled: true };
      }
      /* 팝업이 결과를 놓쳐도 로그인 자체는 끝난 경우가 있다 — 아주 잠깐 먼저 본다 */
      if (await waitUser(1200)) return { ok: true };
      /* 그 밖의 어떤 팝업 오류든(인앱 웹뷰의 internal-error·popup-blocked 등) 리디렉션으로 넘긴다.
         리디렉션은 이 창이 그대로 구글 화면에 갔다 돌아오므로 웹뷰에서 더 안전하다.
         (account.js 의 signIn 과 같은 규칙을 유지한다 — 한쪽만 고쳐지지 않게) */
      try {
        await authM.signInWithRedirect(auth, provider);
        return { redirect: true };
      } catch (e2) {
        throw err;
      }
    }
  }

  /* ── 이메일·비밀번호 (v8.03) ──
     구글 계정이 없는 사람을 위한 두 번째 길. Firebase Auth 의 이메일·비밀번호 제공자를 그대로 쓴다.
     · 이메일 링크(매직링크)는 쓰지 않는다 — 2026-11-29 일일 한도(QUOTA_EXCEEDED)로 소진된 이력이 있다.
     · 계정은 한 이메일에 하나 — Firebase 가 이미 그렇게 막고 있다(이미 있는 이메일로 또 만들면 EMAIL_EXISTS).
       그래서 '구글 계정과 이메일 계정을 합치는' 일 자체가 없다. 같은 이메일이면 같은 계정이고,
       그 이메일의 계정이 이미 있으면 문구로 안내만 한다(자동 병합을 하지 않는다).
     · 프로필은 accounts/{uid} 의 profile{name, phone, at} — 마이페이지 '내 정보'(계약서 자동 연결)가
       쓰는 바로 그 칸이다. 이름은 Firebase displayName 에도 같이 넣어 '내 정보' 첫 줄에 바로 보이게 한다.
     · 세션 모양은 구글과 같게 둔다(kind:'google'). 어느 길로 들어왔는지는 via:'email' 로만 남긴다. */
  function phoneDigits(p) {
    return String(p || '').replace(/[^0-9]/g, '').slice(0, 11);
  }
  function writeProfile(name, phone, marketing) {
    var u = STORE.user;
    if (!u || !u.uid) return Promise.resolve(false);
    var f = {
      name: { stringValue: String(name || '') },
      phone: { stringValue: String(phone || '').trim() },
      at: { stringValue: new Date().toISOString() }
    };
    var mk = {
      agree: { booleanValue: !!marketing },
      at: { stringValue: new Date().toISOString() },
      v: { integerValue: '1' }
    };
    /* profile 은 마이페이지 '내 정보'(계약서 자동 연결)가 읽는 칸, name 은 포인트 계정(account.js)이 읽는 칸 —
       둘을 같이 적어 어느 화면에서도 이름이 보이게 한다(문서가 없으면 새로 생긴다).
       marketing 은 마케팅 수신 동의 — 번호 수집(가입)과 분리된 선택 항목이라 따로 저장한다. */
    var mask = 'updateMask.fieldPaths=profile&updateMask.fieldPaths=name&updateMask.fieldPaths=marketing';
    return fetch(fsURL('accounts/' + encodeURIComponent(u.uid) + '?' + mask), {
      method: 'PATCH', headers: Object.assign({ 'Content-Type': 'application/json' }, authHeader()),
      body: JSON.stringify({ fields: { profile: { mapValue: { fields: f } }, name: f.name, marketing: { mapValue: { fields: mk } } } })
    }).then(function (r) { return r.ok; }).catch(function () { return false; });
  }
  async function signUpEmail(opt) {
    await init();
    if (!STORE.fb) throw new Error('로그인 연결이 아직 없어요.');
    var o = opt || {};
    var fb = await loadFB();
    /* 비밀번호는 이 한 줄로 Firebase 인증 서버에만 간다 — 우리 저장소(localStorage·Firestore)와 로그에는 남기지 않는다. */
    var cred = await fb.mod.createUserWithEmailAndPassword(fb.auth, String(o.email || '').trim(), String(o.password || ''));
    var name = String(o.name || '').trim();
    if (name) { try { await fb.mod.updateProfile(cred.user, { displayName: name }); } catch (e) {} }
    /* 확인 메일 한 통 — 계약서 자동 연결(claim)은 서버가 '이메일 확인'을 요구한다.
       구글 계정은 늘 확인된 상태지만 비밀번호 계정은 아니라서, 가입할 때 한 번 보내 둔다(실패해도 가입은 그대로). */
    try { await fb.mod.sendEmailVerification(cred.user); } catch (e) {}
    /* 세션은 구글과 같은 모양으로 직접 채운다 — onAuthStateChanged 를 기다리지 않고 토큰까지 여기서 받아 둔다.
       토큰이 없으면 accounts/{uid} 에 이름·번호를 쓸 수 없다(규칙이 로그인 본인만 허용). */
    STORE.user = {
      kind: 'google', uid: cred.user.uid, email: String(cred.user.email || o.email || '').toLowerCase(),
      name: name || cred.user.displayName || '', photo: cred.user.photoURL || '',
      idToken: '', exp: 0, via: 'email', phone: String(o.phone || '').trim()
    };
    try { var t = await cred.user.getIdToken(); STORE.user.idToken = t; STORE.user.exp = expOf(t); } catch (e) {}
    fireAuth();
    if (STORE.user.idToken) await writeProfile(name, o.phone, o.marketing);
    return { ok: true };
  }
  /* ── 네이버·카카오 로그인 (v8.06) ──
     Firebase Auth 에는 두 provider 가 없어서, 창구(Apps Script)가 서비스 계정 키로 서명한
     **커스텀 토큰**으로 로그인한다. 창구가 인가 코드를 각 서비스에 실제로 물어본 결과만
     돌아오므로 클라이언트가 이메일·uid 를 지어낼 수 없다.
     · 세션 모양은 구글과 같게(kind:'google') 두고 via:'naver'|'kakao' 로만 구분한다.
     · 이메일은 창구 응답값을 쓴다(Firebase 레코드에는 없음). 계약·지원서·포인트 화면이
       이메일/uid 를 그대로 쓰기 때문이다.
     · 이름은 accounts/{uid} 프로필에도 남겨 '내 정보' 첫 줄에 바로 보이게 한다. */
  async function signInSocial(token, info) {
    await init();
    if (!STORE.fb) throw new Error('로그인 연결이 아직 없어요.');
    var fb = await loadFB();
    var cred = await fb.mod.signInWithCustomToken(fb.auth, String(token || ''));
    var u = cred && cred.user;
    if (!u) throw new Error('로그인 정보를 받지 못했어요.');
    var inf = info || {};
    var via = String(inf.via || inf.provider || 'social').toLowerCase();
    /* emailTrusted=false(네이버)면 세션 이메일을 비워 둔다 — 그 주소는 서비스가 확인해 준 값이
       아니라 사용자가 적은 연락처라서, 이메일로 본인을 판정하는 계약 목록(owners/{email})의
       열쇠로 쓰면 남의 계약을 열 수 있다. 연락처는 contactEmail 로만 들고 있는다. */
    var trusted = inf.emailTrusted !== false;
    STORE.user = {
      kind: 'google', uid: u.uid,
      email: trusted ? String(inf.email || u.email || '').toLowerCase() : '',
      name: String(inf.name || u.displayName || ''), photo: u.photoURL || '',
      idToken: '', exp: 0, via: via, phone: '',
      contactEmail: String(inf.email || '').toLowerCase()
    };
    try { var t = await u.getIdToken(); STORE.user.idToken = t; STORE.user.exp = expOf(t); } catch (e) {}
    saveSocial(u.uid, { email: STORE.user.email || '', contact: inf.email || '', name: STORE.user.name, via: via });
    fireAuth();
    if (STORE.user.name) await writeProfile(STORE.user.name, '');
    return { ok: true, uid: u.uid, email: STORE.user.email, via: via };
  }
  async function signInEmail(email, password) {
    await init();
    if (!STORE.fb) throw new Error('로그인 연결이 아직 없어요.');
    var fb = await loadFB();
    var cred = await fb.mod.signInWithEmailAndPassword(fb.auth, String(email || '').trim(), String(password || ''));
    /* 토큰을 여기서 받아 둔다 — 로그인 직후 마이페이지가 계약 목록·계약서 찾기를 바로 부르므로,
       토큰이 없는 짧은 사이에 '먼저 로그인해 주세요'가 뜨지 않게. */
    try { var t = await cred.user.getIdToken();
      if (STORE.user && STORE.user.uid === cred.user.uid) { STORE.user.idToken = t; STORE.user.exp = expOf(t); }
    } catch (e) {}
    if (STORE.user) { STORE.user.via = 'email'; fireAuth(); }
    return { ok: true };
  }
  /* 확인 메일 — 다시 받기와 상태 확인. 마이페이지 '내 정보' 카드가 이 두 함수만 부르면 된다.
     (확인 전에는 계약서 자동 연결이 서버에서 막힌다 — 그대로 두는 것이 맞다: 남의 이메일만 아는 사람이
      계약서를 열면 안 되기 때문.) */
  async function sendVerify() {
    await init();
    var fb = await loadFB();
    if (!fb.user) return { ok: false, code: 'no-user' };
    try { await fb.user.reload(); } catch (e) {}
    if (fb.user.emailVerified) {
      if (STORE.user) { STORE.user.emailVerified = true; fireAuth(); }
      return { verified: true };
    }
    await fb.mod.sendEmailVerification(fb.user);
    return { ok: true };
  }
  async function refreshVerify() {
    try {
      await init();
      var fb = await loadFB();
      if (!fb.user) return false;
      await fb.user.reload();
      var v = !!fb.user.emailVerified;
      if (STORE.user && STORE.user.uid === fb.user.uid && STORE.user.emailVerified !== v) {
        STORE.user.emailVerified = v; fireAuth();
      }
      return v;
    } catch (e) { return !!(STORE.user && STORE.user.emailVerified); }
  }
  function verified() { return !!(STORE.user && STORE.user.emailVerified); }

  /* 비밀번호 재설정 — Firebase 가 보내는 기본 메일·화면을 쓴다(발송 한도가 넉넉하다). */
  async function sendReset(email) {
    await init();
    if (!STORE.fb) throw new Error('로그인 연결이 아직 없어요.');
    var fb = await loadFB();
    await fb.mod.sendPasswordResetEmail(fb.auth, String(email || '').trim());
    return { ok: true };
  }
  /* 이 이메일에 어떤 로그인 수단이 붙어 있나 — 프로젝트가 이메일 열람 보호를 켜 두면 늘 빈 배열이 온다.
     그래도 부르는 이유: 켜져 있지 않은 경우엔 'google.com' 을 받아 문구를 더 정확히 고를 수 있다. */
  async function signInMethods(email) {
    try {
      await init();
      var fb = await loadFB();
      var m = await fb.mod.fetchSignInMethodsForEmail(fb.auth, String(email || '').trim());
      return Array.isArray(m) ? m : [];
    } catch (e) { return []; }
  }

  /* ── 회원 계정 만들기 동의 ──
     구글 로그인 한 번이면 계정이 만들어지므로, 처음 만드는 사람에게만 동의를 받는다.
     이력: 이 기기(localStorage)에 시각과 함께 남기고, 로그인 뒤에는 계정 문서(accounts/{uid})의
     memberConsent 필드에도 남긴다(규칙이 막으면 기기 기록만 남고 화면은 그대로). */
  var K_CONSENT = 'paris-member-consent-v1';
  function consentText() {
    return '이름·이메일(이메일로 가입했다면 입력한 휴대폰 번호)로 회원 계정을 만들고, 지원·계약·주문 내역 안내에 그 값을 이용하는 데 동의합니다.';
  }
  function consentGiven() {
    try { return !!localStorage.getItem(K_CONSENT); } catch (e) { return false; }
  }
  function saveConsent() {
    var rec = { at: new Date().toISOString(), v: 1, text: consentText() };
    try { localStorage.setItem(K_CONSENT, JSON.stringify(rec)); } catch (e) {}
    var u = STORE.user;
    if (!u || u.kind !== 'google' || !u.uid) return Promise.resolve(false);
    var body = { fields: { memberConsent: enc(rec) } };
    return fetch(fsURL('accounts/' + encodeURIComponent(u.uid) + '?updateMask.fieldPaths=memberConsent'), {
      method: 'PATCH', headers: Object.assign({ 'Content-Type': 'application/json' }, authHeader()),
      body: JSON.stringify(body)
    }).then(function (r) { return r.ok; }).catch(function () { return false; });
  }

  async function refresh(force) {
    var u = STORE.user;
    if (!u) return null;
    if (u.kind === 'google') {
      /* SDK 가 토큰을 스스로 갱신한다. 준비 전이면 들고 있던 토큰으로 한 번 시도.
         force=true 면 서버에서 새 토큰을 받는다 — 메일 확인 직후처럼 토큰의 email_verified 가
         아직 false 로 남아 있을 때 한 번 더 시도하는 용도. */
      if (FB.user) {
        try {
          var t = await FB.user.getIdToken(!!force || !!(u.exp && u.exp < Date.now() + 60000));
          if (!STORE.user || STORE.user.kind !== 'google') return null;
          STORE.user.idToken = t; STORE.user.exp = expOf(t);
        } catch (e) { return null; }
      }
      return STORE.user && STORE.user.idToken ? STORE.user : null;
    }
    if (!u.refreshToken) return null;
    if (u.exp > Date.now() + 30000) return u;
    var res = await fetch('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(key()), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: u.refreshToken })
    });
    var j = await res.json().catch(function () { return null; });
    if (!res.ok || !j || !j.id_token) { writeAuth(null); return null; }
    writeAuth({ email: u.email, idToken: j.id_token, refreshToken: j.refresh_token || u.refreshToken, exp: Date.now() + Number(j.expires_in || 3600) * 1000 });
    return STORE.user;
  }
  async function authed(url, opt) {
    await init(); await refresh();
    var h = Object.assign({}, (opt && opt.headers) || {}, authHeader());
    var res = await fetch(url, Object.assign({}, opt, { headers: h }));
    if (res.status === 401 || res.status === 403) throw new Error('로그인이 필요해요.');
    return res;
  }
  async function logout() {
    if (STORE.user && STORE.user.uid) forgetSocial(STORE.user.uid);
    try { if (FB.auth && FB.mod) await FB.mod.signOut(FB.auth); } catch (e) {}
    FB.user = null;
    writeAuth(null);
    fireAuth();
  }
  /* 본인 확인 — 지금 로그인한 그 계정으로 한 번 더 인증한다(계정 전환 불가).
     Firebase 가 계정 삭제에 '최근 로그인'을 요구하기 때문에 탈퇴 직전에 부른다. */
  async function reauth() {
    await init();
    var fb = await loadFB();
    if (!fb.user) throw new Error('로그인이 필요해요.');
    var provider = new fb.mod.GoogleAuthProvider();
    try { provider.setCustomParameters({ prompt: 'select_account' }); } catch (e) {}
    await fb.mod.reauthenticateWithPopup(fb.auth, provider);
    return true;
  }

  /* 회원 탈퇴 마지막 단계 — Firebase 로그인 계정을 지운다.
     방금 로그인한 지 오래면 auth/requires-recent-login 이 온다. 그때는 문서를 되돌리지 않고
     화면이 '계정은 남아 있으니 다시 로그인하고 한 번 더'라고 안내한다. */
  async function deleteUser() {
    try {
      var fb = await loadFB();
      if (!fb.user) return { ok: false, code: 'no-user' };
      await fb.mod.deleteUser(fb.user);
      FB.user = null; writeAuth(null); fireAuth();
      return { ok: true };
    } catch (e) {
      return { ok: false, code: (e && e.code) || 'error', message: (e && e.message) || '' };
    }
  }
  function user() { return STORE.user; }
  /* 실제 로그인 수단(google.com / password …). 사이트는 구글만 열어 두었고,
     탈퇴 직전 본인 확인은 구글 계정일 때만 한다. */
  function provider() {
    try { return (FB.user && FB.user.providerData && FB.user.providerData[0] && FB.user.providerData[0].providerId) || ''; } catch (e) { return ''; }
  }
  function onChange(fn) { if (typeof fn === 'function') AUTH_SUBS.push(fn); }

  /* ---------- 저장 ---------- */
  function pinHashOf(token, pin) {
    return sha256(String(token) + ':' + String(pin));
  }
  async function putDoc(path, data) {
    var body = { fields: {} };
    Object.keys(data).forEach(function (k) { body.fields[k] = enc(data[k]); });
    var res = await fetch(fsURL(path), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      var j = await res.json().catch(function () { return null; });
      var msg = (j && j.error && j.error.status) || ('HTTP ' + res.status);
      throw new Error('보관하지 못했어요 (' + msg + ')');
    }
    return res.json();
  }
  function summaryOf(v, kind, docNo, token, pairToken) {    return {
      token: token, kind: kind, docNo: docNo, pairToken: pairToken,
      company: v.company || '', rep: v.rep || '',
      total: (v.amounts && v.amounts.total) || 0,
      issued_on: v.issuedOn || ymd(new Date()),
      ownerEmail: (v.ownerEmail || '').toLowerCase()
    };
  }
  function nameNorm(n) { return String(n || '').replace(/[\s\-_.]/g, ''); }

  /* 영업 실적 색인 — repIndex/{code}/items/{token}
     계약서 원본에는 고객 이름·번호가 있으니 여기에는 가린 이름만 둔다(김○○).
     규칙이 아직 배포되지 않았으면 조용히 실패하고, 계약 저장은 그대로 진행된다. */
  function maskPerson(n) {
    var s = String(n || '').trim();
    if (!s) return '';
    if (s.length <= 1) return s;
    return s.slice(0, 1) + new Array(s.length).join('○');
  }
  function normalizeCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function putRepIndex(v, token) {
    var code = normalizeCode(v.repCode);
    if (!code) return Promise.resolve(null);
    var idx = {
      schema: 1, code: code, token: token,
      docNo: (v.docs && v.docs.contract_no) || '',
      at: new Date().toISOString(),
      amount: (v.amounts && v.amounts.total) || 0,
      status: (v.status || 'signed'),
      repName: v.repName || '',
      repTitle: v.repTitle || '',
      repTier: v.repTier || '',
      repRate: (typeof v.repRate === 'number') ? v.repRate : 0,
      repDiscount: (typeof v.repDiscount === 'number') ? v.repDiscount : 0,
      customerMasked: maskPerson(v.customer && (v.customer.company || v.customer.rep)),
      depositWait: (v.status === 'pending')
    };
    return putDoc('repIndex/' + code + '/items/' + token, idx);
  }
  function phoneNorm(p) {
    var d = String(p || '').replace(/[^0-9]/g, '');
    if (d.length === 11) return d.slice(0, 3) + d.slice(3, 7) + d.slice(7);   /* 01012345678 */
    if (d.length === 10) return d.slice(0, 3) + d.slice(3, 6) + d.slice(6);
    return d;
  }
  async function claimHash(name, phone) {
    return sha256('claim:' + nameNorm(name) + '|' + phoneNorm(phone));
  }
  async function save(v) {
    await init();
    if (!STORE.fb) throw new Error('보관 연결이 아직 없어요.');
    var ek = (v.ownerEmail || '').toLowerCase();
    var which = v.which === 'contract' || v.which === 'quote' ? v.which : 'both';
    var makeC = which !== 'quote', makeQ = which !== 'contract';
    var ct = randomToken(), qt = randomToken();
    var ph = await claimHash(v.customer && v.customer.rep, v.customer && (v.customer.contact || v.customer.phone));
    var common = {
      ownerEmail: ek,      nameNorm: nameNorm(v.customer && v.customer.rep),
      phoneNorm: phoneNorm(v.customer && (v.customer.contact || v.customer.phone)),
      phoneHash: ph,
      claimCount: 0,
      customer: v.customer, items: v.items, amounts: v.amounts, terms: v.terms,
      signature: v.signature || '', consents: v.consents || {},
      docs: v.docs, subject: v.subject || '',
      pinFormat: '6digit', pinFailCount: 0, pinLockUntil: 0,
      savedCount: 0, printedCount: 0, sharedCount: 0, openedCount: 0,
      lastSavedAt: '', lastSavedBy: '', lastPrintedAt: '', lastPrintedBy: '', firstOpenedAt: '',
      createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 365 * 864e5).toISOString(),
      version: v.version || '',
      /* 영업자(담당) 기록 — 내부 실적용. 고객 문서·PDF·열람 화면에는 넣지 않는다. */
      repCode: (typeof v.repCode === 'string' && v.repCode) ? v.repCode : null,
      repName: v.repName || '',
      repTitle: v.repTitle || '',
      repTier: v.repTier || '',
      repRate: (typeof v.repRate === 'number') ? v.repRate : 0,
      repDiscount: (typeof v.repDiscount === 'number') ? v.repDiscount : 0
    };
    /* 계약 당시 화면 — 그때의 문서·계좌·조항·금액을 함께 보관한다(읽기 전용) */
    if (v.snapshot && typeof v.snapshot === 'object') common.snapshot = v.snapshot;
    var out = { contract: null, quote: null };
    if (makeC) {
      var cData = Object.assign({}, common, { kind: 'contract', docNo: v.docs.contract_no, quoteNo: v.docs.quote_no,
        pairToken: makeQ ? qt : '', pinHash: v.pin ? await pinHashOf(ct, v.pin) : '',
        status: v.status || 'signed', signedAt: v.signedAt || '', signedBy: v.signedBy || '' });
      await putDoc('contracts/' + ct, cData);
      out.contract = { token: ct, url: viewURL(ct), sign: signURL(ct) };
      /* v8.13 — 이메일이 없는 계약(_none)은 색인을 만들지 않는다. 아무도 읽을 수 없는 자리이고,
         규칙(v5)도 그 자리 만들기를 막는다. */
      if (ek) await putDoc('owners/' + encodeURIComponent(ek) + '/items/' + ct, summaryOf(v, 'contract', v.docs.contract_no, ct, makeQ ? qt : ''));
      await putRepIndex(v, ct, cData).catch(function () { return null; });
    }
    if (makeQ) {
      var qData = Object.assign({}, common, { kind: 'quote', docNo: v.docs.quote_no, contractNo: v.docs.contract_no,
        pairToken: makeC ? ct : '', pinHash: v.pin ? await pinHashOf(qt, v.pin) : '', signature: '',
        status: v.status || 'signed', signedAt: v.signedAt || '', signedBy: v.signedBy || '' });
      await putDoc('contracts/' + qt, qData);
      out.quote = { token: qt, url: viewURL(qt), sign: signURL(qt) };
      if (ek) await putDoc('owners/' + encodeURIComponent(ek) + '/items/' + qt, summaryOf(v, 'quote', v.docs.quote_no, qt, makeC ? ct : ''));
    }
    return out;
  }
  function viewURL(token) { return location.origin + ROOT + 'contract/view/?c=' + encodeURIComponent(token); }
  function signURL(token) { return location.origin + ROOT + 'contract/sign/?c=' + encodeURIComponent(token); }
  async function sign(token, opt) {
    await init();
    opt = opt || {};
    /* v8.03 — 열람 비밀번호를 없앴다. 서명만 남긴다(옛 문서에 pinHash 가 있어도 건드리지 않는다
       — 규칙이 '이미 있는 pinHash 는 못 바꾼다'고 막고 있어서 빈 값으로 덮으면 서명이 실패한다). */
    var fields = {
      signature: opt.signature || '', signedAt: new Date().toISOString(),
      signedBy: opt.signedBy || 'guest', status: 'signed'
    };
    if (opt.pinHash) { fields.pinHash = String(opt.pinHash); fields.pinFormat = opt.pinFormat || '6digit'; }
    if (opt.email) fields.ownerEmail = String(opt.email).toLowerCase();
    var mask = Object.keys(fields).map(function (k) { return 'updateMask.fieldPaths=' + k; }).join('&');
    var body = { fields: {} };
    Object.keys(fields).forEach(function (k) { body.fields[k] = enc(fields[k]); });
    var res = await fetch(fsURL('contracts/' + token + '?' + mask), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('서명을 저장하지 못했어요 (HTTP ' + res.status + ')');
    return true;
  }

  /* ---------- 읽기 ---------- */
  async function get(token) {
    await init();
    if (!STORE.fb || !token) return null;
    var res = await fetch(fsURL('contracts/' + encodeURIComponent(token)));
    if (res.status === 404) return null;
    if (!res.ok) return null;
    return docData(await res.json());
  }
  async function mine() {
    await init();
    var u = await refresh();
    if (!u) return [];
    var res = await fetch(fsURL('owners/' + encodeURIComponent(u.email) + '/items'), { headers: authHeader() });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error('목록을 불러오지 못했어요 (HTTP ' + res.status + ')');
    var j = await res.json();
    var list = (j.documents || []).map(docData).filter(Boolean);
    var full = await Promise.all(list.map(function (it) { return get(it.token).catch(function () { return null; }); }));
    return list.map(function (it, i) { return Object.assign({}, it, { data: full[i] }); });
  }

  /* ---------- 발송 창구 공통 호출 (v8.02) ----------
     창구는 이제 '열쇠'가 아니라 '로그인한 사람'을 본다. 요청마다
     ① Firebase ID 토큰 ② 요청 시각 ③ HMAC 서명을 붙인다.
     열쇠는 사이트 JSON 에 실려 누구나 읽을 수 있으므로 서명은 2차 방어일 뿐이다. */
  function sigText(p) {
    return String(p.at || '') + '|' + String(p.action || '') + '|' + String(p.doc_no || '') + '|' + String(p.token || '');
  }
  function hmacHex(key, msg) {
    if (!(window.crypto && crypto.subtle && window.TextEncoder)) return Promise.reject(new Error('no-crypto'));
    var e = new TextEncoder();
    return crypto.subtle.importKey('raw', e.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
      .then(function (k) { return crypto.subtle.sign('HMAC', k, e.encode(msg)); })
      .then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      });
  }
  async function send(p, opt) {
    await init();
    var ep = STORE.send && STORE.send.endpoint;
    if (!ep) return { ok: false, status: 0, j: null, error: '연결이 아직 없어요.' };
    var u = null;
    if (!(opt && opt.anon)) { try { u = await refresh(); } catch (e) { u = null; } }
    p.at = new Date().toISOString();
    p.idToken = (u && u.idToken) || '';
    try { p.sig = await hmacHex((STORE.send && STORE.send.key) || '', sigText(p)); } catch (e2) { p.sig = ''; }
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 25000);
    try {
      var res = await fetch(ep, { method: 'POST', body: JSON.stringify(p), signal: ctl ? ctl.signal : undefined });
      clearTimeout(timer);
      var t = await res.text();
      var j = null; try { j = JSON.parse(t); } catch (e3) { j = null; }
      if (!j) return { ok: false, status: res.status, j: null, error: '응답을 읽지 못했어요.' };
      var st = (j.status !== undefined && j.status !== null) ? j.status : res.status;
      var ok = (j.ok === true || st === 200 || st === 'sent' || st === 'ok');
      return { ok: ok, status: st, j: j, http: res.status };
    } catch (e4) {
      clearTimeout(timer);
      return { ok: false, status: 'network', j: null, error: (e4 && e4.name === 'AbortError') ? '응답이 늦어 그만두었어요' : '인터넷 연결을 확인해 주세요.' };
    }
  }

  /* ---------- 이름+번호로 내 계약 찾기 (서버가 처리) ---------- */
  async function claim(name, phone) {
    await init();
    var u = await refresh();
    if (!u) return { ok: false, error: '먼저 로그인해 주세요.' };
    try {
      var out = await send({
        key: (STORE.send && STORE.send.key) || '',
        action: 'claim',
        name: String(name || '').trim(), phone: String(phone || '').trim(),
        require_pin: !!((STORE.cfg && STORE.cfg.claim) || {}).requirePin
      });
      if (!out.j) return { ok: false, error: out.error || '응답을 읽지 못했어요.' };
      var j = out.j;
      if (j.ok === true || j.status === 200) {
        var items = j.items || [];
        /* 서버가 ownerEmail 을 바꿔 주면, 마이페이지 목록(색인)은 내가 만든다. */
        for (var i = 0; i < items.length; i++) {
          try {
            var d = await get(items[i].token);
            if (d) await putDoc('owners/' + encodeURIComponent(u.email) + '/items/' + items[i].token,
              summaryOf({ company: d.customer && d.customer.company, rep: d.customer && d.customer.rep,
                amounts: d.amounts, ownerEmail: u.email, issuedOn: d.docs && d.docs.issued_on },
                d.kind, d.docNo, items[i].token, d.pairToken || ''));
          } catch (e) {}
        }
        return { ok: true, items: items, count: j.count || items.length, blocked: j.blocked || [] };
      }
      var st = j.status;
      if (st === 429) return { ok: false, status: 429, error: '시도가 너무 많아요. 잠시 뒤 다시 해 주세요.' };
      if (st === 400) return { ok: false, status: 400, error: j.error || '이메일 인증을 먼저 해 주세요.' };
      return { ok: false, status: st, error: j.error || '찾지 못했어요.' };
    } catch (e) {
      return { ok: false, error: (e && e.name === 'AbortError') ? '응답이 늦어 그만두었어요' : '인터넷 연결을 확인해 주세요.' };
    }
  }

  /* ---------- 카운터·잠금 ---------- */
  var LAST = {};
  async function bump(token, type, by) {
    if (!STORE.fb || !token) return null;
    by = by || (STORE.user ? STORE.user.email : 'guest');
    var map = { save: 'savedCount', print: 'printedCount', share: 'sharedCount', open: 'openedCount' };
    var f = map[type];
    if (!f) return null;
    var doc = 'projects/' + project() + '/databases/(default)/documents/contracts/' + token;
    var tf = [{ fieldPath: f, increment: { integerValue: '1' } }];
    if (type === 'print') tf.push({ fieldPath: 'lastPrintedAt', setToServerValue: 'REQUEST_TIME' });
    if (type === 'save') tf.push({ fieldPath: 'lastSavedAt', setToServerValue: 'REQUEST_TIME' });
    if (type === 'open') tf.push({ fieldPath: 'firstOpenedAt', setToServerValue: 'REQUEST_TIME' });
    var byField = type === 'print' ? 'lastPrintedBy' : type === 'save' ? 'lastSavedBy' : '';
    try {
      await fetch('https://firestore.googleapis.com/v1/projects/' + project() + '/databases/(default)/documents:commit?key=' + encodeURIComponent(key()), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ writes: [{ transform: { document: doc, fieldTransforms: tf } }] })
      });
      if (byField) {
        await fetch(fsURL('contracts/' + token + '?updateMask.fieldPaths=' + byField), {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields: { [byField]: enc(by) } })
        });
      }
      await fetch(fsURL('contracts/' + token + '/events'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { type: enc(type), by: enc(by), at: enc(new Date().toISOString()), ua: enc(String(navigator.userAgent || '').slice(0, 120)) } })
      });
      LAST[token] = LAST[token] || {};
      LAST[token][type] = by;
    } catch (e) { STORE.err = e; }
    return { type: type, by: by };
  }
  function lockState(data) {
    var until = Number(data && data.pinLockUntil) || 0;
    if (until > Date.now()) return { locked: true, mins: Math.max(1, Math.ceil((until - Date.now()) / 60000)) };
    return { locked: false, mins: 0, fails: Number(data && data.pinFailCount) || 0 };
  }
  async function failPin(token, data) {
    var n = (Number(data && data.pinFailCount) || 0) + 1;
    var lock = n >= 5 ? Date.now() + 10 * 60000 : 0;
    try {
      await fetch(fsURL('contracts/' + token + '?updateMask.fieldPaths=pinFailCount&updateMask.fieldPaths=pinLockUntil'), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { pinFailCount: enc(n), pinLockUntil: enc(lock) } })
      });
    } catch (e) {}
    return { fails: n, remaining: Math.max(0, 5 - n), locked: !!lock, mins: lock ? 10 : 0 };
  }
  async function clearPinFails(token) {
    try {
      await fetch(fsURL('contracts/' + token + '?updateMask.fieldPaths=pinFailCount&updateMask.fieldPaths=pinLockUntil'), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { pinFailCount: enc(0), pinLockUntil: enc(0) } })
      });
    } catch (e) {}
  }
  async function checkPin(token, data, pin) {
    var lk = lockState(data);
    if (lk.locked) return { ok: false, locked: true, mins: lk.mins };
    var h = await pinHashOf(token, pin);
    if (h === (data.pinHash || '')) { clearPinFails(token); return { ok: true }; }
    var r = await failPin(token, data);
    return { ok: false, fails: r.fails, remaining: r.remaining, locked: r.locked, mins: r.mins };
  }
  async function setPin(token, pin) {
    var h = await pinHashOf(token, pin);
    var res = await fetch(fsURL('contracts/' + token + '?updateMask.fieldPaths=pinHash'), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { pinHash: enc(h) } })
    });
    return res.ok;
  }
  /* ---------- 열람 확인 (v8.03) — 비밀번호 대신 '이름 + 핸드폰 번호' ----------
     문서에 보존된 이름·번호와 정규화(공백·하이픈 무시, 숫자만)해서 비교한다.
     둘 다 맞아야 통과. 시도 제한은 옛 비밀번호 카운터(pinFailCount·pinLockUntil)를 그대로 쓴다
     — 규칙이 이 두 필드의 갱신을 이미 허용하고 있어 배포 없이도 동작한다. */
  function normName(s) { return String(s == null ? '' : s).replace(/[\s\-_.]/g, '').toLowerCase(); }
  function normPhone(s) { return String(s == null ? '' : s).replace(/[^0-9]/g, ''); }
  function docNames(d) {
    var c = (d && d.customer) || {}, out = [];
    [c.rep, c.signer, d && d.nameNorm].forEach(function (v) { var n = normName(v); if (n) out.push(n); });
    return out;
  }
  function docPhones(d) {
    var c = (d && d.customer) || {}, out = [];
    [c.contact, c.phone, d && d.phoneNorm].forEach(function (v) { var p = normPhone(v); if (p) out.push(p); });
    return out;
  }
  function matchIdentity(d, name, phone) {
    var n = normName(name), p = normPhone(phone);
    if (!n || p.length < 9) return false;
    return docNames(d).indexOf(n) >= 0 && docPhones(d).indexOf(p) >= 0;
  }

  function isOwner(data) {
    var u = STORE.user;
    return !!(u && data && String(data.ownerEmail || '').toLowerCase() === String(u.email || '').toLowerCase());
  }
  function isOperator() {
    var u = STORE.user;
    return !!(u && String(u.email || '').toLowerCase() === 'whp3569@gmail.com');
  }

  /* ---------- PDF ---------- */
  function payloadFromDoc(d, action) {
    var c = d.customer || {}, docs = d.docs || {}, t = d.terms || {};
    var company = (STORE.cfg && STORE.cfg.company_mail) || '';
    return {
      key: (STORE.send && STORE.send.key) || '',
      to: c.email || '',
      cc: 'none', reply_to: company,
      subject: '[계약·견적] ' + (c.company || '') + ' · ' + ((d.items || [])[0] || {}).name,
      doc_no: docs.contract_no || d.docNo || '',
      quote_no: docs.quote_no || '',
      action: action || '',
      customer: { company: c.company || '', rep: c.rep || '', biz: c.biz_no || '', address: c.address || '', phone: c.contact || '', email: c.email || '' },
      items: (d.items || []).map(function (it) { return { name: it.name, unit: it.unit, qty: it.qty }; }),
      discount: t.discount_plan || 0, discount2: t.discount_extra || 0, disc_reason: t.discount_reason || '',
      plan: t.plan || '', start: t.start || '', end: t.end || '', pay: t.pay || '',
      pay_mode: t.pay_mode || '', deposit_pct: (t.deposit_pct === 0 || t.deposit_pct) ? t.deposit_pct : '', balance_due: t.balance_due || '',
      partner: docs.partner || { name: '', phone: '', email: '' },
      signer: c.signer || c.rep || '',
      signature: d.signature || '',
      issued_at: docs.issued_on || '',
      quote_valid_days: docs.valid_days || 14
    };
  }
  async function pdf(d, kind, pin) {
    await init();
    var ep = STORE.send && STORE.send.endpoint;
    if (!ep) return { ok: false, error: 'PDF 저장은 연결되면 바로 돼요.' };
    var body = payloadFromDoc(d, 'pdf');
    body.which = kind || 'contract';
    try {
      /* PDF 는 메일을 보내지 않는 요청이라 로그인 없이도 만든다(고객 인쇄용). */
      var out = await send(body, { anon: true });
      var j = out.j;
      if (!j) return { ok: false, error: out.error || '응답을 읽지 못했어요.' };
      var st = j.status;
      if (j.ok !== true && !(st === 'sent' || st === 'ok' || st === 200 || st === 'success')) {
        return { ok: false, error: (j.error || ('발송 서버 오류(' + st + ')')) };
      }
      var list = (j.files || j.attachments || []).filter(function (f) { return f && (f.base64 || f.data_url); });
      var pick = list.filter(function (f) { return (f.kind || '') === kind; });
      var f = (pick[0] || list[0]);
      if (!f) return { ok: false, error: 'PDF 응답이 비어 있어요.' };
      var name = (kind === 'quote' ? '견적서' : '계약서') + '_' + String((d.customer && (d.customer.company || d.customer.rep)) || '고객').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 30) + '_' + (kind === 'quote' ? (d.docs && d.docs.quote_no) : (d.docs && d.docs.contract_no)) + '.pdf';
      var enc = await encryptPdf(blobOf(f.base64 || f.data_url), pin);
      return { ok: true, name: name, blob: enc.blob, encrypted: enc.encrypted };
    } catch (e) {
      return { ok: false, error: (e && e.name === 'AbortError') ? '응답이 늦어 그만두었어요' : '인터넷 연결을 확인해 주세요' };
    }
  }
  var PDFLIB = null;
  function loadPdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (PDFLIB) return PDFLIB;
    PDFLIB = new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = ROOT + 'assets/vendor/pdf-lib.min.js';
      sc.onload = function () { resolve(window.PDFLib); };
      sc.onerror = function () { PDFLIB = null; reject(new Error('암호화 도구를 불러오지 못했어요')); };
      document.head.appendChild(sc);
    });
    return PDFLIB;
  }
  function ownerPw() {
    var a = new Uint8Array(24); (window.crypto || window.msCrypto).getRandomValues(a);
    return hex(a);
  }
  async function encryptPdf(blob, pin) {
    var on = !(STORE.cfg && STORE.cfg.pdf && STORE.cfg.pdf.encrypt === false);
    if (!on || !pin) return { blob: blob, encrypted: false, reason: on ? 'pin' : 'off' };
    try {
      var lib = await loadPdfLib();
      var bytes = new Uint8Array(await blob.arrayBuffer());
      var doc = await lib.PDFDocument.load(bytes, { ignoreEncryption: true });
      doc.encrypt({
        userPassword: String(pin), ownerPassword: ownerPw(), algorithm: 'AES-128',
        permissions: { printing: false, copying: false, modifying: false, annotating: true, fillingForms: true, documentAssembly: false }
      });
      var out = await doc.save();
      return { blob: new Blob([out], { type: 'application/pdf' }), encrypted: true };
    } catch (e) {
      return { blob: blob, encrypted: false, reason: 'error' };
    }
  }
  function blobOf(b64) {
    var s = String(b64 || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
    var bin = atob(s), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: 'application/pdf' });
  }
  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a);
    try { a.click(); } catch (e) { window.open(url, '_blank'); }
    setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 3000);
    setTimeout(function () { URL.revokeObjectURL(url); }, 120000);
    return url;
  }

  /* ---------- 입금 계좌 ---------- */
  function bankInfo() {
    var b = (STORE.cfg && STORE.cfg.bank) || {};
    if (!b.bank || !b.account) return null;
    var acc = String(b.account_display || b.account).trim();
    if (acc.indexOf('-') < 0) acc = fmtAccount(acc);
    return { bank: b.bank, holder: b.holder || '', account: acc, raw: String(b.account).trim(), note: b.note || '' };
  }
  function fmtAccount(a) {
    var d = String(a || '').replace(/[^0-9]/g, '');
    if (d.length === 13) return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6);
    return d.replace(/(\d{4})(?=\d)/g, '$1-');
  }
  function bankHTML(amount, style, terms) {
    var b = bankInfo();
    var p = payInfo(amount, terms);
    var s = style || 'screen';
    var acctLine = b ? (esc(b.bank) + ' ' + esc(b.account) + (b.holder ? ' <span style="color:#5B4A55">· 예금주 ' + esc(b.holder) + '</span>' : '')) : '';
    if (s === 'print') {
      if (!b && p.mode !== 'split') return '';
      var rows = '';
      if (b) rows += '<tr><th style="width:30%">입금 계좌</th><td>' + esc(b.bank) + ' ' + esc(b.account) + (b.holder ? ' · 예금주 ' + esc(b.holder) : '') + '</td></tr>';
      if (p.mode === 'split') {
        rows += '<tr><th>계약금 ' + p.pct + '% — 지금 입금하실 금액</th><td><b>' + won(p.deposit) + '원</b> <span style="font-size:9pt;color:#5B4A55">(부가세 포함 · 계약 체결 시)</span></td></tr>' +
          '<tr><th>잔금 ' + (100 - p.pct) + '% — 납부 기일 ' + esc(p.due || '별도 협의') + '</th><td><b>' + won(p.balance) + '원</b> <span style="font-size:9pt;color:#5B4A55">(부가세 포함 · ' + esc(p.due || '별도 협의') + '까지)</span></td></tr>' +
          '<tr><th>합계 (부가세 포함)</th><td><b>' + won(p.total) + '원</b></td></tr>';
      } else {
        rows += '<tr><th>입금액 (부가세 포함)</th><td><b>' + won(p.total) + '원</b></td></tr>';
      }
      if (b && b.note) rows += '<tr><th>안내</th><td style="font-size:9pt;color:#444">' + esc(b.note) + '</td></tr>';
      return '<table class="doc-tb" style="margin-top:8px">' + rows + '</table>';
    }
    if (!b && p.mode !== 'split') return '';
    var html = '<div class="bank">';
    if (b) {
      html += '<div class="bk-h">입금 계좌</div>' +
        '<div class="bk-row"><span class="bk-name">' + esc(b.bank) + (b.holder ? ' · ' + esc(b.holder) : '') + '</span>' +
        '<button type="button" class="bk-copy" data-acct="' + esc(b.raw) + '">복사</button></div>' +
        '<div class="bk-no">' + esc(b.account) + '</div>';
    }
    if (p.mode === 'split') {
      html += '<div class="bk-amt">지금 입금하실 금액 <b>' + won(p.deposit) + '원</b><span class="bk-pct">계약금 ' + p.pct + '% · 부가세 포함 · 계약 체결 시</span></div>' +
        '<div class="bk-next">잔금 ' + (100 - p.pct) + '% <b>' + won(p.balance) + '원</b> · ' + esc(p.due || '별도 협의') + '까지</div>' +
        '<div class="bk-tot">합계 ' + won(p.total) + '원</div>';
    } else {
      html += '<div class="bk-amt">입금 금액 <b>' + won(p.total) + '원</b><span class="bk-pct">부가세 포함' + (p.mode === 'full' ? ' · 일시불' : '') + '</span></div>';
    }
    if (b && b.note) html += '<p class="bk-note">' + esc(b.note) + '</p>';
    return html + '</div>';
  }

  /* ---------- 입금 방법(계약금·잔금) — 화면·인쇄·PDF·열람이 같은 규칙을 쓴다 ---------- */
  /* total: 실 납부액(부가세 포함). terms: {pay_mode:'split'|'full', deposit_pct, balance_due}.
     저장값이 없는 옛 문서는 mode '' → 총액 한 줄. */
  function payInfo(total, terms) {
    var t = Math.max(0, Math.round(Number(total) || 0));
    var th = terms || {};
    var raw = String(th.pay_mode || '');
    var mode = (raw === 'full' || raw === 'split') ? raw
      : ((th.deposit_pct !== undefined && th.deposit_pct !== null && th.deposit_pct !== '') ? 'split' : '');
    if (!mode) return { mode: '', total: t, pct: 0, deposit: t, balance: 0, due: '' };
    if (mode === 'full') return { mode: 'full', total: t, pct: 100, deposit: t, balance: 0, due: '' };
    var p = Math.round(Number(th.deposit_pct));
    if (!(p >= 1 && p <= 99)) p = 50;
    var dep = Math.round(t * p / 100);
    return { mode: 'split', total: t, pct: p, deposit: dep, balance: t - dep, due: String(th.balance_due || '') };
  }
  function payLabel(p) {
    if (p.mode === 'split') return '계약금 ' + p.pct + '% · 잔금 ' + (100 - p.pct) + '%';
    if (p.mode === 'full') return '일시불';
    return '';
  }

  /* 저장된 문서의 품목 — 지금은 배열이지만, 예전에 문자열 하나로 저장한 문서도 1줄로 읽는다 */
  function itemsOf(data) {
    var raw = (data && data.items) || [];
    if (typeof raw === 'string') {
      var nm = raw.trim();
      return nm ? [{ name: nm, qty: 1, unit: 0, amount: Number((data.amounts || {}).gross) || 0 }] : [];
    }
    if (!Array.isArray(raw)) return [];
    return raw.map(function (it) {
      if (typeof it === 'string') return { name: it, qty: 1, unit: 0, amount: 0 };
      return it || {};
    }).filter(function (it) { return it.name; });
  }

  /* ---------- 문서 HTML (열람 화면·인쇄 공용) ---------- */
  function docHTML(data) {
    if (!data) return '';
    var kind = data.kind === 'quote' ? 'quote' : 'contract';
    var a = data.amounts || {}, t = data.terms || {}, d = data.docs || {}, c = data.customer || {};
    var disc = Number(a.discount) || 0;
    var td = 'border:1px solid #E6D8DE;padding:6px 8px';
    var items = itemsOf(data).map(function (it) {
      return '<tr><td style="' + td + '">' + esc(it.name) + '</td><td style="' + td + ';text-align:right">' + (it.qty || 1) + '</td>' +
        '<td style="' + td + ';text-align:right">' + won(it.unit) + '</td><td style="' + td + ';text-align:right">' + won(it.amount) + '</td></tr>';
    }).join('');
    var totals = '<tr><td style="' + td + '">공급가액</td><td style="' + td + ';text-align:right">' + won(a.supply) + '원</td></tr>' +
      '<tr><td style="' + td + '">부가세 (' + Math.round((a.vat_rate || 0.1) * 100) + '%)</td><td style="' + td + ';text-align:right">' + won(a.vat) + '원</td></tr>' +
      '<tr><td style="' + td + '">합계 (부가세 포함)</td><td style="' + td + ';text-align:right"><b>' + won(a.gross || a.total) + '원</b></td></tr>' +
      (disc ? '<tr><td style="' + td + '">할인</td><td style="' + td + ';text-align:right">-' + won(disc) + '원</td></tr>' +
        '<tr><td style="' + td + '">실 납부액</td><td style="' + td + ';text-align:right"><b>' + won(a.total) + '원</b></td></tr>' : '');
    var pay = payInfo(a.total, t);
    var payBox = '<div style="margin:10px 0 12px;padding:12px 14px;border:1px solid #E4CBD5;border-radius:14px;background:#FDF7FA">' +
      '<div style="font-size:12px;font-weight:700;color:#7A6470">' + (pay.mode === 'split' ? '지금 입금하실 금액 (계약금 ' + pay.pct + '%)' : '입금 금액 (부가세 포함)') + '</div>' +
      '<div style="font-size:26px;font-weight:800;color:#8F4162;line-height:1.25">' + won(pay.deposit) + '원</div>' +
      (pay.mode === 'split' ? '<div style="font-size:12.5px;color:#5B4A55;margin-top:2px">잔금 ' + (100 - pay.pct) + '% <b>' + won(pay.balance) + '원</b> · ' + esc(pay.due || '별도 협의') + '까지</div>' : '') +
      '</div>';
    var terms = '<tr><th>기간</th><td>' + esc(t.start || '—') + ' ~ ' + esc(t.end || '—') + '</td></tr>' +
      '<tr><th>약정</th><td>' + esc(t.plan || '무약정') + (t.pay || payLabel(pay) ? ' · ' + esc(payLabel(pay) || t.pay) : '') + '</td></tr>';
    return '<div class="doc-hd">' + (kind === 'quote' ? '견 적 서' : '계 약 서') + '</div>' +
      '<p class="doc-meta">문서번호 ' + esc(data.docNo || '') + ' · 발행일 ' + esc(d.issued_on || '') +
      (kind === 'quote' ? ' · 유효기간 ' + esc(d.valid_until || '') : '') + (d.partner && d.partner.name ? ' · 담당 ' + esc(d.partner.name) : '') + '</p>' +
      payBox +
      '<table class="doc-tb"><tr><th>고객</th><td>' + esc(c.company || '') + ' / ' + esc(c.rep || '') + '</td></tr>' +
      '<tr><th>연락처</th><td>' + esc(c.contact || '') + (c.email ? ' · ' + esc(c.email) : '') + '</td></tr>' +
      (c.biz_no ? '<tr><th>사업자등록번호</th><td>' + esc(c.biz_no) + '</td></tr>' : '') +
      (c.address ? '<tr><th>주소</th><td>' + esc(c.address) + '</td></tr>' : '') +
      terms + '</table>' +
      '<table class="doc-tb"><tr><th>품목</th><th>수량</th><th>단가</th><th>금액</th></tr>' + items + totals + '</table>' +
      (data.signature && kind === 'contract' ? '<div class="doc-sig"><img src="' + esc(data.signature) + '" alt="서명"><span>서명자 ' + esc(c.signer || c.rep || '') + ' (전자서명)</span></div>' : '') +
      bankHTML(a.total, 'screen', t) +
      '<p class="doc-note">이 문서는 작성 시점의 내용을 그대로 보관한 사본입니다.</p>';
  }

  /* ═════════════════════════════════════════════════════════════
     목록 · 보존 잠금 · 삭제 · PDF 내려받기 (v2, 2026-11-29)
     관리자(/contract/admin/)와 마이페이지(/contract/my/)가 같은 함수를 쓴다.
     ───────────────────────────────────────────────────────────── */

  /* ---------- 보존기간 (법정 의무보관) ----------
     계약서 10년(상법 제33조) · 견적서 5년(전자상거래법 제6조).
     기산일: 계약서 = 서명일(signedAt) → 발행일 → 만든 날, 견적서 = 발행일 → 만든 날.
     기간 값은 data/contract.config.json 의 retention 에서 바꾼다(없으면 아래 기본값). */
  var RET_DEF = {
    contract: { years: 10, law: '상법 제33조' },
    quote: { years: 5, law: '전자상거래법 제6조' }
  };
  function retentionCfg(kind) {
    var r = (STORE.cfg && STORE.cfg.retention) || {};
    var c = r[kind] || {}, d = RET_DEF[kind] || RET_DEF.contract;
    var y = Number(c.years);
    return { years: (isFinite(y) && y > 0) ? Math.floor(y) : d.years, law: c.law || d.law };
  }
  function parseWhen(s) {
    var v = String(s == null ? '' : s).trim();
    if (!v) return 0;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) v += 'T00:00:00+09:00';
    var t = Date.parse(v);
    return isNaN(t) ? 0 : t;
  }
  function addYearsMs(ms, years) {
    var d = new Date(ms), y = d.getFullYear() + years, m = d.getMonth(), day = d.getDate();
    var out = new Date(y, m, day);
    if (out.getMonth() !== m) out = new Date(y, m + 1, 0);
    return out.getTime();
  }
  function retention(d) {
    var kind = (d && d.kind === 'quote') ? 'quote' : 'contract';
    var cfg = retentionCfg(kind), docs = (d && d.docs) || {};
    var raw = kind === 'contract'
      ? ((d && d.signedAt) || docs.issued_on || (d && d.createdAt))
      : (docs.issued_on || (d && d.createdAt));
    var basis = parseWhen(raw);
    if (!basis) {
      return { kind: kind, known: false, locked: true, years: cfg.years, law: cfg.law, left: 0, basis: '', until: 0, untilYmd: '' };
    }
    var until = addYearsMs(basis, cfg.years), left = until - Date.now();
    return {
      kind: kind, known: true, locked: left > 0, years: cfg.years, law: cfg.law,
      basis: String(raw).slice(0, 10), until: until, untilYmd: ymd(new Date(until)), left: left
    };
  }
  function leftText(ms) {
    var days = Math.ceil(ms / 864e5);
    if (days <= 0) return '0일';
    var y = Math.floor(days / 365), m = Math.floor((days % 365) / 30);
    if (y > 0) return y + '년' + (m > 0 ? ' ' + m + '개월' : '');
    if (m > 0) return m + '개월';
    return days + '일';
  }
  function retentionHTML(d) {
    var r = retention(d);
    if (!r.known) return '<span class="pc-lock" title="기산일을 확인할 수 없어 삭제를 막았습니다">보존 확인 불가 · 삭제 잠금</span>';
    return r.locked
      ? '<span class="pc-lock">보존 잠금 · ' + esc(leftText(r.left)) + ' 남음</span><i class="pc-sub">' + esc(r.untilYmd) + '까지 · ' + esc(r.law) + ' ' + r.years + '년</i>'
      : '<span class="pc-free">보존기간 지남 · 삭제 가능</span><i class="pc-sub">' + esc(r.untilYmd) + ' 지남</i>';
  }

  /* ---------- 보낸 사람 · 고객 가림 ---------- */
  function maskOrg(s) {
    var v = String(s || '').trim();
    if (!v) return '';
    if (v.length <= 2) return v.slice(0, 1) + '○';
    return v.slice(0, 2) + new Array(Math.max(0, v.length - 2)).join('○');
  }
  function senderOf(d, sales) {
    var code = String((d && d.repCode) || '').toUpperCase();
    var reps = (sales && sales.reps) || [], rep = null;
    for (var i = 0; i < reps.length; i++) {
      if (String(reps[i].code || '').toUpperCase() === code) { rep = reps[i]; break; }
    }
    var partner = String((d && d.docs && d.docs.partner && d.docs.partner.name) || '');
    if (partner === '본사') partner = '';
    var name, note = '';
    if (rep) { name = rep.name + (rep.title ? ' ' + rep.title : ''); note = code; }
    else if (code) { name = code + ' · 목록에 없는 코드'; }
    else { name = '본사 직접'; }
    return { code: code, name: name, note: note, partner: partner, owner: String((d && d.ownerEmail) || '') };
  }
  function kindText(k) { return k === 'quote' ? '견적서' : '계약서'; }
  function stateText(d) { return (d && d.status === 'signed') ? '서명' : '대기'; }

  /* ---------- 문서 하나의 표시값 ---------- */
  function rowOf(d, token) {
    var c = (d && d.customer) || {}, a = (d && d.amounts) || {};
    var date = (d && d.docs && d.docs.issued_on) || (d && String(d.createdAt || '').slice(0, 10)) || '';
    return {
      token: token, doc: d, kind: (d && d.kind === 'quote') ? 'quote' : 'contract',
      date: date, docNo: (d && d.docNo) || '',
      company: maskOrg(c.company), rep: maskOrg(c.rep),
      total: Number(a.total) || 0, state: stateText(d),
      ret: retention(d)
    };
  }

  /* ---------- 최근 기록 (contracts/{token}/events) ----------
     운영자만 읽을 수 있다. 권한이 없거나 기록이 없으면 조용히 null. */
  var EVENT_CACHE = {};
  async function recentEvent(token) {
    if (!token) return null;
    if (EVENT_CACHE[token] !== undefined) return EVENT_CACHE[token];
    try {
      await init(); await refresh();
      var res = await fetch(fsURL('contracts/' + encodeURIComponent(token) + '/events?pageSize=1&orderBy=at%20desc'), { headers: authHeader() });
      if (!res.ok) { EVENT_CACHE[token] = null; return null; }
      var j = await res.json().catch(function () { return null; });
      var arr = (j && j.documents) || [];
      EVENT_CACHE[token] = arr.length ? docData(arr[0]) : null;
    } catch (e) { EVENT_CACHE[token] = null; }
    return EVENT_CACHE[token];
  }
  var EV_NAME = { save: '저장', print: '출력', share: '공유', open: '열람', delete: '삭제', claim: '내 계약 찾기' };
  function eventLine(ev) {
    if (!ev) return '';
    var t = ts(ev.at).slice(5);
    var who = ev.by ? (ev.by === 'guest' ? '손님' : maskEmail(ev.by)) : '';
    return (EV_NAME[ev.type] || ev.type || '기록') + ' · ' + t + (who ? ' · ' + who : '');
  }

  /* ---------- 목록 HTML (관리자 표 · 마이페이지 카드 공용) ---------- */
  function styleOnce() {
    if (document.getElementById('pc-list-style')) { styleDark(); return; }
    var st = document.createElement('style');
    st.id = 'pc-list-style';
    st.textContent = [
      '.pc-lock{display:inline-block;font-size:10.5px;font-weight:800;color:#8F4162;background:#FBEDF3;border:1px solid #EFD3DF;border-radius:999px;padding:1px 7px;white-space:nowrap;line-height:1.7}',
      '.pc-free{display:inline-block;font-size:10.5px;font-weight:800;color:#3F6B55;background:#EDF6F0;border:1px solid #CFE3D6;border-radius:999px;padding:1px 7px;white-space:nowrap;line-height:1.7}',
      '.pc-sub{display:block;font-style:normal;font-size:10px;color:#8E7C88;margin-top:2px;white-space:normal}',
      '.pc-sender{font-size:11.5px;line-height:1.5}',
      '.pc-sender b{display:block;font-size:12px;color:#4C3444}',
      '.pc-b{min-height:30px;border-radius:8px;border:1px solid #E7DAD2;background:#fff;font:inherit;font-size:11px;font-weight:800;color:#5E4B56;padding:0 8px;cursor:pointer;white-space:nowrap}',
      '.pc-b:disabled{opacity:.45;cursor:default}',
      '.pc-b.del{color:#9C2F4E;border-color:#EBCBD6}',
      '.pc-acts{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}',
      '.pc-msg{font-size:11px;font-weight:700;color:#8F4162;margin:4px 0 0;min-height:0}',
      '.pc-empty{text-align:center;padding:22px 8px;color:#6E5C68;font-size:12.5px}',
      '.pc-mycard{background:var(--ps-paper,#fff);border:1px solid #EFE4DB;border-radius:16px;padding:16px;margin-top:14px;box-shadow:0 2px 10px rgba(51,36,44,.05)}',
      '.pc-chead{display:flex;align-items:baseline;gap:8px}',
      '.pc-chead b{font-size:16px}',
      '.pc-chead .pc-amt{margin-left:auto;font-size:17px;font-weight:800;color:var(--ps-deep,#8F4162);font-variant-numeric:tabular-nums}',
      '.pc-meta{font-size:12px;color:#6E5C68;margin:4px 0 12px}',
      '.pc-doc{border-top:1px solid #EFE4DB;padding-top:12px;margin-top:12px}',
      '.pc-dl{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}',
      '.pc-dl b{font-size:13.5px}',
      '.pc-dl span{font-size:11.5px;color:#6E5C68}',
      '.pc-open{font-size:12px;color:var(--ps-deep,#8F4162);font-weight:800;text-decoration:underline;display:inline-block;margin-top:4px}',
      '.pc-mycard .pc-b{min-height:40px;font-size:12px}',
      '.pc-mycard .pc-b.pdf{background:var(--ps-deep,#8F4162);border-color:transparent;color:#fff}',
      '.pc-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}',
      '.pc-chip{font-size:11px;font-weight:800;color:#4C6B5C;background:#EDF6F0;border:1px solid #CFE3D6;border-radius:999px;padding:2px 8px}',
      '.pc-chip.gray{color:#6E5C68;background:#F6F1EC;border-color:#E7DAD2}',
      '.pc-last{font-size:11px;color:#6E5C68;margin:6px 0 0}'
    ].join('\n');
    document.head.appendChild(st);
    styleDark();
  }

  /* 다크 모드 — 카드·글자·단추가 배경에 묻히지 않게. 마이페이지·관리자 공통. */
  function styleDark() {
    if (document.getElementById('pc-dark-style')) return;
    var st = document.createElement('style');
    st.id = 'pc-dark-style';
    st.textContent = '@media (prefers-color-scheme: dark){' + [
      '.pc-mycard{background:#221C27;border-color:#3A2E38;box-shadow:none}',
      '.pc-chead b,.pc-dl b,.pc-empty{color:#F4EDE6}',
      '.pc-chead .pc-amt{color:#E7A8BE}',
      '.pc-meta,.pc-dl span,.pc-last,.pc-sub{color:#B7AAB1}',
      '.pc-doc{border-top-color:#3A2E38}',
      '.pc-chip{background:#243026;color:#9ED0B4;border-color:#33503F}',
      '.pc-chip.gray{background:#2A232F;color:#C7BABF;border-color:#413442}',
      '.pc-lock{background:#3A2530;color:#F0B7C9;border-color:#5A3444}',
      '.pc-free{background:#243026;color:#9ED0B4;border-color:#33503F}',
      '.pc-b{background:#2A232F;border-color:#413442;color:#E4D8DE}',
      '.pc-mycard .pc-b.pdf{background:#C97C99;border-color:transparent;color:#FFF8F6}',
      '.pc-open{color:#E7A8BE}',
      '.pc-msg{color:#F0B7C9}',
      '.pc-sender b{color:#F4EDE6}',
      '.pc-tb td,.pc-tb th{border-bottom-color:#3A2E38}',
      '.pc-tb th:last-child,.pc-tb td:last-child{background:#221C27}'
    ].join('\n') + '}';
    document.head.appendChild(st);
  }

  function actButtons(r, opt) {
    opt = opt || {};
    var h = '<div class="pc-acts">';
    h += '<button type="button" class="pc-b pdfbtn" data-act="open">열기</button>';
    if (opt.mode === 'admin') {
      /* 계약서·견적서 둘 다. 짝이 없는 문서는 그 종류 단추를 잠근다. */
      var noC = r.kind === 'contract' || !!opt.pairToken;
      var noQ = r.kind === 'quote' || !!opt.pairToken;
      h += '<button type="button" class="pc-b" data-act="pdf" data-kind="contract"' + (noC ? '' : ' disabled title="이 문서에는 계약서가 없습니다"') + '>계약서 PDF</button>';
      h += '<button type="button" class="pc-b" data-act="pdf" data-kind="quote"' + (noQ ? '' : ' disabled title="이 문서에는 견적서가 없습니다"') + '>견적서 PDF</button>';
      /* 출력은 PDF를 파일로 떨어뜨리지 않고 화면 가득 띄운다(인쇄 · 파일로 저장). */
      h += '<button type="button" class="pc-b" data-act="print" title="출력 화면을 열고 인쇄로 이어집니다">출력</button>';
      /* 삭제는 마스터에게만 그린다. 보존기간이 남아 있어도 지울 수 있고(원본 사본·이력은 남김),
         화면 확인창에서 한 번 더 묻는다. */
      if (opt.master !== false) h += '<button type="button" class="pc-b del" data-act="del" title="지우면 목록·마이페이지에서 사라지고, 원본 사본과 삭제 이력은 남습니다">삭제</button>';
    } else {
      h += '<button type="button" class="pc-b pdf" data-act="pdf" data-kind="' + r.kind + '">' + (r.kind === 'quote' ? '견적서 PDF' : '계약서 PDF') + ' 내려받기</button>';
      h += '<button type="button" class="pc-b" data-act="print">출력</button>';
      h += '<button type="button" class="pc-b" data-act="share">카톡·문자</button>';
    }
    return h + '</div><p class="pc-msg" data-msg></p>';
  }

  /* 관리자: 표 한 줄 = 문서 하나 */
  function adminRowsHTML(rows, opt) {
    styleOnce();
    opt = opt || {};
    var by = opt.byToken || {};
    if (!rows.length) return '<p class="pc-empty">조건에 맞는 계약·견적이 없어요.</p>';
    var h = '<div class="tblwrap"><table class="tb pc-tb"><thead><tr>' +
      '<th>일자</th><th>문서번호</th><th>구분</th><th>보낸 사람</th><th>고객</th>' +
      '<th class="r">금액</th><th>상태</th><th>보존</th><th>동작</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var s = senderOf(r.doc, opt.sales);
      var pair = r.doc && r.doc.pairToken ? by[r.doc.pairToken] : null;
      h += '<tr data-token="' + esc(r.token) + '" data-kind="' + r.kind + '">' +
        '<td>' + esc(r.date) + '</td>' +
        '<td>' + esc(r.docNo || '-') + '</td>' +
        '<td>' + (r.kind === 'quote' ? '견적서' : '계약서') + '</td>' +
        '<td class="wrap"><span class="pc-sender"><b>' + esc(s.name) + '</b>' +
          (s.note ? '<span class="pc-sub">' + esc(s.note) + '</span>' : '') +
          (s.partner ? '<span class="pc-sub">담당 ' + esc(s.partner) + '</span>' : '') +
          (s.owner ? '<span class="pc-sub">' + esc(maskEmail(s.owner)) + '</span>' : '') +
          '<span class="pc-sub" data-recent></span></span></td>' +
        '<td class="wrap">' + esc(r.company || '-') + (r.rep ? ' <span style="color:#8E7C88">/ ' + esc(r.rep) + '</span>' : '') + '</td>' +
        '<td class="r">' + won(r.total) + '원</td>' +
        '<td>' + esc(r.state) + '</td>' +
        '<td>' + retentionHTML(r.doc) + '</td>' +
        '<td>' + actButtons(r, { mode: 'admin', master: opt.master, pairToken: r.doc && r.doc.pairToken ? r.doc.pairToken : '' }) + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  /* 마이페이지: 같은 계약(계약서+견적서)을 카드 하나로 */
  function myCardsHTML(items) {
    styleOnce();
    if (!items.length) return '<div class="pc-mycard"><p class="pc-empty">아직 계약서가 없어요.<br>계약서에 적으신 이메일로 로그인했는지 확인해 주세요. 다른 이메일로 계약하셨다면 아래에서 이름과 핸드폰 번호로 찾을 수 있어요.</p></div>';
    var pairs = {}, order = [];
    items.forEach(function (it) {
      var key = [it.token, it.pairToken || ''].sort().join('|');
      if (!pairs[key]) { pairs[key] = { contract: null, quote: null }; order.push(key); }
      var d = it.data ? Object.assign({}, it.data, { __token: it.token }) : { __token: it.token, kind: it.kind, docNo: it.docNo };
      pairs[key][it.kind === 'quote' ? 'quote' : 'contract'] = d;
    });
    return order.map(function (k) {
      var p = pairs[k], any = p.contract || p.quote;
      var c = (any && any.customer) || {}, a = (any && any.amounts) || {};
      var date = ((any && any.docs && any.docs.issued_on) || (any && any.createdAt || '').slice(0, 10) || '');
      var status = (p.contract && p.contract.status === 'signed') ? '서명 완료' : '서명 대기';
      var partner = (any && any.docs && any.docs.partner && any.docs.partner.name) || '';
      if (partner === '본사') partner = '';
      var h = '<div class="pc-mycard">' +
        '<div class="pc-chead"><b>' + esc(c.company || '고객') + '</b><span class="pc-amt">' + won(a.total) + '원</span></div>' +
        '<p class="pc-meta">계약일 ' + esc(date) + ' · ' + status + (partner ? ' · 담당 ' + esc(partner) : '') + '</p>';
      h += myDocHTML(p.contract, '계약서');
      h += p.quote ? myDocHTML(p.quote, '견적서') : '<div class="pc-doc"><div class="pc-dl"><b>견적서</b><span>견적서 없음</span></div></div>';
      return h + '</div>';
    }).join('');
  }
  function myDocHTML(d, label) {
    if (!d) return '<div class="pc-doc"><div class="pc-dl"><b>' + label  + '</b><span>없음</span></div></div>';
    var token = d.__token || '';
    var kind = d.kind === 'quote' ? 'quote' : 'contract';
    var r = { token: token, doc: d, kind: kind, docNo: d.docNo || '', ret: retention(d) };
    var chips = '<div class="pc-chips"><span class="pc-chip">저장 ' + (Number(d.savedCount) || 0) + '</span>' +
      '<span class="pc-chip">출력 ' + (Number(d.printedCount) || 0) + '</span>' +
      '<span class="pc-chip">공유 ' + (Number(d.sharedCount) || 0) + '</span>' +
      '<span class="pc-chip gray">열람 ' + (Number(d.openedCount) || 0) + '</span></div>';
    var last = d.lastPrintedAt ? '<p class="pc-last">최근 출력 ' + esc(ts(d.lastPrintedAt).slice(5)) + '</p>' : '';
    return '<div class="pc-doc" data-token="' + esc(token) + '" data-kind="' + kind + '">' +
      '<div class="pc-dl"><b>' + label + '</b><span>' + esc(d.docNo || '') + '</span></div>' +
      '<div style="margin-top:6px">' + retentionHTML(d) + '</div>' +
      chips + last + actButtons(r, { mode: 'my' }) + '</div>';
  }

  /* ---------- 목록 동작 (열기 · PDF · 출력 · 공유 · 삭제) ---------- */
  function bindList(root, opt) {
    opt = opt || {};
    [].forEach.call(root.querySelectorAll('button[data-act]'), function (b) {
      b.addEventListener('click', function () {
        var row = b.closest('[data-token]');
        var token = row ? row.getAttribute('data-token') : '';
        var act = b.getAttribute('data-act');
        if (act === 'open') { if (token) window.open(viewURL(token), '_blank', 'noopener'); return; }
        if (act === 'del') { if (opt.master === false) return; if (opt.onDelete) opt.onDelete(token); return; }
        var d = (opt.docs && opt.docs[token]) || null;
        if (!d) { msgIn(row, '문서를 불러오지 못했어요.'); return; }
        if (act === 'pdf') return doPdf(b, row, token, d, b.getAttribute('data-kind') || d.kind, opt);
        if (act === 'print') return doPrint(b, row, token, d);
        if (act === 'share') return doShare(b, row, token, d);
      });
    });
  }
  function msgIn(row, t, ok) {
    var m = row && row.querySelector('[data-msg]');
    if (m) { m.textContent = t || ''; m.style.color = ok ? '#3F6B55' : '#8F4162'; }
  }
  async function doPdf(btn, row, token, d, kind, opt) {
    var label = kind === 'quote' ? '견적서' : '계약서';
    btn.disabled = true; msgIn(row, label + ' PDF 만드는 중…');
    var r = await pdf(d, kind);
    btn.disabled = false;
    if (!r.ok) { msgIn(row, r.error || 'PDF를 만들지 못했어요.'); return; }
    bump(token, 'save');
    var url = download(r.blob, r.name);
    /* 인앱 브라우저는 내려받기가 조용히 막히기도 한다 — 새 탭으로도 한 번 열어 준다 */
    if (isInApp() && url) { try { window.open(url, '_blank'); } catch (e) {} }
    msgIn(row, label + ' PDF를 저장했어요' + (r.encrypted ? ' · 열 때 비밀번호 6자리' : ''), true);
    if (opt && opt.onDone) opt.onDone(token, d);
  }
  /* 인쇄가 열리지 않는 환경 — 폰(iPhone·Android)과 카톡·인스타 같은 인앱 브라우저에서는
     window.print() 가 아무 창도 열지 않는다. 눌러도 아무 일이 없는 것처럼 보이던 원인이다. */
  function printBlocked() {
    /* 확인용 강제값(?print=native|viewer|file) — 폰과 같은 경로를 컴퓨터에서 시험할 때만 쓴다 */
    if (/[?&]print=(file|native|tab|viewer)(&|$)/.test(String(location.search || ''))) return true;
    if (typeof window.print !== 'function') return true;
    if (isInApp()) return true;
    return /iPhone|iPad|iPod|Android|Mobile/i.test(String(navigator.userAgent || ''));
  }

  /* 출력 방식 — A 새 탭 PDF(기본) / B 사이트 안 뷰어(비교용).
     주소의 ?print=native|viewer 가 있으면 그것을, 없으면 이 기기에 골라 둔 값을 쓴다. */
  function printMode() {
    var m = (/[?&]print=(native|tab|file|viewer)(&|$)/.exec(String(location.search || '')) || [])[1] || '';
    if (m === 'viewer') return 'viewer';
    if (m) return 'native';
    var saved = '';
    try { saved = localStorage.getItem('paris-print-mode') || ''; } catch (e) { saved = ''; }
    return saved === 'viewer' ? 'viewer' : 'native';
  }
  function setPrintMode(m) {
    try { localStorage.setItem('paris-print-mode', m === 'viewer' ? 'viewer' : 'native'); } catch (e) {}
  }

  /* ═════════════════════════════════════════════════════════════
     출력 화면(뷰어) — v8.01
     '출력'은 파일만 떨어뜨리지 않고, 만든 PDF를 화면 가득 띄운다. 위에 '인쇄'와
     '파일로 저장'을 같이 두어 폰에서는 공유 → 인쇄, 컴퓨터에서는 인쇄 창으로 이어진다.
     PDF는 blob 주소로 iframe 에 그대로 띄우므로 내용은 서버가 만든 그대로다.
     ═════════════════════════════════════════════════════════════ */
  var VIEW = null;

  function viewerStyle() {
    if (document.getElementById('pc-viewer-css')) return;
    var st = document.createElement('style');
    st.id = 'pc-viewer-css';
    st.textContent = [
      '#pc-viewer{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:#221A20;color:#F8F1EB;',
        'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;',
        'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}',
      '#pc-viewer .pcv-bar{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;padding:10px 12px;background:#2E232B;border-bottom:1px solid rgba(255,255,255,.12)}',
      '#pc-viewer .pcv-t{flex:1 1 120px;min-width:0}',
      '#pc-viewer .pcv-t b{display:block;font-size:14px;font-weight:800;letter-spacing:-.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#pc-viewer .pcv-t span{display:block;font-size:11px;color:#CBBAC3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#pc-viewer .pcv-a{display:flex;gap:6px;flex-wrap:wrap;margin-left:auto}',
      '#pc-viewer button{appearance:none;-webkit-appearance:none;border:1px solid rgba(255,255,255,.24);background:rgba(255,255,255,.09);color:#FBF4EA;',
        'font:inherit;font-size:13px;font-weight:800;height:40px;padding:0 13px;border-radius:11px;cursor:pointer;white-space:nowrap}',
      '#pc-viewer button.main{background:linear-gradient(160deg,#C56687,#8F4162);border-color:transparent;color:#FFF8F6}',
      '#pc-viewer button.on{background:#FBF4EA;border-color:transparent;color:#8F4162}',
      '#pc-viewer button.x{background:transparent;border-color:transparent;color:#D9C9D1;padding:0 9px}',
      '#pc-viewer .pcv-hint{margin:0;padding:8px 14px;font-size:12px;line-height:1.6;color:#EBD9E2;background:#382832;border-bottom:1px solid rgba(255,255,255,.08)}',
      '#pc-viewer .pcv-body{flex:1 1 auto;min-height:0;background:#7E6C77}',
      '#pc-viewer iframe{display:block;width:100%;height:100%;border:0;background:#7E6C77}',
      '@media print{#pc-viewer{display:none !important}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function closeViewer() {
    var el = document.getElementById('pc-viewer');
    if (el && el.parentNode) el.parentNode.removeChild(el);
    if (VIEW) {
      if (VIEW.onKey) document.removeEventListener('keydown', VIEW.onKey);
      if (VIEW.prevOverflow != null) document.documentElement.style.overflow = VIEW.prevOverflow;
      var urls = VIEW.urls || [];
      setTimeout(function () { urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} }); }, 60000);
    }
    VIEW = null;
  }

  /* items: {blob, name, label} 하나 또는 그 배열. 화면을 못 띄우면 null. */
  function openViewer(items, opt) {
    opt = opt || {};
    if (!window.URL || !URL.createObjectURL) return null;
    var docs = (Object.prototype.toString.call(items) === '[object Array]' ? items : [items])
      .filter(function (x) { return !!(x && x.blob && x.blob.size); });
    if (!docs.length) return null;
    viewerStyle();
    closeViewer();
    var urls = [];
    docs.forEach(function (x) { x.url = URL.createObjectURL(x.blob); urls.push(x.url); });
    var cur = 0;
    var el = document.createElement('div');
    el.id = 'pc-viewer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '출력 화면');
    var h = '<div class="pcv-bar"><div class="pcv-t"><b data-pcv-title>' + esc(opt.title || '출력 화면') + '</b><span data-pcv-sub></span></div><div class="pcv-a">';
    if (docs.length > 1) {
      docs.forEach(function (x, i) {
        h += '<button type="button" data-pcv="doc" data-i="' + i + '">' + esc(x.label || ('문서 ' + (i + 1))) + '</button>';
      });
    }
    h += '<button type="button" class="main" data-pcv="print">인쇄</button>';
    h += '<button type="button" data-pcv="save">파일로 저장</button>';
    h += '<button type="button" data-pcv="tab">새 창</button>';
    h += '<button type="button" class="x" data-pcv="close" aria-label="출력 화면 닫기">닫기</button>';
    h += '</div></div><p class="pcv-hint" data-pcv-hint></p><div class="pcv-body">' +
      '<iframe title="출력 미리보기" src="' + esc(docs[0].url) + '"></iframe></div>';
    el.innerHTML = h;
    var prevOverflow = document.documentElement.style.overflow;
    document.body.appendChild(el);
    document.documentElement.style.overflow = 'hidden';

    function hint(t) { var p = el.querySelector('[data-pcv-hint]'); if (p) p.textContent = t || ''; }
    function phoneHint() {
      return '출력 화면을 열었어요 · 인쇄는 공유 → 인쇄를 눌러 주세요';
    }
    function show(i) {
      cur = Math.max(0, Math.min(docs.length - 1, Number(i) || 0));
      var x = docs[cur];
      var fr = el.querySelector('iframe');
      if (fr) fr.src = x.url;
      var t = el.querySelector('[data-pcv-title]'); if (t) t.textContent = x.label || opt.title || '출력 화면';
      var s = el.querySelector('[data-pcv-sub]');
      if (s) s.textContent = [x.name || '', (x.blob.size ? Math.max(1, Math.round(x.blob.size / 1024)) + 'KB' : '')].filter(Boolean).join(' · ');
      [].forEach.call(el.querySelectorAll('button[data-pcv="doc"]'), function (b) {
        b.className = (Number(b.getAttribute('data-i')) === cur) ? 'on' : '';
      });
      hint(opt.hint || (printBlocked() ? phoneHint() : '출력 화면을 열었어요 · ‘인쇄’를 누르면 인쇄 창이 열려요'));
      return x;
    }

    VIEW = { el: el, urls: urls, prevOverflow: prevOverflow, onKey: null };

    [].forEach.call(el.querySelectorAll('button[data-pcv]'), function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-pcv');
        if (act === 'doc') { show(b.getAttribute('data-i')); return; }
        if (act === 'close') { closeViewer(); return; }
        var x = docs[cur];
        if (act === 'save') {
          download(x.blob, x.name || '문서.pdf');
          hint('파일로 저장했어요 · 파일 앱(다운로드)에서 열어 인쇄할 수 있어요');
          return;
        }
        if (act === 'tab') {
          var w2 = null;
          try { w2 = window.open(x.url, '_blank'); } catch (e) { w2 = null; }
          hint(w2 ? '새 창에서 열었어요 · 폰에서는 공유 → 인쇄로 출력해 주세요'
                  : '새 창을 열지 못했어요 · ‘파일로 저장’ 뒤 파일 앱에서 인쇄해 주세요');
          return;
        }
        if (act === 'print') {
          /* 컴퓨터: 지금 보고 있는 PDF를 그대로 인쇄 창으로. 폰·인앱: window.print 가 막히므로
             기기의 PDF 화면(새 탭)으로 넘겨 공유 → 인쇄로 가게 한다. */
          if (!printBlocked()) {
            try {
              var fr = el.querySelector('iframe');
              if (fr && fr.contentWindow) { fr.contentWindow.focus(); fr.contentWindow.print(); hint('인쇄 창을 열었어요'); return; }
            } catch (err) {}
          }
          var w = null;
          try { w = window.open(x.url, '_blank'); } catch (e) { w = null; }
          hint(w ? '새 창에서 출력 화면을 열었어요 · 인쇄는 공유 → 인쇄를 눌러 주세요'
                 : '인쇄는 공유 → 인쇄로 해 주세요 · 안 되면 ‘파일로 저장’ 뒤 파일 앱에서 인쇄하세요');
          return;
        }
      });
    });
    VIEW.onKey = function (e) { if (e.key === 'Escape' || e.keyCode === 27) closeViewer(); };
    document.addEventListener('keydown', VIEW.onKey);
    show(0);
    return VIEW;
  }

  /* 여러 PDF를 한 파일로 — 계약서·견적서를 한 번에 출력할 때 페이지를 이어 붙인다.
     (각 문서는 서버가 A4로 만든 그대로라 용지·여백이 그대로 유지된다) */
  async function mergePdfs(blobs) {
    var lib = await loadPdfLib();
    var out = await lib.PDFDocument.create();
    for (var i = 0; i < blobs.length; i++) {
      var src = await lib.PDFDocument.load(new Uint8Array(await blobs[i].arrayBuffer()), { ignoreEncryption: true });
      var pages = await out.copyPages(src, src.getPageIndices());
      for (var j = 0; j < pages.length; j++) out.addPage(pages[j]);
    }
    var bytes = await out.save();
    return new Blob([bytes], { type: 'application/pdf' });
  }

  /* 출력용 PDF — 화면에 띄워 인쇄하는 사본이라 열람 암호를 걸지 않는다.
     암호를 걸면 PDF 화면이 비밀번호를 먼저 묻고, 인쇄 권한도 막힌다.
     관리자·작성자·이미 잠금을 푼 열람자가 보는 사본이므로 물을 이유가 없다.
     고객에게 나가는 발송본은 지금처럼 pdf(d, kind, pin) 으로 6자리 암호를 건다. */
  async function printPdf(d, kind) {
    return pdf(d, kind === 'quote' ? 'quote' : 'contract', '');
  }

  /* A안 — 누른 순간 빈 탭을 잡아 두고, PDF가 다 만들어지면 그 탭을 PDF로 바꾼다.
     (만드는 데 몇 초가 걸려 그냥 window.open 하면 폰에서 팝업으로 막힌다.) */
  function openWaitingTab() {
    var w = null;
    try { w = window.open('', '_blank'); } catch (e) { w = null; }
    if (!w) return null;
    try {
      w.document.write('<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>출력 준비 중 · PARIS STUDIO</title></head>' +
        '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#FBF4EA;color:#5B4A55;' +
        'font-family:-apple-system,BlinkMacSystemFont,\'Apple SD Gothic Neo\',sans-serif">' +
        '<p style="font-size:14px;font-weight:800;letter-spacing:-.2px">출력 화면을 준비하는 중…</p></body></html>');
      w.document.close();
    } catch (e) {}
    return w;
  }
  function fillTab(w, url) {
    if (!w) return false;
    try { w.location.replace(url); } catch (e) { return false; }
    /* 폰에서 새 탭 이동이 먹지 않아 빈 탭이 그대로면 'PDF 열기' 링크를 남긴다(누르면 그때 열린다) */
    setTimeout(function () {
      try {
        var h = (w.document && w.document.location) ? String(w.document.location.href) : '';
        if (h.indexOf('about:blank') !== 0) return;
        w.document.open();
        w.document.write('<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">' +
          '<meta name="viewport" content="width=device-width,initial-scale=1"><title>출력 화면 · PARIS STUDIO</title></head>' +
          '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#FBF4EA;color:#5B4A55;' +
          'font-family:-apple-system,BlinkMacSystemFont,\'Apple SD Gothic Neo\',sans-serif;text-align:center;padding:24px">' +
          '<div><p style="font-size:14px;font-weight:800;margin:0 0 14px">출력 화면을 열지 못했어요</p>' +
          '<a href="' + url + '" style="display:inline-flex;align-items:center;justify-content:center;height:48px;padding:0 20px;' +
          'border-radius:12px;background:#8F4162;color:#fff;text-decoration:none;font-weight:800;font-size:15px">PDF 열기</a>' +
          '<p style="font-size:12px;color:#7A6470;margin:14px 0 0">인쇄는 PDF 화면에서 공유 → 인쇄로 해 주세요</p></div></body></html>');
        w.document.close();
      } catch (e) {}
    }, 4000);
    return true;
  }

  /* 이 문서만 인쇄 — 인쇄 창이 실제로 열렸는지는 beforeprint 로 확인한다.
     인쇄용 틀(#printArea + 인쇄 CSS)이 있는 화면에서만 쓴다. 없으면 PDF 화면으로 간다. */
  function printInPlace(d) {
    var area = document.getElementById('printArea');
    if (!area) return false;
    area.innerHTML = docHTML(d);
    document.body.classList.add('printing');
    var saw = false;
    function onBefore() { saw = true; window.removeEventListener('beforeprint', onBefore); }
    function after() { document.body.classList.remove('printing'); area.innerHTML = ''; }
    function onAfter() { window.removeEventListener('afterprint', onAfter); after(); }
    window.addEventListener('beforeprint', onBefore);
    window.addEventListener('afterprint', onAfter);
    try { window.print(); } catch (e) {}
    window.removeEventListener('beforeprint', onBefore);
    /* 인쇄 창이 안 열렸으면(폰·인앱) 틀을 그대로 두지 않고 바로 정리한다 */
    if (!saw) after(); else setTimeout(after, 4000);
    return saw;
  }

  /* 출력 — ① 컴퓨터에서는 이 문서만 인쇄 창(인쇄 미리보기)을 띄운다.
     ② 폰·인앱·인쇄가 막힌 곳: 기본(A)은 서버가 만든 PDF를 새 탭의 기기 PDF 화면으로 열고,
        비교 옵션(B, ?print=viewer)은 사이트 안 전체화면 뷰어로 연다. */
  async function printFlow(token, d, kind) {
    var k = kind === 'quote' ? 'quote' : 'contract';
    if (token) bump(token, 'print');
    if (!printBlocked() && printInPlace(d)) return { ok: true, mode: 'print', opened: true };
    if (printMode() === 'viewer') return viewerFlow(d, k);
    var w = openWaitingTab();       /* 동기 — 누른 순간 빈 탭을 잡아 둔다 */
    return tabFlow(d, k, w);
  }

  /* A안 — 새 탭에 무암호 PDF. 폰에서는 기기의 PDF 화면이 열려 공유 → 인쇄로 바로 인쇄한다. */
  async function tabFlow(d, k, w) {
    var r = await printPdf(d, k);
    if (!r.ok) {
      if (w) { try { w.close(); } catch (e) {} }
      return { ok: false, mode: 'tab', error: r.error || 'PDF를 만들지 못했어요' };
    }
    var url = '';
    try { url = URL.createObjectURL(r.blob); } catch (e) { url = ''; }
    if (url) setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 600000);
    if (!url || !w || !fillTab(w, url)) {
      /* 팝업이 막힌 곳 — 조용히 파일로 내려받고 'PDF 열기' 링크를 남긴다(누르면 그때 열린다) */
      var dl = download(r.blob, r.name);
      if (w) { try { w.close(); } catch (e) {} }
      return { ok: true, mode: 'file', name: r.name, url: dl, size: r.blob.size };
    }
    return { ok: true, mode: 'tab', name: r.name, url: url, size: r.blob.size };
  }

  /* B안(비교용) — 사이트 안 전체화면 뷰어. 인쇄· 파일로 저장·새 창 단추를 뷰어 위에 둔다. */
  async function viewerFlow(d, k) {
    var r = await printPdf(d, k);
    if (!r.ok) return { ok: false, mode: 'viewer', error: r.error || 'PDF를 만들지 못했어요' };
    var v = openViewer({ blob: r.blob, name: r.name, label: kindText(k) }, { title: kindText(k) });
    if (!v) {
      var url = download(r.blob, r.name);
      return { ok: true, mode: 'file', name: r.name, url: url, size: r.blob.size };
    }
    return { ok: true, mode: 'viewer', name: r.name, size: r.blob.size };
  }

  /* PDF를 만들어 바로 내려받는다 — 'PDF 내려받기' 단추가 쓰는 길(출력과 역할이 다르다) */
  async function pdfToFile(d, kind, pin) {
    var k = kind === 'quote' ? 'quote' : 'contract';
    var r = await pdf(d, k, pin);
    if (!r.ok) return { ok: false, mode: 'file', error: r.error || 'PDF를 만들지 못했어요' };
    var url = download(r.blob, r.name);
    if (isInApp() && url) { try { window.open(url, '_blank'); } catch (e) {} }
    return { ok: true, mode: 'file', name: r.name, url: url };
  }
  function msgLink(row, text, url, label) {
    var m = row && row.querySelector('[data-msg]');
    if (!m) return;
    m.textContent = '';
    m.appendChild(document.createTextNode(text));
    var a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    a.textContent = label || '여기서 열기';
    a.style.cssText = 'color:inherit;font-weight:800;text-decoration:underline';
    m.appendChild(a);
    m.style.color = '#3F6B55';
  }
  async function doPrint(btn, row, token, d) {
    var kind = d.kind === 'quote' ? 'quote' : 'contract';
    var label = kindText(kind);
    btn.disabled = true;
    msgIn(row, printBlocked() ? label + ' 출력 화면을 준비하는 중…' : '인쇄 창을 여는 중…');
    var res = await printFlow(token, d, kind);
    btn.disabled = false;
    if (!res.ok) { msgIn(row, (res.error || '출력하지 못했어요') + ' · 잠시 뒤 다시 눌러 주세요.'); return; }
    if (res.mode === 'tab') {
      msgIn(row, '새 탭에 출력 화면을 열었어요 · 인쇄는 공유 → 인쇄를 눌러 주세요', true);
      return;
    }
    if (res.mode === 'viewer') {
      msgIn(row, '출력 화면을 열었어요 · 인쇄는 위의 ‘인쇄’를 누르세요', true);
      return;
    }
    if (res.mode === 'file') {
      if (res.url) msgLink(row, '출력 화면을 열지 못해 PDF로 내려받았어요 · 파일 앱에서 열어 인쇄해 주세요 · ', res.url, 'PDF 열기');
      else msgIn(row, '출력 화면을 열지 못해 PDF로 내려받았어요 · 파일 앱에서 열어 인쇄해 주세요', true);
      return;
    }
    msgIn(row, '인쇄 창을 열었어요.', true);
  }
  async function doShare(btn, row, token, d) {
    var kind = d.kind === 'quote' ? 'quote' : 'contract';
    var label = kind === 'quote' ? '견적서' : '계약서';
    btn.disabled = true; msgIn(row, '공유 준비 중…');
    var r = await pdf(d, kind);
    btn.disabled = false;
    bump(token, 'share');
    var text = label + ' 보기: ' + viewURL(token) + '\n비밀번호는 계약서 작성 시 정하신 6자리입니다.';
    if (r.ok && navigator.canShare && navigator.canShare({ files: [new File([r.blob], r.name, { type: 'application/pdf' })] })) {
      msgIn(row, '공유창을 열었어요.', true);
      navigator.share({ files: [new File([r.blob], r.name, { type: 'application/pdf' })], title: label, text: text }).catch(function () {});
    } else if (navigator.share) {
      msgIn(row, '공유창을 열었어요.', true);
      navigator.share({ title: label, text: text }).catch(function () {});
    } else {
      location.href = 'sms:?&body=' + encodeURIComponent(text);
      msgIn(row, '문자 앱으로 넘겼어요.', true);
    }
  }

  /* ---------- 삭제 (마스터 전용) ----------
     화면에서는 '삭제'지만 문서를 통째로 없애지 않는다. 지우기 전에 원본 사본과 삭제 이력
     (누가·언제·무엇을)을 contracts/{token}/events 에 한 줄로 남긴다 — 운영자만 읽을 수 있고,
     나중에 확인하거나 되살릴 수 있다. 그래서 법정 보존기간이 남은 문서도 마스터는 지울 수 있고,
     보관 의무는 그 사본으로 지킨다. 이력 남기기에 실패하면 문서를 지우지 않는다. */
  async function archiveDelete(token, d, u, opt) {
    var c = (d && d.customer) || {}, a = (d && d.amounts) || {}, docs = (d && d.docs) || {};
    var at = new Date().toISOString();
    var snap = {
      docNo: d.docNo || '', kind: d.kind === 'quote' ? 'quote' : 'contract',
      createdAt: d.createdAt || '', signedAt: d.signedAt || '', issuedOn: docs.issued_on || '',
      status: d.status || '', ownerEmail: d.ownerEmail || '',
      company: c.company || '', rep: c.rep || '', contact: c.contact || '', email: c.email || '',
      total: Number(a.total) || 0, subject: d.subject || '', version: d.version || '',
      repCode: d.repCode || '', pairToken: d.pairToken || '',
      deletedAt: at, deletedBy: u.email || '',
      reason: (opt && opt.reason) || 'master-delete',
      full: d
    };
    var res = await fetch(fsURL('contracts/' + encodeURIComponent(token) + '/events'), {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, authHeader()),
      body: JSON.stringify({ fields: {
        type: enc('delete'), by: enc(u.email || ''), at: enc(at),
        ua: enc(String(navigator.userAgent || '').slice(0, 120)),
        docNo: enc(snap.docNo), kind: enc(snap.kind),
        deletedAt: enc(at), deletedBy: enc(u.email || ''),
        snapshot: enc(snap)
      } })
    });
    return res.ok;
  }
  async function remove(token, opt) {
    await init();
    var u = await refresh();
    if (!u) return { ok: false, error: '로그인이 필요해요.' };
    if (!isOperator()) return { ok: false, error: '마스터만 삭제할 수 있어요.' };
    var d = await get(token);
    if (!d) return { ok: false, error: '문서를 찾지 못했어요(이미 지운 것일 수 있어요).' };
    var archived = false;
    try { archived = await archiveDelete(token, d, u, opt); } catch (e) { archived = false; }
    if (!archived) return { ok: false, error: '삭제 이력을 남기지 못해 지우지 않았어요. 잠시 뒤 다시 눌러 주세요.' };
    var res = await fetch(fsURL('contracts/' + encodeURIComponent(token)), { method: 'DELETE', headers: authHeader() });
    if (!res.ok) {
      var j = await res.json().catch(function () { return null; });
      var why = (j && j.error && (j.error.status || j.error.message)) || ('HTTP ' + res.status);
      return { ok: false, error: '문서를 지우지 못했어요 (' + why + ') · 이력은 남아 있습니다' };
    }
    var ek = String(d.ownerEmail || '').toLowerCase();
    if (ek) {
      try { await fetch(fsURL('owners/' + encodeURIComponent(ek) + '/items/' + encodeURIComponent(token)), { method: 'DELETE', headers: authHeader() }); } catch (e) {}
    }
    delete EVENT_CACHE[token];
    return { ok: true, docNo: d.docNo || '', kind: d.kind || 'contract' };
  }

  window.ParisContracts = {
    init: init, get store() { return STORE; },
    ROOT: ROOT,
    auth: { logout: logout, user: user, refresh: refresh, maskEmail: maskEmail,
      signInGoogle: signInGoogle, preload: preload, onChange: onChange, isInApp: isInApp,
      signUpEmail: signUpEmail, signInEmail: signInEmail, signInSocial: signInSocial,
      sendReset: sendReset, signInMethods: signInMethods,
      sendVerify: sendVerify, refreshVerify: refreshVerify, verified: verified,
      writeProfile: writeProfile, phoneDigits: phoneDigits,
      deleteUser: deleteUser, reauth: reauth, provider: provider,
      consent: { text: consentText, given: consentGiven, save: saveConsent } },
    save: save, get: get, mine: mine, claim: claim, claimHash: claimHash, bump: bump, checkPin: checkPin, setPin: setPin, lockState: lockState,
    send: send, sigText: sigText, hmacHex: hmacHex,
    isOwner: isOwner, isOperator: isOperator,
    /* v8.03 — 열람 확인(이름+번호) */
    matchIdentity: matchIdentity, normName: normName, normPhone: normPhone, docNames: docNames, docPhones: docPhones,
    failCheck: failPin,
    pinHashOf: pinHashOf, pinProblem: pinProblem, randomToken: randomToken,
    pdf: pdf, encryptPdf: encryptPdf, payloadFromDoc: payloadFromDoc, download: download, docHTML: docHTML,
    viewURL: viewURL, signURL: signURL, sign: sign, won: won, esc: esc, maskEmail: maskEmail, ts: ts, digits: digits, nameNorm: nameNorm, phoneNorm: phoneNorm,
    bankInfo: bankInfo, bankHTML: bankHTML, payInfo: payInfo, payLabel: payLabel,
    /* v2 — 목록·보존 잠금·삭제 */
    retention: retention, retentionHTML: retentionHTML, retentionCfg: retentionCfg, leftText: leftText,
    senderOf: senderOf, maskOrg: maskOrg, kindText: kindText, stateText: stateText, rowOf: rowOf,
    adminRowsHTML: adminRowsHTML, myCardsHTML: myCardsHTML, actButtons: actButtons,
    bindList: bindList, recentEvent: recentEvent, eventLine: eventLine, remove: remove, msgIn: msgIn,
    printBlocked: printBlocked, printFlow: printFlow, pdfToFile: pdfToFile, msgLink: msgLink,
    /* v8.01 — 출력 화면: A 새 탭 PDF(기본) · B 사이트 안 뷰어(비교용) */
    printMode: printMode, setPrintMode: setPrintMode, printPdf: printPdf, mergePdfs: mergePdfs,
    openWaitingTab: openWaitingTab, fillTab: fillTab, openViewer: openViewer, closeViewer: closeViewer,
    /* 마이페이지가 읽기 전용 보조 자료(지원 상태 등)를 직접 읽을 때 쓰는 도구 */
    fsURL: fsURL, docData: docData, authHeader: authHeader
  };
})();
