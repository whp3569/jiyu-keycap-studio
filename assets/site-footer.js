/* PARIS STUDIO — 공통 법적 푸터 (v7.0)
   페이지마다 다른 푸터 위에 '법적 정보 블록'을 같은 모양으로 붙인다.
   값은 data/site.config.json 에서만 읽고, 비어 있는 항목은 그리지 않는다.
   v7.9.1 — 공식 채널(인스타그램·X) '준비 중' 회색 칩. 주소는 지어내지 않고,
   누르면 '곧 열립니다' 안내만 띄운다. 다른 채널은 넣지 않는다(2026-11-29 지시). */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&]/g, function (c) { return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]; }); }
  /* 채널 두 개만 — 계정이 생기면 url 만 채우면 된다. */
  var SNS = [
    {
      id: 'instagram', name: '인스타그램',
      msg: '인스타그램 공식 채널을 준비하고 있어요. 곧 열립니다.',
      icon: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg>'
    },
    {
      id: 'x', name: 'X',
      msg: 'X 공식 채널을 준비하고 있어요. 곧 열립니다.',
      icon: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.4l-5-6.5L5.9 22H2.8l7.3-8.3L1.6 2H8l4.5 6L18.9 2zm-1.1 18h1.7L7.1 3.7H5.3L17.8 20z"/></svg>'
    }
  ];
  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('__sns-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = '__sns-toast';
      t.setAttribute('role', 'status');
      t.setAttribute('aria-live', 'polite');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2800);
  }
  function wireSns() {
    var box = document.getElementById('__legal');
    if (!box || box.getAttribute('data-sns') === '1') return;
    box.setAttribute('data-sns', '1');
    syncDark(box);
    try {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mq.addEventListener) mq.addEventListener('change', function () { syncDark(box); });
    } catch (e) {}
    box.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.__sns-b') : null;
      if (!b || !box.contains(b)) return;
      var m = SNS.filter(function (s) { return s.id === b.getAttribute('data-sns'); })[0];
      if (m) toast(m.msg);
    });
  }
  /* 다크 모드는 dark.css 를 쓰는 페이지에만 실제로 걸린다(page 마다 다름).
     그래서 prefers-color-scheme 만 믿지 않고, 바탕색이 진짜 어두울 때만 칩 색을 바꿉는다. */
  function isDarkPage() {
    var e = document.body;
    while (e) {
      var c = getComputedStyle(e).backgroundColor;
      var m = c && c.match(/[\d.]+/g);
      if (m && (m.length < 4 || parseFloat(m[3]) > 0.5)) {
        return (0.2126 * +m[0] + 0.7152 * +m[1] + 0.0722 * +m[2]) < 110;
      }
      e = e.parentElement;
    }
    return false;
  }
  function syncDark(box) {
    var dark = false;
    try { dark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches && isDarkPage()); } catch (e) {}
    if (dark) box.className += ' __dark'; else box.className = box.className.replace(/\s*__dark/, '');
  }
  function render(c) {
    var host = document.querySelector('footer, .foot, .sitefoot, [data-site-footer]');
    if (!host) return;
    if (document.getElementById('__legal')) return;
    var rows = [];
    rows.push('상호 ' + esc(c.legal_name || c.name) + ' · 대표 ' + esc(c.ceo));
    if (c.biz_no) rows.push('사업자등록번호 ' + esc(c.biz_no));
    if (c.address) rows.push('주소 ' + esc(c.address));
    if (c.hours) rows.push('운영 ' + esc(c.hours));
    if (c.phone) rows.push('영업·문의 <a href="tel:' + esc(String(c.phone).replace(/[^0-9+]/g,'')) + '" style="color:#8F4162;font-weight:800">' + esc(c.phone) + '</a>');
    if (c.email) rows.push('메일 <a href="mailto:' + esc(c.email) + '" style="color:#8F4162;font-weight:700">' + esc(c.email) + '</a>');
    rows.push('<a href="' + prefix() + 'contact/">문의 남기기</a>');
    var box = document.createElement('div');
    box.id = '__legal';
    box.style.cssText = 'flex-basis:100%;margin-top:10px;padding-top:10px;border-top:1px solid rgba(180,87,122,.16);' +
      'font-size:10.5px;line-height:1.75;color:#7A6470;text-align:left';
    box.innerHTML =
      '<div style="margin-bottom:6px"><img src="' + prefix() + 'assets/logo-paris-serif.svg" alt="PARIS STUDIO" width="150" height="34" style="display:block;opacity:.9"></div>' +
      '<div class="__info">' + rows.join(' <span style="opacity:.4">·</span> ') + '</div>' +
      '<div class="__lg" style="margin-top:2px;display:flex;gap:4px 10px;flex-wrap:wrap">' +
        '<a href="' + prefix() + 'privacy/" style="color:#8F4162;font-weight:700">개인정보처리방침</a>' +
        '<a href="' + prefix() + 'terms/" style="color:#8F4162;font-weight:700">이용약관</a>' +
        '<a href="' + prefix() + 'credits/" style="color:#8F4162;font-weight:700">사진·글 사용 안내</a>' +
        '<a href="' + prefix() + 'careers/" style="color:#8F4162;font-weight:700">영업 파트너 등록</a>' +
        '<a href="' + prefix() + 'badge/" style="color:#8F4162;font-weight:700">명함</a>' +
        '<a href="' + prefix() + 'partners/" style="color:#8F4162;font-weight:700">담당자 확인</a>' +
        '<a href="' + prefix() + 'join/" style="color:#8F4162;font-weight:700">내 명함 만들기</a>' +
        '<a href="' + prefix() + 'links/" style="color:#8F4162;font-weight:700">전체 메뉴</a>' +
        '<a href="' + prefix() + 'about/greeting/" style="color:#8F4162;font-weight:700">대표 인사</a>' +
      '</div>' +
      '<div class="__sns" role="group" aria-label="공식 채널"><span class="__sns-k">공식 채널</span>' +
        SNS.map(function (s) {
          return '<button type="button" class="__sns-b" data-sns="' + s.id + '" title="' + esc(s.name) + ' 공식 채널 준비 중">' +
            s.icon + '<span>' + esc(s.name) + '</span><i>준비 중</i></button>';
        }).join('') +
      '</div>' +
      '<div style="margin-top:6px">© 2026 PARIS STUDIO. All rights reserved. 이 사이트의 글·사진·영상·화면은 무단 전재·재배포할 수 없습니다.</div>';
    if (!document.getElementById('__legal-css')) {
      var st = document.createElement('style'); st.id = '__legal-css';
      /* 손가락 44px — 겹치지 않게. 예전에는 margin:-13px 로 줄 간격을 18px에 맞췄는데,
         그러면 이웃 줄의 링크 상자가 서로를 덮어 가운데를 눌러도 옆 링크가 잡혔다(2026-11-29 B-tap). */
      st.textContent = '#__legal .__lg a{display:inline-flex;align-items:center;min-height:44px;margin:0;padding:0 4px}' +
        '#__legal .__lg{margin-top:-6px;row-gap:0}' +
        '#__legal .__info > a{display:inline-flex;align-items:center;min-height:40px;margin:0;padding:0 2px;vertical-align:middle}' +
        /* 공식 채널 — 꺼진 단추 느낌의 회색 칩. 글자는 대비 4.5:1 이상(크림 배경 기준). */
        '#__legal .__sns{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px}' +
        '#__legal .__sns-k{font-size:10px;font-weight:800;color:#7A6470;letter-spacing:.02em}' +
        '#__legal .__sns-b{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:38px;padding:0 12px;margin:0;' +
          'border:1px dashed rgba(158,143,166,.7);border-radius:999px;background:rgba(158,143,166,.10);' +
          'color:#5F5468;font:inherit;font-size:11.5px;font-weight:800;letter-spacing:-.2px;line-height:1.2;' +
          'cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .15s ease,border-color .15s ease}' +
        /* 칩은 38px지만 손가락 닿는 면적은 44px — 규격(터치 최소)을 넘겨 둔다 */
        '#__legal .__sns-b::before{content:"";position:absolute;left:0;right:0;top:50%;height:44px;transform:translateY(-50%)}' +
        '#__legal .__sns-b svg{flex:none;opacity:.9}' +
        '#__legal .__sns-b i{font-style:normal;font-size:10px;font-weight:700;color:#6E6274;' +
          'border-left:1px solid rgba(158,143,166,.5);padding-left:6px;margin-left:1px;white-space:nowrap}' +
        '#__legal .__sns-b:hover{background:rgba(158,143,166,.18);border-color:rgba(158,143,166,.9)}' +
        '#__legal .__sns-b:active{background:rgba(158,143,166,.24)}' +
        '#__legal .__sns-b:focus-visible{outline:2px solid #B4577A;outline-offset:2px}' +
        '#__sns-toast{position:fixed;left:50%;bottom:calc(74px + env(safe-area-inset-bottom));transform:translate(-50%,8px);' +
          'z-index:95;max-width:calc(100vw - 36px);padding:10px 15px;border-radius:12px;background:#33242C;color:#FFF9F0;' +
          'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;font-size:12px;font-weight:700;' +
          'line-height:1.5;letter-spacing:-.2px;text-align:center;box-shadow:0 10px 26px -10px rgba(50,30,40,.6);' +
          'opacity:0;pointer-events:none;transition:opacity .18s ease,transform .18s ease}' +
        '#__sns-toast.on{opacity:1;transform:translate(-50%,0)}' +
        '@media (min-width:900px){#__sns-toast{bottom:28px}}' +
        '#__legal.__dark .__sns-k{color:#A99CA4}' +
        '#__legal.__dark .__sns-b{color:#E8DEE5;border-color:rgba(255,235,225,.3);background:rgba(255,255,255,.06)}' +
        '#__legal.__dark .__sns-b i{color:#CFC2CA;border-left-color:rgba(255,235,225,.26)}';
      document.head.appendChild(st);
    }
    host.appendChild(box);
    wireSns();
    var nav = document.createElement('div');
    nav.setAttribute('data-nav-footer', '1');
    nav.style.cssText = 'flex-basis:100%';
    host.appendChild(nav);
    if (!document.querySelector('script[src$="site-nav.js"]')) {
      var sc = document.createElement('script');
      sc.src = prefix() + 'assets/site-nav.js';
      document.body.appendChild(sc);
    }
    if (!document.querySelector('script[src$="counter.js"]')) {
      var ct = document.createElement('script');
      ct.src = prefix() + 'assets/counter.js';
      document.body.appendChild(ct);
    }
  }
  function prefix() {
    var s = document.querySelector('script[src$="site-footer.js"]');
    return s ? s.src.replace(/assets\/site-footer\.js.*$/, '') : '../';
  }
  function run() {
    var s = document.querySelector('script[src$="site-footer.js"]');
    var base = s ? s.src.replace(/assets\/site-footer\.js.*$/, '') : '../';
    fetch(base + 'data/site.config.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (c) { if (c) render(c); }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
