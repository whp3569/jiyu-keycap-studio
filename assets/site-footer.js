/* PARIS STUDIO — 공통 법적 푸터 (v7.0)
   페이지마다 다른 푸터 위에 '법적 정보 블록'을 같은 모양으로 붙인다.
   값은 data/site.config.json 에서만 읽고, 비어 있는 항목은 그리지 않는다. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&]/g, function (c) { return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]; }); }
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
      '<div>' + rows.join(' <span style="opacity:.4">·</span> ') + '</div>' +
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
      '<div style="margin-top:6px">© 2026 PARIS STUDIO. All rights reserved. 이 사이트의 글·사진·영상·화면은 무단 전재·재배포할 수 없습니다.</div>';
    if (!document.getElementById('__legal-css')) {
      var st = document.createElement('style'); st.id = '__legal-css';
      st.textContent = '#__legal .__lg a{display:inline-flex;align-items:center;min-height:44px;padding:0 4px}' +
        '#__legal .__lg{margin-top:-6px}' +
        '#__legal > div > a{display:inline-flex;align-items:center;min-height:44px;margin:-13px 0;padding:0 2px}';
      document.head.appendChild(st);
    }
    host.appendChild(box);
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
