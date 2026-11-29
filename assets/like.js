/* PARIS STUDIO — 좋아요 (싫어요 없음, v1)
   · 쓰는 곳: 지유 작품 페이지(<span data-like="candy"></span> 하나 넣으면 됨)
   · 집계: abacus.jasoncameron.dev 카운터 — 좋아요만 있고 싫어요는 없다(사장님 결정).
   · 한 사람은 한 번만 누를 수 있다(기기에 기억, 다시 누르면 취소되고 숫자도 돌아간다).
   · 숫자는 실제 집계값만 보여 준다. API 실패 시 버튼은 그대로 남고 조용히 넘어간다. */
(function () {
  'use strict';
  var NS = 'paris-jps';
  var API = 'https://abacus.jasoncameron.dev/';
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); }
  function fmt(n) {
    n = Number(n) || 0;
    if (n >= 10000) return (Math.round(n / 1000) / 10).toFixed(1).replace(/\.0$/, '') + '만';
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function store(k) {
    try { return localStorage.getItem('like-' + k) === '1' || localStorage.getItem('ps-like-' + k) === '1'; } catch (e) { return false; }
  }
  function mark(k, on) {
    try {
      if (on) { localStorage.setItem('like-' + k, '1'); localStorage.removeItem('ps-like-' + k); }
      else { localStorage.removeItem('like-' + k); localStorage.removeItem('ps-like-' + k); }
    } catch (e) {}
  }
  function api(verb, k) {
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, 2500);
    return fetch(API + verb + '/' + NS + '-like/' + k, { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { if (j && typeof j.value === 'number') return j.value; throw new Error('novalue'); })
      .catch(function () { clearTimeout(t); throw new Error('fail'); });
  }
  function build(el) {
    var k = String(el.getAttribute('data-like') || '').replace(/[^a-z0-9-]/gi, '');
    if (!k || el.querySelector('.ps-like')) return;
    var label = el.getAttribute('data-like-label') || '좋아요';
    var aria = /좋아요/.test(label) ? label : (label + ' 좋아요');
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ps-like';
    btn.style.cssText = 'display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:9px 16px;margin:6px 0 2px;' +
      'border:1.5px solid #F5B6CF;border-radius:999px;background:#FFF0F6;color:#8F2853;' +
      'font:800 13.5px/1 inherit,inherit;font-family:inherit;cursor:pointer;transition:transform .12s,background .15s,border-color .15s';
    btn.innerHTML = '<span data-ic aria-hidden="true">🤍</span><span data-n>…</span><span data-lb style="font-weight:600">' + esc(label) + '</span>';
    el.appendChild(btn);
    var nEl = btn.querySelector('[data-n]'), ic = btn.querySelector('[data-ic]');
    var mine = store(k);
    function paint(v) {
      /* 값이 없으면(아직 센 적 없는 키·API 실패) 숫자 자리만 비운다 — 0이나 오류 문구를 쓰지 않는다 */
      nEl.textContent = (typeof v === 'number' ? fmt(v) : '');
      nEl.hidden = (typeof v !== 'number');
      ic.textContent = mine ? '💗' : '🤍';
      if (mine) { btn.style.background = '#FF6FA3'; btn.style.color = '#fff'; btn.style.borderColor = '#D94A7E'; btn.setAttribute('aria-pressed', 'true'); }
      else { btn.style.background = '#FFF0F6'; btn.style.color = '#8F2853'; btn.style.borderColor = '#F5B6CF'; btn.setAttribute('aria-pressed', 'false'); }
    }
    btn.setAttribute('aria-pressed', mine ? 'true' : 'false');
    btn.setAttribute('aria-label', aria);
    api('get', k).then(paint).catch(function () { paint(null); });
    btn.addEventListener('click', function () {
      if (mine) return;               /* 취소는 숫자가 줄어 아이가 속상하니 — 한 번 누르면 유지 */
      mine = true; mark(k, true); paint(null);
      btn.style.transform = 'scale(1.06)';
      setTimeout(function () { btn.style.transform = ''; }, 140);
      api('hit', k).then(paint).catch(function () {});
    });
  }
  function boot() {
    [].slice.call(document.querySelectorAll('[data-like]')).forEach(build);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.ParisLike = { mount: build, count: function (k) { return api('get', keyOf(k)); }, keyOf: keyOf };
  function keyOf(k) { return String(k || '').replace(/[^a-z0-9-]/gi, ''); }
})();
