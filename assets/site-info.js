/* PARIS STUDIO — 버전 표기 단일 출처 (v7.0)
   data/site.config.json 의 version_label / version / updated_at 을 화면에 채운다.
   파일을 못 읽으면 페이지에 적힌 값을 그대로 둔다(깜빡임·거짓값 없음). */
(function () {
  'use strict';
  function fmt(d) { return d ? String(d).replace(/-/g, '.') : ''; }
  function apply(c) {
    if (!c) return;
    var lbl = c.versionLabel || c.version_label || ('v' + (c.version || ''));   /* versionLabel 이 먼저 — 두 값이 어긋나도 최신 표기를 쓴다 */
    document.querySelectorAll('[data-ver-label]').forEach(function (el) { el.textContent = lbl; });
    document.querySelectorAll('[data-ver-num]').forEach(function (el) { el.textContent = c.version || ''; });
    document.querySelectorAll('[data-ver-date]').forEach(function (el) { el.textContent = fmt(c.updated_at); });
    document.documentElement.setAttribute('data-site-version', c.version || '');
  }
  function run() {
    var s = document.querySelector('script[src$="site-info.js"]');
    var base = s ? s.src.replace(/assets\/site-info\.js.*$/, '') : '../';
    fetch(base + 'data/site.config.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(apply).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
