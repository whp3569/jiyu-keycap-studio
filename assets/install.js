/* ==========================================================================
   PARIS STUDIO — 홈 화면에 추가 (v7.2 · 2026-11-30)
   v7.2: 단추 클릭을 캐처 단계에서 받는다 — <summary> 안 단추의 stopPropagation 에
         막혀 /cafe/ 이용 안내 띠의 '홈 화면에 추가'가 무반응이었다.
   문구는 data/install.config.json 한 곳에서 읽는다(배너·시트·/app/ 설명 공통).
   분기: 안드로이드(1탭 네이티브) / 아이폰 사파리(3단계) / 아이폰 다른 브라우저(사파리로 열기)
        / PC(휴대폰으로 열기 안내, 배너 숨김)
   · 이미 홈 화면에서 열고 있으면 숨김 · '다시 보지 않기' 30일
   ========================================================================== */
(function () {
  'use strict';
  var LS_HIDE = 'paris-install-hide-until';
  var LS_DONE = 'paris-install-done';
  var deferred = null;
  var sheet = null;
  var CFG = null;

  var FALLBACK = {
    android: { badge: '안드로이드', title: '홈 화면에 추가', line: '안드로이드 폰은 이 버튼 하나면 돼요.', button: '홈 화면에 추가', fallback: '크롬 오른쪽 위 ⋮ → ‘앱 설치’를 눌러 주세요.' },
    ios: { badge: '아이폰', title: '아이폰은 세 단계예요', line: '아이폰은 애플 정책상 사파리에서 아래 3단계가 필요해요.', steps: ['아래 공유 버튼', '‘홈 화면에 추가’', '오른쪽 ‘추가’'] },
    iosOther: { badge: '아이폰', title: '사파리로 열어 주세요', line: '아이폰에서는 사파리로 열어야 홈 화면에 추가할 수 있어요.', inapp: '오른쪽 위 점 3개 → ‘다른 브라우저로 열기’에서 사파리를 골라 주세요.', safari: '사파리로 열기', copy: '주소 복사' },
    pc: { badge: 'PC', title: '휴대폰으로 열어 주세요', line: '휴대폰으로 열면 홈 화면에 추가할 수 있어요.', copy: '주소 복사' },
    common: { more: '자세히 보기', again: '다시 보지 않기', close: '닫기', installed: '이미 홈 화면에서 열고 계세요' }
  };

  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function prefix() {
    /* currentScript에 기대지 않는다(비동기 로드 시 null). 사이트 루트 기준 경로를 직접 계산. */
    var s = (document.currentScript && document.currentScript.src) || '';
    if (s) {
      var m = s.match(/^(.*?)\/assets\/install\.js/);
      if (m) return m[1] + '/';
    }
    var p = location.pathname.replace(/\/jiyu-keycap-studio/, '');
    var segs = p.split('/').filter(function (x) { return x !== ''; });
    var depth = segs.length;
    /* 마지막 칸이 파일 이름이면(예: /cafe/game.html) 그 파일은 폴더가 아니므로 한 단계 뺀다 */
    if (segs.length && segs[segs.length - 1].indexOf('.') > -1) depth -= 1;
    return '../'.repeat(Math.max(0, depth));
  }
  function standalone() {
    try {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true ||
        (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches);
    } catch (e) { return false; }
  }
  function uaInfo() {
    var ua = navigator.userAgent || '';
    var iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var android = /Android/i.test(ua) && !iOS;
    var safari = !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua) && /Safari/.test(ua) && iOS;
    var inapp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.test(ua);
    var touch = (navigator.maxTouchPoints || 0) > 1;
    var pc = !iOS && !android && !touch;
    return { iOS: iOS, android: android, safari: safari, inapp: inapp, pc: pc };
  }
  function kindOf() {
    var d = uaInfo();
    if (d.iOS) return d.safari ? 'ios' : 'iosOther';
    if (d.android) return 'android';
    return 'pc';
  }
  function suppressed() {
    if (read(LS_DONE) === '1') return true;
    var until = parseInt(read(LS_HIDE) || '0', 10);
    return until > Date.now();
  }
  function hideAll() {
    var b = document.getElementById('__instBar');
    if (b) b.remove();
    if (sheet) { sheet.remove(); sheet = null; }
  }
  function t(k) { var c = CFG || FALLBACK; return c[k] || FALLBACK[k] || {}; }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { note('주소를 복사했어요'); }).catch(fallbackCopy);
    } else fallbackCopy();
    function fallbackCopy() {
      try {
        var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); note('주소를 복사했어요');
      } catch (e) { note('길게 눌러 복사해 주세요: ' + text); }
    }
  }
  function note(msg) {
    var n = document.createElement('div');
    n.textContent = msg;
    n.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:9999;background:#33242C;color:#fff;' +
      'font:700 12px/1.4 -apple-system,sans-serif;padding:10px 15px;border-radius:11px;max-width:86%;text-align:center';
    document.body.appendChild(n);
    setTimeout(function () { n.remove(); }, 2600);
  }

  /* ---------- 시트 ---------- */
  var ICON_SHARE = '<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true"><rect x="9" y="16" width="30" height="24" rx="6" fill="none" stroke="#33242C" stroke-width="2.6"/><path d="M24 30V9M24 9l-6 6M24 9l6 6" fill="none" stroke="#33242C" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_ADD = '<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true"><rect x="9" y="9" width="30" height="30" rx="8" fill="none" stroke="#33242C" stroke-width="2.6"/><path d="M24 17v14M17 24h14" stroke="#33242C" stroke-width="2.6" stroke-linecap="round"/></svg>';
  var ICON_BTN = '<svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true"><rect x="6" y="14" width="36" height="16" rx="8" fill="#B4577A"/><text x="24" y="25.5" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff" font-family="sans-serif">추가</text><path d="M24 34v6" stroke="#33242C" stroke-width="2.6" stroke-linecap="round"/></svg>';

  function step(n, icon, label) {
    return '<div style="border:1px solid rgba(180,87,122,.22);border-radius:14px;padding:10px 8px;text-align:center;background:#fff">' +
      '<div style="display:flex;justify-content:center">' + icon + '</div>' +
      '<div style="font:800 10px/1 -apple-system,sans-serif;color:#B4577A;margin:8px 0 3px">' + n + '단계</div>' +
      '<div style="font-size:11px;color:#4A3A44;font-weight:700;line-height:1.35">' + label + '</div></div>';
  }
  function badge(text) {
    return '<span style="display:inline-block;font:800 10px/1 -apple-system,sans-serif;letter-spacing:.06em;color:#8F4162;' +
      'border:1px solid rgba(180,87,122,.3);border-radius:999px;padding:4px 8px;margin-left:6px;background:#fff">' + text + '</span>';
  }

  function sheetBody(kind, url) {
    var c = t(kind), more = (t('common').more || '자세히 보기');
    var btn = 'width:100%;height:48px;margin-top:8px;border:0;border-radius:12px;font:800 14px/1 -apple-system,sans-serif;cursor:pointer';
    var sec = 'width:100%;height:44px;margin-top:6px;border:1px solid rgba(180,87,122,.3);border-radius:12px;background:#fff;color:#4A3A44;font:800 13px/1 -apple-system,sans-serif;cursor:pointer';
    var head = '<h2 style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;font-weight:800;font-size:22px;margin:6px 0 4px;color:#33242C">' + c.title + badge(c.badge) + '</h2>' +
      '<p style="font-size:12.5px;color:#7A6470;line-height:1.55;margin:0 0 14px">' + c.line + '</p>';
    var body = '';
    if (kind === 'ios') {
      body = '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">' +
        step(1, ICON_SHARE, c.steps[0]) + step(2, ICON_ADD, c.steps[1]) + step(3, ICON_BTN, c.steps[2]) + '</div>' +
        '<button id="__instDo" type="button" style="' + btn + ';background:linear-gradient(160deg,#C56687,#8F4162);color:#fff">' + more + '</button>';
    } else if (kind === 'iosOther') {
      body = '<p style="font-size:11.5px;color:#7A6470;background:#FFF7F2;border:1px solid rgba(180,87,122,.25);border-radius:11px;padding:10px 11px;line-height:1.6;margin:0 0 10px">' + (uaInfo().inapp ? c.inapp : c.line) + '</p>' +
        '<button id="__instSafari" type="button" style="' + btn + ';background:linear-gradient(160deg,#C56687,#8F4162);color:#fff">' + c.safari + '</button>' +
        '<button id="__instCopy" type="button" style="' + sec + '">' + c.copy + '</button>' +
        '<button id="__instDo" type="button" style="' + sec + ';border:0;color:#8F4162">' + more + '</button>';
    } else if (kind === 'android') {
      body = (deferred ? '' : '<p style="font-size:11.5px;color:#8A4A33;background:#FFF6F2;border:1px solid #F0CDBD;border-radius:11px;padding:10px 11px;line-height:1.6;margin:0 0 10px">' + (c.fallback || '') + '</p>') +
        '<button id="__instGo" type="button" style="' + btn + ';background:linear-gradient(160deg,#C56687,#8F4162);color:#fff">' + c.button + '</button>';
    } else {
      body = '<button id="__instCopy" type="button" style="' + btn + ';background:linear-gradient(160deg,#C56687,#8F4162);color:#fff">' + c.copy + '</button>' +
        '<button id="__instDo" type="button" style="' + sec + '">' + more + '</button>';
    }
    return head + body +
      '<button id="__instClose" type="button" style="width:100%;height:42px;margin-top:6px;border:0;background:none;color:#9A8790;font:700 12px/1 -apple-system,sans-serif;cursor:pointer">' + (t('common').close || '닫기') + '</button>' +
      '<button id="__instNever" type="button" style="width:100%;height:36px;border:0;background:none;color:#B9A7B0;font:700 11px/1 -apple-system,sans-serif;cursor:pointer">' + (t('common').again || '다시 보지 않기') + '</button>';
  }

  function openSheet(kind) {
    if (sheet) return;
    kind = kind || kindOf();
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    sheet = document.createElement('div');
    sheet.id = '__instSheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', '홈 화면에 추가하는 방법');
    sheet.style.cssText = 'position:fixed;inset:0;z-index:9990;background:rgba(30,20,28,.42);display:flex;align-items:flex-end;justify-content:center;' +
      (reduce ? '' : 'opacity:0;transition:opacity .18s;');
    sheet.innerHTML = '<div style="width:100%;max-width:520px;max-height:88vh;overflow:auto;background:#FFFDF8;border-radius:22px 22px 0 0;' +
      'padding:18px 18px calc(18px + env(safe-area-inset-bottom));box-shadow:0 -14px 40px -18px rgba(60,20,45,.5);' +
      (reduce ? '' : 'transform:translateY(12px);transition:transform .2s') + '" id="__instCard">' +
      '<div style="width:40px;height:4px;border-radius:2px;background:#E4D5DE;margin:0 auto 12px"></div>' +
      sheetBody(kind, location.href) + '</div>';
    document.body.appendChild(sheet);
    if (!reduce) requestAnimationFrame(function () { sheet.style.opacity = '1'; var c = document.getElementById('__instCard'); if (c) c.style.transform = 'none'; });
    var close = document.getElementById('__instClose');
    if (close) close.onclick = closeSheet;
    document.getElementById('__instNever').onclick = function () {
      store(LS_HIDE, String(Date.now() + 30 * 864e5));
      hideAll();
    };
    var go = document.getElementById('__instGo');
    if (go) go.onclick = function () { closeSheet(); nativePrompt(); };
    var sf = document.getElementById('__instSafari');
    if (sf) sf.onclick = function () {
      try { location.href = 'x-safari-' + location.href; } catch (e) {}
      setTimeout(function () { copyText(location.href); }, 400);
    };
    var cp = document.getElementById('__instCopy');
    if (cp) cp.onclick = function () { copyText(location.href); };
    var doMore = document.getElementById('__instDo');
    if (doMore) doMore.onclick = function () { closeSheet(); location.href = prefix() + 'app/#install'; };
    sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
    document.addEventListener('keydown', escClose);
  }
  function closeSheet() {
    if (!sheet) return;
    sheet.remove(); sheet = null;
    document.removeEventListener('keydown', escClose);
  }
  function escClose(e) { if (e.key === 'Escape') closeSheet(); }

  /* ---------- 배너 ---------- */
  /* 아래 띠 자리에 페이지가 이미 쓰는 누를 것(좋아요 줄·곡 줄)이 걸려 있으면 띠를 띄우지 않는다.
     /piano/·/cafe/game.html 처럼 화면 높이가 고정된 앱 페이지는 스크롤로도 비켜날 수 없어,
     손님이 좋아요를 누르면 설치 안내가 대신 열렸다(2026-11-30 · B-2026-11-30-02).
     두 페이지 모두 설정 패널에 '홈 화면에 추가 · 방법 보기'가 있어 설치 길은 남아 있다. */
  function bandTaken(b) {
    var r = b.getBoundingClientRect();
    var sc = null;
    var el0 = document.querySelector('.cf-scroll');
    if (el0 && el0.scrollHeight > el0.clientHeight + 4) sc = el0;
    var room = sc ? (sc.scrollHeight - sc.clientHeight - sc.scrollTop)
                  : (document.documentElement.scrollHeight - window.innerHeight - window.scrollY);
    if (room > r.height + 8) return false;         /* 스크롤로 비켜날 수 있으면 그대로 띄운다 */
    var els = document.querySelectorAll('a[href],button,[role=button],input,select,summary');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (b.contains(el) || el.id === '__instX') continue;
      var cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      var e = el.getBoundingClientRect();
      if (e.height < 10 || e.width < 10) continue;
      var inter = Math.min(e.bottom, r.bottom) - Math.max(e.top, r.top);
      if (inter >= e.height * 0.45) return true;
    }
    return false;
  }
  function banner() {
    var kind = kindOf();
    if (kind === 'pc') return;                     /* PC에는 설치 배너를 띄우지 않는다 */
    /* 페이지가 자기 설치 안내(#cfInstall 등)를 이미 쓰면 배너를 겹쳐 띄우지 않는다 */
    if (document.getElementById('cfInstall')) return;
    var c = t(kind);
    var b = document.createElement('div');
    b.id = '__instBar';
    b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9980;padding:10px 12px calc(10px + env(safe-area-inset-bottom));' +
      'background:rgba(255,253,248,.97);border-top:1px solid rgba(180,87,122,.22);display:flex;align-items:center;gap:10px;' +
      'font-family:-apple-system,"Apple SD Gothic Neo",sans-serif;box-shadow:0 -10px 30px -22px rgba(60,20,45,.5);transition:transform .2s';
    var label = kind === 'ios' ? '아이폰은 3단계' : (kind === 'iosOther' ? '아이폰은 사파리에서' : '안드로이드는 1탭');
    b.innerHTML =
      '<img src="' + prefix() + 'icons/icon-192.png" alt="" width="36" height="36" style="border-radius:9px;flex:none">' +
      '<div style="min-width:0;flex:1"><b style="display:block;font-size:12.5px;color:#33242C">' + c.title + badge(c.badge) + '</b>' +
      '<span style="display:block;font-size:10.5px;color:#7A6470">' + label + '</span></div>' +
      '<button type="button" data-install style="flex:none;height:36px;padding:0 12px;border:0;border-radius:10px;background:linear-gradient(160deg,#C56687,#8F4162);color:#fff;font:800 12px/1 -apple-system,sans-serif;cursor:pointer">' + (kind === 'ios' ? '방법 보기' : '열기') + '</button>' +
      '<button type="button" id="__instX" aria-label="닫기" style="flex:none;width:30px;height:30px;border:0;background:none;color:#9A8790;font-size:16px;cursor:pointer">✕</button>';
    document.body.appendChild(b);
    var bottomInset = 0;
    Array.prototype.forEach.call(document.querySelectorAll('.cf-foot,.cf-menu,.cf-tabs,.tabbar,.bottomnav,.k6-menu,.k6-kb,.ps-tabs,.ps-bottom,.mk-scope .tabs'), function (el) {
      var r = el.getBoundingClientRect();
      if (!r.height) return;
      /* 화면 아래쪽에 붙은 메뉴·푸터 줄은 한 덩어리로 보고 그 위에 배너를 띄운다 */
      if (r.top > window.innerHeight * 0.55) {
        bottomInset = Math.max(bottomInset, Math.round(window.innerHeight - r.top));
      }
    });
    if (bottomInset) b.style.bottom = bottomInset + 'px';
    if (bandTaken(b)) { b.remove(); return; }       /* 누를 것을 덮으면 띠를 띄우지 않는다 */
    document.getElementById('__instX').onclick = function () { store(LS_HIDE, String(Date.now() + 30 * 864e5)); hideAll(); };
    function scroller() {
      var el = document.querySelector('.cf-scroll');
      return (el && el.scrollHeight > el.clientHeight + 4) ? el : null;
    }
    function reserve() {
      var h = b.getBoundingClientRect().height || 0;
      var sc = scroller();
      var extra = h + bottomInset + 18;
      if (sc) sc.style.paddingBottom = extra + 'px';
      else document.body.style.paddingBottom = h ? extra + 'px' : '';
    }
    reserve();
    window.addEventListener('resize', reserve);
    var last = 0;
    function onScroll() {
      var sc = scroller();
      var y = sc ? sc.scrollTop : window.scrollY;
      var atEnd = sc ? (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 8)
                     : (window.innerHeight + window.scrollY >= document.body.scrollHeight - 8);
      if (atEnd || (y > 60 && y > last)) b.style.transform = 'translateY(135%)';
      else if (sc || y < last || y <= 60) b.style.transform = 'none';
      last = y;
    }
    (scroller() || window).addEventListener('scroll', onScroll, { passive: true });
    var foot = document.querySelector('.cf-foot, .cf-menu, footer, .foot, .sitefoot');
    if (foot && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (rows) {
        rows.forEach(function (r) { if (r.isIntersecting) b.style.transform = 'translateY(135%)'; });
      }, { root: scroller(), rootMargin: '0px 0px -20px 0px' }).observe(foot);
    }
  }

  /* ---------- 실행 ---------- */
  function nativePrompt() {
    if (deferred && deferred.prompt) {
      deferred.prompt();
      deferred.userChoice && deferred.userChoice.then(function (ch) {
        if (ch && ch.outcome === 'accepted') { store(LS_DONE, '1'); hideAll(); }
        deferred = null;
      });
      return true;
    }
    return false;
  }
  function trigger() {
    if (standalone()) { hideAll(); return; }
    var kind = kindOf();
    if (kind === 'android' && nativePrompt()) return;
    openSheet(kind);
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
  });
  window.addEventListener('appinstalled', function () {
    store(LS_DONE, '1');
    hideAll();
  });

  function boot() {
    if (standalone()) { store(LS_DONE, '1'); return; }
    /* 캡처 단계에서 받는다 — '홈 화면에 추가' 단추가 <summary> 안에 있으면
       카드의 onclick(=stopPropagation)이 먼저 먹어 이 안내가 아예 열리지 않았다
       (2026-11-30, /cafe/ 이용 안내 띠 단추가 무반응이던 원인). */
    document.addEventListener('click', function (e) {
      var t2 = e.target && e.target.closest ? e.target.closest('[data-install]') : null;
      if (!t2) return;
      e.preventDefault();
      e.stopPropagation();
      trigger();
    }, true);
    var done = function () {
      if (!suppressed()) setTimeout(banner, 900);
    };
    fetch(prefix() + 'data/install.config.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j) CFG = j; })
      .catch(function () {})
      .then(done);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.ParisInstall = { open: trigger, isStandalone: standalone, kind: kindOf, info: uaInfo, config: function () { return CFG; } };
})();
