/* PARIS STUDIO — 지원서 접수·열람 (v1, 2026-11-29)
   ─────────────────────────────────────────────────────────────
   · 지원은 회원가입 없이 익명으로 접수한다. 저장 경로 applications/{token}.
     token 은 추측할 수 없는 24자(96비트) — 주소를 아는 사람은 그 지원서 하나만 읽는다.
   · 목록(list)은 운영자(whp3569@gmail.com)만. 지원자 본인은
     applicants/{email}/items/{token} 색인으로 자기 지원서만 본다(로그인 필요).
   · 이메일 로그인은 계약서 화면(assets/contract-store.js)과 같은 저장키를 쓴다 —
     한 번 로그인하면 /contract/my/ 에서 계약서와 지원서를 함께 본다.
   · 저장하는 것: 여기 적힌 다섯 칸 + 동의·가입희망·상태·면접일·메모·메일기록.
     브라우저·IP·기기 정보는 보내지도 저장하지도 않는다.
   설정: data/account.config.json 의 firebase, data/careers.config.json 의 문구·연락처.
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.ParisApply) return;

  var SCRIPT = document.currentScript;
  var ROOT = (SCRIPT && SCRIPT.src) ? new URL(SCRIPT.src, location.href).pathname.replace(/assets\/apply-store\.js.*$/, '') : '../';
  var KEY = 'paris-contract-auth-v1';      /* contract-store.js 와 같은 로그인 */
  var STORE = { cfg: null, fb: null, ready: null, user: null };

  /* ---------- 상태 이름 ---------- */
  var STATUS = [
    { id: 'new', label: '신규', tone: 'rose' },
    { id: 'review', label: '검토', tone: 'gray' },
    { id: 'interview', label: '면접', tone: 'lilac' },
    { id: 'pass', label: '합격', tone: 'ok' },
    { id: 'hold', label: '보류', tone: 'warn' },
    { id: 'fail', label: '불합격', tone: 'dim' }
  ];
  var NEXT_STAGE = { new: 0, review: 1, interview: 2, hold: 2, pass: 3, fail: 3 };
  var MAIL_KIND = { pass: '합격 안내', interview: '면접 안내', hold: '보류 안내', staff: '사번 안내' };

  /* ---------- 작은 도구 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }
  function hex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function randomToken() {
    var a = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return hex(a);                        /* 24자 */
  }
  function pad(n) { return ('0' + n).slice(-2); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function ts(v) { return v ? String(v).replace('T', ' ').slice(0, 16) : ''; }
  function statusLabel(id) {
    for (var i = 0; i < STATUS.length; i++) if (STATUS[i].id === id) return STATUS[i].label;
    return '신규';
  }
  function statusPlan(id) {
    var base = 2;
    var p = NEXT_STAGE[id];
    return (p == null ? 0 : p);
  }
  /* 이름은 첫 글자만, 연락처는 가운데, 메일은 앞 세 글자만 */
  function maskName(s) {
    var v = String(s || '').trim();
    if (!v) return '';
    if (v.length === 1) return v;
    if (v.length === 2) return v[0] + '○';
    return v[0] + new Array(v.length - 1).join('○');
  }
  function maskPhone(s) {
    var d = String(s || '').replace(/[^0-9]/g, '');
    if (d.length < 7) return '****';
    return d.slice(0, 3) + '-****-' + d.slice(-4);
  }
  function maskEmail(s) {
    var v = String(s || '');
    var at = v.indexOf('@');
    if (at < 1) return v ? v.slice(0, 2) + '***' : '';
    return v.slice(0, Math.min(3, at)) + '***' + v.slice(at);
  }
  function mailToURL(to, subject, body) {
    return 'mailto:' + encodeURIComponent(to || '') +
      '?subject=' + encodeURIComponent(subject || '') +
      '&body=' + encodeURIComponent(body || '');
  }

  /* ---------- 설정 ---------- */
  function loadJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function init() {
    if (STORE.ready) return STORE.ready;
    STORE.ready = Promise.all([loadJSON(ROOT + 'data/account.config.json'), loadJSON(ROOT + 'data/careers.config.json')])
      .then(function (r) {
        var acc = r[0] || {}, cc = r[1] || {};
        STORE.fb = (acc.on !== false && acc.firebase && acc.firebase.projectId && acc.firebase.apiKey) ? acc.firebase : null;
        STORE.cfg = cc;
        STORE.user = readAuth();
        return STORE;
      });
    return STORE.ready;
  }
  function project() { return STORE.fb ? STORE.fb.projectId : ''; }
  function key() { return STORE.fb ? STORE.fb.apiKey : ''; }
  function fsURL(path) {
    var sep = path.indexOf('?') >= 0 ? '&' : '?';
    return 'https://firestore.googleapis.com/v1/projects/' + project() + '/databases/(default)/documents/' + path + sep + 'key=' + encodeURIComponent(key());
  }
  function authHeader() {
    var u = STORE.user;
    return (u && u.idToken && u.exp > Date.now() + 30000) ? { Authorization: 'Bearer ' + u.idToken } : {};
  }
  function cfgPhone() { return (STORE.cfg && STORE.cfg.phone) || '010-8182-3375'; }
  function cfgMail() { return (STORE.cfg && STORE.cfg.mail) || 'pariscafelive@gmail.com'; }
  function cfgAddr() { return (STORE.cfg && STORE.cfg.address) || '서울 양천구 목동중앙북로 33-20, 1층 2호'; }
  function reviewDays() { var n = Number((STORE.cfg || {}).review_days); return n > 0 ? n : 1; }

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
    o._id = String(doc.name || '').split('/').pop();
    return o;
  }
  function putDoc(path, data) {
    return putDocAuth(path, data, false);
  }
  function putDocAuth(path, data, authed) {
    var body = { fields: {} };
    Object.keys(data).forEach(function (k) { body.fields[k] = enc(data[k]); });
    var send = function (headers) {
      return fetch(fsURL(path), {
        method: 'PATCH', headers: headers, body: JSON.stringify(body)
      }).then(function (res) {
        if (!res.ok) {
          return res.json().catch(function () { return null; }).then(function (j) {
            var st = (j && j.error && j.error.status) || ('HTTP ' + res.status);
            throw new Error(st);
          });
        }
        return res.json();
      });
    };
    if (!authed) return send({ 'Content-Type': 'application/json' });
    return refresh().then(function () {
      if (!STORE.user) throw new Error('UNAUTHENTICATED');
      return send(Object.assign({ 'Content-Type': 'application/json' }, authHeader()));
    });
  }
  function patchDoc(path, fields, authed) {
    var mask = Object.keys(fields).map(function (k) { return 'updateMask.fieldPaths=' + encodeURIComponent(k); }).join('&');
    var body = { fields: {} };
    Object.keys(fields).forEach(function (k) { body.fields[k] = enc(fields[k]); });
    var opt = { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    if (authed) {
      return refresh().then(function () {
        opt.headers = Object.assign({}, opt.headers, authHeader());
        return fetch(fsURL(path + '?' + mask), opt);
      }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      });
    }
    return fetch(fsURL(path + '?' + mask), opt).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }
  function delDoc(path) {
    return refresh().then(function () {
      return fetch(fsURL(path), { method: 'DELETE', headers: authHeader() });
    }).then(function (res) {
      if (!res.ok && res.status !== 404) throw new Error('HTTP ' + res.status);
      return true;
    });
  }

  /* ---------- 인증 (contract-store.js 와 같은 방식·같은 저장키) ---------- */
  function readAuth() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!o || !o.email) return null;
      return o;
    } catch (e) { return null; }
  }
  function writeAuth(o) {
    try { o ? localStorage.setItem(KEY, JSON.stringify(o)) : localStorage.removeItem(KEY); } catch (e) {}
    STORE.user = o;
  }
  function itURL(method) { return 'https://identitytoolkit.googleapis.com/v1/accounts:' + method + '?key=' + encodeURIComponent(key()); }
  function continueURL(next) { return location.origin + ROOT + String(next || 'contract/my/').replace(/^\//, ''); }
  function authError(msg) {
    var m = String(msg || '');
    if (/QUOTA_EXCEEDED/.test(m)) return '오늘 보낼 수 있는 확인 메일 수를 다 썼어요. 내일 다시 시도해 주세요.';
    if (/TOO_MANY_ATTEMPTS/.test(m)) return '시도가 너무 많아요. 잠시 뒤 다시 해 주세요.';
    if (/UNAUTHORIZED_DOMAIN|UNAUTHORIZED_CONTINUE/.test(m)) return '지금 주소에서는 확인 메일을 보낼 수 없어요.';
    if (/INVALID_EMAIL/.test(m)) return '이메일 주소를 확인해 주세요.';
    if (/EMAIL_NOT_FOUND/.test(m)) return '이 주소로는 확인 메일을 보낼 수 없어요.';
    if (/OPERATION_NOT_ALLOWED/.test(m)) return '이메일 로그인이 아직 꺼져 있어요.';
    if (/NETWORK|Failed to fetch/i.test(m)) return '인터넷 연결을 확인해 주세요.';
    return '메일을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  }
  function sendLink(email, next) {
    return init().then(function () {
      if (!STORE.fb) throw new Error('로그인 연결이 아직 없어요.');
      return fetch(itURL('sendOobCode'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestType: 'EMAIL_SIGNIN', email: email, continueUrl: continueURL(next), canHandleCodeInApp: true })
      });
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (j) {
        if (!res.ok) throw new Error(authError((j && j.error && j.error.message) || ('HTTP ' + res.status)));
        try { localStorage.setItem('paris-contract-email', email); } catch (e) {}
        return true;
      });
    });
  }
  function completeLink() {
    return init().then(function () {
      var q = new URLSearchParams(location.search);
      var code = q.get('oobCode');
      if (!code || q.get('mode') !== 'signIn') return null;
      var email = '';
      try { email = localStorage.getItem('paris-contract-email') || ''; } catch (e) {}
      if (!email) return { error: '이 링크를 연 브라우저에서 다시 로그인을 시작해 주세요.' };
      return fetch(itURL('signInWithEmailLink'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, oobCode: code })
      }).then(function (res) {
        return res.json().catch(function () { return null; }).then(function (j) {
          if (!res.ok) return { error: '링크가 만료됐어요. 다시 받아 주세요.' };
          writeAuth({ email: String(j.email || email).toLowerCase(), idToken: j.idToken, refreshToken: j.refreshToken, exp: Date.now() + (Number(j.expiresIn) || 3600) * 1000 });
          try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
          return { ok: true, email: STORE.user.email };
        });
      });
    });
  }
  /* ---------- 이메일·비밀번호 (2026-12-01) ----------
     카카오톡 인앱 브라우저에서는 구글 로그인 창이 아예 막힌다(구글 정책: 임베디드 웹뷰 금지).
     이메일·비밀번호는 팝업·리디렉션이 없어 웹뷰에서도 그대로 된다 — 운영자 화면의 기본 수단.
     비밀번호는 이 함수 안에서 Firebase 로만 넘기고 저장·기록하지 않는다. */
  function loginError(msg) {
    var m = String(msg || '');
    if (/EMAIL_NOT_FOUND|INVALID_PASSWORD|INVALID_LOGIN_CREDENTIALS|MISSING_PASSWORD|INVALID_EMAIL/.test(m)) return '이메일이나 비밀번호가 맞지 않아요.';
    if (/TOO_MANY_ATTEMPTS/.test(m)) return '시도가 너무 많아요. 잠시 뒤 다시 해 주세요.';
    if (/USER_DISABLED/.test(m)) return '이 계정은 지금 잠겨 있어요.';
    if (/PASSWORD_LOGIN_DISABLED|OPERATION_NOT_ALLOWED/.test(m)) return '이메일·비밀번호 로그인이 아직 꺼져 있어요.';
    if (/RESET_PASSWORD_EXCEED_LIMIT/.test(m)) return '오늘은 재설정 메일을 더 보낼 수 없어요. 내일 다시 해 주세요.';
    if (/UNAUTHORIZED_DOMAIN|UNAUTHORIZED_CONTINUE/.test(m)) return '지금 주소에서는 재설정 메일을 보낼 수 없어요.';
    if (/NETWORK|Failed to fetch|timeout/i.test(m)) return '인터넷 연결을 확인해 주세요.';
    return '로그인을 마치지 못했어요. 잠시 뒤 다시 눌러 주세요.';
  }
  function signInPassword(email, pw) {
    return init().then(function () {
      if (!STORE.fb) throw new Error('로그인 연결이 아직 없어요.');
      return fetch(itURL('signInWithPassword'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: String(email || '').trim(), password: String(pw || ''), returnSecureToken: true })
      });
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (j) {
        if (!res.ok || !j || !j.idToken) throw new Error(loginError((j && j.error && j.error.message) || ('HTTP ' + res.status)));
        writeAuth({ kind: 'password', uid: j.localId || '', email: String(j.email || email).toLowerCase(),
          idToken: j.idToken, refreshToken: j.refreshToken || '',
          exp: Date.now() + (Number(j.expiresIn) || 3600) * 1000 });
        fireAuth();
        return STORE.user;
      });
    });
  }
  function sendPasswordReset(email) {
    return init().then(function () {
      if (!STORE.fb) throw new Error('로그인 연결이 아직 없어요.');
      return fetch(itURL('sendOobCode'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestType: 'PASSWORD_RESET', email: String(email || '').trim(),
          continueUrl: location.origin + ROOT + 'careers/admin/' })
      });
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (j) {
        if (!res.ok) throw new Error(loginError((j && j.error && j.error.message) || ('HTTP ' + res.status)));
        return j && j.email ? String(j.email) : String(email || '');
      });
    });
  }

  function refresh() {
    var u = STORE.user;
    if (!u) return Promise.resolve(null);
    /* 구글 세션 — SDK 가 토큰을 스스로 갱신한다 */
    if (u.kind === 'google') {
      if (!FB.user) return Promise.resolve(u.idToken && u.exp > Date.now() + 30000 ? u : null);
      return FB.user.getIdToken(!!(u.exp && u.exp < Date.now() + 60000)).then(function (t) {
        if (!STORE.user || STORE.user.kind !== 'google') return null;
        STORE.user.idToken = t;
        STORE.user.exp = expOf(t);
        writeAuth(STORE.user);
        return STORE.user;
      }).catch(function () { return null; });
    }
    if (!u.refreshToken) return Promise.resolve(null);
    if (u.exp > Date.now() + 30000) return Promise.resolve(u);
    return fetch('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(key()), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: u.refreshToken })
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (j) {
        if (!res.ok || !j || !j.id_token) { writeAuth(null); return null; }
        writeAuth({ email: u.email, idToken: j.id_token, refreshToken: j.refresh_token || u.refreshToken, exp: Date.now() + Number(j.expires_in || 3600) * 1000 });
        return STORE.user;
      });
    }).catch(function () { return null; });
  }

  /* ---------- 구글 로그인 (contract-store.js 와 같은 방식·같은 저장키) ----------
     이메일 링크는 하루 발송 한도(QUOTA_EXCEEDED)에 걸려 운영자가 못 들어가는 일이 생겨,
     운영자 화면은 구글 계정 선택 창 하나로 바꿨다(팝업이 막힐 때만 리디렉션). */
  var FB = { promise: null, mod: null, app: null, auth: null, user: null };
  var AUTH_SUBS = [];
  function fireAuth() { for (var i = 0; i < AUTH_SUBS.length; i++) { try { AUTH_SUBS[i](STORE.user); } catch (e) {} } }
  function expOf(t) {
    try {
      var p = String(t || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      var j = JSON.parse(atob(p));
      return (Number(j.exp) || 0) * 1000;
    } catch (e) { return Date.now() + 1800000; }
  }
  /* 카톡·인스타 같은 인앱 브라우저 — 팝업이 안 뜨므로 처음부터 리디렉션.
     이름이 붙지 않은 일반 인앱 웹뷰도 있다: iOS 는 Safari 토큰이 없고,
     안드로이드는 '; wv)' 가 붙는다. (account.js·contract-store.js 의 isInApp 과 같은 모양을 유지한다) */
  function isInApp() {
    var ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    if (/KAKAOTALK|Instagram|FBAN|FBAV|FBIOS|Line\/|NAVER\(inapp|DaumApps|Twitter|Snapchat|Pinterest/i.test(ua)) return true;
    if (/iPhone|iPad|iPod/i.test(ua) && !/Safari\//i.test(ua)) return true;
    if (/;\s*wv\)/i.test(ua)) return true;
    return false;
  }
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
        authM.getRedirectResult(auth).then(function (r) { if (r && r.user) onFbUser(r.user); }).catch(function () {});
        return FB;
      })
      .catch(function (e) { FB.promise = null; throw e; });
    return FB.promise;
  }
  function onFbUser(u) {
    if (!u) {
      FB.user = null;
      if (STORE.user && STORE.user.kind === 'google') { writeAuth(null); fireAuth(); }
      return;
    }
    FB.user = u;
    writeAuth({ kind: 'google', uid: u.uid, email: String(u.email || '').toLowerCase(),
      name: u.displayName || '', photo: u.photoURL || '', idToken: '', exp: 0 });
    fireAuth();
    u.getIdToken().then(function (t) {
      if (!STORE.user || STORE.user.kind !== 'google') return;
      STORE.user.idToken = t; STORE.user.exp = expOf(t);
      writeAuth(STORE.user); fireAuth();
    }).catch(function () {});
  }
  function waitUser(ms) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() {
        if (STORE.user && STORE.user.kind === 'google' && STORE.user.idToken) return resolve(true);
        if (Date.now() - t0 > ms) return resolve(!!STORE.user);
        setTimeout(tick, 250);
      })();
    });
  }
  function signInGoogle() {
    return init().then(function () {
      if (!STORE.fb) throw new Error('로그인 연결이 아직 없어요.');
      return loadFB();
    }).then(function (fb) {
      var authM = fb.mod, auth = fb.auth;
      var provider = new authM.GoogleAuthProvider();
      try { provider.setCustomParameters({ prompt: 'select_account' }); } catch (e) {}
      if (isInApp()) { return authM.signInWithRedirect(auth, provider).then(function () { return { redirect: true }; }); }
      return authM.signInWithPopup(auth, provider).then(function () {
        return waitUser(2500).then(function () { return { ok: true }; });
      }).catch(function (err) {
        var code = (err && err.code) || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return waitUser(2500).then(function (okU) { return okU ? { ok: true } : { cancelled: true }; });
        }
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment' ||
            code === 'auth/web-storage-unsupported' || code === 'auth/cookie-disabled') {
          return authM.signInWithRedirect(auth, provider).then(function () { return { redirect: true }; });
        }
        /* 그 밖의 어떤 팝업 오류든(인앱 웹뷰의 internal-error·popup-blocked 등) 리디렉션으로 넘긴다.
           리디렉션은 이 창이 그대로 구글 화면에 갔다 돌아오므로 웹뷰에서 더 안전하다. */
        return waitUser(3500).then(function (okU) {
          if (okU) return { ok: true };
          return authM.signInWithRedirect(auth, provider).then(function () { return { redirect: true }; }).catch(function () { throw err; });
        });
      });
    });
  }
  function preload() { return loadFB().then(function () { return null; }).catch(function () { return null; }); }
  function onChange(fn) { if (typeof fn === 'function') AUTH_SUBS.push(fn); }

  function logout() {
    writeAuth(null);
    try { if (FB.auth && FB.mod) FB.mod.signOut(FB.auth).catch(function () {}); } catch (e) {}
    fireAuth();
  }
  function user() { return STORE.user; }
  function isOperator() {
    var u = STORE.user;
    return !!(u && String(u.email || '').toLowerCase() === 'whp3569@gmail.com');
  }

  /* ---------- 접수 ---------- */
  function save(form, v) {
    return init().then(function () {
      if (!STORE.fb) throw new Error('접수 연결이 아직 없어요.');
      var token = randomToken();
      var now = new Date();
      var data = {
        schema: 1, form: String(form || 'careers'), token: token,
        atMs: now.getTime(), day: ymd(now),
        name: String(v.name || '').trim().slice(0, 40),
        phone: String(v.phone || '').trim().slice(0, 24),
        email: String(v.email || '').trim().toLowerCase().slice(0, 80),
        area: String(v.area || '').trim().slice(0, 40),
        intro: String(v.intro || '').trim().slice(0, 60),
        agree: true,
        wantAccount: !!v.wantAccount,
        photo: photoData(v.photo),
        photo_cut: cutData(v.photo_cut),
        status: 'new', interviewAt: null, memo: '',
        mailLog: [],
        createdAt: now.toISOString()
      };
      return putDoc('applications/' + token, data).then(function () {
        var out = { token: token, url: statusURL(token), indexed: false, email: data.email };
        if (!data.email) return out;
        /* 본인 확인용 색인 — 실패해도 접수는 그대로 둔다(주소로는 볼 수 있다). */
        return putDoc('applicants/' + encodeURIComponent(data.email) + '/items/' + token, {
          schema: 1, form: data.form, token: token, email: data.email,
          name: data.name, atMs: data.atMs, day: data.day, status: 'new'
        }).then(function () { out.indexed = true; return out; })
          .catch(function () { return out; });
      });
    });
  }
  function statusURL(token) { return location.origin + ROOT + 'careers/status/?t=' + encodeURIComponent(token); }
  /* 사진은 줄인 JPEG dataURL 만 받는다(없으면 빈 문자열). 규칙도 같은 모양을 검사한다. */
  function photoData(s) {
    var v = String(s || '');
    if (!v || v.indexOf('data:image/jpeg;base64,') !== 0) return '';
    return v.length <= 380000 ? v : '';
  }
  /* 컷아웃은 투명 PNG/WebP dataURL — 원본(photo)과 따로 둔다. */
  function cutData(s) {
    var v = String(s || '');
    if (!v || !/^data:image\/(png|webp);base64,/.test(v)) return '';
    return v.length <= 380000 ? v : '';
  }

  /* ---------- 읽기 ---------- */
  function get(token) {
    return init().then(function () {
      if (!STORE.fb || !token) return null;
      return fetch(fsURL('applications/' + encodeURIComponent(token))).then(function (res) {
        if (res.status === 404) return null;
        if (!res.ok) return null;
        return res.json().then(docData);
      });
    }).catch(function () { return null; });
  }
  function runQuery(collection, opt) {
    return refresh().then(function () {
      if (!STORE.fb || !STORE.user) return { error: 'nologin' };
      var url = 'https://firestore.googleapis.com/v1/projects/' + project() + '/databases/(default)/documents:runQuery?key=' + encodeURIComponent(key());
      var sq = { from: [{ collectionId: collection }], limit: (opt && opt.limit) || 500 };
      if (opt && opt.orderBy) sq.orderBy = opt.orderBy;
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + STORE.user.idToken },
        body: JSON.stringify({ structuredQuery: sq })
      }).then(function (res) {
        if (!res.ok) return res.json().catch(function () { return null; }).then(function (j) {
          return { error: (j && j.error && j.error.status) || ('HTTP ' + res.status) };
        });
        return res.json().catch(function () { return []; }).then(function (arr) {
          return { docs: (arr || []).filter(function (x) { return x && x.document; }).map(function (x) { return docData(x.document); }) };
        });
      });
    });
  }
  function list() {
    return runQuery('applications', { limit: 1000, orderBy: [{ field: { fieldPath: 'atMs' }, direction: 'DESCENDING' }] });
  }
  function mine(email) {
    return refresh().then(function () {
      var u = STORE.user;
      if (!u) return [];
      var em = String(email || u.email || '').toLowerCase();
      return fetch(fsURL('applicants/' + encodeURIComponent(em) + '/items'), { headers: authHeader() }).then(function (res) {
        if (res.status === 404) return [];
        if (!res.ok) throw new Error('목록을 불러오지 못했어요 (HTTP ' + res.status + ')');
        return res.json().then(function (j) {
          var rows = (j.documents || []).map(docData).filter(Boolean);
          return Promise.all(rows.map(function (it) {
            return get(it.token).then(function (d) { return d ? Object.assign({}, d, { _id: it.token }) : null; });
          })).then(function (full) { return full.filter(Boolean); });
        });
      });
    });
  }

  /* ---------- 운영자 동작 ---------- */
  function setStatus(token, status) {
    if (!isOperator()) return Promise.reject(new Error('운영자만 바꿀 수 있어요.'));
    return patchDoc('applications/' + encodeURIComponent(token), { status: status }, true);
  }
  function setInterview(token, iso) {
    if (!isOperator()) return Promise.reject(new Error('운영자만 바꿀 수 있어요.'));
    return patchDoc('applications/' + encodeURIComponent(token), { interviewAt: iso || null }, true);
  }
  function setMemo(token, memo) {
    if (!isOperator()) return Promise.reject(new Error('운영자만 저장할 수 있어요.'));
    return patchDoc('applications/' + encodeURIComponent(token), { memo: String(memo || '').slice(0, 1000) }, true);
  }
  function logMail(token, app, entry) {
    if (!isOperator()) return Promise.reject(new Error('운영자만 기록할 수 있어요.'));
    var prev = Array.isArray(app.mailLog) ? app.mailLog.slice(-4) : [];
    var list2 = prev.concat([{ kind: entry.kind, atMs: Date.now(), to: String(entry.to || '') }]).slice(-5);
    return patchDoc('applications/' + encodeURIComponent(token), { mailLog: list2 }, true);
  }
  function remove(token) {
    if (!isOperator()) return Promise.resolve({ ok: false, error: '운영자만 지울 수 있어요.' });
    return get(token).then(function (d) {
      if (!d) return { ok: false, error: '이미 지운 지원서예요.' };
      var em = String(d.email || '').toLowerCase();
      var p = em
        ? delDoc('applicants/' + encodeURIComponent(em) + '/items/' + encodeURIComponent(token)).catch(function () {})
        : Promise.resolve();
      return p.then(function () { return delDoc('applications/' + encodeURIComponent(token)); })
        .then(function () { return { ok: true, name: d.name || '' }; })
        .catch(function (e) { return { ok: false, error: '지우지 못했어요 (' + (e && e.message) + ')' }; });
    });
  }

  /* ---------- 메일 문구 (초안·복사용) ---------- */
  function fmtWhen(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일(' + w + ') ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function mailFor(kind, app) {
    var name = String((app && app.name) || '지원자');
    var when = fmtWhen(app && app.interviewAt);
    var days = reviewDays();
    var phone = cfgPhone();
    var company = 'PARIS STUDIO';
    if (kind === 'pass') {
      var extra = '';
      if (app && app.staffCode) {
        extra = '\n· 사번: ' + app.staffCode + '\n' +
          '· 내 명함: ' + (location.origin + ROOT + 's/?c=' + encodeURIComponent(app.staffCode)) + '\n' +
          '· 견적서(내 명함 자동): ' + (location.origin + ROOT + 'quote/?staff=' + encodeURIComponent(app.staffCode)) + '\n';
      }
      return {
        subject: '[PARIS STUDIO] 영업 파트너 지원 결과 안내',
        body: name + ' 님, 안녕하세요.\n' + company + ' 영업 파트너 지원에 함께해 주셔서 감사합니다.\n\n' +
          '검토 결과, ' + name + ' 님을 영업 파트너로 모시고자 합니다.\n' + extra +
          '다음 단계(계약 조건·일정 안내)는 이 메일에 회신해 주시면 담당자가 이어서 안내드리겠습니다.\n' +
          (app && app.staffCode ? '사진은 명함에 쓸 한 장만, 다음 안내 때 요청드리겠습니다.\n' : '사진은 명함·홈페이지에 쓸 한 장만, 다음 안내 때 요청드리겠습니다.\n') +
          '\n문의: ' + phone + '\n\n' + company
      };
    }
    if (kind === 'interview') {
      return {
        subject: '[PARIS STUDIO] 면접 일정 안내',
        body: name + ' 님, 안녕하세요.\n' + company + ' 영업 파트너 지원에 감사드립니다.\n\n' +
          '아래 일정으로 면접을 진행하고자 합니다.\n' +
          '· 일시: ' + (when || '담당자와 협의') + '\n' +
          '· 방식·장소: 회신해 주시면 알려 드립니다.\n\n' +
          '가능한 시간이 다르시면 이 메일에 회신해 주세요. 다시 맞추겠습니다.\n' +
          '문의: ' + phone + '\n\n' + company
      };
    }
    return {
      subject: '[PARIS STUDIO] 지원서 검토 결과 안내',
      body: name + ' 님, 안녕하세요.\n' + company + ' 영업 파트너 지원에 감사드립니다.\n\n' +
        '보내 주신 지원서를 검토했습니다. 지금 바로 다음 단계로 진행하기 어려워, ' +
        '일정을 두고 다시 연락드리는 편이 좋을 것 같습니다.\n' +
        '자료는 ' + ((STORE.cfg && STORE.cfg.retention_months) || 3) + '개월 보관한 뒤 파기하며, 그 전에 다시 지원하셔도 됩니다.\n\n' +
        '문의: ' + phone + '\n\n' + company
    };
  }

  /* ---------- 사원 명함 (v7, 2026-12-01) ----------
     승인 → 사번 발급 → 명함. 사번 코드는 문서 이름이기도 해서 명함 화면이
     staff/{CODE} 한 장만읽는다(목록은 막혀 있다). 폰토·빈 값은 규칙이 막는다. */
  function pad4(n) { return ('000' + Math.max(0, Number(n) || 0)).slice(-4); }
  function pad3(n) { return ('00' + Math.max(0, Number(n) || 0)).slice(-3); }
  /* 직함은 이 셋 중에서만 고른다(2026-12-01 사용자 확정). 직함이 코드 규칙과 할인 등급을 정한다. */
  var ISSUE_TITLES = [
    { title: '팀장', tier: 'leader' },
    { title: '이사', tier: 'exec' },
    { title: '본부장', tier: 'exec' }
  ];
  function issueTier(title) {
    for (var i = 0; i < ISSUE_TITLES.length; i++) if (ISSUE_TITLES[i].title === title) return ISSUE_TITLES[i].tier;
    return '';
  }
  /* 이름 → 이니셜 (성 1자 + 이름 음절 첫자). ㅇ 으로 시작하는 음절은 모음 첫 글자를 쓴다(이→I, 안→A). */
  /* ㄱ은 김(Kim) 관례대로 K, ㄲ은 KK 로 쓴다. */
  var CHO = ['K', 'KK', 'N', 'D', 'TT', 'R', 'M', 'B', 'PP', 'S', 'SS', '', 'J', 'JJ', 'CH', 'K', 'T', 'P', 'H'];
  var VOW = ['A', 'E', 'YA', 'YE', 'EO', 'E', 'YEO', 'YE', 'O', 'WA', 'WAE', 'OE', 'YO', 'U', 'WEO', 'WE', 'WI', 'YU', 'EU', 'UI', 'I'];
  function hangulInitial(ch) {
    var c = ch.charCodeAt(0);
    if (c < 0xAC00 || c > 0xD7A3) return '';
    var i = c - 0xAC00;
    var L = CHO[Math.floor(i / 588)];
    return L || String(VOW[Math.floor((i % 588) / 28)] || '').charAt(0);
  }
  function initialsOf(name) {
    var s = String(name || '').replace(/\s+/g, '');
    var out = '';
    for (var i = 0; i < s.length && out.length < 4; i++) {
      var ch = s.charAt(i), L = hangulInitial(ch);
      if (!L && /[A-Za-z]/.test(ch)) L = ch.toUpperCase();
      out += L || '';
    }
    return out.replace(/[^A-Z]/g, '');
  }
  function staffCodeFrom(phone, n) {
    var d = String(phone || '').replace(/[^0-9]/g, '');
    if (d.length < 4) d = '0000' + d;
    return 'P' + d.slice(-Math.max(4, Math.min(8, n || 4)));
  }
  function staffGet(code) {
    return init().then(function () {
      var c = String(code || '').trim().toUpperCase();
      if (!STORE.fb || !/^[A-Z0-9]{4,8}$/.test(c)) return null;
      return fetch(fsURL('staff/' + encodeURIComponent(c))).then(function (res) {
        if (res.status === 404 || !res.ok) return null;
        return res.json().then(docData);
      });
    }).catch(function () { return null; });
  }
  function staffNextSeq() {
    return init().then(function () {
      if (!STORE.fb || !isOperator()) return 1;
      return refresh().then(function () {
        return fetch(fsURL('staffSeq/seq'), { headers: authHeader() });
      }).then(function (res) {
        if (!res.ok) return 1;                 /* 아직 만든 적이 없으면 1번 */
        return res.json().then(function (j) { return (Number((docData(j) || {}).last) || 0) + 1; });
      });
    }).catch(function () { return 1; });
  }
  /* 같은 폰토에서 이미 쓴 코드면 뒤에서 한 자리씩 늘려 버린다(P3375 → P13375). */
  function staffFreeCode(phone) {
    function step(n) {
      var code = staffCodeFrom(phone, n);
      return staffGet(code).then(function (d) {
        return (!d || n >= 8) ? code : step(n + 1);
      });
    }
    return step(4);
  }
  function staffURL(code) { return location.origin + ROOT + 's/?c=' + encodeURIComponent(code); }
  function quoteURL(code) { return location.origin + ROOT + 'quote/?staff=' + encodeURIComponent(code); }
  /* 이니셜 코드가 이미 있으면 뒤에 2, 3 … 을 붙인다. 내 문서(appToken 이 같음)면 그대로 쓴다. */
  function freeCode(base, token) {
    function step(k) {
      var code = base + (k > 1 ? String(k) : '');
      if (code.length > 8) return Promise.reject(new Error('이니셜 코드가 너무 깁니다.'));
      return staffGet(code).then(function (d) {
        if (!d || (token && String(d.appToken || '') === String(token))) return code;
        return step(k + 1);
      });
    }
    return step(1);
  }
  /* 일반 사원 코드 — P + 세 자리 순번(P003 …). 순번은 staffSeq.last 를 잇는다. */
  function pCode(n, tries) {
    var code = 'P' + pad3(n);
    return staffGet(code).then(function (d) {
      if (!d) return code;
      if (tries > 5) return Promise.reject(new Error('사원 코드를 만들지 못했습니다.'));
      return pCode(n + 1, tries + 1);
    });
  }
  /* P 코드를 쓰면 다음 순번을 적어 둔다(이니셜 코드는 순번을 쓰지 않는다). */
  function staffSeqNote(code, now) {
    var m = /^P(\d{3,})$/.exec(String(code || ''));
    if (!m) return Promise.resolve(null);
    return patchDoc('staffSeq/seq', { schema: 1, last: Number(m[1]), updatedAt: now.toISOString() }, true).catch(function () { return null; });
  }
  function staffIssue(token, app, opt) {
    opt = opt || {};
    if (!isOperator()) return Promise.reject(new Error('운영자만 발급할 수 있습니다.'));
    var name = String((app && app.name) || '').trim();
    if (!name) return Promise.reject(new Error('이름이 없는 지원서입니다.'));
    var title = String(opt.title || '').trim().slice(0, 20);
    var tier = issueTier(title) || (title && opt.tier ? String(opt.tier).slice(0, 20) : '');
    if (!tier) return Promise.reject(new Error('직함을 골라 주세요. (팀장·이사·본부장)'));
    var phone = String(opt.phone || (app && app.phone) || '').trim();
    /* 이미 사번이 있으면 새로 만들지 않는다 — 한 사람에게 두 번 발급하지 않는다. */
    var mine = String((app && app.staffCode) || '').trim().toUpperCase();
    if (mine) {
      return staffGet(mine).then(function (d) {
        if (d) return { ok: true, existing: true, code: d.code, staff: d, url: staffURL(d.code), quote: quoteURL(d.code) };
        return issueNew(token, app, name, title, tier, phone, opt);
      });
    }
    return issueNew(token, app, name, title, tier, phone, opt);
  }
  function issueNew(token, app, name, title, tier, phone, opt) {
    var base = initialsOf(name);
    var codeP;
    if (opt.code) codeP = Promise.resolve(String(opt.code).toUpperCase().replace(/[^A-Z0-9]/g, ''));
    else if (base.length >= 2 && issueTier(title)) codeP = freeCode(base, token);
    else codeP = staffNextSeq().then(function (n) {
      if (n > 999) return Promise.reject(new Error('일반 사원 코드가 999번을 넘었습니다. 자리수를 늘릴지 정해 주세요.'));
      return pCode(n, 1);
    });
    return codeP.then(function (code) {
      var now = new Date();
      var rec = {
        schema: 1, code: code, emp_no: code, name: name, title: title, tier: tier,
        photo: photoData((app && app.photo) || ''),
        photo_cut: cutData((app && app.photo_cut) || ''),
        phone: phone, email: String((app && app.email) || '').toLowerCase(),
        address: cfgAddr(), intro: '',
        active: true, valid: String(now.getFullYear()),
        atMs: now.getTime(), appToken: String(token || ''), updatedAt: now.toISOString()
      };
      return staffGet(code).then(function (dup) {
        if (dup && !opt.overwrite) {
          return { ok: true, existing: true, code: dup.code, staff: dup, url: staffURL(dup.code), quote: quoteURL(dup.code) };
        }
        return putDocAuth('staff/' + code, rec, true).then(function () {
          return staffSeqNote(code, now);
        }).then(function () {
          return patchDoc('applications/' + encodeURIComponent(token),
            { status: 'pass', staffCode: code, empNo: code, staffAt: now.toISOString() }, true);
        }).then(function () {
          return { ok: true, existing: false, code: code, staff: rec, url: staffURL(code), quote: quoteURL(code) };
        });
      });
    });
  }
  /* ---------- 사번 안내 메일 ----------
     문구 원본은 data/staff-mail.template.json. 창구(work/contract-mailer/Code.gs)도 같은 문구를 쓴다.
     사이트는 문구를 미리 보여 주기만 하고, 실제 발송은 창구가 Firestore staff/{code} 의 주소로 한다. */
  var STAFF_MAIL = {
    subject: '[PARIS STUDIO] {{name}} 님 사번 안내 ({{code}})',
    body: '{{name}} 님, 안녕하세요.\nPARIS STUDIO {{sender}}입니다.\n\n' +
      '사번이 나와 안내드립니다.\n\n' +
      '  이름  {{name}}\n  직함  {{title}}\n  사번  {{code}}\n\n' +
      '사원증과 명함은 아래 주소에서 바로 열립니다.\n{{card}}\n\n' +
      '견적서에 사번({{code}})을 넣으면 가족·지인 할인이 자동으로 적용됩니다.\n{{quote}}\n\n' +
      '회사 주소: {{addr}}\n문의는 이 메일에 회신해 주세요.\n\n' +
      '{{sender}}\nPARIS STUDIO\n{{phone}}'
  };
  function fillMail(t, v) {
    return String(t).replace(/\{\{(\w+)\}\}/g, function (m, k) { return (v && v[k] != null) ? String(v[k]) : ''; });
  }
  function staffMail(code) {
    return staffGet(code).then(function (s) {
      if (!s) return null;
      var v = {
        name: s.name || '', title: s.title || '', code: s.code || '',
        card: staffURL(s.code), quote: quoteURL(s.code),
        addr: s.address || cfgAddr(), sender: '박현욱', phone: cfgPhone()
      };
      return { to: String(s.email || ''), subject: fillMail(STAFF_MAIL.subject, v), body: fillMail(STAFF_MAIL.body, v) };
    });
  }
  function hmacHex(key, msg) {
    if (!(window.crypto && crypto.subtle && window.TextEncoder)) return Promise.resolve('');
    var e = new TextEncoder();
    return crypto.subtle.importKey('raw', e.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
      .then(function (k) { return crypto.subtle.sign('HMAC', k, e.encode(msg)); })
      .then(function (buf) { return hex(buf); })
      .catch(function () { return ''; });
  }
  /* 창구에 사번 안내 메일을 부탁한다. 창구는 staff/{code} 의 주소로만 보낸다(임의 주소 발송 차단). */
  function staffNotify(code) {
    var c = String(code || '').trim().toUpperCase();
    if (!c) return Promise.resolve({ ok: false, error: '사번이 없습니다.' });
    return Promise.all([
      loadJSON(ROOT + 'data/careers.config.json'),
      loadJSON(ROOT + 'data/contract.config.json')
    ]).then(function (arr) {
      var cfg = arr[0] || {}, cc = arr[1] || {}, n = cfg.notify || {}, send = cc.send || {};
      var key = send.key || '', endpoint = n.endpoint || send.endpoint || '';
      if (!key || !endpoint) return { ok: false, error: '발송 창구 주소가 설정되어 있지 않습니다.' };
      var at = new Date().toISOString();
      return hmacHex(key, at + '|staff-notify||' + c).then(function (sig) {
        if (!sig) return { ok: false, error: '서명을 만들지 못했습니다.' };
        return fetch(endpoint, {
          method: 'POST',
          /* 서명 대상은 at|action|doc_no|token 넷 — 사번은 token 자리에 넣는다(창구 규격). */
          body: JSON.stringify({ key: key, action: 'staff-notify', token: c, code: c, at: at, sig: sig })
        }).then(function (res) {
          return res.json().catch(function () { return null; });
        }).then(function (j) {
          if (!j) return { ok: false, error: '창구 응답을 읽지 못했습니다.' };
          return j;
        }).catch(function (e) {
          return { ok: false, error: '발송 창구에 닿지 못했습니다. (' + ((e && e.message) || '') + ')' };
        });
      });
    }).catch(function (e) {
      return { ok: false, error: (e && e.message) || '발송 창구에 닿지 못했습니다.' };
    });
  }
  /* 복사용 안내 문구 — 보낸 메일과 같은 문구 */
  function passNote(app, r) {
    var v = {
      name: (app && app.name) || '', title: (r && r.title) || '', code: (r && r.code) || '',
      card: (r && r.url) || '', quote: (r && r.quote) || '',
      addr: (app && app.address) || cfgAddr(), sender: '박현욱', phone: cfgPhone()
    };
    return fillMail(STAFF_MAIL.body, v);
  }

  window.ParisApply = {
    init: init, get store() { return STORE; }, ROOT: ROOT,
    STATUS: STATUS, MAIL_KIND: MAIL_KIND,
    statusLabel: statusLabel, statusPlan: statusPlan,
    auth: { sendLink: sendLink, completeLink: completeLink, logout: logout, user: user, refresh: refresh, isOperator: isOperator, authError: authError,
      signInGoogle: signInGoogle, preload: preload, onChange: onChange,
      signInPassword: signInPassword, sendPasswordReset: sendPasswordReset, loginError: loginError, isInApp: isInApp },
    save: save, get: get, list: list, mine: mine,
    staffGet: staffGet, staffNextSeq: staffNextSeq, staffFreeCode: staffFreeCode,
    staffIssue: staffIssue, staffURL: staffURL, quoteURL: quoteURL, passNote: passNote,
    staffCodeFrom: staffCodeFrom, initialsOf: initialsOf, issueTitles: ISSUE_TITLES,
    staffMail: staffMail, staffNotify: staffNotify,
    setStatus: setStatus, setInterview: setInterview, setMemo: setMemo, logMail: logMail, remove: remove,
    mailFor: mailFor, mailToURL: mailToURL, fmtWhen: fmtWhen,
    statusURL: statusURL, reviewDays: reviewDays, cfgPhone: cfgPhone, cfgMail: cfgMail,
    maskName: maskName, maskPhone: maskPhone, maskEmail: maskEmail,
    esc: esc, ts: ts, ymd: ymd
  };
})();
