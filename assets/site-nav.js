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
        html += '<a href="' + BASE + esc(it.href) + '" style="display:block;font-size:11px;color:#4A3A44;font-weight:700;line-height:1.5;text-decoration:none">' +
          esc(it.name) + '<span style="display:block;font-weight:500;color:#8E7C88;font-size:10px;line-height:1.45">' + esc(it.desc) + '</span></a>';
      });
      html += '</div>';
    });
    html += '</div>';
    html += '<div style="margin-top:10px"><a href="' + BASE + 'links/" style="display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;' +
      'border-radius:10px;background:#8F4162;color:#fff;font-size:11.5px;font-weight:800;text-decoration:none">주소 모음 — 이 한 장만 공유</a></div>';
    box.innerHTML = html;
    host.appendChild(box);
  }

  /* ---------------- 메인 둘러보기 ---------------- */
  function explore(host) {
    if (!host || host.querySelector('[data-nav-done]')) return;
    host.setAttribute('data-nav-done', '1');
    var html = '<div style="max-width:860px;margin:0 auto">' +
      '<h2 style="font-family:Jua,-apple-system,sans-serif;font-weight:400;font-size:21px;margin:0 0 2px;color:#33242C">둘러보기</h2>' +
      '<p style="font-size:11.5px;color:#7A6470;margin:0 0 10px">게임 말고도 있습니다. 필요한 곳만 눌러 보세요.</p>';
    DATA.groups.forEach(function (g, gi) {
      html += '<section style="margin-top:14px" data-grp="' + gi + '">' +
        '<div style="display:flex;align-items:baseline;gap:8px;margin-bottom:6px"><b style="font-size:12px;color:#8F4162;letter-spacing:.04em">' + esc(g.name) + '</b>' +
        '<span style="font-size:10.5px;color:#8E7C88">' + esc(g.line) + '</span></div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:7px">';
      g.items.forEach(function (it, i) {
        html += '<a class="xp-card" data-extra="' + (i >= 3 ? '1' : '0') + '" href="' + BASE + esc(it.href) + '" ' +
          'style="display:flex;flex-direction:column;justify-content:center;min-height:56px;padding:9px 11px;border-radius:12px;background:#FFFDF8;' +
          'border:1px solid rgba(180,87,122,.2);text-decoration:none;color:inherit' + (i >= 3 ? ';display:none' : '') + '">' +
          '<b style="font-size:12px;color:#33242C;font-weight:800">' + esc(it.name) + '</b>' +
          '<span style="font-size:10px;color:#7A6470;line-height:1.4;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(it.desc) + '</span></a>';
      });
      html += '</div>';
      if (g.items.length > 3) {
        html += '<button type="button" data-more="' + gi + '" style="margin-top:5px;height:32px;padding:0 12px;border-radius:9px;' +
          'border:1px solid rgba(180,87,122,.28);background:#fff;color:#8F4162;font-size:11px;font-weight:800;cursor:pointer">' +
          (g.items.length - 3) + '개 더 보기</button>';
      }
      html += '</section>';
    });
    html += '</div>';
    host.innerHTML = html;
    Array.prototype.forEach.call(host.querySelectorAll('[data-more]'), function (b) {
      b.addEventListener('click', function () {
        var g = host.querySelector('[data-grp="' + b.dataset.more + '"]');
        Array.prototype.forEach.call(g.querySelectorAll('[data-extra="1"]'), function (a) { a.style.display = 'flex'; });
        b.remove();
      });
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

  /* 상단 '홈' 버튼 — 모든 페이지에서 /로 바로. 로고 이미지도 클릭 가능하게. */
  function runHome() {
    ['.top', '.bd-top', '.foot'].forEach(function (sel) {
      var host = document.querySelector(sel);
      if (!host || host.querySelector('[data-pnav-home]')) return;
      var a = document.createElement('a');
      a.href = BASE;
      a.setAttribute('data-pnav-home', '1');
      a.textContent = '홈';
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

  function run() {
    fetch(BASE + 'data/nav.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j) return;
        DATA = j;
        var f = document.querySelector('[data-nav-footer]');
        if (f) footer(f);
        var e = document.querySelector('[data-explore]');
        if (e) explore(e);
        var l = document.querySelector('[data-links-full]');
        if (l) { linksPage(l); drawQr(); }
      })
      .catch(function () {});
  }
  function boot() { runHome(); run(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.ParisNav = { data: function () { return DATA; }, full: full };
})();
