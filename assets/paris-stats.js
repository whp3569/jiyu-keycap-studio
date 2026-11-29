/* ==========================================================================
   PARIS STUDIO — 집계 (조회·공유·플레이·좋아요) v1 · 2026-11-29
   ──────────────────────────────────────────────────────────────────────────
   · 저장: Firebase Firestore(Spark 무료 한도 안에서만) — 숫자만 쌓는다.
       statsPages/{p-...}   { v:1, views, shares, days:{ d20261129:{ v, s } } }
       statsGames/{게임키}  { v:1, plays, likes, shares, days:{ d20261129:{ p, l, s } } }
       (제목·이름 같은 값은 저장하지 않는다. 게임 이름은 data/stats.config.json 에서 읽는다.)
   · 쓰기: REST commit + increment 변환. 로그인 없이도 쌓인다(규칙: 누구나 읽기, 숫자만 1씩, 삭제 불가).
   · 읽기: 이 기기에 10분 캐시. 캐시로 먼저 그리고, 뒤에서 조용히 갱신한다.
   · 개인정보 없음: IP·이메일·정확한 위치·기기 지문을 보내지 않는다. 세션 구분은
     sessionStorage 의 임의 값이고 서버로 보내지 않는다(중복만 이 기기에서 막는다).
   · 실패·오프라인·광고 차단: 조용히 넘어간다. 화면은 이 파일을 기다리지 않는다(모두 비동기·try/catch).
   · 부른 곳:  assets/paris-track.js(페이지뷰·게임 시작), assets/game-share.js(공유), assets/like.js 옆 클릭 감지,
              assets/counter.js([data-hits] 는 이 파일이 그린다), 각 놀이 페이지의 [data-hits],
              /cafe/ 의 [data-stats-rank], /insight/ 의 서버 집계 칸
   ========================================================================== */
