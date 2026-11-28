/* 메인(/) 히어로 영상 — 화면에 보일 때만 소리 없이 재생 (v7.7)
   · iOS 저전력 모드·자동재생 차단이면 포스터가 그대로 남고, 첫 손짓에서 한 번만 다시 시도한다.
   · 움직임 줄이기·데이터 절약 모드에서는 재생하지 않는다. */
(function () {
  'use strict';
  var wrap = document.querySelector('[data-hero-video]');
  if (!wrap) return;
  var v = wrap.querySelector('video');
  if (!v) return;

  var reduce = false, saveData = false;
  try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
  try { saveData = !!(navigator.connection && navigator.connection.saveData); } catch (e) {}

  function tryPlay() {
    if (reduce || saveData) return;
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }
  function stop() { try { v.pause(); } catch (e) {} }

  if (reduce || saveData) { stop(); return; }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (rows) {
      rows.forEach(function (r) {
        if (r.isIntersecting && r.intersectionRatio >= 0.25) tryPlay();
        else stop();
      });
    }, { threshold: [0, 0.25, 0.5, 0.9] }).observe(wrap);
  } else { tryPlay(); }

  /* 자동재생이 막혔을 때: 사용자의 첫 손짓에서 한 번만 다시 시도 */
  ['touchstart', 'pointerdown', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function () { if (v.paused) tryPlay(); }, { once: true, passive: true });
  });
  v.addEventListener('canplay', function () { if (!document.hidden) tryPlay(); }, { once: true });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else tryPlay(); });
})();
