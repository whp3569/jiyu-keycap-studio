/* PARIS STUDIO — 운영자·직원 구글 잠금 (v1, 2026-11-29)
   ─────────────────────────────────────────────────────────────
   관리자 화면(/admin/)과 영업 화면(/sales/)의 잠금은 이 파일 하나로 한다.

   · 구글 로그인(팝업 → 막히면 리디렉션) 후 **계정 이메일**로 사람을 가른다.
       operator : whp3569@gmail.com — 관리자 전체
       staff    : data/sales.config.json 의 reps[] 에 emailHash(계정 이메일의 SHA-256)·uid 가 맞고 active 인 계정 — 자기 실적만
       denied   : 위에 없는 계정 — '권한이 없습니다' 한 줄
       guest    : 로그인 전 — 로그인 안내 한 줄
       off      : 로그인 설정(data/account.config.json)이 없어 확인할 수 없음 — 열지 않는다
   · 권한이 없을 때는 화면 본문을 그리지도, 데이터를 요청하지도 않는다.
   · 화면 안에서만 하는 4자리 PIN 은 잠금으로 쓰지 않는다(데모 화면 전용).
     실제 보호는 로그인 계정 + firebase/firestore.rules 의 isOperator() 이다.
   · 로그인 상태는 사이트 전체가 같은 Firebase 세션을 본다 —
     다른 화면(포인트 계정·마이페이지)에서 로그인했으면 여기서도 그대로 인식된다.

   쓰는 법
     ParisGate.ready(function (st) { ... st.state / st.user / st.isOperator / st.isStaff / st.rep ... });
       — 준비되는 대로, 그리고 로그인·로그아웃 때마다 불린다.
     ParisGate.signIn()  → 구글 창(팝업, 막히면 리디렉션)
     ParisGate.signOut()
     ParisGate.roleOf(user) → Promise<'operator'|'staff'|'member'|'guest'>
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.ParisGate) return;

  var script = document.currentScript;
  var BASE = (script && script.src) ? script.src.replace(/assets\/admin-gate\.js.*$/, '') : '../';
  var OP = 'whp3569@gmail.com';

  var G = { cfg: null, fb: null, user: null, ready: false, subs: [], booted: false, last: null };
  var SALES = null;          /* data/sales.config.json — 한 번만 읽는다 */

  function trace(t) {
    try {
      G.trace = G.trace || [];
      G.trace.push(((Date.now() % 100000) / 1000).toFixed(1) + ' ' + t);
      if (G.trace.length > 40) G.trace = G.trace.slice(-40);
    } catch (e) {}
  }
  function setErr(where, e) {
    trace('ERR ' + where + ': ' + ((e && (e.code || e.message)) || e));
    try { if (window.console) console.warn('[ParisGate] ' + where, e); } catch (e2) {}
  }

  function emailOf(u) { return String((u && u.email) || '').toLowerCase(); }
  function isOperator(u) { return emailOf(u) === OP; }

  /* 공개 파일(data/sales.config.json)은 누구나 읽는다 — 개인 이메일을 적지 않고
     계정 이메일의 SHA-256(emailHash)만 적어 맞춘다(마이페이지와 같은 규칙). */
  var HASH = { email: '', hash: '' };
  function emailHashOf(email) {
    var s = String(email || '').trim().toLowerCase();
    if (!s) return Promise.resolve('');
    if (!(window.crypto && crypto.subtle && window.TextEncoder)) return Promise.resolve('');
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
      .then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      })
      .catch(function () { return ''; });
  }
  function repHash(u) {
    var e = emailOf(u);
    if (!e) return Promise.resolve('');
    if (HASH.email === e) return Promise.resolve(HASH.hash);
    HASH.email = e; HASH.hash = '';
    return emailHashOf(e).then(function (h) { HASH.hash = h; return h; });
  }

  function loadJSON(path) {
    return fetch(BASE + path, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  /* ───────── 직원 코드 (data/sales.config.json) ───────── */
  function sales() {
    if (SALES) return Promise.resolve(SALES);
    return Promise.all([loadJSON('data/sales.config.json'), loadJSON('data/staff-codes.json')])
      .then(function (a) {
        var conf = a[0] || {}, old = a[1] || {};
        var reps = (conf.reps || []).slice();
        /* 예전 파일(staff-codes.json)에만 있는 코드도 직원으로 인정한다 — 이름·코드만 있다 */
        (old.codes || []).forEach(function (c) {
          if (!c || !c.code) return;
          var has = reps.some(function (r) { return String(r.code).toUpperCase() === String(c.code).toUpperCase(); });
          if (!has) reps.push({ code: c.code, name: c.name, title: c.role, active: c.active !== false });
        });
        SALES = { conf: conf, reps: reps };
        return SALES;
      });
  }

  function matchRep(u, list, hash) {
    if (!u) return null;
    var uid = String(u.uid || ''), h = String(hash || '').toLowerCase();
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r || r.active === false) continue;
      var byHash = !!h && String(r.emailHash || '').toLowerCase() === h;
      var byUid = !!uid && !!r.uid && String(r.uid) === uid;
      if (byHash || byUid) return r;
    }
    return null;
  }

  /* 누구인가 — operator / staff / member / guest */
  function roleOf(u) {
    if (!u) return Promise.resolve('guest');
    if (isOperator(u)) return Promise.resolve('operator');
    return Promise.all([sales(), repHash(u)]).then(function (a) {
      return matchRep(u, a[0].reps, a[1]) ? 'staff' : 'member';
    });
  }

  /* ───────── Firebase (로그인만) ───────── */
  function loadFB() {
    if (G.fb) return Promise.resolve(G.fb);
    if (!G.cfg || !G.cfg.firebase || !G.cfg.firebase.apiKey || !G.cfg.firebase.projectId) {
      return Promise.reject(new Error('nofb'));
    }
    var ver = G.cfg.sdk || '10.12.2';
    var base = 'https://www.gstatic.com/firebasejs/' + ver + '/';
    G.pending = Promise.all([
      import(base + 'firebase-app.js'),
      import(base + 'firebase-auth.js')
    ]).then(function (m) {
      var appM = m[0], authM = m[1];
      var app;
      try { app = appM.getApp(); } catch (e) { app = appM.initializeApp(G.cfg.firebase); }
      var auth = authM.getAuth(app);
      try { auth.languageCode = 'ko'; } catch (e) {}
      G.fb = { app: app, auth: auth, authM: authM };
      authM.onAuthStateChanged(auth, function (u) { onUser(u); }, function (e) { setErr('authstate', e); });
      authM.getRedirectResult(auth).then(function (r) {
        trace('redirect: ' + (r && r.user ? 'user' : 'none'));
        if (r && r.user) onUser(r.user);
      }).catch(function (e) { setErr('redirect', e); });
      return G.fb;
    }).catch(function (e) { G.pending = null; setErr('load', e); throw e; });
    return G.pending;
  }

  function onUser(u) {
    G.user = u ? { uid: u.uid, email: String(u.email || '').toLowerCase(), name: u.displayName || '', photo: u.photoURL || '' } : null;
    G.ready = true;
    fire();
  }

  function fire() {
    if (!G.ready) return;
    if (G.firing) { G.dirty = true; return; }
    G.firing = true;
    var u = G.user;
    roleOf(u).then(function (role) {
      return Promise.all([sales(), repHash(u)]).then(function (a) {
        var st = {
          state: role, user: u,
          isOperator: role === 'operator',
          isStaff: role === 'staff' || role === 'operator',
          rep: matchRep(u, a[0].reps, a[1]),
          signIn: signIn, signOut: signOut
        };
        var key = st.state + '|' + (u ? u.email : '') + '|' + (st.rep ? st.rep.code : '');
        G.last = st;
        if (key !== G._lastKey) { G._lastKey = key; }
        for (var i = 0; i < G.subs.length; i++) { try { G.subs[i](st); } catch (e) { setErr('sub', e); } }
      });
    }).catch(function (e) { setErr('fire', e); }).then(function () {
      G.firing = false;
      if (G.dirty) { G.dirty = false; fire(); }
    });
  }

  /* 리디렉션으로 돌아온 뒤 결과가 늦게 붙는 경우가 있어 조금 기다린다 */
  function waitUser(ms) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() {
        if (G.user) return resolve(G.user);
        if (Date.now() - t0 > ms) return resolve(null);
        setTimeout(tick, 250);
      })();
    });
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

  function signIn() {
    return loadFB().then(function (fb) {
      var authM = fb.authM, auth = fb.auth;
      var provider = new authM.GoogleAuthProvider();
      try { provider.setCustomParameters({ prompt: 'select_account' }); } catch (e) {}
      if (isInApp()) return authM.signInWithRedirect(auth, provider).then(function () { return { redirect: true }; });
      return authM.signInWithPopup(auth, provider).then(function () {
        return waitUser(3000).then(function () { return { ok: true }; });
      }).catch(function (err) {
        var code = (err && err.code) || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return waitUser(2500).then(function (u) { return u ? { ok: true } : { cancelled: true }; });
        }
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment' ||
            code === 'auth/web-storage-unsupported' || code === 'auth/cookie-disabled') {
          return authM.signInWithRedirect(auth, provider).then(function () { return { redirect: true }; });
        }
        /* 그 밖의 어떤 팝업 오류든(인앱 웹뷰의 internal-error·popup-blocked 등) 리디렉션으로 넘긴다.
           리디렉션은 이 창이 그대로 구글 화면에 갔다 돌아오므로 웹뷰에서 더 안전하다. */
        return waitUser(3500).then(function (u) {
          if (u) return { ok: true };
          return authM.signInWithRedirect(auth, provider).then(function () { return { redirect: true }; }).catch(function () { throw err; });
        });
      });
    });
  }

  function signOut() {
    if (!G.fb) { G.user = null; fire(); return Promise.resolve(); }
    return G.fb.authM.signOut(G.fb.auth).catch(function (e) { setErr('signout', e); });
  }

  /* ───────── 시작 ───────── */
  function boot() {
    if (G.booted) return G.promise;
    G.booted = true;
    G.promise = loadJSON('data/account.config.json').then(function (j) {
      G.cfg = j || null;
      if (!j || j.on === false || !j.firebase || !j.firebase.apiKey) {
        /* 로그인 설정이 없으면 '확인할 수 없음' — 화면을 열지 않는다 */
        G.ready = true;
        G.cfgMissing = true;
        G.state = { state: 'off', user: null, isOperator: false, isStaff: false, rep: null, signIn: signIn, signOut: signOut };
        for (var i = 0; i < G.subs.length; i++) { try { G.subs[i](G.state); } catch (e) {} }
        return G.state;
      }
      return loadFB().then(function () { return null; }).catch(function () {
        G.ready = true;
        G.cfgMissing = true;
        G.state = { state: 'off', user: null, isOperator: false, isStaff: false, rep: null, signIn: signIn, signOut: signOut };
        for (var i = 0; i < G.subs.length; i++) { try { G.subs[i](G.state); } catch (e) {} }
      });
    });
    return G.promise;
  }

  window.ParisGate = {
    OPERATOR: OP,
    ready: function (fn) {
      if (typeof fn === 'function') {
        G.subs.push(fn);
        if (G.state && G.cfgMissing) fn(G.state);
        else if (G.ready && G.last) fn(G.last);
      }
      boot();
    },
    boot: boot,
    user: function () { return G.user; },
    isOperator: function () { return isOperator(G.user); },
    roleOf: roleOf,
    sales: sales,
    signIn: signIn,
    signOut: signOut,
    trace: function () { return G.trace || []; }
  };
})();
