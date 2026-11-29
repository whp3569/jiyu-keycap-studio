/* ==========================================================================
   파리(PARIS) — 레벨 · 포인트(크레딧) · 할인 티켓 (사이트 공용)
   · 저장소는 localStorage 하나 (게임·쇼핑몰·관리자가 같은 값을 본다)
   · 포인트·티켓은 이 사이트 안에서만 쓰는 이 사이트 안에서만 쓰는 값이다 (현금 전환 없음)
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'paris-rewards-v1';
  var CFG = 'paris-rewards-config-v1';
  var SEEN = 'paris-help-seen';
  var MAX_LV = 10;
  var DEF_CFG = {
    pointsPerLevel: 50,     // 레벨업 1회 지급 포인트
    wonPerPoint: 10,        // 100P = 1,000원
    maxPointPct: 30,        // 결제액의 30%까지만 포인트 사용
    maxTotalPct: 40,        // 포인트 + 티켓 합쳐 40%까지
    dailyPlay: 30,          // 하루 첫 플레이
    songBonus: 100,         // 따라누르기·반짝이 곡 완주
    ticketCap: 5,           // 월 최대 티켓 수
    ticketDays: 30,         // 티켓 유효기간
    ticketWon: 1000         // 티켓 1장 할인액
  };

  function jget(k, d) {
    try { var raw = localStorage.getItem(k); if (raw == null || raw === '') return d; var v = JSON.parse(raw); return v == null ? d : v; }
    catch (e) { return d; }
  }
  function jset(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function ym(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }
  function addDays(days) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    return today(d);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function cfg() {
    var c = jget(CFG, null) || {};
    var out = {};
    for (var k in DEF_CFG) out[k] = (c[k] == null || !isFinite(c[k])) ? DEF_CFG[k] : +c[k];
    return out;
  }
  function saveCfg(c) {
    var cur = cfg(), out = {};
    for (var k in DEF_CFG) out[k] = (c[k] == null || !isFinite(c[k])) ? cur[k] : +c[k];
    jset(CFG, out);
    emit();
    return out;
  }

  function blank() {
    return { v: 1, xp: 0, level: 1, points: 0, ledger: [], lastDaily: '', tickets: [], months: {} };
  }
  function read() {
    var w = jget(KEY, null);
    if (!w || typeof w !== 'object' || w.v !== 1) w = blank();
    if (!Array.isArray(w.ledger)) w.ledger = [];
    if (!Array.isArray(w.tickets)) w.tickets = [];
    if (!w.months || typeof w.months !== 'object') w.months = {};
    if (!isFinite(w.points)) w.points = 0;
    if (!isFinite(w.xp)) w.xp = 0;
    if (!isFinite(w.level)) w.level = 1;
    w.level = levelInfo(w.xp).level;
    /* 잔액은 사이트 지갑 하나(assets/points.js → ParisWallet)를 따른다.
       예전에는 이 파일의 points 가 따로 있어 카페·피아노·노래방 숫자가 갈라졌다(2026-11-29). */
    var P = walletApi();
    if (P) w.points = P.balance();
    return w;
  }

  /* 지갑 하나 — assets/points.js 가 이 페이지에 있으면 그 잔액을 쓰고, 없으면 예전처럼 이 파일에서만 센다. */
  function walletApi() {
    return window.ParisWallet || null;
  }
  function save(w, silent) {
    w.level = levelInfo(w.xp).level;
    if (w.ledger.length > 240) w.ledger = w.ledger.slice(-240);
    var ok = jset(KEY, w);
    if (!silent) emit();
    return ok;
  }
  function emit() {
    paint();
    try { window.dispatchEvent(new CustomEvent('paris-rw')); } catch (e) {}
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'paris-rw' }, location.origin === 'null' ? '*' : location.origin);
      }
    } catch (e) {}
  }

  /* ---------------- 레벨 ---------------- */
  function stepNeed(lv) { return 60 + (lv - 1) * 40; }
  function totalFor(lv) { var t = 0; for (var i = 1; i < lv; i++) t += stepNeed(i); return t; }
  function levelInfo(xp) {
    xp = Math.max(0, +xp || 0);
    var lv = 1;
    while (lv < MAX_LV && xp >= totalFor(lv + 1)) lv++;
    var base = totalFor(lv);
    var next = lv >= MAX_LV ? 0 : totalFor(lv + 1);
    var into = xp - base;
    var need = lv >= MAX_LV ? 0 : (next - base);
    return { level: lv, xp: xp, into: into, need: need, left: Math.max(0, need - into),
             pct: need ? Math.min(100, Math.round(into / need * 100)) : 100, max: lv >= MAX_LV };
  }
  function rate(lv) { return Math.round((1 + 0.1 * Math.floor((lv - 1) / 2)) * 10) / 10; }
  function ticketForLevel(lv) {
    var c = cfg();
    return Math.max(0, Math.min(c.ticketCap, 1 + Math.floor((lv - 1) / 2)));
  }

  /* ---------------- 포인트 ---------------- */
  function push(w, kind, pts, why) {
    w.ledger.push({ t: Date.now(), kind: kind, pts: pts, why: why || '' });
  }
  function addXp(n, why) {
    if (!n) return {};
    var w = read();
    var before = levelInfo(w.xp).level;
    w.xp += Math.max(0, Math.round(n * rate(before)));
    var after = levelInfo(w.xp).level;
    var ups = Math.max(0, after - before);
    var gave = 0;
    if (ups) {
      var c = cfg();
      gave = Math.round(c.pointsPerLevel * ups * rate(after));
      var P = walletApi();
      if (P) {
        var got = 0;
        try { got = P.add(gave, { page: 'cafe', why: '레벨 업 Lv' + after + ' 보너스', quiet: true }) || 0; } catch (e) { got = 0; }
        gave = got;
        w.points = P.balance();
      } else {
        w.points += gave;
      }
      if (gave > 0) push(w, 'level', gave, '레벨 업 Lv' + after + ' 보너스');
    }
    save(w, true);
    emit();
    return { levelUp: ups > 0, level: after, ups: ups, points: gave };
  }
  function award(pts, why, kind) {
    pts = Math.round(+pts || 0);
    if (!pts) return 0;
    var w = read();
    var P = walletApi();
    if (P) {
      var got = 0;
      try { got = P.add(pts, { page: 'cafe', why: why || '포인트', quiet: true }) || 0; } catch (e) { got = 0; }
      w.points = P.balance();
      if (got > 0) push(w, kind || 'earn', got, why);
      save(w, true); emit();
      return w.points;
    }
    w.points = Math.max(0, w.points + pts);
    push(w, kind || 'earn', pts, why);
    save(w, true); emit();
    return w.points;
  }
  function spend(pts, why) {
    pts = Math.round(+pts || 0);
    if (pts <= 0) return false;
    var w = read();
    var P = walletApi();
    if (P) {
      var r = null;
      try { r = P.pay(pts, { page: 'cafe', why: why || '포인트 쓰기', quiet: true, unit: 1 }); } catch (e) { r = null; }
      if (!r || !r.ok) return false;
      w.points = r.left;
      push(w, 'spend', -pts, why);
      save(w, true); emit();
      return true;
    }
    if (w.points < pts) return false;
    w.points -= pts;
    push(w, 'spend', -pts, why);
    save(w, true); emit();
    return true;
  }
  function grant(pts, why) { return award(Math.abs(pts), why || '관리자 지급', 'grant'); }
  function revoke(pts, why) {
    pts = Math.abs(Math.round(+pts || 0));
    if (!pts) return 0;
    var w = read();
    var P = walletApi();
    if (P) {
      var bal = P.balance();
      var take = Math.min(bal, pts);
      if (!take) return 0;
      var r = null;
      try { r = P.pay(take, { page: 'cafe', why: why || '관리자 회수', quiet: true, unit: 1 }); } catch (e) { r = null; }
      if (!r || !r.ok) return 0;
      w.points = r.left;
      push(w, 'revoke', -take, why || '관리자 회수');
      save(w, true); emit();
      return take;
    }
    var p = Math.min(w.points, pts);
    if (!p) return 0;
    w.points -= p;
    push(w, 'revoke', -p, why || '관리자 회수');
    save(w, true); emit();
    return p;
  }
  function daily() {
    var w = read(), c = cfg();
    if (w.lastDaily === today()) return 0;
    w.lastDaily = today();
    var P = walletApi();
    if (P) {
      var got = 0;
      try { got = P.add(c.dailyPlay, { page: 'cafe', why: '오늘 첫 플레이', quiet: true }) || 0; } catch (e) { got = 0; }
      w.points = P.balance();
      if (got > 0) push(w, 'daily', got, '오늘 첫 플레이');
      save(w, true); emit();
      return got;
    }
    w.points += c.dailyPlay;
    push(w, 'daily', c.dailyPlay, '오늘 첫 플레이');
    save(w, true); emit();
    return c.dailyPlay;
  }

  /* ---------------- 티켓 ---------------- */
  function newTicket(why) {
    var c = cfg();
    return {
      id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      label: c.ticketWon.toLocaleString('ko-KR') + '원 할인',
      won: c.ticketWon,
      issued: today(), exp: addDays(c.ticketDays),
      used: null, from: why || 'monthly'
    };
  }
  function usable() {
    var t = today();
    return read().tickets.filter(function (x) { return !x.used && x.exp >= t; });
  }
  function expired() {
    var t = today();
    return read().tickets.filter(function (x) { return !x.used && x.exp < t; });
  }
  function consumeTicket(id, why) {
    var w = read();
    var tk = null;
    for (var i = 0; i < w.tickets.length; i++) if (w.tickets[i].id === id) tk = w.tickets[i];
    if (!tk || tk.used || tk.exp < today()) return false;
    tk.used = Date.now();
    tk.usedWhy = why || '쇼핑몰 결제';
    save(w, true); emit();
    return tk;
  }

  function ensureMonth() {
    var w = read();
    var m = ym();
    var out = { issued: 0, month: m, missed: 0 };
    // 지난달 미수령분 안내
    var prev = new Date(); prev.setDate(1); prev.setMonth(prev.getMonth() - 1);
    var pm = ym(prev);
    if (!w.months[pm]) out.missed = ticketForLevel(w.level);
    if (w.months[m]) return out;
    var n = ticketForLevel(w.level);
    w.months[m] = { n: n, at: Date.now(), level: w.level };
    for (var i = 0; i < n; i++) w.tickets.push(newTicket('monthly'));
    out.issued = n;
    save(w, true); emit();
    return out;
  }
  function issueTickets(n, why) {
    var w = read();
    n = Math.max(0, Math.min(20, Math.round(+n || 0)));
    for (var i = 0; i < n; i++) w.tickets.push(newTicket('admin'));
    save(w, true); emit();
    return n;
  }
  function removeTicket(id) {
    var w = read();
    var before = w.tickets.length;
    w.tickets = w.tickets.filter(function (t) { return t.id !== id; });
    save(w, true); emit();
    return before !== w.tickets.length;
  }

  /* ---------------- 표시 ---------------- */
  function won(pts) { return Math.round(pts) * cfg().wonPerPoint; }
  function fmt(n) { return Number(n || 0).toLocaleString('ko-KR'); }

  function paint() {
    var w = read();
    var pts = document.querySelectorAll('[data-rw-points]');
    for (var i = 0; i < pts.length; i++) {
      var b = pts[i].querySelector('b');
      if (b) b.textContent = fmt(w.points);
    }
    var lvs = document.querySelectorAll('[data-rw-level]');
    for (var j = 0; j < lvs.length; j++) lvs[j].textContent = 'Lv' + w.level;
    var tks = document.querySelectorAll('[data-rw-ticket]');
    var n = usable().length;
    for (var k = 0; k < tks.length; k++) {
      var tb = tks[k].querySelector('b');
      if (tb) tb.textContent = String(n);
      tks[k].setAttribute('title', '사용 가능한 할인 티켓 ' + n + '장');
    }
    var now = document.getElementById('rwbNow');
    if (now) {
      var li = levelInfo(w.xp);
      now.textContent = li.max
        ? ('지금 Lv' + li.level + ' · 최고 레벨이에요')
        : ('지금 Lv' + li.level + ' · 다음 레벨까지 ' + li.left + 'P');
    }
  }

  /* ---------------- 레벨 혜택 안내 ---------------- */
  function helpSeen() { try { return localStorage.getItem(SEEN) === '1'; } catch (e) { return false; } }
  function markSeen() { try { localStorage.setItem(SEEN, '1'); } catch (e) {} }

  var BENEFIT = [
    '기본 혜택', '기본 혜택',
    '포인트 적립 ×1.1', '포인트 적립 ×1.1',
    '포인트 적립 ×1.2', '포인트 적립 ×1.2',
    '포인트 적립 ×1.3', '포인트 적립 ×1.3',
    '포인트 적립 ×1.4', '포인트 적립 ×1.4'
  ];

  function buildBenefits() {
    if (document.getElementById('rwBenefits')) return;
    var el = document.createElement('div');
    el.className = 'rwb';
    el.id = 'rwBenefits';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML =
      '<div class="rwb-card" role="dialog" aria-modal="true" aria-labelledby="rwbTitle">' +
        '<button class="rwb-x" type="button" data-rwb-close aria-label="닫기">✕</button>' +
        '<h2 class="rwb-tt" id="rwbTitle">레벨 혜택 안내</h2>' +
        '<p class="rwb-lead">게임을 하면 포인트가 쌓이고, 레벨이 오르면 매달 받는 할인 티켓이 늘어납니다.</p>' +
        '<div class="rwb-now" id="rwbNow">지금 Lv1</div>' +
        '<div class="rwb-scroll"><table class="rwb-t"><thead><tr>' +
          '<th>레벨</th><th>매달 할인 티켓</th><th>포인트 적립률</th><th>혜택</th>' +
        '</tr></thead><tbody id="rwbBody"></tbody></table></div>' +
        '<p class="rwb-note">포인트와 티켓은 이 사이트 안에서만 쓰는 이 사이트 안에서만 쓰는 값입니다. 현금으로 바꿀 수 없어요.</p>' +
        '<button class="rwb-ok" type="button" data-rwb-close>게임으로 돌아가기</button>' +
      '</div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target === el || (e.target.closest && e.target.closest('[data-rwb-close]'))) closeBenefits();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && el.classList.contains('on')) closeBenefits();
    });
  }

  function paintBenefits() {
    var body = document.getElementById('rwbBody');
    if (!body) return;
    var w = read(), c = cfg(), li = levelInfo(w.xp);
    var rows = '';
    for (var lv = 1; lv <= MAX_LV; lv++) {
      rows += '<tr class="' + (lv === li.level ? 'on' : '') + '">' +
        '<td><b>Lv' + lv + '</b></td>' +
        '<td>매달 ' + ticketForLevel(lv) + '장</td>' +
        '<td>×' + rate(lv).toFixed(1) + '</td>' +
        '<td>' + BENEFIT[lv - 1] + '</td></tr>';
    }
    body.innerHTML = rows;
    var now = document.getElementById('rwbNow');
    if (now) {
      now.textContent = li.max
        ? ('지금 Lv' + li.level + ' · 최고 레벨이에요')
        : ('지금 Lv' + li.level + ' · 다음 레벨까지 ' + li.left + 'P');
    }
    var note = document.querySelector('.rwb-note');
    if (note) note.textContent = '포인트와 티켓은 이 사이트 안에서만 쓰는 이 사이트 안에서만 쓰는 값입니다. 현금으로 바꿀 수 없어요.';
  }

  function openBenefits() {
    buildBenefits();
    paintBenefits();
    var el = document.getElementById('rwBenefits');
    if (!el) return;
    el.classList.add('on');
    el.setAttribute('aria-hidden', 'false');
    markSeen();
    stopPulse();
  }
  function closeBenefits() {
    var el = document.getElementById('rwBenefits');
    if (!el) return;
    el.classList.remove('on');
    el.setAttribute('aria-hidden', 'true');
  }

  /* ---------------- ? 버튼 시선 유도 ---------------- */
  var pulseTimer = null;
  function stopPulse() {
    var bs = document.querySelectorAll('[data-rw-help]');
    for (var i = 0; i < bs.length; i++) bs[i].classList.remove('pulse');
  }
  function startPulse() {
    if (helpSeen()) return;
    var bs = document.querySelectorAll('[data-rw-help]');
    if (!bs.length) return;
    for (var i = 0; i < bs.length; i++) bs[i].classList.add('pulse');
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(stopPulse, 8000);
  }

  function bindHelp() {
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var b = t.closest('[data-rw-help]');
      if (!b) return;
      e.preventDefault();
      markSeen();
      stopPulse();
      var embedded = false;
      try { embedded = /(^|[?&])embed=1/.test(location.search) && window.parent && window.parent !== window; } catch (err) {}
      if (embedded) {
        try { window.parent.postMessage({ type: 'paris-benefits' }, '*'); return; } catch (err2) {}
      }
      openBenefits();
    });
  }

  /* ---------------- 관리자: 포인트 · 티켓 화면 ---------------- */
  function el(html) {
    var d = document.createElement('div');
    d.innerHTML = html.trim();
    return d.firstChild;
  }

  function buildAdminViews() {
    var host = document.getElementById('cfViews');
    if (!host) return;
    var c = cfg();
    if (!document.getElementById('view-points')) {
      var p = el('<section class="cf-view" id="view-points" aria-label="포인트 관리" hidden>' +
        '<div class="rwa">' +
          '<div class="rwa-tt">포인트 관리<em id="pwBal">0P</em>' +
            '<button class="back" data-rwa-back type="button">← 돌아가기</button></div>' +
          '<p class="rwa-note">포인트는 이 사이트 안에서만 쓰는 이 사이트 안에서만 쓰는 값이며 현금으로 바꿀 수 없습니다.</p>' +
          '<p class="rwa-note rwa-note2">실제 현금 전환·계좌 이체는 PG·전자금융거래 등록이 필요해 이 사이트 범위 밖입니다. 결제는 매장에서 합니다.</p>' +
          '<div class="rwa-grid" id="pwStats"></div>' +
          '<div class="rwa-sec"><h3>적립·전환 설정</h3><div id="pwCfg"></div>' +
            '<div class="rwa-btns"><button class="rwa-btn primary" data-rwa-savecfg="points" type="button">설정 저장</button></div></div>' +
          '<div class="rwa-sec"><h3>수동 지급 · 회수</h3>' +
            '<div class="rwa-row"><span>포인트</span><input id="pwAmt" type="number" min="1" step="10" value="100" inputmode="numeric"></div>' +
            '<div class="rwa-row"><span>사유(선택)</span><input id="pwWhy" type="text" maxlength="30" placeholder="예: 이벤트 지급"></div>' +
            '<div class="rwa-btns"><button class="rwa-btn primary" data-rwa-grant type="button">지급</button>' +
              '<button class="rwa-btn" data-rwa-revoke type="button">회수</button></div></div>' +
          '<div class="rwa-sec"><h3>적립 · 사용 내역</h3><div class="rwa-list" id="pwList"></div></div>' +
        '</div></section>');
      host.appendChild(p);
    }
    if (!document.getElementById('view-tickets')) {
      var t = el('<section class="cf-view" id="view-tickets" aria-label="할인 티켓 관리" hidden>' +
        '<div class="rwa">' +
          '<div class="rwa-tt">할인 티켓<em id="tkHave">0장</em>' +
            '<button class="back" data-rwa-back type="button">← 돌아가기</button></div>' +
          '<p class="rwa-note">티켓은 이 사이트 안에서만 쓰는 이 사이트 안에서만 쓰는 값입니다. 현금으로 바꿀 수 없습니다.</p>' +
          '<div class="rwa-note rwa-note2">레벨이 오르면 다음 달부터 매달 받는 티켓이 늘어나요. 이번 달 티켓은 <b id="tkMonth">-</b>에 발행됐어요.</div>' +
          '<div class="rwa-grid" id="tkStats"></div>' +
          '<div class="rwa-sec"><h3>발행 설정</h3><div id="tkCfg"></div>' +
            '<div class="rwa-btns"><button class="rwa-btn primary" data-rwa-savecfg="tickets" type="button">설정 저장</button></div></div>' +
          '<div class="rwa-sec"><h3>수동 발행</h3>' +
            '<div class="rwa-row"><span>장수</span><input id="tkN" type="number" min="1" max="20" value="1" inputmode="numeric"></div>' +
            '<div class="rwa-btns"><button class="rwa-btn primary" data-rwa-issue type="button">티켓 발행</button></div></div>' +
          '<div class="rwa-sec"><h3>보유 · 사용 내역</h3><div class="rwa-list" id="tkList"></div></div>' +
        '</div></section>');
      host.appendChild(t);
    }
    host.addEventListener('click', adminClick);
  }

  function field(label, key, val, kind) {
    return '<div class="rwa-row"><span>' + label + '</span>' +
      '<input data-rwa-cfg="' + key + '" type="number" min="0" step="1" value="' + val + '"></div>';
  }

  function paintAdmin() {
    var w = read(), c = cfg(), li = levelInfo(w.xp);
    var bal = document.getElementById('pwBal');
    if (bal) bal.textContent = fmt(w.points) + 'P';
    var stats = document.getElementById('pwStats');
    if (stats) {
      var earned = 0, spent = 0, month = 0;
      w.ledger.forEach(function (x) {
        if (x.pts > 0) earned += x.pts; else spent += -x.pts;
        if (x.pts > 0 && today(new Date(x.t)) >= ym() + '-01') month += x.pts;
      });
      stats.innerHTML =
        '<div class="rwa-stat"><b>' + fmt(w.points) + 'P</b><i>보유 포인트 · ' + fmt(won(w.points)) + '원 상당</i></div>' +
        '<div class="rwa-stat"><b>Lv' + li.level + '</b><i>레벨 · 다음까지 ' + (li.max ? '-' : li.left + 'P') + '</i></div>' +
        '<div class="rwa-stat"><b>' + fmt(earned) + 'P</b><i>누적 적립</i></div>' +
        '<div class="rwa-stat"><b>' + fmt(spent) + 'P</b><i>누적 사용</i></div>';
    }
    var cfgBox = document.getElementById('pwCfg');
    if (cfgBox && !cfgBox.dataset.done) {
      cfgBox.innerHTML =
        field('레벨업 지급(P)', 'pointsPerLevel', c.pointsPerLevel) +
        field('1P 당 원', 'wonPerPoint', c.wonPerPoint) +
        field('포인트 사용 한도(%)', 'maxPointPct', c.maxPointPct) +
        field('포인트+티켓 한도(%)', 'maxTotalPct', c.maxTotalPct) +
        field('하루 첫 플레이(P)', 'dailyPlay', c.dailyPlay) +
        field('곡 완주 보너스(P)', 'songBonus', c.songBonus);
      cfgBox.dataset.done = '1';
    }
    var list = document.getElementById('pwList');
    if (list) {
      var rows = w.ledger.slice(-40).reverse();
      list.innerHTML = rows.length ? rows.map(function (x) {
        var k = x.pts > 0 ? '적립' : '사용';
        return '<div class="rwa-li"><span class="k">' + k + '</span>' +
          '<span class="m"><b>' + esc(x.why || '-') + '</b>' +
          '<i>' + new Date(x.t).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) + '</i></span>' +
          '<span class="v ' + (x.pts > 0 ? 'plus' : 'minus') + '">' + (x.pts > 0 ? '+' : '') + fmt(x.pts) + 'P</span></div>';
      }).join('') : '<p class="rwa-empty">아직 내역이 없어요. 게임을 하면 여기에 쌓입니다.</p>';
    }

    // 티켓
    var use = usable(), exp = expired();
    var have = document.getElementById('tkHave');
    if (have) have.textContent = use.length + '장';
    var mon = document.getElementById('tkMonth');
    if (mon) {
      var m = w.months[ym()];
      mon.textContent = m ? (m.n + '장 발행') : '아직 없음';
    }
    var tstats = document.getElementById('tkStats');
    if (tstats) {
      var used = w.tickets.filter(function (x) { return x.used; }).length;
      tstats.innerHTML =
        '<div class="rwa-stat"><b>' + use.length + '장</b><i>사용 가능</i></div>' +
        '<div class="rwa-stat"><b>' + w.tickets.length + '장</b><i>누적 발행</i></div>' +
        '<div class="rwa-stat"><b>' + used + '장</b><i>사용함</i></div>' +
        '<div class="rwa-stat"><b>' + exp.length + '장</b><i>기간 만료</i></div>';
    }
    var tcfg = document.getElementById('tkCfg');
    if (tcfg && !tcfg.dataset.done) {
      tcfg.innerHTML =
        field('월 최대 장수', 'ticketCap', c.ticketCap) +
        field('유효기간(일)', 'ticketDays', c.ticketDays) +
        field('1장 할인액(원)', 'ticketWon', c.ticketWon);
      var lvBox = document.createElement('div');
      lvBox.className = 'rwa-note';
      lvBox.style.marginTop = '6px';
      lvBox.innerHTML = '레벨별 발행: ' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
        .map(function (l) { return 'Lv' + l + ' ' + ticketForLevel(l) + '장'; }).join(' · ');
      tcfg.appendChild(lvBox);
      tcfg.dataset.done = '1';
    }
    var tlist = document.getElementById('tkList');
    if (tlist) {
      var tk = w.tickets.slice(-30).reverse();
      tlist.innerHTML = tk.length ? tk.map(function (x) {
        var st = x.used ? '사용함' : (x.exp < today() ? '기간 만료' : '사용 가능');
        return '<div class="rwa-li"><span class="k">' + (x.used ? '사용' : (x.exp < today() ? '만료' : '보유')) + '</span>' +
          '<span class="m"><b>' + esc(x.label) + '</b><i>' + x.issued + ' 발행 · ' + x.exp + '까지 · ' + st + '</i></span>' +
          (x.used ? '' : '<button class="del" type="button" data-rwa-del="' + esc(x.id) + '" aria-label="티켓 회수">✕</button>') +
          '</div>';
      }).join('') : '<p class="rwa-empty">아직 발행된 티켓이 없어요.</p>';
    }
  }

  function adminClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-rwa-back]')) {
      var sec = t.closest('.cf-view');
      if (sec) sec.setAttribute('hidden', '');
      var pg = document.querySelector('.cf-page');
      if (pg) pg.removeAttribute('data-overlay');
      return;
    }
    var saveBtn = t.closest('[data-rwa-savecfg]');
    if (saveBtn) {
      var box = document.querySelector(saveBtn.dataset.rwaSavecfg === 'points' ? '#pwCfg' : '#tkCfg');
      if (!box) return;
      var c = {};
      Array.prototype.forEach.call(box.querySelectorAll('[data-rwa-cfg]'), function (inp) {
        c[inp.dataset.rwaCfg] = +inp.value;
      });
      saveCfg(c);
      toast(saveBtn.dataset.rwaSavecfg === 'points' ? '포인트 설정을 저장했어요' : '티켓 설정을 저장했어요');
      if (document.getElementById('rwbBody')) paintBenefits();
      paintAdmin();
      return;
    }
    var grantBtn = t.closest('[data-rwa-grant]');
    if (grantBtn) {
      var amt = Math.abs(+(document.getElementById('pwAmt') || {}).value || 0);
      var why = (document.getElementById('pwWhy') || {}).value || '관리자 지급';
      if (!amt) return toast('지급할 포인트를 넣어 주세요');
      grant(amt, why);
      toast(fmt(amt) + 'P를 지급했어요');
      paintAdmin();
      return;
    }
    var revBtn = t.closest('[data-rwa-revoke]');
    if (revBtn) {
      var amt2 = Math.abs(+(document.getElementById('pwAmt') || {}).value || 0);
      var why2 = (document.getElementById('pwWhy') || {}).value || '관리자 회수';
      if (!amt2) return toast('회수할 포인트를 넣어 주세요');
      var got = revoke(amt2, why2);
      toast(got ? (fmt(got) + 'P를 회수했어요') : '회수할 포인트가 없어요');
      paintAdmin();
      return;
    }
    var issue = t.closest('[data-rwa-issue]');
    if (issue) {
      var n = Math.abs(+(document.getElementById('tkN') || {}).value || 0);
      if (!n) return toast('발행할 장수를 넣어 주세요');
      issueTickets(n);
      toast(n + '장을 발행했어요');
      paintAdmin();
      return;
    }
    var del = t.closest('[data-rwa-del]');
    if (del) {
      removeTicket(del.dataset.rwaDel);
      toast('티켓을 회수했어요');
      paintAdmin();
    }
  }

  function toast(msg) {
    var el2 = document.getElementById('cfToast');
    if (!el2) return;
    el2.textContent = msg;
    el2.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el2.classList.remove('on'); }, 2200);
  }

  function openAdmin(k) {
    buildAdminViews();
    paintAdmin();
    var sec = document.getElementById('view-' + (k === 'tickets' ? 'tickets' : 'points'));
    if (!sec) return false;
    sec.removeAttribute('hidden');
    return true;
  }

  function boot() {
    ensureMonth();
    paint();
    bindHelp();
    startPulse();
    buildAdminViews();
    window.addEventListener('storage', function (e) {
      if (e.key === KEY || e.key === CFG) { paint(); paintAdmin(); }
    });
    window.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'paris-rw') { paint(); paintAdmin(); }
    });
    window.addEventListener('paris-rw', function () { paint(); paintAdmin(); });
  }

  window.PARIS_RW = {
    KEY: KEY, CFG_KEY: CFG, MAX_LV: MAX_LV,
    read: read, save: save, cfg: cfg, saveCfg: saveCfg,
    levelInfo: levelInfo, rate: rate, ticketForLevel: ticketForLevel,
    addXp: addXp, award: award, spend: spend, grant: grant, revoke: revoke, daily: daily,
    usable: usable, expired: expired, consumeTicket: consumeTicket,
    ensureMonth: ensureMonth, issueTickets: issueTickets, removeTicket: removeTicket,
    ledger: function () { return read().ledger.slice().reverse(); },
    won: won, fmt: fmt, paint: paint, today: today,
    openBenefits: openBenefits, closeBenefits: closeBenefits,
    openAdmin: openAdmin, paintAdmin: paintAdmin,
    reset: function () { save(blank(), true); emit(); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
