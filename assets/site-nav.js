/* PARIS STUDIO — 사이트 지도(단일 출처 data/nav.json) 렌더
   쓰는 곳: 전 페이지 공통 푸터([data-nav-footer]) · 메인 둘러보기([data-explore]) · /links/([data-links-full])
   같은 data/nav.json 을 읽으므로 세 곳의 링크가 어긋나지 않는다. */
(function () {
  'use strict';
  var SITE = 'https://whp3569.github.io/jiyu-keycap-studio/';
  var script = document.currentScript;
  var BASE = script && script.src ? script.src.replace(/assets\/site-nav\.js.*$/, '') : '../';
  var DATA = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }
  function full(href) { return SITE + String(href).replace(/^\//, ''); }

  /* ---------------- 공통 푸터 ---------------- */
  function footer(host) {
    if (!host || host.querySelector('[data-nav-done]')) return;
    var box = document.createElement('div');
    box.setAttribute('data-nav-done', '1');
    box.style.cssText = 'flex-basis:100%;margin-top:12px;padding-top:12px;border-top:1px solid rgba(180,87,122,.16);text-align:left';
    var html = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(148px,1fr));gap:12px 16px">';
    DATA.groups.forEach(function (g) {
      html += '<div><b style="display:block;font-size:10.5px;letter-spacing:.06em;color:#8F4162;margin-bottom:5px">' + esc(g.name) + '</b>';
      g.items.forEach(function (it) {
        html += '<a href="' + BASE + esc(it.href) + '" style="display:flex;flex-direction:column;justify-content:center;min-height:44px;font-size:11px;color:#4A3A44;font-weight:700;line-height:1.45;text-decoration:none;padding:2px 0">' +
          esc(it.name) + '<span style="display:block;font-weight:500;color:#8E7C88;font-size:10px;line-height:1.45">' + esc(it.desc) + '</span></a>';
      });
      html += '</div>';
    });
    html += '</div>';
    html += '<div style="margin-top:10px"><a href="' + BASE + 'links/" style="display:flex;align-items:center;justify-content:center;gap:6px;min-height:48px;width:auto;box-sizing:border-box;' +
      'padding:0 14px;border-radius:12px;background:#8F4162;color:#fff;font-size:12.5px;font-weight:800;text-decoration:none">전체 메뉴 — 이 한 장만 공유</a></div>';
    box.innerHTML = html;
    host.appendChild(box);
  }

  /* ---------------- 메인 둘러보기 ----------------
     순서·문구·개수는 모두 data/nav.json 한 곳에서 온다.
     접힌 상태에서도 그룹 제목 + 개수는 다 보이고, 카드는 위에서 12장까지. */
  var XP_LIMIT = 12;
  function explore(host) {
    if (!host || host.querySelector('[data-nav-done]')) return;
    host.setAttribute('data-nav-done', '1');
    var groups = DATA.groups.filter(function (g) { return g.explore !== false; });
    var total = groups.reduce(function (n, g) { return n + g.items.length; }, 0);
    var shown = 0, hidden = 0;
    var html = '<div class="xp-head"><h2>둘러보기</h2>' +
      '<p>매장에서 쓰는 화면과 영업 도구, 모두 <b>' + total + '개</b></p></div>';
    groups.forEach(function (g, gi) {
      var vis = [], rest = [];
      g.items.forEach(function (it) {
        if (g.pin || shown < XP_LIMIT) { if (!g.pin) shown++; vis.push(it); } else { hidden++; rest.push(it); }
      });
      html += '<section class="xp-grp" data-grp="' + gi + '">' +
        '<div class="xp-gh"><b>' + esc(g.name) + '</b><span class="xp-n">' + g.items.length + '</span>' +
        '<em>' + esc(g.line) + '</em></div>' +
        '<div class="xp-grid">';
      vis.forEach(function (it) {
        html += '<a class="xp-card" href="' + BASE + esc(it.href) + '"><b>' + esc(it.name) + '</b><span>' + esc(it.desc) + '</span></a>';
      });
      rest.forEach(function (it) {
        html += '<a class="xp-card" data-extra="' + gi + '" style="display:none" href="' + BASE + esc(it.href) + '"><b>' + esc(it.name) + '</b><span>' + esc(it.desc) + '</span></a>';
      });
      html += '</div>';
      if (vis.length === 0) html += '<p class="xp-fold">' + g.items.length + '개 — 더 보기에서 열립니다.</p>';
      html += '</section>';
    });
    if (hidden > 0) {
      html += '<button class="xp-more" type="button" data-more="1">더 보기 (' + hidden + '개 더)</button>';
    }
    host.innerHTML = html;
    var btn = host.querySelector('[data-more]');
    if (btn) btn.addEventListener('click', function () {
      var open = btn.getAttribute('data-open') === '1';
      Array.prototype.forEach.call(host.querySelectorAll('[data-extra]'), function (a) { a.style.display = open ? 'none' : 'flex'; });
      Array.prototype.forEach.call(host.querySelectorAll('.xp-fold'), function (p) { p.style.display = open ? '' : 'none'; });
      btn.setAttribute('data-open', open ? '0' : '1');
      btn.textContent = open ? '더 보기 (' + hidden + '개 더)' : '접기';
    });
  }

  /* ---------------- /links/ 전체 목록 ---------------- */
  function linksPage(host) {
    if (!host) return;
    var html = '';
    DATA.groups.forEach(function (g) {
      html += '<section class="lk-grp"><h2>' + esc(g.name) + '</h2><p class="lk-line">' + esc(g.line) + '</p><ul>';
      g.items.forEach(function (it) {
        var u = full(it.href);
        html += '<li class="lk-row"><div class="lk-tx"><a class="lk-u" href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(u) + '</a>' +
          '<b class="lk-n">' + esc(it.name) + '</b><span class="lk-d">' + esc(it.desc) + '</span></div>' +
          '<button class="lk-cp" type="button" data-url="' + esc(u) + '">복사</button></li>';
      });
      html += '</ul></section>';
    });
    host.innerHTML = html;
    Array.prototype.forEach.call(host.querySelectorAll('.lk-cp'), function (b) {
      b.addEventListener('click', function () {
        var url = b.dataset.url;
        var ok = function () {
          b.classList.add('on'); b.textContent = '복사됨';
          setTimeout(function () { b.classList.remove('on'); b.textContent = '복사'; }, 1700);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok).catch(fb);
        else fb();
        function fb() {
          try {
            var ta = document.createElement('textarea'); ta.value = url; ta.style.cssText = 'position:fixed;opacity:0';
            document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); ok();
          } catch (e) {}
        }
      });
    });
    var cnt = document.getElementById('lkCount');
    if (cnt) cnt.textContent = '주소 ' + host.querySelectorAll('.lk-row').length + '개 · 모두 열립니다';
  }

  function drawQr() {
    var cv = document.querySelector('[data-links-qr]');
    if (!cv || typeof qrcode !== 'function') return;
    var m = qrcode(0, 'M'); m.addData(SITE + 'links/'); m.make();
    var n = m.getModuleCount(), quiet = 4, total = n + quiet * 2;
    var px = 320; cv.width = px; cv.height = px;
    var g = cv.getContext('2d'), cell = px / total;
    g.fillStyle = '#fff'; g.fillRect(0, 0, px, px);
    g.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
      if (m.isDark(r, c)) g.fillRect(Math.round((c + quiet) * cell), Math.round((r + quiet) * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }

  /* ---------------- 공통 UI 기준(토큰) + 하단 탭 ----------------
     두 라인(말랑 키캡 / 파리 피아노) · 공모전 · 문의를 같은 자리에 둔다.
     앱형 화면(게임·데모·사원증)은 <html data-notabs> 로 뺀다. */
  function ensureUiCss() {
    if (document.querySelector('link[data-ps-ui]')) return;
    var l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = BASE + 'assets/paris-ui.css'; l.setAttribute('data-ps-ui', '1');
    document.head.appendChild(l);
  }
  /* 사이트의 '홈'은 파리 카페 홈(/cafe/) 하나 — 스튜디오 첫 화면(/)은 '브랜드'다.
     (현욱 님 지시 2026-11-29 · docs/site-concept.md) */
  var TABS = [
    { href: 'cafe/', name: '카페 홈', ic: '☕', match: /^\/cafe(\/|$)/ },
    { href: 'keycap/', name: '말랑 키캡', ic: '◍', match: /^\/keycap(\/|$)/ },
    { href: 'piano/', name: '파리 피아노', ic: '♪', match: /^\/piano(\/|$)/ },
    { href: 'event/', name: '이벤트', ic: '🎁', match: /^\/event(\/|$)/ },
    { href: 'contest/', name: '공모전', ic: '★', match: /^\/contest(\/|$)/ },
    { href: 'contact/', name: '문의', ic: '✉', match: /^\/contact(\/|$)/ }
  ];
  function runTabs() {
    if (document.documentElement.hasAttribute('data-notabs')) return;
    if (document.querySelector('.ps-tabs')) return;
    /* 페이지가 자기 하단 고정 바(.ps-bottom)를 쓰면 사이트 탭은 넣지 않는다.
       둘 다 bottom:0 고정이라 겹쳐서 페이지 바(상담 신청·전화)가 가려진다. (2026-11-29) */
    if (document.querySelector('.ps-bottom')) return;
    var path = location.pathname.replace(/^\/jiyu-keycap-studio/, '') || '/';
    /* 앱처럼 화면을 다 쓰는 곳 — 상단 뒤로가기만 쓴다 */
    if (/^\/(piano|cafe|clover|multicam|board|shop|contract\/print|qr)(\/|$)/.test(path)) return;
    if (/^\/(badge|s|feedback)(\/|$)/.test(path)) return;
    var nav = document.createElement('nav');
    nav.className = 'ps-tabs';
    nav.setAttribute('aria-label', '주요 화면');
    var html = '';
    TABS.forEach(function (t) {
      var on = t.match.test(path);
      html += '<a href="' + BASE + t.href + '"' + (on ? ' aria-current="page"' : '') + '>' +
        '<i aria-hidden="true">' + t.ic + '</i><span>' + t.name + '</span></a>';
    });
    nav.innerHTML = html;
    document.body.appendChild(nav);
    document.body.classList.add('ps-has-tabs');
  }

  /* 상단 '카페 홈' 버튼 — 모든 페이지에서 /cafe/로 바로. 로고 이미지도 클릭 가능하게. */
  function isAppPage() {
    var path = location.pathname.replace(/^\/jiyu-keycap-studio/, '') || '/';
    return /^\/(piano|cafe|clover|multicam|board|shop|contract\/print|qr|kiosk)(\/|$)/.test(path);
  }
  function runHome() {
    /* 앱처럼 화면을 다 쓰는 페이지는 자기 헤더가 있다 — '홈' 글자를 끼워 넣지 않는다 */
    if (isAppPage()) return;
    ['.top', '.bd-top', '.foot'].forEach(function (sel) {
      var hosts = [].slice.call(document.querySelectorAll(sel)).filter(function (h) {
        /* 카드 배지(.pk-badge.top)처럼 class에 top/foot이 섞인 요소는 건드리지 않는다 (v7.4) */
        if (!/^(HEADER|DIV|FOOTER|NAV|SECTION)$/.test(h.tagName)) return false;
        if (h.closest('.pk-th, .pk-card, .pt-slide')) return false;
        return true;
      });
      var host = hosts[0];
      if (!host || host.querySelector('[data-pnav-home]')) return;
      /* 이미 '홈' 링크가 있는 페이지(새 허브·라인 페이지)는 겹쳐 넣지 않는다 */
      var hasHome = Array.prototype.some.call(host.querySelectorAll('a'), function (a) {
        var t = (a.textContent || '').replace(/\s+/g, ' ').trim();
        return t === '카페 홈' || t === '홈';
      });
      if (hasHome) return;
      var a = document.createElement('a');
      a.href = BASE + 'cafe/';
      a.setAttribute('data-pnav-home', '1');
      a.textContent = '☕ 카페 홈';
      a.style.cssText = 'font-weight:800;text-decoration:none;display:inline-flex;align-items:center';
      host.insertBefore(a, host.firstChild);
    });
    Array.prototype.forEach.call(document.querySelectorAll('img[src$="logo-paris-serif.svg"]'), function (img) {
      var a = img.closest('a');
      if (a) { a.href = BASE; return; }
      var wrap = document.createElement('a');
      wrap.href = BASE;
      img.parentNode.insertBefore(wrap, img);
      wrap.appendChild(img);
    });
  }

  /* 상단 안내 바 — 모든 일반 페이지에 같은 한 줄. 앱형 화면은 자기 바가 있다. */
  function runShellBar() {
    if (document.documentElement.hasAttribute('data-nobar')) return;
    if (document.querySelector('.ps-bar, .store-bar, [data-ps-bar]')) return;
    if (isAppPage()) return;
    var path = location.pathname.replace(/^\/jiyu-keycap-studio/, '') || '/';
    if (/^\/(contract\/print|studio\.html|assets\/)/.test(path)) return;
    var bar = document.createElement('div');
    bar.className = 'ps-bar';
    bar.setAttribute('role', 'note');
    bar.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:36px;padding:6px 12px;' +
      'background:#FFF6F2;border-bottom:1px solid #F0CDBD;color:#8A4A33;font-size:11px;font-weight:800;' +
      'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;letter-spacing:-.1px;' +
      'box-sizing:border-box;width:100%;position:relative;z-index:5';
    var span = document.createElement('span');
    span.style.cssText = 'font-weight:600;color:#A9765E;font-size:10.5px';
    span.textContent = '가격·일정은 기준 확인 중 — 매장에서 확정합니다';
    var a = document.createElement('a');
    a.href = BASE + 'contact/';
    a.style.cssText = 'color:#8F4162;font-weight:800;text-decoration:none;margin-left:auto;white-space:nowrap';
    a.textContent = '상담 ›';
    bar.appendChild(document.createTextNode('파리(PARIS) 목동점 · 주문·결제는 매장에서'));
    bar.appendChild(span);
    bar.appendChild(a);
    document.body.insertBefore(bar, document.body.firstChild);
  }

  /* 불러오지 못했을 때 — 화면이 텅 비어 '고장난 사이트'로 보이지 않게
     한 줄 안내와 전체 메뉴 링크를 남긴다. (2026-11-30) */
  function fallback(host, msg) {
    if (!host) return;
    host.innerHTML = '<div class="ps-empty"><b>' + msg + '</b>' +
      '<span>잠시 뒤 다시 열거나, 아래 전체 메뉴에서 바로 찾아가실 수 있어요.</span>' +
      '<a href="' + BASE + 'links/">전체 메뉴 열기</a></div>';
  }

  function run() {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', runShellBar);
    else runShellBar();
    fetch(BASE + 'data/nav.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j) throw new Error('nav.json 없음');
        DATA = j;
        var f = document.querySelector('[data-nav-footer]');
        if (f) footer(f);
        var e = document.querySelector('[data-explore]');
        if (e) explore(e);
        var l = document.querySelector('[data-links-full]');
        if (l) { linksPage(l); drawQr(); }
      })
      .catch(function () {
        fallback(document.querySelector('[data-explore]'), '둘러보기를 불러오지 못했어요');
        fallback(document.querySelector('[data-links-full]'), '메뉴 목록을 불러오지 못했어요');
      });
  }
  function boot() { ensureUiCss(); runHome(); runTabs(); run(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.ParisNav = { data: function () { return DATA; }, full: full };
})();
