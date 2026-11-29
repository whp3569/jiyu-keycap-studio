/* PARIS STUDIO — 직접 센 조회수 (v7.4 · v7.10 정리)
   · 집계: abacus.jasoncameron.dev (무키 카운터). 표시에는 /get 만 쓴다.
   · 증가: 방문 1회(세션당 1회) · 페이지 1회 · 파트너 카드는 '카드를 열었을 때'만.
   · 카드 조회수는 미리 /get 하지 않는다(아직 세어진 적 없는 카드는 404 → 콘솔 에러·요청 낭비).
     지난번에 확인된 값은 이 기기에 기억해 두었다가 그대로 보여 주고, 처음 여는 카드는 누른 그 자리에서 값을 받아 보여 준다.
   · API가 2초 안에 답하지 않으면 아무것도 그리지 않는다(0·오류 문구 금지, 자리 차지 금지).
   · 값은 실제 집계값만. 카운트업은 연출이고 최종값은 항상 /get·/hit 응답값. */
(function () {
  'use strict';
  var script = document.currentScript;
  var BASE = script && script.src ? script.src.replace(/assets\/counter\.js.*$/, '') : '../';
  var CFG = { ns: '', on: true, timeout: 2000 };
  var val = { site: null, today: null, page: null };
  var didHit = { site: false, page: false };
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var started = false;

  function api(verb, key) {
    var u = 'https://abacus.jasoncameron.dev/' + verb + '/' + encodeURIComponent(CFG.ns) + '/' + encodeURIComponent(key);
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, CFG.timeout || 2000);
    return fetch(u, { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        clearTimeout(t);
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      })
      .then(function (j) {
        if (j && typeof j.value === 'number') return j.value;
        throw new Error('no value');
      })
      .catch(function () { clearTimeout(t); throw new Error('fail'); });
  }

  function fmt(n) {
    n = Number(n) || 0;
    if (n >= 10000) return (Math.round(n / 1000) / 10).toFixed(1).replace(/\.0$/, '') + '만';
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function todayKey() {
    var d = new Date();
    return 'd-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  }
  function pathKeyOf(pathname) {
    var p = String(pathname || '').replace(/^\/jiyu-keycap-studio/, '') || '/';
    p = p.replace(/\/index\.html$/, '/');
    return 'p' + (p === '/' ? '-home' : p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, ''));
  }
  function pathKey() { return pathKeyOf(location.pathname); }
  function hashKey(s) {
    var h = 0, i;
    s = String(s || '');
    for (i = 0; i < s.length; i++) { h = ((h << 5) - h + s.charCodeAt(i)) | 0; }
    return 'k' + (h >>> 0).toString(36);
  }
  function sget(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sset(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function lget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* ---------- 숫자 올라가는 연출 (값 자체는 실제 값) ---------- */
  function countUp(el, to) {
    if (reduce) { el.textContent = fmt(to); return; }
    var t0 = 0, dur = 800;
    function frame(t) {
      if (!t0) t0 = t;
      var p = Math.min(1, (t - t0) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(Math.round(to * e));
      if (p < 1) requestAnimationFrame(frame);
      else el.textContent = fmt(to);
    }
    el.textContent = '0';
    requestAnimationFrame(frame);
  }

  /* ---------- 페이지 조회수 — 머리말에 눈에 띄게 ----------
     값은 이 페이지 키로 직접 센 값. 아직 한 번도 없으면 아무것도 그리지 않는다. */
  function showPageHits(v) {
    if (typeof v !== 'number') return;
    /* 집계 화면이 켜져 있으면 이 자리는 ParisStats(서버 집계)가 그린다 — 두 숫자가 겹치지 않게 */
    if (window.ParisStats && window.ParisStats.on && window.ParisStats.on()) return;
    var slots = [].slice.call(document.querySelectorAll('[data-hits]'));
    slots.forEach(function (el) {
      el.hidden = false;
      el.innerHTML = '<span aria-hidden="true">👀</span> 조회 <b>' + fmt(v) + '</b>회';
      el.setAttribute('aria-label', '이 페이지 조회 ' + v + '회 — 이 사이트에서 직접 센 숫자');
      el.title = '이 사이트에서 직접 센 조회수';
    });
  }

  /* ---------- 푸터 칩 ---------- */
  function chip() {
    var host = document.querySelector('footer, .foot, .bd-foot, [data-site-footer]');
    if (!host || host.querySelector('.ps-hit-chip')) return;
    var box = document.createElement('span');
    box.className = 'ps-hit-chip';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    box.setAttribute('aria-label', '이 사이트에서 직접 센 조회수입니다. 방문할 때마다 1씩 늘어납니다.');
    box.title = '이 사이트에서 직접 센 조회수';
    box.style.cssText = 'display:none;position:relative;font-size:9px;letter-spacing:.06em;color:#7A6470;' +
      'font-weight:700;white-space:nowrap;text-transform:uppercase;font-variant-numeric:tabular-nums';
    box.innerHTML = '<span style="font-size:8.5px;letter-spacing:.1em;opacity:.85">오늘</span> ' +
      '<b style="color:#33242C;font-weight:800" data-today>–</b> ' +
      '<span style="opacity:.45">·</span> ' +
      '<span style="font-size:8.5px;letter-spacing:.1em;opacity:.85">누적</span> ' +
      '<b style="color:#33242C;font-weight:800" data-total>–</b>' +
      '<span class="ps-hit-plus" aria-hidden="true" style="position:absolute;left:100%;top:-9px;margin-left:4px;' +
      'font-size:9px;font-weight:800;color:#B4577A;opacity:0;transition:opacity .25s,transform .25s;transform:translateY(3px)">+1</span>';
    host.appendChild(box);
    return box;
  }

  function showChip(box) {
    if (!box || val.site == null) return;
    box.style.display = 'inline-block';
    var tEl = box.querySelector('[data-today]');
    var sEl = box.querySelector('[data-total]');
    if (reduce) {
      tEl.textContent = fmt(val.today);
      sEl.textContent = fmt(val.site);
    } else {
      countUp(tEl, val.today || 0);
      countUp(sEl, val.site);
    }
    if (didHit.site && !reduce) {
      var plus = box.querySelector('.ps-hit-plus');
      setTimeout(function () {
        plus.style.opacity = '1'; plus.style.transform = 'translateY(0)';
        setTimeout(function () { plus.style.opacity = '0'; plus.style.transform = 'translateY(-3px)'; }, 1000);
      }, 820);
    }
  }

  /* ---------- 파트너 카드 조회수 ----------
     미리 /get 하지 않는다. 지난번에 확인해 둔 값(이 기기)만 그대로 보여 주고,
     아직 값이 없는 카드는 조용히 숨긴 채 둔다. 처음 열면 countCardOpen 이 받아서 보여 준다. */
  function showCardCount(slot, v) {
    if (!slot || typeof v !== 'number') return;
    slot.hidden = false;
    slot.innerHTML = '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">' +
      '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="2.6"/></svg>' +
      '<span data-n>' + fmt(v) + '</span>';
    slot.setAttribute('aria-label', '이 사이트에서 직접 센 카드 조회수 ' + v + '회');
    slot.title = '이 사이트에서 직접 센 조회수';
  }

  function fillCardCounts() {
    var slots = [].slice.call(document.querySelectorAll('[data-see]'));
    if (!slots.length) return;
    slots.forEach(function (el) {
      var key = hashKey(el.getAttribute('data-see'));
      var cached = parseInt(lget('ps-hit-card-v-' + key) || '', 10);
      if (cached > 0) showCardCount(el, cached);
    });
  }

  function countCardOpen(el) {
    var card = el && el.closest ? el.closest('.pk-card') : null;
    if (!card) return;
    var slot = card.querySelector('[data-see]');
    if (!slot) return;
    var name = slot.getAttribute('data-see');
    var key = hashKey(name);
    var sk = 'ps-hit-card-' + key;
    if (sget(sk)) return;
    sset(sk, '1');
    api('hit', key).then(function (v) {
      showCardCount(slot, v);
      if (typeof v === 'number' && v > 0) lset('ps-hit-card-v-' + key, String(v));
    }).catch(function () {});
  }

  function bindCards() {
    document.addEventListener('click', function (e) {
      var c = e.target.closest ? e.target.closest('.pk-card') : null;
      if (c) countCardOpen(c);
    }, true);
  }

  /* ---------- 시작 ---------- */
  function boot() {
    if (started) return; started = true;
    fetch(BASE + 'data/counter.config.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j) CFG = Object.assign(CFG, j);
        if (!CFG.on || !CFG.ns) return;
        var box = chip();
        var first = !sget('ps-hit-site');
        var pKey = pathKey();
        var pageFirst = !sget('ps-hit-page-' + pKey);

        var jobs = [];
        if (first) { sset('ps-hit-site', '1'); didHit.site = true; jobs.push(api('hit', 'site').then(function (v) { val.site = v; })); }
        else jobs.push(api('get', 'site').then(function (v) { val.site = v; }));
        var pageJob;
        if (pageFirst) { sset('ps-hit-page-' + pKey, '1'); pageJob = api('hit', pKey); }
        else pageJob = api('get', pKey);
        pageJob.then(function (v) {
          val.page = v;
          lset('ps-hit-page-v-' + pKey, String(v));
          showPageHits(v);
        }).catch(function () {
          var cached = parseInt(lget('ps-hit-page-v-' + pKey) || '', 10);
          if (cached > 0) showPageHits(cached);        /* 지난번 값은 그대로 보여 준다 */
        });

        Promise.all(jobs).then(function () {
          return Promise.all([
            (function () {
              var tk = todayKey(), sk = 'ps-hit-' + tk;
              if (sget(sk)) return api('get', tk).then(function (v) { val.today = v; });
              sset(sk, '1');
              return api('hit', tk).then(function (v) { val.today = typeof v === 'number' ? v : null; });
            })().catch(function () { val.today = null; })
          ]);
        }).then(function () { showChip(box); })
          .catch(function () { if (box) box.style.display = 'none'; });

        fillCardCounts();
        bindCards();
      })
      .catch(function () {});
  }

  window.ParisHits = {
    value: function () { return val; },
    format: fmt,
    keyFor: function (url) {
      try { return pathKeyOf(new URL(url, location.href).pathname); } catch (e) { return ''; }
    },
    get: function (key) { return api('get', key); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
