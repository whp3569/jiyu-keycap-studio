/* PARIS STUDIO — 놀이 포인트 지갑 (v2, 2026-11-29) — 사이트의 지갑은 이것 하나
   · 저장 키는 하나: localStorage 'paris-points' — 어느 놀이 페이지에서 놀아도 같은 잔액이 이어진다.
     로그인했으면 계정(서버) 잔액을 쓴다(assets/account.js 한 겹).
   · 사이트의 다른 지갑 'paris-rewards-v1'(rewards.js — 카페·쇼핑 칩과 결제)은 이제 이 지갑의
     거울이다. 여기서 잔액이 바뀌면 거울 숫자도 같이 바뀌고, rewards.js 도 여기 잔액을 읽는다.
     (2026-11-29 — 페이지마다 숫자가 갈라지던 문제를 한 지갑으로 모음)
   · 적립: 한 판 마침 +5, 이기면 +10 (페이지가 정한다). 하루에 모을 수 있는 양은 1,000P까지.
   · 쓰기: 10P 단위(국내 포인트 관행). 페이지가 unit:1 을 주면 1P 단위로도 쓴다(쇼핑몰 결제).
   · 상품권·현금 같은 실물 보상과는 연결하지 않는다(공모전 상금과 별개).
   · 표시: <span data-points></span> 한 곳만 넣으면 '🪙 포인트 N' 으로 채운다.
     [data-rw-points] 칩(카페·쇼핑)도 같은 숫자로 채운다.

   다른 페이지가 부르는 이름
     window.ParisWallet = { balance, add, bonus, pay, log, refresh, onChange, cap, unit }
     window.ParisPoints = { earn, bonus, spend, balance, today, cap, unit, won, log, refresh, key }
       (예전 이름 — 지우지 않고 ParisWallet 위에 얹어 둔다. 페이지는 ParisWallet 만 부르면 된다.)
*/
(function () {
  'use strict';

  var KEY = 'paris-points';
  var RW_KEY = 'paris-rewards-v1';       /* 카페·쇼핑이 보던 옛 지갑 — 이제 거울 */
  var SEED = 'paris-points-seed-v1';
  var SEED2 = 'paris-points-seed-v2';
  var UNIFY = 'paris-wallet-merge-v2';   /* 옛 지갑 숫자를 이어받은 표시(한 번만) */
  var CAP = 1000;             /* 하루 적립 상한 — 1P = 1원 기준, 하루 1,000원까지 */
  var UNIT = 10;              /* 쓰기는 기본 10P 단위 */
  var MAXLOG = 200;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? Math.round(n) : 0; }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function jget(k, d) {
    try { var raw = localStorage.getItem(k); if (raw == null || raw === '') return d; var v = JSON.parse(raw); return v == null ? d : v; }
    catch (e) { return d; }
  }
  function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  function blank() { return { v: 2, balance: 0, day: today(), earned: 0, log: [] }; }
  function load() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { o = null; }
    if (!o || typeof o !== 'object') {
      o = blank();
      /* 키캡·피아노에서 이미 모은 점수(paris_mission_v1)를 한 번만 이 지갑으로 옮겨 온다. */
      try {
        if (localStorage.getItem(SEED) !== '1') {
          var m = JSON.parse(localStorage.getItem('paris_mission_v1') || 'null');
          if (m && typeof m.total === 'number' && m.total > 0) {
            o.balance = Math.round(m.total);
            o.log.push({ at: new Date().toISOString(), page: 'keycap', why: '키캡·피아노에서 모은 점수', pts: o.balance });
          }
        }
      } catch (e) {}
    }
    if (o.day !== today()) { o.day = today(); o.earned = 0; }
    /* 한 번 더 맞춰 주기(v2) — 피아노·키캡에서 모은 점수가 지갑보다 많으면 그만큼 채워 준다.
       지갑이 먼저 생겼던 기기의 지난 점수를 되살리는 용도로 한 번만 돈다. */
    try {
      if (localStorage.getItem(SEED2) !== '1') {
        var m2 = JSON.parse(localStorage.getItem('paris_mission_v1') || 'null');
        if (m2 && typeof m2.total === 'number' && m2.total > o.balance) {
          var gap = Math.round(m2.total) - o.balance;
          o.balance = Math.round(m2.total);
          o.log.push({ at: new Date().toISOString(), page: 'piano', why: '지난 점수 이어받기', pts: gap });
        }
      }
    } catch (e) {}
    if (typeof o.balance !== 'number' || !isFinite(o.balance) || o.balance < 0) o.balance = 0;
    if (typeof o.earned !== 'number' || !isFinite(o.earned) || o.earned < 0) o.earned = 0;
    if (!Array.isArray(o.log)) o.log = [];
    return o;
  }
  var S = load();

  /* ── 계정 한 겹 (assets/account.js) ──
     로그인해 있으면 잔액은 계정(서버) 쪽을 쓰고, 아니면 이 기기 지갑을 쓴다.
     다른 페이지가 부르는 이름(earn·spend·balance·refresh)은 그대로다. */
  function acc() { var a = window.ParisAccount; return (a && a.active && a.active()) ? a : null; }
  function cur() { var a = acc(); return a ? a.wallet() : S; }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
    try { localStorage.setItem(SEED, '1'); } catch (e) {}
    try { localStorage.setItem(SEED2, '1'); } catch (e) {}
  }

  /* ── 거울(paris-rewards-v1) — 카페·쇼핑이 보던 숫자를 같은 값으로 맞춘다 ──
     rewards.js 가 이 페이지에 있으면 화면도 다시 그리게 한다. */
  var mirrorLast = null;
  function mirror() {
    var bal = 0;
    try { bal = Math.round(Number(cur().balance) || 0); } catch (e) { return; }
    if (mirrorLast === bal) return;   /* 숫자가 그대로면 아무 일도 하지 않는다 */
    mirrorLast = bal;
    try {
      var w = jget(RW_KEY, null);
      if (w && typeof w === 'object' && w.points !== bal) { w.points = bal; jset(RW_KEY, w); }
    } catch (e) {}
    try {
      if (window.PARIS_RW && window.PARIS_RW.paint) window.PARIS_RW.paint();
      window.dispatchEvent(new CustomEvent('paris-rw', { detail: { from: 'wallet' } }));
    } catch (e) {}
  }

  /* 옛 지갑(카페·쇼핑에서만 모은 포인트)이 더 많으면 한 번 이어받는다 — 숫자가 줄어들지 않게. */
  function unifyOldWallet() {
    try {
      if (localStorage.getItem(UNIFY) === '1') return;
      if (acc()) { localStorage.setItem(UNIFY, '1'); return; }   /* 로그인 상태는 계정이 기준 */
      S = load();
      var w = jget(RW_KEY, null);
      var rpts = (w && typeof w === 'object' && isFinite(w.points)) ? Math.round(w.points) : 0;
      if (rpts > S.balance) {
        var before = S.balance;
        S.balance = Math.min(rpts, 5000);
        var gained = S.balance - before;
        if (gained > 0) {
          S.log.push({ at: new Date().toISOString(), page: 'cafe', why: '파리 카페·쇼핑 포인트 이어받기', pts: gained });
          save();
          paint(0, true);
          toast('파리 카페에서 모은 ' + fmt(gained) + 'P를 이어받았어요');
        }
      }
      localStorage.setItem(UNIFY, '1');
      mirror();
    } catch (e) {}
  }

  function paint(add, quiet) {
    var w = cur();
    var els = document.querySelectorAll('[data-points]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.getAttribute('data-points-raw') === '1') el.textContent = fmt(w.balance);
      else el.innerHTML = '<span aria-hidden="true">🪙</span> 포인트 <b>' + fmt(w.balance) + '</b>';
      el.setAttribute('aria-label', '지금 포인트 ' + w.balance + '점');
      el.setAttribute('title', '놀이 포인트 — 어느 놀이에서든 같은 잔액이에요');
      el.hidden = false;
    }
    /* 카페·쇼핑·피아노의 P 칩도 같은 숫자 (거울 저장소를 읽는 화면과 어긋나지 않게) */
    var pts = document.querySelectorAll('[data-rw-points]');
    for (var j = 0; j < pts.length; j++) {
      var b = pts[j].querySelector('b');
      if (b) b.textContent = fmt(w.balance);
      pts[j].hidden = false;
      pts[j].setAttribute('title', '지금 포인트 ' + w.balance + 'P — 놀이·카페에서 같은 잔액이에요');
    }
    mirror();
    if (add > 0 && !quiet) toast('+' + add + ' 포인트');
    emitChange();
  }
  function toast(msg) {
    var box = document.getElementById('ppToast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'ppToast';
      box.setAttribute('role', 'status');
      box.style.cssText = 'position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%) translateY(9px);' +
        'z-index:900;padding:10px 16px;border-radius:999px;background:#8F4162;color:#fff;font:800 12.5px/1 inherit;' +
        'font-family:inherit;box-shadow:0 10px 24px -12px rgba(60,20,40,.7);opacity:0;transition:opacity .2s,transform .2s;pointer-events:none';
      document.body.appendChild(box);
    }
    box.textContent = '🪙 ' + msg;
    box.style.opacity = '1'; box.style.transform = 'translateX(-50%) translateY(0)';
    clearTimeout(box.__t);
    box.__t = setTimeout(function () {
      box.style.opacity = '0'; box.style.transform = 'translateX(-50%) translateY(9px)';
    }, 1500);
  }

  function logPush(page, why, pts) {
    S.log.push({ at: new Date().toISOString(), page: page || '', why: why || '', pts: pts });
    if (S.log.length > MAXLOG) S.log = S.log.slice(-MAXLOG);
  }

  /* ── 적립 ────────────────────────────────────────────────
     opt: { page, why, quiet, bonus }
     · bonus=true — 하루 상한과 상관없이 들어간다(공유·초대처럼 한 번에 큰 값).
     돌려주는 값: 실제로 늘어난 양(상한에 걸리면 요청보다 작다). */
  function add(pts, opt) {
    opt = opt || {};
    var page = opt.page, why = opt.why, quiet = !!opt.quiet, isBonus = !!opt.bonus;
    var a = acc();
    if (a) {
      var gotA = 0;
      try {
        if (isBonus && a.bonus) gotA = a.bonus(pts, page, why) || 0;
        else gotA = a.earn(pts, page, why) || 0;
      } catch (e) { gotA = 0; }
      if (gotA > 0) { paint(gotA, quiet); if (a.afterEarn) { try { a.afterEarn(gotA); } catch (e) {} } }
      else paint(0, true);
      return gotA;
    }
    S = load();
    pts = num(pts);
    if (!pts) return 0;
    var give = isBonus ? pts : Math.min(pts, Math.max(0, CAP - S.earned));
    if (give <= 0) { paint(0, true); return 0; }
    S.balance += give;
    if (!isBonus) S.earned += give;
    logPush(page, why, give);
    save(); paint(give, quiet);
    if (window.ParisAccount && window.ParisAccount.afterEarn) { try { window.ParisAccount.afterEarn(give); } catch (e) {} }
    return give;
  }

  /* ── 쓰기 ────────────────────────────────────────────────
     opt: { page, why, quiet, unit }
     돌려주는 값: { ok, left }  — 부족하면 ok:false, left 에 지금 잔액. */
  function pay(pts, opt) {
    opt = opt || {};
    var page = opt.page, why = opt.why, quiet = !!opt.quiet;
    var unit = (typeof opt.unit === 'number' && opt.unit > 0) ? opt.unit : 1;
    var cost = Math.floor(num(pts) / unit) * unit;
    var a = acc();
    if (a) {
      var rA = { ok: false, left: 0 };
      try { rA = a.spend(cost, page, why) || rA; } catch (e) { rA = { ok: false, left: 0 }; }
      paint(0, true);
      var leftA = (rA && typeof rA.left === 'number') ? rA.left : 0;
      if (!quiet && rA && rA.ok) toast('−' + fmt(cost) + 'P · 남은 ' + fmt(leftA) + 'P');
      return { ok: !!(rA && rA.ok), left: leftA };
    }
    S = load();
    if (!cost) return { ok: false, left: S.balance };
    if (S.balance < cost) return { ok: false, left: S.balance };
    S.balance -= cost;
    logPush(page, why || '쓰기', -cost);
    save(); paint(0, true);
    if (!quiet) toast('−' + fmt(cost) + 'P · 남은 ' + fmt(S.balance) + 'P');
    return { ok: true, left: S.balance };
  }

  window.addEventListener('storage', function (e) {
    if (e.key === KEY) { S = load(); paint(0, true); }
    /* 다른 탭·카페 카드에서 포인트가 바뀌면 이 화면의 P 칩도 같이 새로 그린다 */
    try { if (e.key === RW_KEY) { S = load(); paint(0, true); } } catch (err) {}
  });

  var subs = [];
  function emitChange() {
    if (!subs) return;
    var bal = 0;
    try { bal = Math.round(Number(cur().balance) || 0); } catch (e) {}
    for (var i = 0; i < subs.length; i++) { try { subs[i](bal); } catch (e) {} }
  }

  function boot() { S = load(); paint(0, true); setTimeout(unifyOldWallet, 1200); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* ── 공개 API ─────────────────────────────────────────── */
  var Wallet = {
    version: 2,
    key: KEY,
    cap: CAP,
    unit: UNIT,
    balance: function () { return Math.round(Number(cur().balance) || 0); },
    today: function () { return Math.round(Number(cur().earned) || 0); },
    add: add,
    bonus: function (pts, opt) { opt = opt || {}; opt.bonus = true; return add(pts, opt); },
    pay: pay,
    log: function () { return load().log.slice(); },
    won: function (p) { return Math.round(Number(p) || 0); },  /* 1P = 1원 */
    refresh: function () { S = load(); paint(0, true); emitChange(); },
    onChange: function (fn) { if (typeof fn === 'function') subs.push(fn); return Wallet; },
    sync: mirror
  };
  window.ParisWallet = Wallet;

  /* 예전 이름 그대로 — 페이지마다 부르던 earn/spend 도 같은 지갑을 쓴다. */
  window.ParisPoints = {
    earn: function (pts, page, why, quiet) { return add(pts, { page: page, why: why, quiet: quiet }); },
    bonus: function (pts, page, why, quiet) { return add(pts, { page: page, why: why, quiet: quiet, bonus: true }); },
    spend: function (pts, page, why, quiet) { return pay(pts, { page: page, why: why, quiet: quiet, unit: UNIT }); },
    balance: Wallet.balance,
    today: Wallet.today,
    cap: CAP,
    unit: UNIT,
    won: Wallet.won,
    log: function () { return load().log.slice(); },
    refresh: Wallet.refresh,
    key: KEY,
    wallet: Wallet
  };

  /* 계정 한 겹(assets/account.js)을 여기서 함께 불러온다.
     놀이 페이지마다 <script> 줄을 더하지 않아도 되고, account.js 가 없거나 막혀도 지갑은 그대로 돈다. */
  (function loadAccount() {
    if (window.ParisAccount) return;
    var s = document.currentScript || document.querySelector('script[src$="points.js"]');
    if (!s || !s.src || document.querySelector('script[data-ps-account]')) return;
    var t = document.createElement('script');
    t.src = s.src.replace(/points\.js.*$/, 'account.js') + '?v=10';
    t.async = true;
    t.setAttribute('data-ps-account', '');
    (document.head || document.documentElement).appendChild(t);
  })();
})();
