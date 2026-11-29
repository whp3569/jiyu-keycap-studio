/* PARIS STUDIO — 포인트 계정 (v1, 2026-11-29)
   ─────────────────────────────────────────────────────────────
   · 비회원 지갑(assets/points.js 의 localStorage 'paris-points')은 그대로 둔다.
     이 파일은 그 위에 '계정' 한 겹을 얹는다: 구글 로그인 → 계정 잔액(서버) → 여러 기기에서 같은 잔액.
   · 로그인한 뒤, 그 기기의 비회원 잔액을 계정으로 한 번 옮긴다(기기→계정 1회).
     100P 미만이면 묻지 않고 조용히 더하고, 100P 이상이면 한 번 묻는다(건너뛰면 다음 로그인에 한 번 더).
     이미 다른 계정에 담긴 기기는 아무 문구도 없이 지나간다.
     기기 식별자와 옮긴 기록을 서버에 남겨, 같은 잔액이 두 번 합쳐지지 않게 한다.
   · 화면: 포인트를 누르면 바텀시트. 비회원에게는 "가입하면 이 포인트가 그대로 넘어간다"를
     하루 한 번만 권한다(가입 뒤에는 '계정에 보관하고 있어요'로 바뀐다).
   · 문구·노출 세기는 data/account.config.json 에서 바꾼다 — 코드는 건드리지 않는다.
   · 서버: Firebase Auth(구글) + Firestore. 설정값이 비어 있으면 예전처럼 비회원 지갑만 쓴다.
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.ParisAccount) return;

  var script = document.currentScript;
  var BASE = (script && script.src) ? script.src.replace(/assets\/account\.js.*$/, '') : '../';

  var K_ACCT = 'paris-account-v1';
  var K_DEV = 'paris-device-v1';
  var K_PROMPT = 'paris-join-prompt-v1';
  var K_OPS = 'paris-account-ops-v1';
  var K_GUEST = 'paris-points';
  var K_LAST = 'paris-account-last-v1';

  var CAP = 1000, MERGE_MAX = 5000, MAX_OPS = 60;
  var CFG = null, FB = null, fbp = null, LAST_ERR = null;
  var S = { user: null, cache: null, ready: false, limited: false, waiting: false, subs: [] };

  function trace(t) {
    try {
      S.trace = S.trace || [];
      S.trace.push(((Date.now() % 100000) / 1000).toFixed(1) + ' ' + t);
      if (S.trace.length > 40) S.trace = S.trace.slice(-40);
    } catch (e) {}
  }

  /* 마지막 오류를 남겨 둔다 — 화면에는 조용하고, 원인은 바로 볼 수 있게 */
  function setErr(where, e) {
    trace('ERR ' + where + ': ' + ((e && (e.code || e.message)) || e));
    LAST_ERR = { where: where, code: (e && (e.code || e.name)) || '', msg: (e && e.message) || String(e), at: Date.now() };
    try { if (window.console) console.warn('[ParisAccount] ' + where, e); } catch (e2) {}
  }

  var DEF_COPY = {
    chip_label: '포인트 계정',
    sheet_title: '모은 포인트, 그대로 이어가요',
    sheet_body: '가입하면 {n}P가 계정에 담겨요. 휴대폰을 바꿔도 그대로 남아요.',
    sheet_body_empty: '가입해 두면 앞으로 모으는 포인트가 휴대폰을 바꿔도 남아요.',
    move_label: '지금 모은 포인트',
    warn_save: '가입하지 않으면 브라우저를 비울 때 사라져요.',
    warn_private: '지금 이 창을 닫으면 포인트도 사라져요.',
    cta: '구글 계정으로 이어받기',
    later: '나중에 할게요',
    out_note: '포인트는 계정에 그대로 있어요. 다시 로그인하면 이어져요.',
    kept_note: '앞서 모은 {n}P는 계정에 보관돼 있어요. 다시 로그인하면 그대로 이어져요.',
    working: '구글 창을 여는 중이에요…',
    signed_title: '계정에 보관하고 있어요',
    signed_body: '지금 {n}P · 다른 기기에서도 이어져요',
    logout: '로그아웃',
    merged: '{n}P를 계정에 더했어요',
    merged_none: '계정으로 이어서 모아요',
    ask_title: '이 기기에 모아 둔 {n}P가 있어요',
    ask_body: '이 계정에 더할까요?',
    ask_yes: '{n}P 받기',
    ask_no: '나중에',
    hint: '가입하면 이 포인트가 사라지지 않아요',
    event_note: '비회원 포인트로도 신청할 수 있어요. 가입하면 다음에도 이어져요.',
    event_cta: '회원가입',
    privacy: '구글 계정으로 로그인해요. 저장: 이메일·이름·프로필 사진·포인트 기록.',
    privacy_link: '개인정보처리방침',
    fail: '로그인을 마치지 못했어요. 잠시 뒤 다시 해 주세요.',
    offline: '연결이 잠깐 끊겼어요. 포인트는 기기에 두고 다시 보낼게요.'
  };

  /* ───────── 작은 도구 ───────── */
  function getRaw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function setRaw(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function delRaw(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function getJSON(k, d) {
    var raw = getRaw(k);
    if (raw == null || raw === '') return d;
    try { var v = JSON.parse(raw); return v == null ? d : v; } catch (e) { return d; }
  }
  function setJSON(k, v) { return setRaw(k, JSON.stringify(v)); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function n0(v) { var n = Number(v); return isFinite(n) ? Math.round(n) : 0; }
  function pos(v) { var n = n0(v); return n > 0 ? n : 0; }
  function fmt(n) { return String(n0(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }
  function uid(prefix) { return (prefix || 'o') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function copy(key, n) {
    var t = (CFG && CFG.copy && CFG.copy[key]) || DEF_COPY[key] || '';
    return String(t).replace(/\{n\}/g, fmt(n || 0));
  }

  /* ───────── 기기 식별자 ───────── */
  var _dev = null;
  function deviceId() {
    if (_dev) return _dev;
    var d = getRaw(K_DEV);
    if (!d || !/^[a-z0-9]{8,40}$/i.test(d)) {
      d = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      setRaw(K_DEV, d);
    }
    _dev = d;
    return d;
  }

  /* ───────── 비회원 지갑 (points.js 와 같은 키·같은 모양) ───────── */
  function guestWallet() {
    var o = getJSON(K_GUEST, null);
    if (!o || typeof o !== 'object' || !Array.isArray(o.log)) {
      o = { v: 1, balance: 0, day: today(), earned: 0, log: Array.isArray(o && o.log) ? o.log : [] };
    }
    if (o.day !== today()) { o.day = today(); o.earned = 0; }
    o.balance = pos(o.balance);
    o.earned = pos(o.earned);
    return o;
  }
  function guestZero() {
    var o = guestWallet();
    o.balance = 0; o.earned = 0; o.day = today(); o.log = [];
    setJSON(K_GUEST, o);
  }

  /* ───────── 계정 캐시 (즉시 그리기용 · 서버가 확인해 준다) ───────── */
  function readCache() {
    var c = getJSON(K_ACCT, null);
    if (!c || typeof c !== 'object' || !c.uid) return null;
    if (c.day !== today()) { c.day = today(); c.earned = 0; }
    c.balance = pos(c.balance);
    c.earned = pos(c.earned);
    return c;
  }
  function saveCache() {
    if (!S.cache || !S.user) return;
    S.cache.uid = S.user.uid;
    setJSON(K_ACCT, S.cache);
  }
  function setBalance(bal, earned, day) {
    var c = S.cache || { uid: S.user ? S.user.uid : '' };
    c.balance = pos(bal);
    c.earned = (day && day === today()) ? pos(earned) : 0;
    c.day = day || today();
    c.at = Date.now();
    S.cache = c;
    saveCache();
  }

  /* ───────── 상태 ───────── */
  function active() { return !!(S.user && S.user.uid); }
  function wallet() {
    if (active() && S.cache) return { balance: S.cache.balance, earned: S.cache.earned, day: today() };
    return guestWallet();
  }
  function notify() {
    for (var i = 0; i < S.subs.length; i++) { try { S.subs[i](active() ? S.user : null); } catch (e) {} }
  }

  /* ───────── 서버(Firebase) ───────── */
  function backendOn() {
    return !!(CFG && CFG.on !== false && CFG.firebase && CFG.firebase.apiKey && CFG.firebase.projectId);
  }

  function loadFB() {
    if (fbp) return fbp;
    var ver = (CFG && CFG.sdk) || '10.12.2';
    var base = 'https://www.gstatic.com/firebasejs/' + ver + '/';
    fbp = Promise.all([
      import(base + 'firebase-app.js'),
      import(base + 'firebase-auth.js'),
      import(base + 'firebase-firestore.js')
    ]).then(function (m) {
      var appM = m[0], authM = m[1], fsM = m[2];
      /* 계약서 화면(contract-store.js)이 먼저 같은 앱을 만들었을 수 있다 — 있으면 그대로 쓴다. */
      var app;
      try { app = appM.getApp(); } catch (e) { app = appM.initializeApp(CFG.firebase); }
      var auth = authM.getAuth(app);
      try { auth.languageCode = 'ko'; } catch (e) {}
      var db = fsM.getFirestore(app);
      FB = { app: app, auth: auth, db: db, authM: authM, fsM: fsM, fs: fsM, unsub: null };
      authM.onAuthStateChanged(auth, onUser, function (e) { setErr('authstate', e); });
      /* 리디렉션으로 돌아온 결과는 여기서 한 번 받아 준다 — 이게 없으면 돌아와도 로그인 상태가 안 붙는 경우가 있다. */
      authM.getRedirectResult(auth).then(function (res) {
        trace('redirect: ' + (res && res.user ? 'user ' + res.user.uid : 'none'));
        if (res && res.user) onUser(res.user);
      }).catch(function (e) { setErr('redirect', e); });
      S.ready = true;
      return FB;
    }).catch(function (err) { fbp = null; setErr('load', err); throw err; });
    return fbp;
  }

  function onUser(u) {
    if (!u) {
      S.user = null; S.cache = null;
      delRaw(K_ACCT);
      if (FB && FB.unsub) { try { FB.unsub(); } catch (e) {} FB.unsub = null; }
      paintAll(); notify();
      return;
    }
    var prev = S.user;
    S.user = { uid: u.uid, name: u.displayName || '', email: u.email || '', photo: u.photoURL || '' };
    if (!prev || prev.uid !== u.uid) {
      entered = {};   /* 다시 로그인해도 계정 구독과 잔액을 새로 받아 온다 */
      var c = readCache();
      S.cache = (c && c.uid === u.uid) ? c : { uid: u.uid, balance: 0, earned: 0, day: today() };
      S.cache.name = S.user.name; S.cache.email = S.user.email; S.cache.photo = S.user.photo;
      saveCache();
    }
    paintAll(); notify();
    enter();
  }

  /* ── 로그인한 계정으로 이 기기의 포인트를 옮긴다 ──
     적으면(100P 미만) 묻지 않고 조용히 더한다. 많으면 한 번 물어본다(이번 방문에 한 번,
     '나중에'면 다음 로그인에 다시 한 번). 이미 다른 계정에 담긴 가기기면 아무 말도 하지 않는다.
     같은 포인트가 두 번 더해지지 않는 것은 runMerge 의 기기 기록이 막는다. */
  var ASK_MIN = 100;
  var askedThis = {}, deferThis = {}, askEl = null, entered = {};

  /* 이 기기가 이미 다른 계정에 포인트를 담은 적이 있는지 — 있으면 묻지도 않는다 */
  function deviceTaken(uidNow) {
    if (!FB || !FB.db || !FB.fs || typeof FB.fs.getDoc !== 'function') return Promise.resolve(null);
    var f = FB.fs;
    try {
      return f.getDoc(f.doc(FB.db, 'deviceMerges/' + deviceId()))
        .then(function (snap) {
          var d = (snap && snap.exists && snap.exists()) ? snap.data() : null;
          return (d && d.firstUid && d.firstUid !== uidNow) ? d.firstUid : null;
        }).catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  function enter() {
    trace('enter call');
    if (!active()) { trace('enter: no user'); return Promise.resolve(); }
    if (!FB || !FB.db) { trace('enter: fb not ready'); return Promise.resolve(); }
    var uidNow = S.user.uid;
    if (entered[uidNow]) return entered[uidNow];
    var amount = guestWallet().balance;
    if (amount >= ASK_MIN && !askedThis[uidNow] && !deferThis[uidNow]) {
      askedThis[uidNow] = true;
      /* 다른 계정에 담긴 기기면 물어보지 말고 지나간다(곧 runMerge 가 조용히 막는다) */
      return deviceTaken(uidNow).then(function (owner) {
        if (owner) return mergeNow(uidNow, amount, false);
        askMerge(uidNow, amount);
        return null;
      });
    }
    return mergeNow(uidNow, amount, false);
  }

  function mergeNow(uidNow, amount, asked) {
    if (entered[uidNow]) return entered[uidNow];
    entered[uidNow] = runMerge(uidNow, deviceId(), amount).then(function (res) {
      if (!res) return;
      if (res.merged > 0) {
        guestZero();
        try { if (window.ParisPoints && window.ParisPoints.refresh) window.ParisPoints.refresh(); } catch (e) {}
        setBalance(res.balance, res.earned, res.day);
        if (asked) toast(copy('merged', res.merged), 3200);
      } else if (res.blocked) {
        setBalance(res.balance, res.earned, res.day);   /* 다른 계정에 담긴 기기 — 조용히 지나간다 */
      } else {
        setBalance(res.balance, res.earned, res.day);
      }
      paintAll(); notify(); watch(uidNow); flushOps();
    }).catch(function (err) { setErr('merge', err); delete entered[uidNow]; });
    return entered[uidNow];
  }

  function closeAsk() {
    if (askEl && askEl.parentNode) askEl.parentNode.removeChild(askEl);
    askEl = null;
  }

  function askMerge(uidNow, amount) {
    closeAsk();
    css();
    var box = document.createElement('section');
    box.className = 'ps-a-ask';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-labelledby', 'psAskTitle');
    box.innerHTML =
      '<p class="ps-a-ask-t" id="psAskTitle">' + esc(copy('ask_title', amount)) + '</p>' +
      '<p class="ps-a-ask-d">' + esc(copy('ask_body')) + '</p>' +
      '<div class="ps-a-ask-b">' +
        '<button type="button" class="ps-a-ask-no" data-ask-no>' + esc(copy('ask_no')) + '</button>' +
        '<button type="button" class="ps-a-ask-yes" data-ask-yes>' + esc(copy('ask_yes', amount)) + '</button>' +
      '</div>';
    /* 카페 모바일은 하단 탭바가 있어 그 위에 올린다 */
    try {
      var tb = document.querySelector('.cf-tabs');
      if (tb && window.innerWidth <= 820) box.style.bottom = 'calc(84px + env(safe-area-inset-bottom))';
    } catch (e) {}
    box.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest('[data-ask-no]')) {
        deferThis[uidNow] = true; entered[uidNow] = Promise.resolve();
        closeAsk();
        return;
      }
      if (t.closest('[data-ask-yes]')) {
        var b = box.querySelector('[data-ask-yes]');
        if (b) { b.disabled = true; b.textContent = copy('working'); }
        closeAsk();
        mergeNow(uidNow, amount, true);
      }
    });
    document.body.appendChild(box);
    askEl = box;
    try { var y = box.querySelector('[data-ask-yes]'); if (y) y.focus({ preventScroll: true }); } catch (e) {}
  }

  function runMerge(uidNow, dev, amount) {
    var f = FB.fs, db = FB.db;
    var acctRef = f.doc(db, 'accounts/' + uidNow);
    var devRef = f.doc(db, 'deviceMerges/' + dev);
    return f.runTransaction(db, function (txn) {
      return txn.get(acctRef).then(function (accSnap) {
        return txn.get(devRef).then(function (devSnap) {
          var acc = accSnap.exists() ? accSnap.data() : null;
          var dv = devSnap.exists() ? devSnap.data() : null;
          var day = acc && acc.day ? acc.day : today();
          var earned = acc && day === today() ? n0(acc.earned) : 0;
          var bal = acc ? n0(acc.balance) : 0;
          var out = { balance: bal, earned: earned, day: today(), merged: 0, blocked: false };

          if (dv && dv.firstUid && dv.firstUid !== uidNow) {
            out.blocked = true;
            if (!acc) { txn.set(acctRef, baseDoc(0, 0), { merge: true }); }
            return out;
          }
          var by = (dv && dv.byUid) || {};
          var used = by[uidNow] ? n0(by[uidNow].total) : 0;
          var give = Math.min(pos(amount), Math.max(0, MERGE_MAX - used));
          if (give > 0) {
            bal += give;
            by[uidNow] = { at: Date.now(), total: used + give };
            txn.set(devRef, {
              firstUid: dv && dv.firstUid ? dv.firstUid : uidNow,
              at: dv && dv.at ? dv.at : Date.now(),
              total: n0(dv && dv.total) + give,
              byUid: by
            });
            out.merged = give;
          } else if (!dv) {
            txn.set(devRef, { firstUid: uidNow, at: Date.now(), total: 0, byUid: {} });
          }
          txn.set(acctRef, baseDoc(bal, earned), { merge: true });
          out.balance = bal;
          out.earned = earned;
          return out;
        });
      });
    });
  }

  function baseDoc(bal, earned) {
    return {
      v: 1, balance: pos(bal), day: today(), earned: pos(earned), updatedAt: Date.now(),
      name: (S.user && S.user.name) || '', email: (S.user && S.user.email) || '', photo: (S.user && S.user.photo) || ''
    };
  }

  function watch(uidNow) {
    if (!FB || !FB.db) return;
    if (FB.unsub) { try { FB.unsub(); } catch (e) {} FB.unsub = null; }
    var f = FB.fs;
    FB.unsub = f.onSnapshot(f.doc(FB.db, 'accounts/' + uidNow), function (snap) {
      if (!snap.exists()) return;
      var d = snap.data() || {};
      setBalance(n0(d.balance), d.day === today() ? n0(d.earned) : 0, d.day);
      if (S.user) {
        if (d.name) S.user.name = d.name;
        if (d.photo) S.user.photo = d.photo;
      }
      paintAll(); notify();
    }, function (err) { setErr('watch', err); });
  }

  /* ───────── 적립·쓰기 (계정) ───────── */
  function pushOp(op) {
    var ops = getJSON(K_OPS, []);
    if (!Array.isArray(ops)) ops = [];
    ops.push(op);
    if (ops.length > MAX_OPS) ops = ops.slice(-MAX_OPS);
    setJSON(K_OPS, ops);
  }
  function dropOp(id) {
    var ops = getJSON(K_OPS, []);
    if (!Array.isArray(ops)) return;
    setJSON(K_OPS, ops.filter(function (o) { return o && o.id !== id; }));
  }

  function accountEarn(pts, page, why) {
    if (!active()) return 0;
    var give = Math.min(pos(pts), Math.max(0, CAP - wallet().earned));
    if (give <= 0) return 0;
    var c = S.cache || { uid: S.user.uid, balance: 0, earned: 0, day: today() };
    c.balance = pos(c.balance) + give;
    c.earned = pos(c.earned) + give;
    c.day = today();
    S.cache = c; saveCache();
    pushOp({ id: uid('e'), kind: 'earn', pts: give, page: page || '', why: why || '', at: Date.now() });
    flushOps();
    return give;
  }

  function accountSpend(pts, page, why) {
    if (!active()) return { ok: false, left: 0 };
    pts = pos(pts);
    var c = S.cache || { uid: S.user.uid, balance: 0, earned: 0, day: today() };
    if (!pts || pos(c.balance) < pts) return { ok: false, left: pos(c.balance) };
    c.balance = pos(c.balance) - pts;
    S.cache = c; saveCache();
    pushOp({ id: uid('s'), kind: 'spend', pts: pts, page: page || '', why: why || '', at: Date.now() });
    flushOps();
    return { ok: true, left: c.balance };
  }

  var flushing = false, retryT = null;
  function flushOps() {
    if (!active() || !FB || !FB.db || flushing) return Promise.resolve();
    var ops = getJSON(K_OPS, []);
    if (!Array.isArray(ops) || !ops.length) return Promise.resolve();
    flushing = true;
    var i = 0;
    function step() {
      if (i >= ops.length) { flushing = false; return Promise.resolve(); }
      var op = ops[i++];
      return applyOp(op).then(function () {
        dropOp(op.id);
        return step();
      }, function (err) {
        setErr('op', err);
        flushing = false;
        scheduleRetry();
        return null;
      });
    }
    return step();
  }
  function scheduleRetry() {
    if (retryT) return;
    retryT = setTimeout(function () { retryT = null; flushOps(); }, 20000);
  }

  function applyOp(op) {
    var f = FB.fs, db = FB.db;
    var ref = f.doc(db, 'accounts/' + S.user.uid);
    return f.runTransaction(db, function (txn) {
      return txn.get(ref).then(function (snap) {
        var d = snap.exists() ? snap.data() : {};
        var ids = Array.isArray(d.appliedIds) ? d.appliedIds.slice() : [];
        if (ids.indexOf(op.id) >= 0) return null;
        var day = d.day || today();
        var earned = day === today() ? n0(d.earned) : 0;
        var bal = n0(d.balance);
        if (op.kind === 'earn') {
          var give = Math.min(pos(op.pts), Math.max(0, CAP - earned));
          bal += give; earned += give;
        } else {
          var cost = pos(op.pts);
          if (bal < cost) return { short: true, balance: bal };
          bal -= cost;
        }
        ids = ids.concat([op.id]).slice(-40);
        var next = baseDoc(bal, earned);
        next.day = today();
        next.appliedIds = ids;
        txn.set(ref, next, { merge: true });
        return { balance: bal, earned: earned, day: today() };
      });
    }).then(function (r) {
      if (r && typeof r.balance === 'number') { setBalance(r.balance, r.earned, r.day); paintAll(); }
      return r;
    });
  }

  /* ───────── 로그인 / 로그아웃 ───────── */
  /* 앱 안 브라우저(인앱 웹뷰) — 카톡·인스타 같은 이름이 붙은 것 말고도,
     iOS 는 Safari 토큰이 없는 웹뷰가, 안드로이드는 '; wv)' 가 붙은 웹뷰가 있다.
     이런 창에서는 팝업이 안 열리거나 결과를 오프너로 못 돌려준다 → 처음부터 리디렉션.
     (contract-store.js 의 isInApp 과 같은 모양을 유지한다 — 한쪽만 고쳐지지 않게) */
  function isInApp() {
    var ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    if (/KAKAOTALK|Instagram|FBAN|FBAV|FBIOS|Line\/|NAVER\(inapp|DaumApps|Twitter|Snapchat|Pinterest/i.test(ua)) return true;
    if (/iPhone|iPad|iPod/i.test(ua) && !/Safari\//i.test(ua)) return true;
    if (/;\s*wv\)/i.test(ua)) return true;
    return false;
  }

  function signIn() {
    if (!backendOn()) return Promise.reject(new Error('off'));
    setCtaBusy(true);
    return loadFB().then(function () {
      var auth = FB.auth, authM = FB.authM;
      var provider = new authM.GoogleAuthProvider();
      try { provider.setCustomParameters({ prompt: 'select_account' }); } catch (e) {}
      if (isInApp()) { trace('signin: inapp → redirect'); return authM.signInWithRedirect(auth, provider); }
      return authM.signInWithPopup(auth, provider).catch(function (err) {
        var code = (err && err.code) || '';
        /* 사용자가 창을 닫은 것 — 잠깐 기다려 보고 아니면 조용히 취소한다 */
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return waitUser(2500).then(function (ok) { if (!ok) return; });
        }
        /* 팝업이 결과를 놓쳐도 로그인 자체는 끝난 경우가 있다 — 아주 잠깐 먼저 본다 */
        return waitUser(1200).then(function (ok) {
          if (ok) return;
          /* 그 밖의 어떤 팝업 오류든(인앱 웹뷰의 internal-error·popup-blocked 등) 리디렉션으로 넘긴다.
             리디렉션은 이 창이 그대로 구글 화면에 갔다 돌아오므로 웹뷰에서 더 안전하다. */
          trace('signin: popup ' + (code || 'error') + ' → redirect');
          return authM.signInWithRedirect(auth, provider).catch(function () { throw err; });
        });
      });
    }).then(function () {
      setCtaBusy(false);
      if (active()) close();
    }).catch(function (err) {
      setErr('signin', err);
      setCtaBusy(false);
      toast(copy('fail'), 3600);
    });
  }

  function waitUser(ms) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() {
        if (active()) return resolve(true);
        if (Date.now() - t0 > ms) return resolve(false);
        setTimeout(tick, 250);
      })();
    });
  }

  function signOut() {
    close();
    entered = {};
    var was = S.user ? (S.user.email || '') : '';
    var had = S.cache && S.cache.balance != null ? S.cache.balance : null;
    if (!FB || !FB.auth) { S.user = null; S.cache = null; delRaw(K_ACCT); paintAll(); notify(); return; }
    FB.authM.signOut(FB.auth).then(function () {
      S.user = null; S.cache = null; delRaw(K_ACCT);
      if (was) setJSON(K_LAST, { email: was, balance: had });
      paintAll(); notify();
      try { if (window.ParisPoints && window.ParisPoints.refresh) window.ParisPoints.refresh(); } catch (e) {}
      toast(copy('out_note'));
    }).catch(function () {});
  }

  /* ───────── 가입 권유 (하루 한 번, 두 번까지만 눈에 띄게) ───────── */
  function promptState() {
    var p = getJSON(K_PROMPT, null);
    if (!p || typeof p !== 'object') p = { last: '', first: 0, at50: 0 };
    return p;
  }
  function savePrompt(p) { setJSON(K_PROMPT, p); }

  function afterEarn(give) {
    if (!give || active() || !backendOn()) return;
    var p = promptState();
    var bal = wallet().balance;
    if (!p.first) {
      p.first = 1; savePrompt(p);
      setTimeout(function () { maybePrompt('first'); }, 1200);
      return;
    }
    var at = (CFG && CFG.prompt && Number(CFG.prompt.at_balance)) || 50;
    if (!p.at50 && bal >= at) {
      p.at50 = 1; savePrompt(p);
      setTimeout(function () { maybePrompt('milestone'); }, 800);
    }
  }

  function maybePrompt(reason) {
    if (window.PARIS_NO_JOIN_PROMPT) return;   /* 명함처럼 손님에게 보여 주는 화면 — 가입 권유를 띄우지 않는다 */
    if (active() || !backendOn() || sheetOn()) return;
    if (CFG && CFG.prompt && CFG.prompt.first_earn === false && reason === 'first') return;
    var p = promptState();
    var perDay = (CFG && CFG.prompt && Number(CFG.prompt.per_day)) || 1;
    if (p.last === today()) return;                 /* 하루 한 번 */
    if (promptCountToday() >= perDay) return;
    open('auto');
  }

  function promptCountToday() {
    var p = promptState();
    return p.last === today() ? ((p.n || 0) >= 1 ? 1 : 0) : 0;
  }
  function markShown() {
    var p = promptState();
    p.n = p.last === today() ? (p.n || 0) + 1 : 1;
    p.last = today();
    savePrompt(p);
  }

  /* ───────── 화면 ───────── */
  var el = { shade: null, sheet: null, body: null }, lastFocus = null;

  function sheetOn() { return !!(el.sheet && el.sheet.classList.contains('on')); }

  function css() {
    if (document.getElementById('ps-a-css')) return;
    var st = document.createElement('style');
    st.id = 'ps-a-css';
    st.textContent = [
      '.ps-a-shade{position:fixed;inset:0;z-index:1400;background:rgba(46,28,36,.44);opacity:0;pointer-events:none;transition:opacity .18s}',
      '.ps-a-shade.on{opacity:1;pointer-events:auto}',
      '.ps-a-sheet{position:fixed;left:0;right:0;bottom:0;margin:0 auto;z-index:1401;width:100%;max-width:min(440px,100%);box-sizing:border-box;',
      '  transform:translateY(calc(100% + 30px));transition:transform .26s cubic-bezier(.22,.7,.3,1);pointer-events:none;',
      '  background:#FFFDF8;border-radius:22px 22px 0 0;box-shadow:0 -10px 34px -18px rgba(60,20,40,.55);',
      '  padding:10px clamp(14px,4.6vw,20px) calc(16px + env(safe-area-inset-bottom));color:#33242C;font-family:inherit;',
      '  text-align:left;outline:0;max-height:88vh;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch}',
      '.ps-a-sheet *{box-sizing:border-box}',
      '.ps-a-sheet.on{transform:translateY(0)}',
      '.ps-a-sheet.on{pointer-events:auto}',
      '@media(min-width:560px){.ps-a-sheet{bottom:24px;border-radius:22px;padding-bottom:18px}}',
      '.ps-a-grip{display:block;width:38px;height:4px;border-radius:99px;background:#E8D9DF;margin:4px auto 10px}',
      '@media(min-width:560px){.ps-a-grip{display:none}}',
      '.ps-a-x{position:absolute;right:10px;top:8px;width:40px;height:40px;border:0;background:none;color:#8B7480;font-size:15px;cursor:pointer;border-radius:12px}',
      '.ps-a-top{display:flex;align-items:center;gap:8px;margin:2px 0 2px}',
      '.ps-a-coin{font-size:20px;line-height:1}',
      '.ps-a-art{width:54px;height:54px;flex:0 0 54px;display:block;filter:drop-shadow(0 5px 9px rgba(143,65,98,.18))}',
      '.ps-a-hero{position:relative;display:flex;align-items:center;gap:12px;margin:6px 0 0;padding:14px 14px 13px;',
      '  border-radius:18px;background:linear-gradient(150deg,#FFF7EE 0%,#FFF0F5 58%,#FDEAF1 100%);',
      '  border:1px solid rgba(180,87,122,.16)}',
      '.ps-a-hero .ps-a-hx{min-width:0;flex:1 1 auto}',
      '.ps-a-face{width:30px;height:30px;border-radius:50%;object-fit:cover;border:1px solid #EBD9E0}',
      '.ps-a-sheet h2{margin:0;font-size:19.5px;line-height:1.3;font-weight:800;letter-spacing:-.5px;padding-right:22px;word-break:keep-all}',
      '.ps-a-lead{margin:6px 0 0;font-size:13px;line-height:1.62;color:#4A3A44;word-break:keep-all}',
      '.ps-a-lead b{color:#8F4162}',
      '.ps-a-move{display:flex;align-items:center;gap:9px;margin:11px 0 0;padding:11px 14px;border-radius:16px;',
      '  background:linear-gradient(100deg,#FFF4F8,#FFFBF3);border:1px solid rgba(180,87,122,.20)}',
      '.ps-a-move .ps-a-art{width:28px;height:28px;flex:0 0 28px;filter:none}',
      '.ps-a-move .ps-a-txt{font-size:12px;font-weight:800;color:#7A6470}',
      '.ps-a-move b{margin-left:auto;font-size:20px;font-weight:800;color:#8F4162;font-variant-numeric:tabular-nums;letter-spacing:-.4px}',
      '.ps-a-cta{display:block;width:100%;min-height:52px;margin:13px 0 0;border:0;border-radius:15px;color:#fff;',
      '  font:inherit;font-size:15.5px;font-weight:800;letter-spacing:-.3px;cursor:pointer;',
      '  background:linear-gradient(105deg,#D2738F,#A94E72 58%,#8F4162);box-shadow:0 10px 20px -12px rgba(143,65,98,.95)}',
      '.ps-a-cta[disabled]{opacity:.72;cursor:default}',
      '.ps-a-later{display:block;width:100%;min-height:46px;margin:6px 0 0;border:0;background:none;color:#7A6470;',
      '  font:inherit;font-size:13px;font-weight:700;cursor:pointer}',
      '.ps-a-warn{margin:7px 0 0;font-size:11.5px;line-height:1.55;color:#8B7480;text-align:center}',
      '.ps-a-foot{margin:9px 0 0;font-size:10.5px;line-height:1.6;color:#94808A;word-break:keep-all}',
      '.ps-a-foot a{color:#8F4162;font-weight:700;text-decoration:none;white-space:nowrap}',
      '.ps-a-who{display:flex;align-items:center;gap:10px;margin:13px 0 0;padding:11px 13px;border-radius:14px;',
      '  background:#FFF8F1;border:1px solid #EBD3A8}',
      '.ps-a-who b{font-size:13px;font-weight:800}',
      '.ps-a-who span{margin-left:auto;font-size:11px;color:#7A6470;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ps-a-evnote{margin:8px 0 0;font-size:11.5px;line-height:1.6;color:#7A6470}',
      '.ps-a-inline{border:0;background:none;padding:0 0 0 2px;color:#8F4162;font:inherit;font-weight:800;',
      '  text-decoration:underline;cursor:pointer;min-height:24px}',
      '.ps-a-chip{display:inline-flex;align-items:center;gap:4px;min-height:34px;padding:0 10px;border-radius:12px;',
      '  border:1px solid rgba(180,87,122,.28);background:#FFF3F7;color:#8F4162;font:inherit;font-size:12px;',
      '  font-weight:800;cursor:pointer;font-variant-numeric:tabular-nums}',
      '.ps-a-chip b{font-weight:800}',
      '.ps-a-chipic{width:17px;height:17px;flex:0 0 17px;display:block}',
      '.ps-a-chip.on{background:#FFF;border-color:rgba(180,87,122,.5)}',
      '[data-points]{cursor:pointer}',
      '.ps-a-toast{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%) translateY(9px);',
      '  z-index:1500;max-width:min(92vw,420px);padding:11px 16px;border-radius:999px;background:#8F4162;color:#fff;',
      '  font:800 12.5px/1.45 inherit;box-shadow:0 10px 24px -12px rgba(60,20,40,.7);opacity:0;',
      '  transition:opacity .2s,transform .2s;pointer-events:none;text-align:center}',
      '.ps-a-toast.on{opacity:1;transform:translateX(-50%) translateY(0)}',
      '.ps-a-ask{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(18px + env(safe-area-inset-bottom));',
      '  z-index:1502;width:min(420px,calc(100% - 24px));box-sizing:border-box;padding:15px 16px 13px;',
      '  border-radius:18px;background:#FFFDF8;color:#33242C;border:1px solid rgba(180,87,122,.22);',
      '  box-shadow:0 16px 40px -20px rgba(60,20,40,.6);font-family:inherit;text-align:left}',
      '.ps-a-ask *{box-sizing:border-box}',
      '.ps-a-ask-t{margin:0;font-size:14px;font-weight:800;line-height:1.45;letter-spacing:-.3px;word-break:keep-all}',
      '.ps-a-ask-t b{color:#8F4162;font-variant-numeric:tabular-nums}',
      '.ps-a-ask-d{margin:2px 0 0;font-size:12.5px;color:#7A6470;line-height:1.5}',
      '.ps-a-ask-b{display:flex;gap:8px;margin:12px 0 0}',
      '.ps-a-ask-b button{flex:1 1 0;min-height:44px;border-radius:12px;font:inherit;font-size:13px;font-weight:800;cursor:pointer}',
      '.ps-a-ask-b button:focus-visible{outline:2px solid #8F4162;outline-offset:2px}',
      '.ps-a-ask-yes{border:0;color:#fff;background:linear-gradient(105deg,#D2738F,#8F4162)}',
      '.ps-a-ask-yes[disabled]{opacity:.7;cursor:default}',
      '.ps-a-ask-no{border:1px solid #E7DAD2;background:#FFFDF8;color:#6E5C68}',
      '@media (prefers-color-scheme: dark){',
      '  .ps-a-ask{background:#221C27;color:#F4EDE6;border-color:#413442}',
      '  .ps-a-ask-t b{color:#E7A8BE}',
      '  .ps-a-ask-d{color:#B7AAB1}',
      '  .ps-a-ask-no{background:#2A232F;border-color:#413442;color:#D9CFC9}',
      '}',
    ].join('\n');
    document.head.appendChild(st);
  }

  function mount() {
    css();
    if (!el.shade) {
      var shade = document.createElement('div');
      shade.className = 'ps-a-shade';
      shade.setAttribute('data-ps-shade', '');
      shade.addEventListener('click', function () { close(true); });
      document.body.appendChild(shade);
      el.shade = shade;
    }
    if (!el.sheet) {
      var s = document.createElement('section');
      s.className = 'ps-a-sheet';
      s.setAttribute('role', 'dialog');
      s.setAttribute('aria-modal', 'true');
      s.setAttribute('aria-labelledby', 'psATitle');
      s.setAttribute('tabindex', '-1');
      s.innerHTML = '<span class="ps-a-grip" aria-hidden="true"></span>' +
        '<button class="ps-a-x" type="button" data-ps-close aria-label="닫기">✕</button>' +
        '<div data-ps-body></div>';
      document.body.appendChild(s);
      el.sheet = s;
      el.body = s.querySelector('[data-ps-body]');
      s.addEventListener('click', onSheetClick);
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && sheetOn()) close(true);
    });
    document.addEventListener('click', function (e) {
      var t = e.target;
      var pt = t && t.closest ? t.closest('[data-points]') : null;
      if (pt) { e.preventDefault(); open('tap'); return; }
      var op = t && t.closest ? t.closest('[data-ps-open]') : null;
      if (op) { e.preventDefault(); open('tap'); }
    }, false);
    mountChip();
    mountEventNote();
  }

  function onSheetClick(e) {
    var t = e.target;
    if (t.closest('[data-ps-close]')) { close(true); return; }
    if (t.closest('[data-ps-join]')) { signIn(); return; }
    if (t.closest('[data-ps-out]')) { signOut(); return; }
  }

  function mountChip() {
    var tools = document.querySelector('.cf-tools');
    if (!tools || document.querySelector('[data-ps-chip]')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ps-a-chip';
    btn.setAttribute('data-ps-chip', '');
    btn.innerHTML = coinSvg('ps-a-chipic') + '<b>0</b>';
    btn.addEventListener('click', function () { open('chip'); });
    tools.insertBefore(btn, tools.firstChild);
  }

  function mountEventNote() {
    var btn = document.getElementById('evClaim');
    if (!btn || document.querySelector('[data-ps-evnote]')) return;
    var p = document.createElement('p');
    p.className = 'ps-a-evnote';
    p.setAttribute('data-ps-evnote', '');
    p.innerHTML = esc(copy('event_note')) + ' <button type="button" class="ps-a-inline" data-ps-open>' + esc(copy('event_cta')) + '</button>';
    var note = document.getElementById('evNote');
    var anchor = note || btn;
    anchor.insertAdjacentElement('afterend', p);
  }

  function paintAll() {
    var w = wallet();
    var on = active();
    try {
      if (window.ParisPoints && window.ParisPoints.refresh) window.ParisPoints.refresh();
      else {
        var els = document.querySelectorAll('[data-points]');
        for (var i = 0; i < els.length; i++) {
          if (els[i].getAttribute('data-points-raw') === '1') els[i].textContent = fmt(w.balance);
        }
      }
    } catch (e) {}
    var chip = document.querySelector('[data-ps-chip]');
    if (chip) {
      var chipBal = pos(w.balance);
      /* 비회원이고 모은 것이 없으면 '0' 대신 적립 안내를 짧게 */
      chip.innerHTML = coinSvg('ps-a-chipic') + '<b>' + ((!on && chipBal === 0) ? '적립' : fmt(chipBal)) + '</b>';
      chip.classList.toggle('on', on);
      chip.setAttribute('aria-label', (on ? '내 포인트 ' : '포인트 ') + chipBal + '점 · ' + (on ? '계정' : '계정에 담기'));
    }
    var note = document.querySelector('[data-ps-evnote]');
    if (note) note.hidden = on;
  }

  /* 포인트 그림 — 이모지 대신 사이트 색(살구·로즈)으로 그린 동전. 화면 어디에 넣어도 어울린다 */
  function coinSvg(cls) {
    return '<svg class="' + (cls || 'ps-a-art') + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<circle cx="30" cy="36" r="21" fill="#F4C9A6"/>' +
      '<circle cx="30" cy="36" r="21" fill="none" stroke="#E3AA82" stroke-width="1.6"/>' +
      '<circle cx="30" cy="36" r="14.5" fill="none" stroke="#FFFDF8" stroke-width="2.6" opacity=".92"/>' +
      '<path d="M30 27.5v17" stroke="#FFFDF8" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M25.6 32.8h7.4a3.3 3.3 0 0 1 0 6.6h-7.4" fill="none" stroke="#FFFDF8" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M46.5 14.5l2 4.8 4.8 2-4.8 2-2 4.8-2-4.8-4.8-2 4.8-2z" fill="#E7B25C"/>' +
      '<path d="M14 18l1.3 3.1 3.1 1.3-3.1 1.3L14 27l-1.3-3.3-3.1-1.3 3.1-1.3z" fill="#DA92AB"/>' +
      '</svg>';
  }

  function bodyHTML(mode) {
    var w = wallet(), on = active();
    var path = BASE + 'privacy/';
    var foot = '<p class="ps-a-foot">' + esc(copy('privacy')) + ' · <a href="' + path + '">' + esc(copy('privacy_link')) + '</a></p>';
    if (on) {
      var face = S.user.photo
        ? '<img class="ps-a-face" src="' + esc(S.user.photo) + '" alt="" referrerpolicy="no-referrer">'
        : coinSvg();
      var nm = S.user.name || (S.user.email || '').split('@')[0];
      return '<div class="ps-a-top">' + face + '</div>' +
        '<h2 id="psATitle">' + esc(copy('signed_title')) + '</h2>' +
        '<p class="ps-a-lead">' + esc(copy('signed_body', w.balance)) + '</p>' +
        '<div class="ps-a-who"><b>' + esc(nm) + '</b><span>' + esc(S.user.email || '') + '</span></div>' +
        '<button class="ps-a-later" type="button" data-ps-out>' + esc(copy('logout')) + '</button>' +
        foot;
    }
    var move = w.balance > 0
      ? '<div class="ps-a-move">' + coinSvg() + '<span class="ps-a-txt">' + esc(copy('move_label')) + '</span><b>' + fmt(w.balance) + 'P</b></div>'
      : '';
    var last = getJSON(K_LAST, null);
    var kept = (last && last.balance > 0)
      ? '<p class="ps-a-evnote">' + esc(copy('kept_note', last.balance)) + '</p>'
      : '';
    var warn = S.limited ? copy('warn_private') : copy('warn_save');
    var cta = backendOn() ? '<button class="ps-a-cta" type="button" data-ps-join>' + esc(copy('cta')) + '</button>' : '';
    var later = '<button class="ps-a-later" type="button" data-ps-close>' + esc(copy('later')) + '</button>';
    return '<div class="ps-a-hero">' + coinSvg() +
      '<div class="ps-a-hx"><h2 id="psATitle">' + esc(copy('sheet_title')) + '</h2>' +
      '<p class="ps-a-lead">' + bodyLead(w.balance) + '</p></div></div>' +
      move + kept + cta + later +
      '<p class="ps-a-warn">' + esc(warn) + '</p>' + foot;
  }
  /* 본문의 '30P' 한 곳만 굵게 — esc 처리 뒤에 감싼다(안전) */
  function bodyLead(n) {
    var t = esc(n > 0 ? copy('sheet_body', n) : copy('sheet_body_empty'));
    return t.replace(/([\d,]+P)/, '<b>$1</b>');
  }

  function open(from) {
    if (!el.sheet) mount();
    lastFocus = document.activeElement;
    el.body.innerHTML = bodyHTML(from);
    el.shade.classList.add('on');
    el.sheet.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    try { el.sheet.focus({ preventScroll: true }); } catch (e) { try { el.sheet.focus(); } catch (e2) {} }
    if (from !== 'tap' && from !== 'chip') markShown();
  }
  function close(byUser) {
    if (!el.sheet) return;
    el.shade.classList.remove('on');
    el.sheet.classList.remove('on');
    document.documentElement.style.overflow = '';
    if (byUser && lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
  }
  function setCtaBusy(on) {
    var b = el.body && el.body.querySelector('[data-ps-join]');
    if (!b) return;
    if (on) { b.disabled = true; b.textContent = copy('working'); }
    else { b.disabled = false; b.textContent = copy('cta'); }
  }

  function toast(msg, ms) {
    var box = document.getElementById('psAToast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'psAToast';
      box.className = 'ps-a-toast';
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    box.textContent = msg;
    box.classList.add('on');
    clearTimeout(box.__t);
    box.__t = setTimeout(function () { box.classList.remove('on'); }, ms || 2600);
  }

  /* ───────── 시작 ───────── */
  function probeLimited() {
    try {
      var k = '__ps_probe__', s = '';
      for (var i = 0; i < 2048; i++) s += '0123456789abcdef';
      localStorage.setItem(k, s);
      localStorage.removeItem(k);
      return false;
    } catch (e) { return true; }
  }

  function boot() {
    fetch(BASE + 'data/account.config.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(onConfig)
      .catch(function () { onConfig(null); });
  }

  function onConfig(j) {
    CFG = j || null;
    if (CFG) {
      CAP = Number(CFG.cap) || CAP;
      MERGE_MAX = Number(CFG.merge_max) || MERGE_MAX;
    }
    S.limited = probeLimited();
    var c = readCache();
    if (backendOn() && c && c.uid) {
      S.user = { uid: c.uid, name: c.name || '', email: c.email || '', photo: c.photo || '' };
      S.cache = c;
    }
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
    paintAll();
    if (backendOn()) {
      /* Firebase 준비가 끝난 뒤에 이어야 한다 — 그 전에 부르면 계정 문서·이전이 그냥 건너뛰어진다. */
      loadFB().then(function () { trace('fb ready, active=' + active()); if (active()) enter(); }).catch(function (e) { setErr('load-then', e); });
    }
    window.addEventListener('storage', function (e) {
      if (!e.key) return;
      if (e.key === K_ACCT || e.key === K_GUEST) paintAll();
    });
    window.addEventListener('online', function () { flushOps(); });
  }

  if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);

  window.ParisAccount = {
    active: active,
    wallet: wallet,
    earn: accountEarn,
    spend: accountSpend,
    afterEarn: afterEarn,
    open: function () { open('api'); },
    close: close,
    signIn: signIn,
    isInApp: isInApp,
    signOut: signOut,
    refresh: function () { paintAll(); },
    copy: copy,
    config: function () { return CFG; },
    onChange: function (fn) { if (typeof fn === 'function') S.subs.push(fn); },
    user: function () { return active() ? S.user : null; },
    deviceId: deviceId,
    lastError: function () { return LAST_ERR; },
    _debug: function () { return { ready: S.ready, hasFB: !!FB, hasDB: !!(FB && FB.db), user: S.user, cache: S.cache, entered: Object.keys(entered), guest: guestWallet().balance, guestEarned: guestWallet().earned, ops: getJSON(K_OPS, []).length, err: LAST_ERR, trace: S.trace || [] }; },
    _tryMerge: function () { return enter(); }
  };
})();
