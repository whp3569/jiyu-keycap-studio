/* PARIS STUDIO — 최근 업데이트 (v7.10)
   data/changelog.json 의 releases 최신 N건을 [data-recent-updates] 목록에 그린다.
   파일을 못 읽거나 형식이 다르면 그 구역을 통째로 숨긴다(빈 칸·깨진 목록·콘솔 에러 없음).
   쓰는 법: 구역에 data-recent-section, 목록에 data-recent-updates data-base="../" data-limit="5" */
(function () {
  'use strict';
  var host = document.querySelector('[data-recent-updates]');
  if (!host) return;
  var limit = parseInt(host.getAttribute('data-limit') || '5', 10) || 5;
  var base = host.getAttribute('data-base') || '../';
  var sec = host.closest('[data-recent-section]');
  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c];
    });
  }
  function fmt(d) { return String(d || '').replace(/-/g, '.'); }

  fetch(base + 'data/changelog.json', { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(function (j) {
      var list = (j && Array.isArray(j.releases)) ? j.releases.filter(function (r) {
        return r && r.version && r.summary;
      }) : [];
      if (!list.length) return;
      host.innerHTML = list.slice(0, limit).map(function (r) {
        return '<li><span class="cf-upd-v">' + esc(r.version) + '</span>' +
          '<span class="cf-upd-tx"><b>' + esc(r.summary) + '</b>' +
          '<time datetime="' + esc(r.date) + '">' + esc(fmt(r.date)) + '</time></span></li>';
      }).join('');
      if (sec) sec.hidden = false;
    })
    .catch(function () {});
})();
