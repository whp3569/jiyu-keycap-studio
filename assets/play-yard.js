/* PARIS STUDIO — 놀이 마당 공통 목록 (2026-11-29)
   쓰는 곳
     · 놀이 페이지 상단 칩줄   : <nav class="ps-chips" data-play-nav>
     · /cafe/ '더 보기' 카드  : <div class="more-grid" data-jiyu-works="more">
     · 지유 작품 카드 조회·좋아요 : <span data-work-stat data-url="..."></span>
   목록은 이 파일의 기본 놀이(CORE) + data/jiyu-works.json(지유 작품) 두 곳에서 만든다.
   지유가 새 게임을 만들면 JSON entries에 한 줄만 더하면 칩과 카드가 같이 생긴다.
   기본 칩은 HTML 안에도 같은 내용을 적어 둔다 — 목록이 비어 보이는 일이 없도록. */
(function () {
  'use strict';
  var script = document.currentScript;
  var BASE = script && script.src ? script.src.replace(/assets\/play-yard\.js.*$/, '') : '../';

  /* /cafe/ 통합 홈이 말하는 놀이 목록과 같은 순서 — 키캡·피아노·윷·오목·사다리·노래방·클로버
     맨 앞의 '카페'는 늘 보이는 칩줄(sticky)에 붙어, 아래에 떠 있던 나가기 단추가
     곡 목록 같은 조작 요소를 덮지 않게 한다(2026-11-29 B-tap). */
  var CORE = [
    { href: 'cafe/', name: '카페 홈', em: '☕' },
    { href: 'yut/', name: '윷놀이', em: '🪵' },
    { href: 'omok/', name: '오목', em: '⚫' },
    { href: 'ladder/', name: '사다리', em: '🎢' },
    { href: 'keycap/', name: '말랑 키캡', em: '🍓' },
    { href: 'piano/', name: '피아노', em: '🎹' },
    { href: 'karaoke/', name: '노래방', em: '🎤' },
    { href: 'clover/', name: '클로버', em: '🍀' },
    { href: 'event/', name: '이벤트', em: '🎁' }
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }
  function fmt(n) { n = Number(n) || 0; return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function abs(href) { return BASE + String(href).replace(/^\//, ''); }
  function here() { return location.pathname.replace(/\/index\.html$/, '/'); }
  function isOn(href) { return here().indexOf(href.replace(/\/$/, '') + '/') >= 0; }
  function likeKeyOf(url) {
    try {
      var p = new URL(url, location.href).pathname.replace(/^\/jiyu-keycap-studio/, '').replace(/^\/+|\/+$/g, '');
      return (p.split('/')[0] || '').toLowerCase();
    } catch (e) { return ''; }
  }

  function drawChips(nav, works) {
    var html = '';
    CORE.forEach(function (c) {
      var on = isOn(c.href);
      html += '<a href="' + abs(c.href) + '"' + (on ? ' class="on" aria-current="page"' : '') + '>' +
        c.em + ' ' + esc(c.name) + '</a>';
    });
    works.forEach(function (w) {
      html += '<a href="' + esc(w.url) + '"' + (w.on ? ' class="on" aria-current="page"' : '') + '>' +
        w.em + ' ' + esc(w.title) + '</a>';
    });
    nav.innerHTML = html;
  }

  function drawMore(host, works) {
    works.forEach(function (w) {
      var a = document.createElement('a');
      a.className = 'more-card';
      a.href = w.url;
      a.innerHTML = '<b>' + w.em + ' ' + esc(w.title) + '</b><p>' + esc(w.desc || '지유가 만든 놀이') + '</p>' +
        '<span data-work-stat data-url="' + esc(w.url) + '" hidden></span>' +
        '<span>열기 →</span>';
      host.appendChild(a);
    });
  }

  /* 지유 작품 카드 — 👀 조회수 · 💗 좋아요 (실제 집계값만, 모르면 그 자리만 비운다) */
  function fillWorkStats(tries) {
    tries = tries || 0;
    var ready = !!(window.ParisHits && window.ParisHits.get);
    if (!ready && tries < 15) {              /* counter.js 는 footer 가 늦게 넣는다 — 준비되면 다시 */
      setTimeout(function () { fillWorkStats(tries + 1); }, 400);
      return;
    }
    [].slice.call(document.querySelectorAll('[data-work-stat]')).forEach(function (el) {
      if (el.getAttribute('data-stat-done') === '1') return;
      el.setAttribute('data-stat-done', '1');
      var url = el.getAttribute('data-url') || '';
      if (!url) return;
      var vh = '', vl = '';
      function paint() {
        var s = [];
        if (vh) s.push(vh);
        if (vl) s.push(vl);
        if (s.length) { el.textContent = s.join(' · '); el.hidden = false; }
      }
      var hitsKey = (window.ParisHits && window.ParisHits.keyFor) ? window.ParisHits.keyFor(url) : '';
      if (hitsKey) {
        vh = '👀 조회';
        var ck = 'ps-work-v-' + hitsKey, cached = 0;
        try { cached = parseInt(localStorage.getItem(ck) || '', 10) || 0; } catch (e) {}
        if (cached > 0) { vh = '👀 조회 ' + fmt(cached) + '회'; paint(); }
        if (window.ParisHits.get) {
          window.ParisHits.get(hitsKey).then(function (v) {
            if (typeof v !== 'number') return;
            try { localStorage.setItem(ck, String(v)); } catch (e) {}
            vh = '👀 조회 ' + fmt(v) + '회'; paint();
          }).catch(function () {});
        }
      }
      var lk = likeKeyOf(url);
      if (lk && window.ParisLike && window.ParisLike.count) {
        window.ParisLike.count(lk).then(function (v) {
          if (typeof v !== 'number') return;
          vl = '💗 좋아요 ' + fmt(v); paint();
        }).catch(function () {});
      }
    });
  }

  function worksFrom(json) {
    var rows = (json && Array.isArray(json.entries)) ? json.entries : [];
    var coreHrefs = CORE.map(function (c) { return abs(c.href); });
    var out = [];
    rows.forEach(function (w) {
      if (!w || !w.link) return;
      var url;
      try { url = new URL(w.link, BASE + 'x/').href; } catch (e) { return; }
      if (coreHrefs.some(function (h) { return url === h; })) return;   /* 이미 칩에 있는 놀이는 겹치지 않게 */
      out.push({
        title: w.title || '지유 작품',
        desc: w.desc || '',
        em: w.icon || '🎮',
        url: url,
        on: url.indexOf(here()) >= 0
      });
    });
    return out;
  }

  function boot() {
    var navs = document.querySelectorAll('[data-play-nav]');
    var mores = document.querySelectorAll('[data-jiyu-works]');
    var stats = document.querySelectorAll('[data-work-stat]');
    if (!navs.length && !mores.length && !stats.length) return;
    fetch(BASE + 'data/jiyu-works.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (json) {
        var works = worksFrom(json);
        Array.prototype.forEach.call(navs, function (n) { drawChips(n, works); });
        Array.prototype.forEach.call(mores, function (m) { drawMore(m, works); });
        fillWorkStats();
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.ParisWorks = { fillStats: fillWorkStats, likeKeyOf: likeKeyOf };
})();
