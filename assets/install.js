/* ==========================================================================
   PARIS STUDIO — 홈 화면에 추가 (v7.0)
   · 이미 홈 화면에서 열고 있으면 안내를 숨긴다.
   · Android/Chrome: beforeinstallprompt 를 잡아 두었다가 버튼 한 번에 네이티브 창.
   · iOS: 원터치가 없으므로 3단계 바텀시트(공유 → 홈 화면에 추가 → 추가).
   · '다시 보지 않기' 30일, 설치 감지 시 영구 숨김. 배너는 스크롤하면 내려간다.
   ========================================================================== */
(function () {
  'use strict';
  var LS_HIDE = 'paris-install-hide-until';
  var LS_DONE = 'paris-install-done';
  var deferred = null;
  var sheet = null;

  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function standalone() {
    try {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true ||
        (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches);
    } catch (e) { return false; }
  }
  function ios() {
    var ua = navigator.userAgent || '';
    var iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
    return iOS && safari;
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

  /* ---------- 바텀시트 ---------- */
  var ICON_SHARE = '<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><rect x="9" y="16" width="30" height="24" rx="6" fill="none" stroke="#33242C" stroke-width="2.6"/><path d="M24 30V9M24 9l-6 6M24 9l6 6" fill="none" stroke="#33242C" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_ADD = '<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><rect x="9" y="9" width="30" height="30" rx="8" fill="none" stroke="#33242C" stroke-width="2.6"/><path d="M24 17v14M17 24h14" stroke="#33242C" stroke-width="2.6" stroke-linecap="round"/></svg>';
  var ICON_BTN = '<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><rect x="6" y="14" width="36" height="16" rx="8" fill="#B4577A"/><text x="24" y="25.5" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff" font-family="sans-serif">추가</text><path d="M24 34v6" stroke="#33242C" stroke-width="2.6" stroke-linecap="round"/></svg>';

  function openSheet() {
    if (sheet) return;
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    sheet = document.createElement('div');
    sheet.id = '__instSheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', '홈 화면에 추가하는 방법');
    sheet.style.cssText = 'position:fixed;inset:0;z-index:9990;background:rgba(30,20,28,.42);display:flex;align-items:flex-end;justify-content:center;' +
      (reduce ? '' : 'opacity:0;transition:opacity .18s;');
    sheet.innerHTML =
      '<div style="width:100%;max-width:520px;max-height:88vh;overflow:auto;background:#FFFDF8;border-radius:22px 22px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom));' +
      'box-shadow:0 -14px 40px -18px rgba(60,20,45,.5);' + (reduce ? '' : 'transform:translateY(12px);transition:transform .2s') + '" id="__instCard">' +
      '<div style="width:40px;height:4px;border-radius:2px;background:#E4D5DE;margin:0 auto 12px"></div>' +
      '<div style="font:800 11px/1 -apple-system,sans-serif;letter-spacing:.14em;color:#8F4162">ADD TO HOME SCREEN</div>' +
      '<h2 style="font-family:Jua,-apple-system,sans-serif;font-weight:400;font-size:23px;margin:6px 0 4px;color:#33242C">세 번만 누르면 끝나요</h2>' +
      '<p style="font-size:12px;color:#7A6470;line-height:1.55;margin-bottom:14px">Safari에서 아래 순서대로 하면 홈 화면에 아이콘이 생깁니다.</p>' +
      '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">' +
        step('1', ICON_SHARE, '아래 공유 버튼') +
        step('2', ICON_ADD, '‘홈 화면에 추가’') +
        step('3', ICON_BTN, '오른쪽 ‘추가’') +
      '</div>' +
      '<button id="__instClose" type="button" style="width:100%;height:48px;margin-top:16px;border:0;border-radius:12px;background:linear-gradient(160deg,#C56687,#8F4162);color:#fff;font:800 14px/1 -apple-system,sans-serif">닫기</button>' +
      '<button id="__instNever" type="button" style="width:100%;height:40px;margin-top:6px;border:0;background:none;color:#9A8790;font:700 12px/1 -apple-system,sans-serif">다시 보지 않기</button>' +
      '</div>';
    document.body.appendChild(sheet);
    lockScroll(true);
    var bar0 = document.getElementById('__instBar');
    if (bar0) bar0.style.visibility = 'hidden';
    if (!reduce) requestAnimationFrame(function () { sheet.style.opacity = '1'; var c = document.getElementById('__instCard'); if (c) c.style.transform = 'none'; });
    document.getElementById('__instClose').onclick = closeSheet;
    document.getElementById('__instNever').onclick = function () {
      store(LS_HIDE, String(Date.now() + 30 * 864e5));
      hideAll();
    };
    sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
    document.addEventListener('keydown', escClose);
  }
  function step(n, icon, label) {
    return '<div style="border:1px solid rgba(180,87,122,.22);border-radius:14px;padding:10px 8px;text-align:center;background:#fff">' +
      '<div style="display:flex;justify-content:center">' + icon + '</div>' +
      '<div style="font:800 10px/1 -apple-system,sans-serif;color:#B4577A;margin:8px 0 3px">STEP ' + n + '</div>' +
      '<div style="font-size:11px;color:#4A3A44;font-weight:700;line-height:1.35">' + label + '</div></div>';
  }
  function closeSheet() {
    if (!sheet) return;
    sheet.remove(); sheet = null;
    document.removeEventListener('keydown', escClose);
    lockScroll(false);
    var bar = document.getElementById('__instBar');
    if (bar && !suppressed()) bar.style.visibility = '';
  }
  var lockedAt = 0;
  function lockScroll(on) {
    try {
      if (on) {
        lockedAt = window.scrollY;
        document.body.style.position = 'fixed';
        document.body.style.top = (-lockedAt) + 'px';
        document.body.style.left = '0';
        document.body.style.right = '0';
        document.body.style.width = '100%';
        document.body.style.overflow = 'hidden';
      } else {
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.left = '';
        document.body.style.right = '';
        document.body.style.width = '';
        document.body.style.overflow = '';
        window.scrollTo(0, lockedAt);
      }
    } catch (e) {}
  }
  function escClose(e) { if (e.key === 'Escape') closeSheet(); }

  /* ---------- 배너 ---------- */
  function banner() {
    var b = document.createElement('div');
    b.id = '__instBar';
    b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9980;padding:10px 12px calc(10px + env(safe-area-inset-bottom));' +
      'background:rgba(255,253,248,.97);border-top:1px solid rgba(180,87,122,.22);display:flex;align-items:center;gap:10px;' +
      'font-family:-apple-system,"Apple SD Gothic Neo",sans-serif;box-shadow:0 -10px 30px -22px rgba(60,20,45,.5);transition:transform .2s';
    b.innerHTML =
      '<img src="' + prefix() + 'icons/icon-192.png" alt="" width="36" height="36" style="border-radius:9px;flex:none">' +
      '<div style="min-width:0;flex:1"><b style="display:block;font-size:12.5px;color:#33242C">홈 화면에 추가</b>' +
      '<span style="display:block;font-size:10.5px;color:#7A6470">앱처럼 한 번에 열려요</span></div>' +
      '<button type="button" data-install style="flex:none;height:36px;padding:0 12px;border:0;border-radius:10px;background:linear-gradient(160deg,#C56687,#8F4162);color:#fff;font:800 12px/1 -apple-system,sans-serif">추가</button>' +
      '<button type="button" id="__instX" aria-label="닫기" style="flex:none;width:30px;height:30px;border:0;background:none;color:#9A8790;font-size:16px">✕</button>';
    document.body.appendChild(b);
    /* 화면 맨 아래에 붙은 하단 바(카페·게임)가 있으면 그 위에 얹는다 */
    var bottomInset = 0;
    Array.prototype.forEach.call(document.querySelectorAll('.cf-foot,.cf-menu,.tabbar,.bottomnav,.k6-menu,.k6-kb'), function (el) {
      var r = el.getBoundingClientRect();
      if (!r.height) return;
      if (r.bottom >= window.innerHeight - 2 && r.top > window.innerHeight * 0.55) {
        bottomInset = Math.max(bottomInset, Math.round(window.innerHeight - r.top));
      }
    });
    if (bottomInset) b.style.bottom = bottomInset + 'px';
    document.getElementById('__instX').onclick = function () { store(LS_HIDE, String(Date.now() + 30 * 864e5)); hideAll(); };
    /* 스크롤 컨테이너 찾기 — 카페는 .cf-scroll 안에서 스크롤한다 */
    function scroller() {
      var el = document.querySelector('.cf-scroll');
      if (el && el.scrollHeight > el.clientHeight + 4) return el;
      return null;
    }
    function reserve() {
      var h = b.getBoundingClientRect().height || 0;
      var sc = scroller();
      var extra = h + bottomInset + 18;
      if (sc) sc.style.paddingBottom = extra + 'px';
      else document.body.style.paddingBottom = h ? (extra) + 'px' : '';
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
        rows.forEach(function (r) {
          if (r.isIntersecting) b.style.transform = 'translateY(135%)';
        });
      }, { root: scroller(), rootMargin: '0px 0px -20px 0px' }).observe(foot);
    }
  }

  function prefix() {
    var s = document.currentScript && document.currentScript.src || '';
    return s ? s.replace(/assets\/install\.js.*$/, '') : '../';
  }

  /* ---------- 실행 ---------- */
  function trigger() {
    if (standalone()) { hideAll(); return; }
    if (deferred && deferred.prompt) {
      deferred.prompt();
      deferred.userChoice && deferred.userChoice.then(function (c) {
        if (c && c.outcome === 'accepted') { store(LS_DONE, '1'); hideAll(); }
        deferred = null;
      });
      return;
    }
    openSheet();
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
    /* 이미 홈 화면에서 열고 있으면 아무것도 띄우지 않는다 */
    if (standalone()) { store(LS_DONE, '1'); return; }
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-install]') : null;
      if (t) { e.preventDefault(); trigger(); }
    });
    if (!suppressed()) setTimeout(banner, 900);
    /* iOS 시트는 사용자가 버튼을 눌렀을 때만 */
    if (ios()) { /* 시트는 trigger()에서 열린다 */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.ParisInstall = { open: trigger, isStandalone: standalone, isIOS: ios };
})();