(function () {
  'use strict';
  if (window.ParisStats) return;

  var S = document.currentScript;
  var BASE = S && S.src ? S.src.replace(/assets\/paris-stats\.js.*$/, '') : '../';

  var K_CACHE = 'paris-stats-cache-v1';
  var TTL = 10 * 60000;
  var MAX_EVENTS = 30, MAX_SHARES = 12;
  var DF = { views: 'v', shares: 's', plays: 'p', likes: 'l' };

  var CFG = null;
  var STATE = 'idle';                 /* idle → on / off */
  var cache = { at: 0, pages: {}, games: {} };
  var q = {}, timer = null, events = 0, shares = 0;
  var subs = [], booted = false, painting = false;

  /* ───────── 작은 도구 ───────── */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dkey(d) { return 'd' + today(d).replace(/-/g, ''); }
  function monthKey(d) { return today(d).slice(0, 7).replace(/-/g, ''); }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? Math.round(n) : 0; }
  function fmt(n) {
    n = num(n);
    if (n >= 10000) return (Math.round(n / 1000) / 10).toFixed(1).replace(/\.0$/, '') + '만';
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }
  function keyOf(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }
  function pageKeyOf(pathname) {
    var p = String(pathname || '').replace(/^\/jiyu-keycap-studio/, '') || '/';
    p = p.replace(/\/index\.html$/, '/');
    if (p === '/' || p === '') return 'p-home';
    return 'p-' + p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
  }
  function pageKey() { return pageKeyOf(location.pathname); }
  function copy(k) { var c = (CFG && CFG.copy) || {}; return c[k] || ''; }

  function sget(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sset(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function lget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* ───────── 이 기기 캐시 ───────── */
  function blankDoc() { return { views: 0, shares: 0, plays: 0, likes: 0, days: {} }; }
  function readCache() {
    try {
      var c = JSON.parse(lget(K_CACHE) || 'null');
      if (c && typeof c === 'object' && c.pages && c.games) return { at: num(c.at), pages: c.pages, games: c.games };
    } catch (e) {}
    return { at: 0, pages: {}, games: {} };
  }
  function saveCache() {
    try { lset(K_CACHE, JSON.stringify({ at: cache.at, pages: cache.pages, games: cache.games })); } catch (e) {}
  }
  function docOf(kind, id) {
    var store = kind === 'game' ? cache.games : cache.pages;
    if (!store[id]) store[id] = blankDoc();
    return store[id];
  }

  /* ───────── 설정 ───────── */
  function on() { return !!(CFG && CFG.on !== false && CFG.firebase && CFG.firebase.projectId && CFG.firebase.apiKey); }
  function stateIsOn() { return STATE === 'on' && on(); }
  function apiBase() {
    return 'https://firestore.googleapis.com/v1/projects/' + CFG.firebase.projectId +
      '/databases/(default)/documents/';
  }
  function qkey() { return '?key=' + encodeURIComponent(CFG.firebase.apiKey); }
  function gameList() { return (CFG && CFG.games) || []; }
  function gameByKey(k) {
    var list = gameList(), i;
    k = keyOf(k);
    for (i = 0; i < list.length; i++) if (keyOf(list[i].key) === k) return list[i];
    return null;
  }
  function gameKeyFromPath() {
    var p = String(location.pathname).replace(/^\/jiyu-keycap-studio/, '').replace(/^\/+/, '');
    var seg = keyOf(p.split('/')[0]);
    return gameByKey(seg) ? seg : '';
  }

  /* ───────── 쓰기 (increment) ───────── */
  function add(kind, id, field, n) {
    if (STATE !== 'on') return;
    if (events >= MAX_EVENTS) return;
    id = keyOf(id);
    if (!id || !DF[field]) return;
    var qk = kind + ':' + id;
    var item = q[qk] || (q[qk] = { kind: kind, id: id, f: {} });
    var v = n || 1;
    item.f[field] = (item.f[field] || 0) + v;
    var dk = 'days.' + dkey() + '.' + DF[field];
    item.f[dk] = (item.f[dk] || 0) + v;
    events++;
    flushSoon();
  }
  function flushSoon(ms) {
    if (timer) return;
    timer = setTimeout(function () { timer = null; flush(); }, ms || 700);
  }
  function writeOf(it) {
    var coll = it.kind === 'game' ? 'statsGames' : 'statsPages';
    var tr = [];
    Object.keys(it.f).forEach(function (f) {
      tr.push({ fieldPath: f, increment: { integerValue: String(it.f[f]) } });
    });
    tr.push({ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' });
    return {
      update: {
        name: 'projects/' + CFG.firebase.projectId + '/databases/(default)/documents/' + coll + '/' + it.id,
        fields: { v: { integerValue: '1' } }
      },
      updateMask: { fieldPaths: ['v'] },
      updateTransforms: tr
    };
  }
  function flush() {
    if (STATE !== 'on' || !on()) return;
    var items = q; q = {};
    var keys = Object.keys(items);
    if (!keys.length) return;
    var writes = keys.map(function (k) { return writeOf(items[k]); });
    try {
      fetch(apiBase() + ':commit' + qkey(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ writes: writes }),
        keepalive: true,
        cache: 'no-store'
      }).then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        /* 성공하면 이 기기 캐시에도 바로 반영 — 새로고침 전에도 숫자가 보이게 */
        keys.forEach(function (k) {
          var it = items[k], d = docOf(it.kind, it.id);
          Object.keys(it.f).forEach(function (f) {
            var parts = f.split('.');
            if (parts.length === 1) d[f] = num(d[f]) + it.f[f];
            else if (parts.length === 3 && parts[0] === 'days') {
              d.days[parts[1]] = d.days[parts[1]] || {};
              d.days[parts[1]][parts[2]] = num(d.days[parts[1]][parts[2]]) + it.f[f];
            }
          });
        });
        saveCache();
        notify();
      }).catch(function () { /* 실패: 조용히 버린다 — 화면과 무관 */ });
    } catch (e) {}
  }

  /* ───────── 읽기 ───────── */
  function parseDoc(j) {
    var out = blankDoc();
    var f = (j && j.fields) || {};
    out.views = num(f.views && (f.views.integerValue || f.views.doubleValue));
    out.shares = num(f.shares && (f.shares.integerValue || f.shares.doubleValue));
    out.plays = num(f.plays && (f.plays.integerValue || f.plays.doubleValue));
    out.likes = num(f.likes && (f.likes.integerValue || f.likes.doubleValue));
    var days = (f.days && f.days.mapValue && f.days.mapValue.fields) || {};
    Object.keys(days).forEach(function (k) {
      var m = (days[k].mapValue && days[k].mapValue.fields) || {};
      out.days[k] = {
        v: num(m.v && m.v.integerValue), s: num(m.s && m.s.integerValue),
        p: num(m.p && m.p.integerValue), l: num(m.l && m.l.integerValue)
      };
    });
    return out;
  }
  function get(kind, id) {
    if (!on()) return Promise.resolve(null);
    var coll = kind === 'game' ? 'statsGames' : 'statsPages';
    return fetch(apiBase() + coll + '/' + encodeURIComponent(id) + qkey(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j) return null;
        var d = parseDoc(j);
        if (kind === 'game') cache.games[id] = d; else cache.pages[id] = d;
        return d;
      })
      .catch(function () { return null; });
  }
  function list(kind) {
    if (!on()) return Promise.resolve({});
    var coll = kind === 'game' ? 'statsGames' : 'statsPages';
    return fetch(apiBase() + coll + qkey() + '&pageSize=100', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var docs = (j && j.documents) || [];
        if (!docs.length && !(j && j.documents)) return {};
        docs.forEach(function (it) {
          var id = String(it.name || '').split('/').pop();
          if (!id || id.indexOf('__') === 0) return;      /* 점검용 문서는 무시 */
          var d = parseDoc(it);
          if (kind === 'game') cache.games[id] = d; else cache.pages[id] = d;
        });
        return docs;
      })
      .catch(function () { return {}; });
  }
  function fresh() { return cache.at && (Date.now() - cache.at) < TTL; }
  function refresh(force) {
    if (!on()) return Promise.resolve(cache);
    if (!force && fresh()) return Promise.resolve(cache);
    return Promise.all([list('page'), list('game')]).then(function () {
      cache.at = Date.now(); saveCache(); notify(); return cache;
    }).catch(function () { return cache; });
  }

  /* ───────── 집계 계산 ───────── */
  function sumDays(doc, mode) {
    var out = { v: 0, s: 0, p: 0, l: 0 };
    var t = dkey(), m = monthKey();
    var days = doc && doc.days ? doc.days : {};
    Object.keys(days).forEach(function (k) {
      var day = days[k] || {};
      if (mode === 'today' && k !== t) return;
      if (mode === 'month' && k.slice(1, 7) !== m) return;   /* 키는 d20261129 — 앞 d 를 뺀 연월과 비교 */
      out.v += num(day.v); out.s += num(day.s); out.p += num(day.p); out.l += num(day.l);
    });
    return out;
  }
  function weights() {
    var w = (CFG && CFG.rank) || {};
    return { views: num(w.views) || 1, plays: num(w.plays) || 3, shares: num(w.shares) || 5, likes: num(w.likes) || 4 };
  }
  function scoreOf(a) {
    var w = weights();
    return a.v * w.views + a.p * w.plays + a.s * w.shares + a.l * w.likes;
  }
  /* 게임마다: 페이지 문서(조회·공유) + 게임 문서(플레이·좋아요·공유) */
  function rows() {
    return gameList().map(function (g) {
      var pk = 'p-' + keyOf(g.key);
      var pg = cache.pages[pk] || blankDoc();
      var gd = cache.games[keyOf(g.key)] || blankDoc();
      function pack(mode) {
        var pgs = sumDays(pg, mode), gds = sumDays(gd, mode);
        /* 공유는 게임 문서의 값만 센다 — 같은 공유가 페이지 문서에도 한 번 더 들어가므로
           둘을 더하면 한 번 공유가 2로 보인다. */
        return { v: pgs.v, s: gds.s, p: gds.p, l: gds.l };
      }
      var td = pack('today'), mo = pack('month');
      return {
        key: keyOf(g.key), name: g.name || g.key, short: g.short || g.name || g.key,
        em: g.em || '🎮', href: BASE + String(g.href || (g.key + '/')).replace(/^\//, ''),
        views: num(pg.views), shares: num(gd.shares),
        plays: num(gd.plays), likes: num(gd.likes),
        today: td, month: mo,
        ts: scoreOf(td), ms: scoreOf(mo),
        all: scoreOf({ v: num(pg.views), s: num(gd.shares), p: num(gd.plays), l: num(gd.likes) })
      };
    });
  }
  function pick(mode) {
    var list = rows().slice().sort(function (a, b) {
      var x = mode === 'today' ? (b.ts - a.ts) : (b.ms - a.ms);
      return x || (b.all - a.all) || (a.key < b.key ? -1 : 1);
    });
    var top = list[0];
    var s = top ? (mode === 'today' ? top.ts : top.ms) : 0;
    return s > 0 ? top : null;
  }

  /* ───────── 화면 ───────── */
  function css() {
    if (document.getElementById('psrCss')) return;
    var st = document.createElement('style');
    st.id = 'psrCss';
    st.textContent = [
      '.psr-wrap{margin:0}',
      '.psr-band{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
      '@media(max-width:560px){.psr-band{grid-template-columns:1fr}}',
      '.psr-card{position:relative;display:block;padding:13px 15px 12px;border-radius:16px;overflow:hidden;',
      '  background:linear-gradient(150deg,#FFF7EE 0%,#FFF0F5 62%,#FDEAF1 100%);border:1px solid rgba(180,87,122,.18);',
      '  color:#33242C;text-decoration:none;transition:transform .12s,box-shadow .15s}',
      '.psr-card:hover{transform:translateY(-1px);box-shadow:0 10px 22px -16px rgba(143,65,98,.8)}',
      '.psr-card.m{background:linear-gradient(150deg,#F6F1FF 0%,#FFF0F5 60%,#FFF7EE 100%)}',
      '.psr-card .psr-k{display:block;font:800 10.5px/1 inherit;letter-spacing:.14em;color:#8F4162;text-transform:uppercase}',
      '.psr-card .psr-n{display:block;margin:7px 0 3px;font-size:16.5px;font-weight:800;letter-spacing:-.5px}',
      '.psr-card .psr-n em{font-style:normal;margin-right:4px}',
      '.psr-card .psr-s{display:block;font-size:11.5px;font-weight:700;color:#7A6470;font-variant-numeric:tabular-nums}',
      '.psr-card .psr-s b{color:#8F4162}',
      '.psr-card .psr-none{display:block;margin:7px 0 3px;font-size:13.5px;font-weight:800;color:#7A6470}',
      '.psr-list{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:2px}',
      '.psr-row{display:flex;align-items:center;gap:9px;padding:9px 4px;border-top:1px solid rgba(180,87,122,.14);',
      '  color:#33242C;text-decoration:none;font-size:13px}',
      '.psr-row:first-child{border-top:0}',
      '.psr-row .psr-no{flex:0 0 20px;text-align:center;font:800 12px/1 inherit;color:#8F4162;font-variant-numeric:tabular-nums}',
      '.psr-row .psr-nm{flex:0 0 auto;max-width:44%;font-weight:800;letter-spacing:-.3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.psr-row .psr-nm em{font-style:normal;margin-right:3px}',
      '.psr-row .psr-bar{flex:1 1 auto;height:7px;border-radius:99px;background:#F1E3E8;overflow:hidden;min-width:28px}',
      '.psr-row .psr-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#E0A0B8,#B4577A)}',
      '.psr-row .psr-st{flex:0 0 auto;font-size:11px;font-weight:800;color:#7A6470;font-variant-numeric:tabular-nums}',
      '.psr-row .psr-st b{color:#33242C;font-weight:800}',
      '@media(max-width:430px){.psr-row{flex-wrap:wrap;row-gap:1px}' +
      '  .psr-row .psr-nm{flex:1 1 auto;max-width:none}' +
      '  .psr-row .psr-bar{display:none}' +
      '  .psr-row .psr-st{flex:1 1 100%;padding-left:29px;font-size:10.5px}}',
      '.psr-empty{margin:10px 0 0;font-size:12px;line-height:1.6;color:#7A6470}',
      '.psr-foot{margin:10px 0 0;font-size:10.5px;color:#94808A;line-height:1.6}',
      /* 놀이 페이지 조회·공유 줄 — 기존 .pm-hits 모양을 그대로 쓴다 */
      '[data-hits].psr-hits{display:inline-flex;align-items:center;gap:5px}',
      '[data-hits].psr-hits b{font-variant-numeric:tabular-nums}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* [data-hits] — 이 페이지의 조회·공유 (실제 값이 있을 때만 그린다) */
  function paintHits() {
    var slots = document.querySelectorAll('[data-hits]');
    if (!slots.length) return;
    var d = cache.pages[pageKey()];
    var v = d ? num(d.views) : 0, s = d ? num(d.shares) : 0;
    if (!v && !s) return;
    var html = '<span aria-hidden="true">👀</span> 조회 <b>' + fmt(v) + '</b>';
    if (s) html += ' <span aria-hidden="true" style="opacity:.7">·</span> <span aria-hidden="true">🔗</span> 공유 <b>' + fmt(s) + '</b>';
    Array.prototype.forEach.call(slots, function (el) {
      el.setAttribute('data-hits-by', 'stats');
      el.hidden = false;
      el.classList.add('psr-hits');
      el.innerHTML = html;
      el.setAttribute('aria-label', '이 페이지 조회 ' + v + '회 · 공유 ' + s + '회 — 사이트가 직접 센 숫자');
      el.title = '이 사이트가 직접 센 조회·공유 수';
    });
  }

  function statLine(a) {
    var out = [];
    if (a.v) out.push('👀 <b>' + fmt(a.v) + '</b>');
    if (a.p) out.push('▶ <b>' + fmt(a.p) + '</b>');
    if (a.l) out.push('💗 <b>' + fmt(a.l) + '</b>');
    if (a.s) out.push('🔗 <b>' + fmt(a.s) + '</b>');
    return out.length ? out.join(' · ') : '<span style="opacity:.75">아직 0</span>';
  }

  function rankHTML() {
    var t = pick('today'), m = pick('month');
    var list = rows().slice().sort(function (a, b) { return (b.ms - a.ms) || (b.all - a.all) || (a.key < b.key ? -1 : 1); });
    var max = list.length ? Math.max.apply(null, list.map(function (r) { return Math.max(r.ms, r.all, 1); })) : 1;
    var html = '<div class="psr-wrap">';
    html += '<div class="psr-band">';
    [{ label: copy('today') || '오늘의 게임', r: t, a: t && t.today, cls: '' },
     { label: copy('month') || '이달의 게임', r: m, a: m && m.month, cls: ' m' }].forEach(function (b) {
      if (b.r && b.a) {
        html += '<a class="psr-card' + b.cls + '" href="' + esc(b.r.href) + '">' +
          '<span class="psr-k">' + esc(b.label) + '</span>' +
          '<span class="psr-n"><em aria-hidden="true">' + esc(b.r.em) + '</em>' + esc(b.r.name) + '</span>' +
          '<span class="psr-s">' + statLine(b.a) + '</span></a>';
      } else {
        html += '<div class="psr-card' + b.cls + '"><span class="psr-k">' + esc(b.label) + '</span>' +
          '<span class="psr-none">–</span><span class="psr-s">아직 이 기간 기록이 없어요</span></div>';
      }
    });
    html += '</div>';
    if (list.length) {
      html += '<ol class="psr-list">';
      list.slice(0, 5).forEach(function (r, i) {
        var w = Math.round((Math.max(r.ms, r.all) / max) * 100);
        html += '<li><a class="psr-row" href="' + esc(r.href) + '">' +
          '<span class="psr-no">' + (i + 1) + '</span>' +
          '<span class="psr-nm"><em aria-hidden="true">' + esc(r.em) + '</em>' + esc(r.short) + '</span>' +
          '<span class="psr-bar" aria-hidden="true"><i style="width:' + Math.max(3, w) + '%"></i></span>' +
          '<span class="psr-st">' + (r.ms ? '이달 ' + statLine(r.month) : statLine({ v: r.views, p: r.plays, l: r.likes, s: r.shares })) + '</span>' +
          '</a></li>';
      });
      html += '</ol>';
    }
    if (!t && !m) {
      html += '<p class="psr-empty">' + esc(copy('empty') || '') + '</p>';
    }
    html += '<p class="psr-foot">조회·플레이·좋아요·공유를 사이트가 직접 셉니다(외부 분석 도구·쿠키 없음). ' +
      '순위는 이달 기록 → 전체 기록 순서입니다.</p>';
    html += '</div>';
    return html;
  }

  function paintRank() {
    var hosts = document.querySelectorAll('[data-stats-rank]');
    if (!hosts.length) return;
    var html = rankHTML();
    var sig = String(cache.at) + ':' + html.length + ':' + dkey();
    Array.prototype.forEach.call(hosts, function (h) {
      if (h.getAttribute('data-stats-done') === '1' && h.getAttribute('data-stats-sig') === sig) return;
      h.innerHTML = html;
      h.setAttribute('data-stats-done', '1');
      h.setAttribute('data-stats-sig', sig);
    });
  }

  function notify() {
    if (painting) return;
    painting = true;
    try { paintHits(); paintRank(); } catch (e) {}
    painting = false;
    for (var i = 0; i < subs.length; i++) { try { subs[i](); } catch (e) {} }
  }

  /* ───────── 공개 API ───────── */
  function pageview(path) {
    if (/[?&]embed=1/.test(location.search)) return;     /* 다른 화면에 박혀 도는 판은 페이지로 세지 않는다 */
    var pk = path ? pageKeyOf(path) : pageKey();
    if (/^p-insight$/.test(pk)) return;             /* 운영 대시보드는 세지 않는다 */
    var seen = 'pst-v-' + pk;
    if (sget(seen)) return;
    sset(seen, '1');
    add('page', pk, 'views');
  }
  function play(g) {
    var k = keyOf(g) || gameKeyFromPath();
    if (!k || !gameByKey(k)) return;
    var seen = 'pst-p-' + k;
    if (sget(seen)) return;
    sset(seen, '1');
    add('game', k, 'plays');
  }
  function share(g) {
    if (shares >= ((CFG && CFG.max_shares) || MAX_SHARES)) return;
    shares++;
    var k = keyOf(g);
    if (k && gameByKey(k)) add('game', k, 'shares');
    add('page', k ? 'p-' + k : pageKey(), 'shares');
  }
  function like(g) {
    var k = keyOf(g) || gameKeyFromPath();
    if (!k || !gameByKey(k)) return;
    var seen = 'pst-l-' + k;
    if (lget(seen)) return;
    lset(seen, '1');
    add('game', k, 'likes');
  }
  function pageDoc(pk) { return cache.pages[pk || pageKey()] || blankDoc(); }

  window.ParisStats = {
    on: on,
    config: function () { return CFG; },
    state: function () { return STATE; },
    pageKey: pageKeyOf,
    gameKey: gameKeyFromPath,
    rows: rows,
    pick: pick,
    page: pageDoc,
    pages: function () { return cache.pages; },
    updated: function () { return cache.at; },
    sum: sumDays,
    pageview: pageview,
    play: play,
    share: share,
    like: like,
    refresh: refresh,
    render: notify,
    format: fmt,
    onChange: function (fn) { if (typeof fn === 'function') subs.push(fn); }
  };

  /* ───────── 자동 ───────── */
  function autoBoot() {
    cache = readCache();
    css();
    /* 캐시로 먼저 그린다 — 서버를 기다리지 않는다 */
    try { paintHits(); paintRank(); } catch (e) {}
    fetch(BASE + 'data/stats.config.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        CFG = j || null;
        if (CFG) {
          TTL = (num(CFG.cache_min) || 10) * 60000;
          MAX_EVENTS = num(CFG.max_events) || MAX_EVENTS;
          MAX_SHARES = num(CFG.max_shares) || MAX_SHARES;
        }
        STATE = on() ? 'on' : 'off';
        if (STATE !== 'on') return;
        notify();                      /* 이 파일보다 먼저 구독한 화면(대시보드)에 설정이 준비됐다고 알린다 */
        pageview();                    /* 이 페이지 조회 */
        autoPlay();
        flushSoon(50);
        refresh().then(function () { paintHits(); paintRank(); });
      })
      .catch(function () { STATE = 'off'; });
  }

  /* 게임 화면: 처음 실제로 조작했을 때 '플레이 1회' (세션당 1회) */
  function autoPlay() {
    var k = gameKeyFromPath();
    if (!k) return;
    if (sget('pst-p-' + k)) return;
    var start = document.getElementById('startBtn');
    if (start) {
      start.addEventListener('click', function () { play(k); }, { once: true, passive: true });
      return;
    }
    function off(e) {
      var t = e.target;
      if (t && t.closest && t.closest('a,header,nav,footer,.ps-chips,[data-game-share],.gs-pill,.ps-like,[data-points],[data-hits],#gsSheet')) return;
      play(k);
      document.removeEventListener('pointerdown', off, true);
      document.removeEventListener('keydown', off, true);
    }
    document.addEventListener('pointerdown', off, true);
    document.addEventListener('keydown', off, true);
  }

  /* 좋아요: 기존 like.js 단추를 누른 순간 함께 센다(한 기기 1회) */
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('.ps-like') : null;
    if (!b) return;
    try {
      var host = b.closest('[data-like]');
      var k = host ? host.getAttribute('data-like') : '';
      if (k) like(k);
    } catch (e2) {}
  }, true);

  /* 탭을 닫거나 가려질 때 남은 숫자를 바로 보낸다. 다시 보이면(10분 지났으면) 조용히 새로 받는다 */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { flush(); return; }
    if (stateIsOn() && !fresh()) refresh().then(function () { paintHits(); paintRank(); });
  });
  window.addEventListener('pagehide', function () { flush(); });

  if (booted) return;
  booted = true;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoBoot);
  else autoBoot();
})();
