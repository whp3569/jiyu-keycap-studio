/* 파리 시네마 — 미리보기 + 플레이어 (v7.7)
   · 카드: 소리 없이 저절로 움직이는 미리보기. 화면에 가장 많이 보이는 카드만 재생(폰 1개·PC 2개).
   · 가운데 큰 ▶ 없음. 카드를 누르면 아래 컨트롤 바가 있는 플레이어가 열린다.
   · 움직임 줄이기·데이터 절약 모드에서는 자동재생 없이 포스터만. */
(function () {
  'use strict';
  var reduce = false, saveData = false;
  try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
  try { saveData = !!(navigator.connection && navigator.connection.saveData); } catch (e) {}

  var cards = Array.prototype.slice.call(document.querySelectorAll('#sec-video .cf-media[data-src]'));
  var paires = cards.map(function (c) { return { card: c, video: c.querySelector('video'), thumb: c.querySelector('.thumb') }; });
  var vids = paires.map(function (x) { return x.video; });
  var maxOn = 2; /* 카드가 두 장이라 둘 다 보이면 둘 다 움직인다 */

  function visibleRatio(el) {
    var r = el.getBoundingClientRect();
    var top = Math.max(r.top, 0), bottom = Math.min(r.bottom, window.innerHeight);
    if (bottom <= top || !r.height) return 0;
    return (bottom - top) / r.height;
  }

  function tick() {
    if (!paires.length) return;
    var ranked = paires.map(function (x, i) { return { i: i, r: visibleRatio(x.card) }; })
      .filter(function (x) { return x.r > 0.2; })
      .sort(function (a, b) { return b.r - a.r; })
      .slice(0, maxOn);
    paires.forEach(function (x, i) {
      if (!x.video) return;
      var on = !reduce && !saveData && ranked.some(function (y) { return y.i === i; });
      if (on) {
        if (x.video.paused) { var p = x.video.play(); if (p && p.catch) p.catch(function () {}); }
      } else if (!x.video.paused) {
        try { x.video.pause(); } catch (e) {}
      }
    });
  }

  var raf = 0;
  function soon() {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = 0; tick(); });
  }

  paires.forEach(function (x, i) {
    var v = x.video;
    if (!v) return;
    v.muted = true;
    v.addEventListener('playing', function () {
      if (x.thumb) x.thumb.classList.add('video-on');
      x.card.classList.add('is-playing');
    });
    v.addEventListener('pause', function () {
      if (x.thumb) x.thumb.classList.remove('video-on');
      x.card.classList.remove('is-playing');
    });
    v.addEventListener('error', function () {
      if (x.thumb) x.thumb.classList.remove('video-on');
      x.card.classList.remove('is-playing');
      v.style.display = 'none'; /* 실패하면 포스터 이미지가 그대로 남는다 */
    });
    x.card.addEventListener('mouseenter', soon);
    x.card.addEventListener('focusin', soon);
  });

  window.addEventListener('scroll', soon, { passive: true });
  window.addEventListener('resize', soon);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      vids.forEach(function (v) { if (v) { try { v.pause(); } catch (e) {} } });
    } else { tick(); }
  });
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function () { tick(); }, { threshold: [0, 0.2, 0.35, 0.5, 0.7, 1] });
    cards.forEach(function (c) { io.observe(c); });
  }
  tick();

  /* ---------- 플레이어 (모달) ---------- */
  var cine = document.getElementById('cfCine');
  var cpEl = document.getElementById('cineCp');
  var api = (cpEl && window.CinemaPlayer) ? window.CinemaPlayer.init(cpEl) : null;
  var titleEl = document.getElementById('cfCineTitle');
  var kindEl = document.getElementById('cfCineKind');
  var lastFocus = null;

  function pausePreviews() {
    vids.forEach(function (v) { if (v) { try { v.pause(); } catch (e) {} } });
  }

  function openCine(card) {
    if (!cine || !api) return;
    lastFocus = document.activeElement;
    var src = card.getAttribute('data-src');
    var poster = card.getAttribute('data-poster');
    var title = card.getAttribute('data-title') || '영상';
    var dur = card.getAttribute('data-dur') || '';
    api.setSource(src, poster, title);
    if (titleEl) titleEl.textContent = title;
    if (kindEl) kindEl.textContent = '제작 영상' + (dur ? ' · ' + dur : '') + ' · 소리 없음';
    cine.hidden = false;
    document.body.classList.add('cf-locked');
    pausePreviews();
    try { cpEl.focus({ preventScroll: true }); } catch (e) {}
    api.play();
  }

  function closeCine() {
    if (!cine || cine.hidden) return;
    if (api) api.pause();
    cine.hidden = true;
    document.body.classList.remove('cf-locked');
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
    tick();
  }

  paires.forEach(function (x) {
    var b = x.card.querySelector('.cf-thumb');
    if (b) b.addEventListener('click', function () { openCine(x.card); });
  });
  if (cine) {
    cine.addEventListener('click', function (e) {
      if (e.target.closest('[data-cine-close]')) closeCine();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !cine.hidden) closeCine();
    });
  }
})();
