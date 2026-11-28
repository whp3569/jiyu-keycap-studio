/* PARIS STUDIO — 오늘의 미션 · 출석 · 레벨 (v7.3)
   ------------------------------------------------------------
   · 화면에 보이는 숫자는 셋뿐: 오늘 점수 / 레벨 / 연속 출석일
   · 미션 3개(출석 +5 · 한 판 +10 · 구경 +5) = 하루 최대 20점
   · 50점마다 1레벨(최대 10) — 말랑이 표정·색만 바뀜. 상점·재화 구매 없음
   · 저장은 localStorage 한 곳. 계정·서버 저장 없음(그런 척도 하지 않음)
   쓰는 곳: / · /keycap/ · /piano/  (같은 값을 같은 요소로 표시)
*/
(function () {
  'use strict';
  var KEY = 'paris_mission_v1';
  var DAY_POINTS = { attend: 5, play: 10, browse: 5 };
  var CAP = 20;
  var MAX_LV = 10;
  var PER_LV = 50;
  var listeners = [];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function prevDayKey() { var d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); }

  var S = null;

  function blankDay(d) { return { d: d, attend: 0, play: 0, browse: 0, cards: [] }; }

  function load() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { o = null; }
    if (!o || typeof o !== 'object') o = { v: 1, total: 0, last: '', streak: 0, day: blankDay(dayKey()) };
    if (!o.day || typeof o.day !== 'object') o.day = blankDay(dayKey());
    if (!Array.isArray(o.day.cards)) o.day.cards = [];
    if (typeof o.total !== 'number' || !isFinite(o.total)) o.total = 0;
    if (typeof o.streak !== 'number' || !isFinite(o.streak)) o.streak = 0;
    return o;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
  }
  function todayScore() {
    var t = 0;
    if (S.day.attend) t += DAY_POINTS.attend;
    if (S.day.play) t += DAY_POINTS.play;
    if (S.day.browse) t += DAY_POINTS.browse;
    return Math.min(CAP, t);
  }
  function levelOf(total) { return Math.max(1, Math.min(MAX_LV, 1 + Math.floor(total / PER_LV))); }

  function add(points) {
    var before = levelOf(S.total);
    var room = CAP - todayScore();
    var give = Math.max(0, Math.min(points, room));
    S.total += give;
    save();
    var after = levelOf(S.total);
    emit({ added: give, levelUp: after > before, level: after });
    return give;
  }

  function emit(extra) {
    var st = state();
    if (extra) for (var k in extra) st[k] = extra[k];
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](st); } catch (e) {} }
    try {
      window.dispatchEvent(new CustomEvent('pm:change', { detail: st }));
    } catch (e) {}
    return st;
  }

  function state() {
    return {
      today: todayScore(),
      level: levelOf(S.total),
      streak: S.streak || 0,
      total: S.total,
      missions: { attend: !!S.day.attend, play: !!S.day.play, browse: !!S.day.browse },
      cards: (S.day.cards || []).slice(),
      done: !!(S.day.attend && S.day.play && S.day.browse)
    };
  }

  /* 그날 첫 방문 = 출석 +5, 연속 출석일 갱신 */
  function visit() {
    var today = dayKey();
    if (S.day.d !== today) S.day = blankDay(today);
    if (S.last !== today) {
      S.streak = (S.last === prevDayKey()) ? (S.streak || 0) + 1 : 1;
      S.last = today;
      S.day.attend = 1;
      save();
      add(DAY_POINTS.attend);
    } else {
      save();
    }
    emit();
  }

  /* 파리 피아노에서 1곡 완주 — 판 수가 아니라 완주만 인정, 하루 1회 */
  function completeSong(opt) {
    if (opt && opt.practice) return state();
    if (!S.day.play) { S.day.play = 1; save(); add(DAY_POINTS.play); }
    return emit();
  }

  /* 말랑 키캡 카드 열기 — 같은 날 서로 다른 카드 3개면 +5 */
  function openCard(id) {
    if (!id) return state();
    var cards = S.day.cards || (S.day.cards = []);
    if (cards.indexOf(String(id)) < 0) {
      cards.push(String(id));
      save();
      if (cards.length >= 3 && !S.day.browse) {
        S.day.browse = 1;
        save();
        add(DAY_POINTS.browse);
        return emit();
      }
    }
    return emit();
  }

  /* ---------------- 화면 그리기 ---------------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]; }); }

  function mount(host) {
    if (!host || host.getAttribute('data-pm-ready')) return;
    host.setAttribute('data-pm-ready', '1');
    host.className = (host.className ? host.className + ' ' : '') + 'pm';
    host.innerHTML =
      '<div class="pm-head">' +
        '<div class="pm-face" data-lv="1" aria-hidden="true"><i class="eye l"></i><i class="eye r"></i>' +
        '<i class="blush l"></i><i class="blush r"></i><i class="mouth"></i></div>' +
        '<div class="pm-nums">' +
          '<span>오늘<b data-pm="today">0</b>점</span><span class="pm-sep"></span>' +
          '<span>레벨<b data-pm="level">1</b></span><span class="pm-sep"></span>' +
          '<span>연속<b data-pm="streak">1</b>일</span>' +
        '</div>' +
        '<button class="pm-toggle" type="button" aria-expanded="true">미션 접기</button>' +
      '</div>' +
      '<ul class="pm-list">' +
        '<li data-m="attend"><span class="box"></span><span class="t">출석</span><em>그날 처음 오면 자동</em><b class="pt">+5</b></li>' +
        '<li data-m="play"><span class="box"></span><span class="t">한 판</span><em>파리 피아노 1곡 완주</em><b class="pt">+10</b></li>' +
        '<li data-m="browse"><span class="box"></span><span class="t">구경</span><em>말랑 키캡 카드 3개 열기</em><b class="pt">+5</b></li>' +
      '</ul>' +
      '<div class="pm-foot"><span class="pm-done">오늘 완료</span><span class="pm-note">이 기기에만 저장됩니다 · 하루 최대 20점</span></div>';
    var btn = host.querySelector('.pm-toggle');
    if (btn) btn.addEventListener('click', function () {
      var on = host.classList.toggle('collapsed');
      btn.setAttribute('aria-expanded', String(!on));
      btn.textContent = on ? '미션 보기' : '미션 접기';
    });
    if (host.hasAttribute('data-collapsed')) {
      host.classList.add('collapsed');
      if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.textContent = '미션 보기'; }
    }
    paint(host);
    listeners.push(function () { paint(host); });
  }

  function paint(host) {
    var st = state();
    host.className = host.className.replace(/\s*is-done/g, '') + (st.done ? ' is-done' : '');
    var t = host.querySelector('[data-pm="today"]'), l = host.querySelector('[data-pm="level"]'), s = host.querySelector('[data-pm="streak"]');
    if (t) t.textContent = String(st.today);
    if (l) l.textContent = String(st.level);
    if (s) s.textContent = String(st.streak);
    var face = host.querySelector('.pm-face');
    if (face) face.setAttribute('data-lv', String(st.level));
    ['attend', 'play', 'browse'].forEach(function (k) {
      var li = host.querySelector('li[data-m="' + k + '"]');
      if (li) li.classList.toggle('on', !!st.missions[k]);
    });
  }

  function mountAll() {
    var nodes = document.querySelectorAll('[data-missions]');
    for (var i = 0; i < nodes.length; i++) mount(nodes[i]);
  }

  /* 같은 기기의 다른 탭에서 바뀌면 같이 갱신 */
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) { S = load(); emit(); }
  });

  function init() {
    S = load();
    visit();
    mountAll();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.ParisMission = {
    state: state,
    completeSong: completeSong,
    openCard: openCard,
    mount: mount,
    on: function (fn) { listeners.push(fn); },
    reset: function () { try { localStorage.removeItem(KEY); } catch (e) {} S = load(); visit(); },
    key: KEY
  };
})();
