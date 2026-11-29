/* PARIS STUDIO — 명함 공유 보상 (v1, 2026-11-29)
   쓰는 곳: /badge/ · /s/<번호>/ · /badge/<번호>/  (명함을 실제로 보여 주는 페이지)
     <script src="../assets/points.js"></script>
     <script src="../assets/badge-share.js"></script>   ← points.js 다음

   하는 일
     · 공유 링크에 내 코드를 붙인다: ?via=share&s=<내코드>
     · 명함을 공유한 사람 +100P — 계정(이 기기) 통틀어 50번까지(최대 5,000P).
     · 그 링크로 처음 들어와 명함을 연 사람 +100P — 이 기기에서 1회만.
     · 포인트는 assets/points.js 의 지갑 하나만 쓴다(하루 상한과 상관없는 bonus).
     · 게임·카페 공유 보상(assets/game-share.js, 1,000P·5회)은 건드리지 않는다.

   저장: localStorage 'paris-badge-share-v1'
     { sid, shared, invited, at }                                        */
(function () {
  'use strict';

  /* 명함은 손님에게 그대로 보여 주는 화면이다 — 포인트가 붙어도 가입 권유 창을 띄우지 않는다. */
  window.PARIS_NO_JOIN_PROMPT = true;

  var KEY = 'paris-badge-share-v1';
  var REWARD = 100;   /* 명함 공유 — 보낸 사람·받은 사람 모두 100P (2026-11-29 결정) */
  var MAX = 50;       /* 공유 혜택 횟수 상한 — 100P × 50 = 5,000P */

  /* 사이트 전체 공유 보상 상한 — 명함·게임 어느 쪽으로 받았든 한 사람(이 기기) 5,000P까지.
     game-share.js 와 같은 저장 키를 쓴다. */
  var POOL_KEY = 'paris-share-pool-v1';
  var POOL_MAX = 5000;
  function poolUsed() { try { return Number(localStorage.getItem(POOL_KEY)) || 0; } catch (e) { return 0; } }
  function poolLeft() { var l = POOL_MAX - poolUsed(); return l > 0 ? l : 0; }
  function poolAdd(n) { try { localStorage.setItem(POOL_KEY, String(poolUsed() + n)); } catch (e) {} }

  /* ---------------- 저장 ---------------- */
  function read() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    if (!s || typeof s !== 'object') s = {};
    if (!s.sid) {
      s.sid = 'B' + Math.random().toString(36).slice(2, 7).toUpperCase();
      write(s);
    }
    s.shared = Number(s.shared) || 0;
    if (s.shared < 0) s.shared = 0;
    return s;
  }
  function write(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }

  function qs(name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(location.search);
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }

  /* ---------------- 링크 ---------------- */
  function shareBase(cfg) {
    var u = (cfg && cfg.qr_url) || (location.origin + location.pathname);
    u = String(u).split('#')[0];
    if (u.indexOf('?') >= 0) u = u.slice(0, u.indexOf('?'));
    if (u.charAt(u.length - 1) !== '/') u += '/';
    return u;
  }
  function link(cfg) {
    var s = read();
    return shareBase(cfg) + '?via=share&s=' + encodeURIComponent(s.sid);
  }

  /* ---------------- 알림 ---------------- */
  function toast(msg) {
    var t = document.getElementById('bdToast');
    if (!t) { t = document.createElement('div'); t.id = 'bdToast'; t.className = 'bd-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._tm); t._tm = setTimeout(function () { t.classList.remove('on'); }, 2800);
  }

  /* ---------------- 포인트 ---------------- */
  function give(why) {
    var w = window.ParisPoints;
    if (!w) return 0;
    try {
      var fn = w.bonus || w.earn;
      /* quiet=true — points.js 의 기본 토스트('+100 포인트') 대신 이 화면의 문구 하나만 띄운다. */
      return fn.call(w, REWARD, 'badge', why, true) || 0;
    } catch (e) { return 0; }
  }

  /* 공유가 실제로 성사됐을 때(공유 창이 열렸거나 링크가 복사됐을 때) 부른다. */
  function reward() {
    var s = read();
    if (s.shared >= MAX) {
      toast('공유 혜택은 ' + MAX + '번까지예요 · 고마워요!');
      return 0;
    }
    if (poolLeft() < REWARD) {
      toast('공유 혜택은 여기까지예요 · 고마워요!');
      return 0;
    }
    var got = give('명함 공유');
    if (got <= 0) {
      toast('오늘 모을 수 있는 포인트는 다 모았어요 · 내일 또 모아요');
      return 0;
    }
    s.shared += 1;
    s.at = new Date().toISOString();
    write(s);
    poolAdd(got);
    toast('공유 고마워요 · +' + got + 'P (' + s.shared + '/' + MAX + ')');
    return got;
  }

  /* ---------------- 초대받아 들어옴 ---------------- */
  function claimInvite() {
    if (qs('via') !== 'share') return;
    var s = read();
    var from = qs('s');
    if (!from || from === s.sid) return;   /* 내 링크를 내가 연 경우는 제외 */
    if (s.invited) return;                 /* 이 기기에서는 한 번만 */
    var got = give('초대 링크로 명함 열기');
    if (got <= 0) return;
    s.invited = new Date().toISOString();
    write(s);
    poolAdd(got);
    toast('초대 링크로 오셨어요 · +' + got + 'P');
  }

  window.ParisBadgeShare = {
    key: KEY,
    amount: REWARD,
    reward: reward,
    max: MAX,
    sid: function () { return read().sid; },
    link: link,
    state: function () { return read(); },
    claimInvite: claimInvite
  };

  function boot() {
    setTimeout(claimInvite, 700);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
