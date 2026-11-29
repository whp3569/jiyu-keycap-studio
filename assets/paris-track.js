/* ==========================================================================
   PARIS STUDIO — 자체 측정 (v7.0)
   · 외부 분석 도구·쿠키·IP 저장 없음. 세션 단위 익명 ID만 sessionStorage에 둔다.
   · 기본은 이 기기(localStorage)에만 쌓인다. 원격 수집은 data/metrics.config.json 의
     endpoint 가 비어 있으면 전혀 보내지 않는다.
   · 90일이 지난 일별 카운터는 자동으로 버린다.
   ========================================================================== */
(function () {
  'use strict';
  var KEY = 'paris-metrics-v1';
  var SKEY = 'paris-metrics-sid';
  var KEEP_DAYS = 90;

  function day() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function sid() {
    try {
      var v = sessionStorage.getItem(SKEY);
      if (!v) {
        v = 's' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
        sessionStorage.setItem(SKEY, v);
      }
      return v;
    } catch (e) { return 'anon'; }
  }
  function blank() { return { v: 1, since: day(), days: {}, pages: {}, songs: {}, funnel: {}, sessions: {} }; }
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null') || blank(); } catch (e) { return blank(); }
  }
  function save(m) {
    try {
      var cut = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
      Object.keys(m.days).forEach(function (d) { if (d < cut) delete m.days[d]; });
      localStorage.setItem(KEY, JSON.stringify(m));
    } catch (e) {}
  }
  function bump(obj, k) { obj[k] = (obj[k] || 0) + 1; }

  var M = load();

  function track(name, meta) {
    var d = day();
    M.days[d] = M.days[d] || {};
    bump(M.days[d], name);
    M.funnel[name] = (M.funnel[name] || 0) + 1;
    M.sessions[sid()] = M.sessions[sid()] || {};
    M.sessions[sid()][name] = 1;
    if (meta && meta.page) bump(M.pages, meta.page);
    if (meta && meta.song) bump(M.songs, meta.song);
    save(M);
    /* 이 기기 기록과 함께 서버 집계에도 보낸다(없으면 조용히 넘어간다) */
    try {
      if (window.ParisStats) {
        if (name === 'pageview' && meta && meta.page) window.ParisStats.pageview(meta.page);
        else if (name === 'game_start') window.ParisStats.play('piano');
      }
    } catch (e) {}
    return M;
  }

  /* 페이지뷰 — 경로만 센다(쿼리·개인정보 저장 안 함) */
  function pageview() {
    var path = location.pathname.replace(/\/jiyu-keycap-studio/, '') || '/';
    return track('pageview', { page: path });
  }

  function snapshot() {
    var sess = Object.keys(M.sessions || {}).length;
    var stages = ['pageview', 'game_start', 'song_select', 'game_finish', 'rating', 'feedback'];
    var f = stages.map(function (s, i) {
      var n = (M.funnel || {})[s] || 0;
      var prev = i ? ((M.funnel || {})[stages[i - 1]] || 0) : n;
      return { step: s, count: n, fromPrev: prev ? Math.round((n / prev) * 1000) / 10 : null };
    });
    return { summary: { days: Object.keys(M.days).length, sessions: sess, events: Object.keys(M.funnel || {}).reduce(function (a, k) { return a + M.funnel[k]; }, 0) },
      funnel: f, days: M.days, pages: M.pages, songs: M.songs, since: M.since };
  }

  function reset() {
    M = blank(); save(M);
  }

  window.ParisTrack = { track: track, pageview: pageview, snapshot: snapshot, reset: reset, id: sid };

  /* 자동 페이지뷰 — 관리자 대시보드 자체는 세지 않는다 */
  try {
    if (!/\/insight\//.test(location.pathname)) pageview();
  } catch (e) {}
})();
