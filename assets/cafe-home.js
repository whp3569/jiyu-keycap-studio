/* PARIS STUDIO — 파리 카페 홈 첫 화면 (2026-11-29)
   하는 일
     1) data/cafe-home.json 의 '대표 인사' 문장을 화면에 그린다 (문구는 HTML에 박지 않는다)
     2) 같은 파일의 '공지' 목록을 그린다
     3) 처음 온 손님에게 말랑이가 한 번만 짧게 알려 준다 (닫으면 다시 뜨지 않는다)
   켜는 곳: cafe/index.html 첫 화면 (히어로 · 공지 · 대표 인사) */
(function () {
  'use strict';

  var script = document.currentScript;
  var BASE = script && script.src ? script.src.replace(/assets\/cafe-home\.js.*$/, '') : '../';
  var HELLO_KEY = 'paris-cafe-hello';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }
  function hook(href) {
    /* 같은 사이트 안의 주소만 링크로 — 바깥 주소는 그대로 둔다 */
    return esc(href || '#');
  }

  function drawGreeting(g) {
    if (!g) return;
    var text = document.querySelector('[data-cafe-greeting-text]');
    if (text && Array.isArray(g.lines) && g.lines.length) {
      text.innerHTML = g.lines.map(function (line) { return '<p>' + esc(line) + '</p>'; }).join('');
    }
    var sign = document.querySelector('[data-cafe-greeting-sign]');
    if (sign && g.sign) sign.textContent = '— ' + g.sign;
    var more = document.querySelector('[data-cafe-greeting-more]');
    if (more && g.more && g.more.href) {
      more.setAttribute('href', hook(g.more.href));
      more.innerHTML = esc(g.more.label || '더 보기') + ' <span aria-hidden="true">→</span>';
    }
  }

  function drawNotices(list) {
    var host = document.querySelector('[data-cafe-notice]');
    if (!host || !Array.isArray(list)) return;
    host.innerHTML = list.slice(0, 4).map(function (n) {
      var body = '<time>' + esc((n.date || '').slice(5).replace('-', '.')) + '</time><span>' + esc(n.text) + '</span>';
      if (n.href) {
        return '<li><a href="' + hook(n.href) + '">' + body + '</a></li>';
      }
      return '<li><div class="cfh-notice-row">' + body + '</div></li>';
    }).join('');
  }

  function drawHello() {
    var box = document.getElementById('cfhBubble');
    if (!box) return;
    var seen = false;
    try { seen = localStorage.getItem(HELLO_KEY) === '1'; } catch (e) { seen = false; }
    if (seen) { box.hidden = true; return; }
    box.hidden = false;
    var x = document.getElementById('cfhBubbleX');
    if (x) x.addEventListener('click', function () {
      box.hidden = true;
      try { localStorage.setItem(HELLO_KEY, '1'); } catch (e) {}
    });
  }

  function boot() {
    drawHello();
    fetch(BASE + 'data/cafe-home.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (json) {
        if (!json) {
          var text = document.querySelector('[data-cafe-greeting-text]');
          if (text) text.innerHTML = '<p>인사말을 불러오지 못했어요. <a href="../about/greeting/">인사말 전문</a>에서 보실 수 있어요.</p>';
          var nv = document.querySelector('[data-cafe-notice]');
          if (nv) nv.innerHTML = '<li><div class="cfh-notice-row"><span>공지를 불러오지 못했어요.</span></div></li>';
          return;
        }
        drawGreeting(json.greeting);
        drawNotices(json.notices);
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
