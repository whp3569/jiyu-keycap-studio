/* PARIS STUDIO — 한 곡에 코인을 쓰는 곳의 공용 잔액 (v1, 2026-11-29)
   쓰는 곳: /karaoke/ (한 곡 10P, 처음 3곡 무료) · /piano-school/ 자동 연주(같은 규칙)
   · 잔액은 assets/points.js 지갑 하나만 본다 — localStorage 'paris-points', 로그인했으면 계정 잔액.
     두 페이지가 다른 잔액을 보여 주면 안 되므로 여기서 새 지갑·새 계정을 만들지 않는다.
   · 무료 횟수는 기기별 'paris-coin-v1' 에 서비스(kind)별로 센다. 같은 기기에서 다시 와도
     남은 무료 횟수는 그대로다.
   · 차감은 '재생이 실제로 시작된 뒤' 부른다. 부르는 쪽이 take() 를 한 번만 부르도록
     '한 번 찼는지' 는 페이지가 기억한다(playCharge).
   · 서버 차감은 계정에 로그인했을 때만 된다. 로그인 전에는 이 브라우저 저장소에만 남는다.
*/
(function () {
  'use strict';

  var KEY = 'paris-coin-v1';
  var POINTS_KEY = 'paris-points';

  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? Math.round(n) : 0; }

  function load() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { o = null; }
    if (!o || typeof o !== 'object') o = { v: 1, free: {} };
    if (!o.free || typeof o.free !== 'object') o.free = {};
    return o;
  }
  function save(o) {
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {}
  }

  /* 잔액 — points.js 가 있으면 그쪽(계정 로그인 포함), 없으면 브라우저 지갑을 직접 읽는다. */
  function balance() {
    var P = window.ParisPoints;
    if (P && typeof P.balance === 'function') {
      try { return num(P.balance()); } catch (e) {}
    }
    var o = null;
    try { o = JSON.parse(localStorage.getItem(POINTS_KEY) || 'null'); } catch (e) { o = null; }
    return num(o && o.balance);
  }

  /* 포인트 쓰기 — points.js 가 10P 단위·계정·기록을 모두 맡는다. */
  function spend(pts, kind, why) {
    var P = window.ParisPoints;
    if (P && typeof P.spend === 'function') {
      var r = null;
      try { r = P.spend(pts, kind || '', why || ''); } catch (e) { r = null; }
      if (!r || typeof r !== 'object') return { ok: false, balance: balance() };
      var left = (typeof r.left === 'number') ? num(r.left) : (typeof r.balance === 'number' ? num(r.balance) : balance());
      return { ok: !!r.ok, balance: left };
    }
    /* points.js 가 막힌 경우 — 같은 키를 직접 고친다(새 지갑을 만들지 않는다) */
    var o = null;
    try { o = JSON.parse(localStorage.getItem(POINTS_KEY) || 'null'); } catch (e) { o = null; }
    if (!o || typeof o !== 'object') return { ok: false, balance: 0 };
    var bal = num(o.balance);
    if (bal < pts) return { ok: false, balance: bal };
    o.balance = bal - pts;
    if (Array.isArray(o.log)) {
      o.log.push({ at: new Date().toISOString(), page: kind || '', why: why || '쓰기', pts: -pts });
      if (o.log.length > 200) o.log = o.log.slice(-200);
    }
    try { localStorage.setItem(POINTS_KEY, JSON.stringify(o)); } catch (e) {}
    if (window.ParisPoints && window.ParisPoints.refresh) { try { window.ParisPoints.refresh(); } catch (e) {} }
    return { ok: true, balance: o.balance };
  }

  function setup(opt) {
    opt = opt || {};
    var kind = String(opt.kind || 'play');
    var cost = num(opt.cost) || 10;
    var free = (typeof opt.free === 'number' && opt.free >= 0) ? Math.round(opt.free) : 3;
    var listeners = [];

    function freeLeft() {
      var o = load();
      if (typeof o.free[kind] !== 'number' || !isFinite(o.free[kind])) {
        o.free[kind] = free;
        save(o);
      }
      return Math.max(0, Math.round(o.free[kind]));
    }
    function setFree(n) {
      var o = load();
      o.free[kind] = Math.max(0, Math.round(n));
      save(o);
    }

    function status() {
      var b = balance(), f = freeLeft();
      var ok = f > 0 || b >= cost;
      return {
        kind: kind, cost: cost, free: free, freeLeft: f,
        balance: b, ok: ok,
        short: ok ? 0 : Math.max(0, cost - b),
        reason: ok ? '' : (f === 0 ? 'free-out' : 'coins')
      };
    }

    function emit(st) {
      for (var i = 0; i < listeners.length; i++) { try { listeners[i](st); } catch (e) {} }
    }

    /* 실제로 재생이 시작된 뒤 한 번 — 무료가 남았으면 무료를 먼저 쓴다. */
    function take() {
      var st = status();
      if (st.freeLeft > 0) {
        setFree(st.freeLeft - 1);
        var after = status();
        after.free = true;
        after.charged = 0;
        emit(after);
        return after;
      }
      if (st.balance < cost) {
        st.free = false; st.charged = 0;
        emit(st);
        return st;
      }
      var r = spend(cost, kind, opt.why || '노래방 한 곡');
      var out = status();
      out.free = false;
      out.charged = r.ok ? cost : 0;
      out.ok = r.ok;
      out.balance = r.ok ? r.balance : out.balance;
      if (!r.ok) { out.short = Math.max(0, cost - out.balance); out.reason = 'coins'; }
      emit(out);
      return out;
    }

    /* 화면에서 잔액이 바뀌면(다른 곳에서 적립·사용) 다시 그리게 */
    window.addEventListener('storage', function (e) {
      if (e.key === POINTS_KEY || e.key === KEY) emit(status());
    });

    return {
      kind: kind, cost: cost, free: free,
      status: status, take: take, balance: balance,
      on: function (fn) { if (typeof fn === 'function') listeners.push(fn); return this; }
    };
  }

  window.ParisCoin = {
    setup: setup,
    balance: balance,
    key: KEY
  };
})();
