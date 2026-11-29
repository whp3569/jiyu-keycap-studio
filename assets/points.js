/* PARIS STUDIO — 놀이 포인트 지갑 (v1, 2026-11-29)
   · 저장 키는 하나: localStorage 'paris-points' — 어느 놀이 페이지에서 놀아도 같은 잔액이 이어진다.
   · 적립: 한 판 마침 +5, 이기면 +10. 하루에 모을 수 있는 양은 100포인트까지.
   · 쓴 기록: 오늘 모은 양은 자정에 다시 0이 되고, 잔액(balance)은 그대로 남는다.
   · 상품권·현금 같은 실물 보상과는 연결하지 않는다(공모전 상금과 별개).
   · 표시: <span data-points></span> 한 곳만 넣으면 '🪙 포인트 N' 으로 채운다. */
(function () {
  'use strict';
  var KEY = 'paris-points';
  var SEED = 'paris-points-seed-v1';
  var SEED2 = 'paris-points-seed-v2';
  var CAP = 1000;             /* 하루 적립 상한 — 1P = 1원 기준, 하루 1,000원까지 */
  var UNIT = 10;              /* 쓰기는 10P 단위(국내 포인트 관행: L.POINT·신세계 10P 이상 10P 단위) */
  var MAXLOG = 200;

  function today() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? Math.round(n) : 0; }

  function blank() { return { v: 1, balance: 0, day: today(), earned: 0, log: [] }; }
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
     로그인해 있으면 잔액은 계정(서버) 쪽을 쓰고, 아니면 지금처럼 이 기기 지갑을 쓴다.
     다른 페이지가 부르는 이름(earn·spend·balance·refresh)은 그대로다. */
  function acc() { var a = window.ParisAccount; return (a && a.active && a.active()) ? a : null; }
  function cur() { var a = acc(); return a ? a.wallet() : S; }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
    try { localStorage.setItem(SEED, '1'); } catch (e) {}
    try { localStorage.setItem(SEED2, '1'); } catch (e) {}
  }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  /* 사이트의 다른 지갑(PARIS_RW, rewards.js)과 같은 숫자를 쓰게 맞춘다.
     게임 화면의 P 칩·파리 카페의 포인트 칩은 그쪽을 읽기 때문에, 여기서 함께 넣지 않으면
     열심히 놀아도 화면 숫자가 그대로다(현욱 님 지적, 2026-11-29). */
  function syncRw(pts, why) {
    try {
      if (!window.PARIS_RW || typeof window.PARIS_RW.award !== 'function') return;
      if (pts > 0) window.PARIS_RW.award(pts, why || '놀이 포인트', 'earn');
      else if (pts < 0) window.PARIS_RW.spend(-pts, why || '포인트 쓰기');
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
    if (add > 0 && !quiet) toast('+' + add + ' 포인트');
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

  /* 보너스 적립 — 하루 상한(CAP)과 상관없이 들어간다. 공유·초대처럼
     한 번에 큰 값(500P)을 주는 보상에만 쓴다. */
  function bonus(pts, page, why, quiet) {
    var a0 = acc();
    if (a0) {
      var gotB = 0;
      try {
        gotB = (a0.bonus ? a0.bonus(pts, page, why) : a0.earn(pts, page, why)) || 0;
      } catch (e) { gotB = 0; }
      if (gotB > 0) { paint(gotB, quiet); if (a0.afterEarn) a0.afterEarn(gotB); } else paint();
      return gotB;
    }
    S = load();
    pts = num(pts);
    if (!pts) return 0;
    S.balance += pts;
    S.log.push({ at: new Date().toISOString(), page: page || '', why: why || '', pts: pts });
    if (S.log.length > MAXLOG) S.log = S.log.slice(-MAXLOG);
    save(); paint(pts, quiet); syncRw(pts, why);
    if (window.ParisAccount && window.ParisAccount.afterEarn) window.ParisAccount.afterEarn(pts);
    return pts;
  }

  function earn(pts, page, why) {
    var a = acc();
    if (a) {
      var gotA = a.earn(pts, page, why);
      if (gotA > 0) { paint(gotA); if (a.afterEarn) a.afterEarn(gotA); } else paint();
      return gotA;
    }
    S = load();
    pts = num(pts);
    if (!pts) return 0;
    var give = Math.min(pts, Math.max(0, CAP - S.earned));
    if (give <= 0) { paint(); return 0; }
    S.balance += give; S.earned += give;
    S.log.push({ at: new Date().toISOString(), page: page || '', why: why || '', pts: give });
    if (S.log.length > MAXLOG) S.log = S.log.slice(-MAXLOG);
    save(); paint(give); syncRw(give, why);
    if (window.ParisAccount && window.ParisAccount.afterEarn) window.ParisAccount.afterEarn(give);
    return give;
  }
  function spend(pts, page, why) {
    var a2 = acc();
    if (a2) { var rA = a2.spend(pts, page, why); paint(); return rA; }
    S = load();
    pts = Math.floor(num(pts) / UNIT) * UNIT;   /* 10P 단위로만 쓴다 */
    if (!pts || S.balance < pts) return { ok: false, left: S.balance };
    S.balance -= pts;
    S.log.push({ at: new Date().toISOString(), page: page || '', why: why || '쓰기', pts: -pts });
    if (S.log.length > MAXLOG) S.log = S.log.slice(-MAXLOG);
    save(); paint();
    return { ok: true, left: S.balance };
  }

  window.addEventListener('storage', function (e) {
    if (e.key === KEY) { S = load(); paint(); }
    /* 다른 탭·카페 카드에서 포인트가 바뀌면 이 화면의 P 칩도 같이 새로 그린다 */
    try { if (window.PARIS_RW && window.PARIS_RW.KEY === e.key) { S = load(); paint(); if (window.PARIS_RW.paint) window.PARIS_RW.paint(); } } catch (err) {}
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { S = load(); paint(); });
  else { S = load(); paint(); }

  window.ParisPoints = {
    earn: earn, bonus: bonus, spend: spend,
    balance: function () { return cur().balance; },
    today: function () { return cur().earned; },
    cap: CAP,
    unit: UNIT,
    won: function (p) { return Math.round(Number(p) || 0); },  /* 1P = 1원 */
    log: function () { return load().log.slice(); },
    refresh: function () { S = load(); paint(); },
    key: KEY
  };

  /* 계정 한 겹(assets/account.js)을 여기서 함께 불러온다.
     놀이 페이지마다 <script> 줄을 더하지 않아도 되고, account.js 가 없거나 막혀도 지갑은 그대로 돈다. */
  (function loadAccount() {
    if (window.ParisAccount) return;
    var s = document.currentScript || document.querySelector('script[src$="points.js"]');
    if (!s || !s.src || document.querySelector('script[data-ps-account]')) return;
    var t = document.createElement('script');
    t.src = s.src.replace(/points\.js.*$/, 'account.js') + '?v=7';
    t.async = true;
    t.setAttribute('data-ps-account', '');
    (document.head || document.documentElement).appendChild(t);
  })();
})();
