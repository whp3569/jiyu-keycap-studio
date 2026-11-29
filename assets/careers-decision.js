/* PARIS STUDIO — 지원서 1차 자동 판정 (참고값)
   · 접수 화면(/careers/)과 운영자 화면(/careers/admin/)이 같은 규칙을 쓴다.
   · 근거는 지원서에 적힌 것만 본다. 나이·성별·출신 같은 항목은 받지도 않는다.
   · 최종 판정(합격·불합격)은 사람이 운영자 화면에서 한다. 자동값은 참고값이다.
   · 규칙 값은 data/careers.config.json 의 decision 에서 바꾼다(없으면 아래 기본값). */
(function () {
  'use strict';
  var CFG_URL = (function () {
    var s = document.currentScript || document.querySelector('script[src$="careers-decision.js"]');
    return s && s.src ? s.src.replace(/assets\/careers-decision\.js.*$/, '') + 'data/careers.config.json' : '../data/careers.config.json';
  })();

  var D = {
    regions: ['서울', '경기', '목동', '양천', '강서', '강남', '마포', '서초', '송파', '영등포', '부천', '일산', '수원', '성남', '분당', '안양', '용인', '고양', '김포'],
    keywords: ['영업', '매장', '판매', '서비스', '사장', '가게', '제안', '접객', '외식', '프랜차이즈', '유통', 'B2B', 'b2b'],
    careerPattern: '(\\d{1,2})\\s*년',
    spam: ['광고', '홍보', '대출', '카지노', '바카라', '토토', 'http://', 'https://', '텔레그램', '비트코인']
  };
  var cfg = null, listeners = [], loading = false;

  function fromConfig(c) {
    var d = (c && c.decision) || {};
    return {
      regions: Array.isArray(d.regions) && d.regions.length ? d.regions : D.regions,
      keywords: Array.isArray(d.keywords) && d.keywords.length ? d.keywords : D.keywords,
      careerPattern: d.career_pattern || D.careerPattern,
      spam: Array.isArray(d.spam) && d.spam.length ? d.spam : D.spam
    };
  }
  function rule() { return cfg ? fromConfig(cfg) : D; }

  function digits(s) { return String(s == null ? '' : s).replace(/[^0-9]/g, ''); }

  /* judge(지원서) → { decision:'pass'|'hold'|'reject', reason:'한 줄 근거', code }
     code — 규칙 이름(운영자 화면·알림 메일에서 함께 보여 준다) */
  function judge(app) {
    app = app || {};
    var r = rule();
    var name = String(app.name || '').trim();
    var phone = digits(app.phone);
    var email = String(app.email || '').trim();
    var area = String(app.area || '').trim();
    var intro = String(app.intro || '').trim();

    /* ── reject: 명백히 쓸 수 없는 지원서 ───────────────────── */
    if (phone.length < 8) return { decision: 'reject', code: 'phone', reason: '연락처 자릿수가 모자랍니다' };
    if (!name) return { decision: 'reject', code: 'name', reason: '이름이 비어 있습니다' };
    if (name.replace(/\s/g, '').length >= 2 && /^(.)\1+$/.test(name.replace(/\s/g, ''))) {
      return { decision: 'reject', code: 'name_repeat', reason: '이름이 같은 글자 반복입니다' };
    }
    for (var i = 0; i < r.spam.length; i++) {
      if (intro.toLowerCase().indexOf(String(r.spam[i]).toLowerCase()) >= 0) {
        return { decision: 'reject', code: 'spam', reason: '한 줄 소개에 광고·도배로 보이는 말이 있습니다' };
      }
    }
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return { decision: 'hold', code: 'email', reason: '이메일이 없거나 형식이 맞지 않아 사람이 확인해야 합니다' };
    }

    /* ── pass: 지역 + 경험 단서 ──────────────────────────────── */
    var inRegion = r.regions.filter(function (x) { return area.indexOf(x) >= 0; })[0] || '';
    var kw = r.keywords.filter(function (k) { return intro.toLowerCase().indexOf(String(k).toLowerCase()) >= 0; })[0] || '';
    var years = intro.match(new RegExp(r.careerPattern));
    if (inRegion && (kw || years)) {
      return {
        decision: 'pass', code: 'fit',
        reason: '활동 지역(' + area + ')이 서울·경기 권역이고, 소개에 ' + (kw ? "'" + kw + "' 경험" : (years[1] + '년 경력')) + '이 적혀 있습니다'
      };
    }

    /* ── hold: 나머지는 사람이 본다 ──────────────────────────── */
    if (!area) return { decision: 'hold', code: 'area', reason: '활동 가능 지역이 비어 있어 사람이 확인해야 합니다' };
    if (!kw && !years) return { decision: 'hold', code: 'intro', reason: '영업·매장 경험 단서가 없어 사람이 확인해야 합니다' };
    return { decision: 'hold', code: 'region', reason: '활동 지역(' + area + ')이 서울·경기 밖이라 사람이 확인해야 합니다' };
  }

  function ready(fn) {
    if (cfg) { try { fn(cfg); } catch (e) {} return; }
    if (typeof fn === 'function') listeners.push(fn);
    if (loading) return;
    loading = true;
    fetch(CFG_URL, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { cfg = j || {}; })
      .catch(function () { cfg = {}; })
      .then(function () {
        loading = false;
        var ls = listeners.slice(); listeners.length = 0;
        ls.forEach(function (f) { try { f(cfg); } catch (e) {} });
      });
  }

  window.ParisDecision = {
    judge: judge,
    ready: ready,
    cfg: function () { return cfg; },
    rule: rule,
    labels: { pass: '통과 참고', hold: '사람 확인', reject: '부적합 참고' }
  };
})();
