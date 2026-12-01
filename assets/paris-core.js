/* ==========================================================================
   PARIS STUDIO — 공용 데이터·보상 모듈 (v6.2)
   · /data/*.json 설정을 읽고, 없거나 깨지면 안전한 기본값으로 폴백한다.
   · 포인트·레벨·쿠폰·초대·별점·의견은 이 기기(localStorage)에 저장한다.
     (서버가 없는 정적 사이트라 기기 간 공유는 되지 않는다 — 화면에 그대로 표기)
   · 실제 접수는 구글 설문(설정의 form_url)로 보낸다.
   ========================================================================== */
(function () {
  'use strict';

  var DATA_BASE = (function () {
    try {
      var sc = document.currentScript && document.currentScript.src;
      if (sc) return sc.replace(/assets\/paris-core\.js.*$/, '') + 'data/';
    } catch (e) {}
    return 'data/';
  })();

  var FALLBACK = {
    rewards: {
      schema: 1, points: { daily_cap: 1000, actions: {
        rating: { points: 50, daily: 1 }, review: { points: 30, daily: 1 }, share: { points: 40, daily: 1 },
        attendance: { points: 10, daily: 1 }, game_clear: { points: 20, daily: 10 },
        feedback: { points: 20, daily: 3 }, feedback_pass: { points: 50, daily: 3 },
        feedback_adopt: { points: 500, daily: 3 }, feedback_live: { points: 500, daily: 3 },
        invite_success: { points: 500, daily: 3 }, invite_accepted: { points: 300, daily: 1 } } },
      levels: [{ lv: 1, name: '새싹', min: 0 }, { lv: 2, name: '연습생', min: 150 }, { lv: 3, name: '연주자', min: 400 },
        { lv: 4, name: '무대', min: 800 }, { lv: 5, name: '아티스트', min: 1400 }, { lv: 6, name: '마스터', min: 2200 },
        { lv: 7, name: '파리 마스터', min: 3200 }],
      monthly_coupons: [{ min_lv: 3, count: 1, label: '아카데미 5,000원 할인' }],
      coupons: [{ id: 'academy5', name: '아카데미 5,000원 할인', cost: 600 }],
      invite: { quota: 5, refill: 'monthly', bonus_by_level: { 5: 1, 7: 2 } },
      game: { clear_by_difficulty: { easy: 10, normal: 15, hard: 25 } },
      share: { message: '파리 스튜디오', hashtags: '#파리스튜디오' }
    },
    ratings: { schema: 1, form_url: '', banned_words: [], hidden_reviews: [] },
    feedback: { schema: 1, form_url: '', categories: [], chips: [], keywords: {} }
  };

  var CFG = JSON.parse(JSON.stringify(FALLBACK));
  var CFG_OK = { rewards: false, ratings: false, feedback: false };

  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function sanitize(cfg) {
    // 값 범위 검증 — 음수·문자열 오류를 기본값으로 되돌린다
    var r = cfg.rewards || {};
    var dc = num(r.points && r.points.daily_cap, 1000);
    r.points = r.points || {};
    r.points.daily_cap = Math.max(0, Math.min(100000, dc));
    if (r.points.actions) {
      Object.keys(r.points.actions).forEach(function (k) {
        var a = r.points.actions[k];
        if (!a || typeof a !== 'object') { delete r.points.actions[k]; return; }
        a.points = Math.max(0, Math.min(100000, num(a.points, 0)));
        a.daily = Math.max(0, Math.min(100, num(a.daily, 1)));
      });
    }
    if (!Array.isArray(r.levels) || !r.levels.length) r.levels = FALLBACK.rewards.levels;
    r.levels = r.levels.filter(function (l) { return l && l.name; })
      .map(function (l) { return { lv: num(l.lv, 1), name: String(l.name), min: Math.max(0, num(l.min, 0)) }; })
      .sort(function (a, b) { return a.min - b.min; });
    if (r.invite) {
      r.invite.quota = Math.max(0, Math.min(50, num(r.invite.quota, 5)));
    }
    cfg.rewards = r;
    cfg.ratings = cfg.ratings || FALLBACK.ratings;
    cfg.ratings.banned_words = Array.isArray(cfg.ratings.banned_words) ? cfg.ratings.banned_words.filter(function (w) { return typeof w === 'string' && w; }) : [];
    cfg.ratings.hidden_reviews = Array.isArray(cfg.ratings.hidden_reviews) ? cfg.ratings.hidden_reviews : [];
    cfg.ratings.form_url = typeof cfg.ratings.form_url === 'string' ? cfg.ratings.form_url : '';
    cfg.feedback = cfg.feedback || FALLBACK.feedback;
    cfg.feedback.chips = Array.isArray(cfg.feedback.chips) ? cfg.feedback.chips : [];
    cfg.feedback.categories = Array.isArray(cfg.feedback.categories) ? cfg.feedback.categories : [];
    cfg.feedback.form_url = typeof cfg.feedback.form_url === 'string' ? cfg.feedback.form_url : '';
    return cfg;
  }

  function getJSON(name) {
    return fetch(DATA_BASE + name + '.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function () { return null; });
  }

  var ready = Promise.all([getJSON('rewards.config'), getJSON('ratings.config'), getJSON('feedback.config')])
    .then(function (res) {
      if (res[0]) { CFG.rewards = res[0]; CFG_OK.rewards = true; }
      if (res[1]) { CFG.ratings = res[1]; CFG_OK.ratings = true; }
      if (res[2]) { CFG.feedback = res[2]; CFG_OK.feedback = true; }
      sanitize(CFG);
      return CFG;
    }).catch(function () { sanitize(CFG); return CFG; });

  /* ---------------- 사용자 상태 ---------------- */
  var SKEY = 'paris-user-v1';
  var S = null;
  function blank() {
    return { points: 0, log: [], coupons: [], monthly: {}, invitesUsed: 0, invitesOk: 0,
      code: '', ref: '', reviews: [], feedback: [], hidden: [], seenRef: '' };
  }
  function loadS() {
    if (S) return S;
    try { S = JSON.parse(localStorage.getItem(SKEY) || 'null') || blank(); } catch (e) { S = blank(); }
    Object.keys(blank()).forEach(function (k) { if (!(k in S)) S[k] = blank()[k]; });
    if (!S.code) {
      var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
      for (var i = 0; i < 4; i++) s += abc[Math.floor(Math.random() * abc.length)];
      S.code = 'P-' + s;
      saveS();
    }
    var m = /[?&]ref=([A-Za-z0-9-]{2,16})/.exec(location.search);
    if (m) { S.ref = m[1].toUpperCase(); saveS(); }
    return S;
  }
  function saveS() {
    try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) {}
  }
  function today() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function monthKey() { return today().slice(0, 7); }

  function countToday(kind) {
    var t = today(), n = 0;
    (S.log || []).forEach(function (e) { if (e.kind === kind && String(e.at).slice(0, 10) === t) n++; });
    return n;
  }
  function pointsToday() {
    var t = today(), n = 0;
    (S.log || []).forEach(function (e) { if (String(e.at).slice(0, 10) === t && e.pts > 0) n += e.pts; });
    return n;
  }

  function addPoints(kind, reason) {
    loadS();
    var act = (CFG.rewards.points.actions || {})[kind];
    if (!act) return { ok: false, pts: 0, why: 'unknown' };
    if (act.daily > 0 && countToday(kind) >= act.daily) return { ok: false, pts: 0, why: 'daily-limit' };
    var cap = CFG.rewards.points.daily_cap, todayPts = pointsToday();
    var give = Math.max(0, Math.min(act.points, cap - todayPts));
    if (!give && act.points > 0) return { ok: false, pts: 0, why: 'cap' };
    S.points += give;
    S.log.push({ at: new Date().toISOString(), kind: kind, pts: give, reason: reason || act.label || kind });
    if (S.log.length > 300) S.log = S.log.slice(-300);
    saveS();
    return { ok: true, pts: give, why: 'ok', levelUp: checkLevelUp() };
  }
  var lastLevel = 1;
  function levelInfo(pts) {
    var p = pts == null ? loadS().points : pts;
    var levels = CFG.rewards.levels, cur = levels[0], next = null;
    for (var i = 0; i < levels.length; i++) {
      if (p >= levels[i].min) cur = levels[i];
      else { next = levels[i]; break; }
    }
    return { lv: cur.lv, name: cur.name, min: cur.min, next: next, pct: next ? Math.round(((p - cur.min) / Math.max(1, next.min - cur.min)) * 100) : 100 };
  }
  function checkLevelUp() {
    var l = levelInfo();
    if (l.lv > lastLevel) { lastLevel = l.lv; return { lv: l.lv, name: l.name }; }
    return null;
  }

  /* 월별 쿠폰 — 해당 월 1일 기준 레벨로 1회 발급 */
  function issueMonthly() {
    loadS();
    var mk = monthKey();
    if (S.monthly[mk]) return { issued: 0, already: true };
    var lv = levelInfo().lv, total = 0, list = [];
    (CFG.rewards.monthly_coupons || []).forEach(function (t) {
      if (lv >= num(t.min_lv, 99)) { total += Math.max(0, num(t.count, 0)); list.push(t.label); }
    });
    var exp = mk + '-31';
    for (var i = 0; i < total; i++) {
      S.coupons.push({ id: 'M' + i + '-' + mk, name: list[0] || '월별 쿠폰', kind: 'monthly', code: couponCode(),
        at: new Date().toISOString(), exp: exp, used: false, note: '레벨 혜택 · 매장·아카데미 확인 후 적용' });
    }
    S.monthly[mk] = total;
    saveS();
    return { issued: total, already: false };
  }
  function couponCode() {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 4; i++) s += abc[Math.floor(Math.random() * abc.length)];
    return 'PARIS-' + s;
  }
  function redeem(id) {
    loadS();
    var c = (CFG.rewards.coupons || []).filter(function (x) { return x.id === id; })[0];
    if (!c) return { ok: false, why: 'none' };
    if (S.points < c.cost) return { ok: false, why: 'short', need: c.cost - S.points };
    S.points -= c.cost;
    var cp = { id: c.id + '-' + Date.now(), name: c.name, kind: 'redeem', code: couponCode(),
      at: new Date().toISOString(), exp: '', used: false, note: c.note || '' };
    S.coupons.push(cp);
    S.log.push({ at: new Date().toISOString(), kind: 'redeem', pts: -c.cost, reason: c.name });
    saveS();
    return { ok: true, coupon: cp };
  }

  /* 초대장 */
  function inviteInfo() {
    loadS();
    var lv = levelInfo().lv, bonus = 0;
    var b = (CFG.rewards.invite && CFG.rewards.invite.bonus_by_level) || {};
    Object.keys(b).forEach(function (k) { if (lv >= num(k, 99)) bonus = num(b[k], 0); });
    var quota = num((CFG.rewards.invite || {}).quota, 5) + bonus;
    var left = Math.max(0, quota - (S.invitesUsed || 0));
    return { quota: quota, used: S.invitesUsed || 0, left: left, bonus: bonus, ok: S.invitesOk || 0 };
  }
  function inviteLink() {
    loadS();
    var u = new URL(location.href);
    var base = u.origin + u.pathname.replace(/[^/]*$/, '');
    return base + '?ref=' + encodeURIComponent(S.code);
  }
  function acceptInvite() {
    loadS();
    if (!S.ref || S.ref === S.code || S.seenRef === S.ref) return { ok: false, why: 'self-or-done' };
    S.seenRef = S.ref;
    var r = addPoints('invite_accepted', '초대받고 첫 행동');
    saveS();
    return r;
  }
  function useInvite(onSuccess) {
    loadS();
    var info = inviteInfo();
    if (info.left <= 0) return { ok: false, why: 'quota' };
    if (onSuccess === false) return { ok: false, why: 'denied' };
    S.invitesUsed = (S.invitesUsed || 0) + 1;
    S.invitesOk = (S.invitesOk || 0) + 1;
    var r = addPoints('invite_success', '초대 성공');
    saveS();
    return { ok: true, points: r.pts, left: inviteInfo().left };
  }

  /* 금칙어 */
  function clean(txt) {
    var t = String(txt || '');
    var bad = (CFG.ratings.banned_words || []).filter(function (w) { return t.indexOf(w) >= 0; });
    return { ok: bad.length === 0, words: bad };
  }

  /* 별점 — 집계분은 /data/ratings.json */
  function loadRatings() {
    return fetch(DATA_BASE + 'ratings.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('x'); return r.json(); })
      .then(function (j) {
        if (!j || typeof j !== 'object') return null;
        var hidden = (CFG.ratings.hidden_reviews || []);
        if (!Array.isArray(j.reviews)) j.reviews = [];
        /* 숨김 항목은 평균·건수·분포에서도 빼고 다시 계산한다 */
        var sub = {}, subN = 0;
        j.reviews.forEach(function (rv) {
          if (hidden.indexOf(rv.id) >= 0) { sub[rv.stars] = (sub[rv.stars] || 0) + 1; subN++; }
        });
        if (subN) {
          var d = j.distribution || {};
          Object.keys(sub).forEach(function (st) { d[st] = Math.max(0, Number(d[st] || 0) - sub[st]); });
          j.distribution = d;
          j.count = Math.max(0, Number(j.count || 0) - subN);
          var sum = 0, n = 0;
          Object.keys(d).forEach(function (st) { sum += Number(st) * Number(d[st] || 0); n += Number(d[st] || 0); });
          j.average = n ? Math.round((sum / n) * 10) / 10 : null;
          j.hiddenApplied = subN;
        }
        j.reviews = j.reviews.filter(function (rv) { return hidden.indexOf(rv.id) < 0; });
        return j;
      })
      .catch(function () { return null; });
  }
  function submitRating(stars, text, nick) {
    loadS();
    stars = Math.max(1, Math.min(5, Math.round(num(stars, 0))));
    var chk = clean(text);
    if (!chk.ok) return { ok: false, why: 'banned', words: chk.words };
    var rv = { id: 'local-' + Date.now(), stars: stars, text: String(text || '').slice(0, 200),
      nick: String(nick || '').slice(0, 12) || '익명', at: new Date().toISOString(), local: true };
    S.reviews.push(rv);
    var a = addPoints('rating', '별점 남기기');
    if (rv.text) { var b = addPoints('review', '한 줄 후기'); if (b.ok) a.pts += b.pts; }
    saveS();
    return { ok: true, review: rv, points: a.pts };
  }
  function removeRating(id) {
    loadS();
    S.reviews = S.reviews.filter(function (r) { return r.id !== id; });
    saveS();
  }

  /* 의견 */
  function submitFeedback(cat, text, nick) {
    loadS();
    var chk = clean(text);
    if (!chk.ok) return { ok: false, why: 'banned' };
    var it = { id: 'f-' + Date.now(), cat: cat || 'etc', text: String(text || '').slice(0, 200),
      nick: String(nick || '').slice(0, 12) || '익명', at: new Date().toISOString(), status: '접수' };
    S.feedback.push(it);
    var r = addPoints('feedback', '의견 보내기');
    saveS();
    return { ok: true, item: it, points: r.pts };
  }
  function setFeedbackStatus(id, status) {
    loadS();
    var it = null;
    S.feedback.forEach(function (x) { if (x.id === id) it = x; });
    if (!it) return null;
    it.status = status;
    if (status === '채택') addPoints('feedback_adopt', '의견 채택');
    if (status === '반영됨') addPoints('feedback_live', '의견 반영');
    if (status === '검토 중') addPoints('feedback_pass', '의견 검토 통과');
    saveS();
    return it;
  }

  /* 공유 */
  function share(opts) {
    opts = opts || {};
    /* 주소 뿌리는 지금 열린 주소에서 알아낸다 — GitHub Pages 는 /jiyu-keycap-studio/ 아래,
       넷리파이(파리스KR)는 루트에서 서빙한다(2026-12-01). */
    var SITE_ROOT = location.pathname.indexOf('/jiyu-keycap-studio/') === 0 ? '/jiyu-keycap-studio/' : '/';
    var url = opts.url || (location.origin + SITE_ROOT);
    var text = opts.text || (CFG.rewards.share && CFG.rewards.share.message) || '파리 스튜디오';
    if (navigator.share) {
      return navigator.share({ title: opts.title || '파리 스튜디오', text: text, url: url })
        .then(function () { return { ok: true, how: 'share', points: addPoints('share', '공유하기').pts }; })
        .catch(function () { return { ok: false, how: 'share' }; });
    }
    var ok = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {}
    return Promise.resolve({ ok: ok, how: ok ? 'copy' : 'manual', url: url,
      points: ok ? addPoints('share', '공유하기').pts : 0 });
  }

  window.Paris = {
    ready: ready,
    cfg: function () { return CFG; },
    cfgOk: function () { return CFG_OK; },
    state: loadS,
    save: saveS,
    addPoints: addPoints,
    pointsToday: pointsToday,
    level: levelInfo,
    issueMonthly: issueMonthly,
    redeem: redeem,
    invite: inviteInfo,
    inviteLink: inviteLink,
    acceptInvite: acceptInvite,
    useInvite: useInvite,
    loadRatings: loadRatings,
    rating: submitRating,
    removeRating: removeRating,
    feedback: submitFeedback,
    feedbackStatus: setFeedbackStatus,
    share: share,
    clean: clean,
    today: today,
    monthKey: monthKey
  };
})();
