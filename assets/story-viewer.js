/* PARIS STUDIO — 설명 자료 3장 뷰어
   host: <div data-story></div>            → 썸네일 3장 + 크게 보기
   데이터: data/story.json (경로만 바꾸면 실제 이미지로 교체됨)
   조작: 누르기 · ←/→ · Esc · 좌우 스와이프 · 이미지로 저장 · PDF로 저장 */
(function () {
  'use strict';
  var script = document.currentScript;
  var BASE = script && script.src ? script.src.replace(/assets\/story-viewer\.js.*$/, '') : '../';
  var HOSTS = [];
  var DATA = null;
  var VIEW = null;               /* 열린 크게 보기 상태 */
  var T = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }
  function url(p) { return /^https?:/.test(p) ? p : BASE + String(p).replace(/^\.?\//, ''); }

  function ensureCss() {
    if (document.querySelector('link[data-sv-css]')) return;
    var l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = BASE + 'assets/story-viewer.css'; l.setAttribute('data-sv-css', '1');
    document.head.appendChild(l);
  }

  /* ---------- 썸네일 줄 ---------- */
  function renderHost(host) {
    var slides = (DATA && DATA.slides) || [];
    if (!slides.length) { host.innerHTML = ''; return; }
    var html = '<div class="sv-h"><b>' + esc(DATA.title || '설명 자료') + '</b>' +
      '<span>' + slides.length + '장 · 눌러서 크게</span></div>' +
      '<p class="sv-lead">' + esc(DATA.lead || '') + '</p><div class="sv-grid">';
    slides.forEach(function (s, i) {
      var ph = s.placeholder || !s.src;
      html += '<button class="sv-thumb" type="button" data-i="' + i + '" aria-label="' + esc((s.title || '') + ' 크게 보기') + '">' +
        '<span class="no">' + esc(s.no || (i + 1)) + '</span>' +
        (ph ? '' : '<img src="' + esc(url(s.thumb || s.src)) + '" alt="' + esc(s.alt || s.title || '') + '" loading="lazy" width="320" height="400">') +
        '<span class="ph"' + (ph ? '' : ' hidden') + '><em>' + esc(s.label || '') + '</em><b>' + esc(s.title || '') + '</b></span>' +
        '<span class="zoom">크게 보기</span></button>';
    });
    html += '</div><p class="sv-note">고객에게 보여 줄 때는 <b>크게 보기</b>로 열고, 필요하면 <b>이미지로 저장</b>해 보냅니다. 카톡에는 <b>카톡용 저장</b>(320 미리보기)을 쓰면 글자가 작아도 대화창에서 바로 보입니다. 공개해도 되는 내용만 담았습니다.</p>';
    host.innerHTML = html;
    Array.prototype.forEach.call(host.querySelectorAll('img'), function (img) {
      img.addEventListener('error', function () {
        var btn = img.closest('.sv-thumb'); if (!btn) return;
        img.hidden = true;
        var ph = btn.querySelector('.ph'); if (ph) ph.hidden = false;
      });
    });
    Array.prototype.forEach.call(host.querySelectorAll('[data-i]'), function (b) {
      b.addEventListener('click', function () { open(Number(b.getAttribute('data-i'))); });
    });
  }

  /* ---------- 크게 보기 ---------- */
  function buildView() {
    var v = document.createElement('div');
    v.className = 'sv-view';
    v.setAttribute('role', 'dialog');
    v.setAttribute('aria-modal', 'true');
    v.setAttribute('aria-label', '설명 자료 크게 보기');
    v.innerHTML =
      '<div class="sv-top"><span class="n" data-n>1/3</span><span class="t" data-t></span>' +
      '<button class="sv-x" type="button" data-x aria-label="닫기 (Esc)">✕</button></div>' +
      '<div class="sv-stage"><button class="sv-nav sv-prev" type="button" data-prev aria-label="이전 자료">‹</button>' +
      '<div data-fig style="max-width:100%;max-height:100%;display:flex;align-items:center;justify-content:center"></div>' +
      '<button class="sv-nav sv-next" type="button" data-next aria-label="다음 자료">›</button></div>' +
      '<div class="sv-bottom"><p class="sv-cap" data-cap></p><div class="sv-acts">' +
      '<button type="button" class="pri" data-save>이미지로 저장</button>' +
      '<button type="button" data-save320>카톡용 저장</button>' +
      '<button type="button" data-pdf>PDF로 저장</button>' +
      '<button type="button" data-goto>이 사람 영업자 페이지</button></div></div>';
    var toast = document.createElement('div');
    toast.className = 'sv-toast';
    v.appendChild(toast);
    document.body.appendChild(v);
    v._toast = toast;

    v.querySelector('[data-x]').addEventListener('click', close);
    v.querySelector('[data-prev]').addEventListener('click', function () { step(-1); });
    v.querySelector('[data-next]').addEventListener('click', function () { step(1); });
    v.querySelector('[data-save]').addEventListener('click', saveImage);
    v.querySelector('[data-save320]').addEventListener('click', saveSmall);
    v.querySelector('[data-pdf]').addEventListener('click', savePdf);
    v.querySelector('[data-goto]').addEventListener('click', function () {
      var a = document.querySelector('[data-story-partner]');
      if (a && a.href) { location.href = a.href; } else { location.href = BASE + 'partners/'; }
    });

    /* 스와이프 */
    var sx = 0, sy = 0;
    v.addEventListener('touchstart', function (e) {
      if (!e.touches || !e.touches.length) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    }, { passive: true });
    v.addEventListener('touchend', function (e) {
      var t = (e.changedTouches && e.changedTouches[0]); if (!t) return;
      var dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1);
    }, { passive: true });
    return v;
  }

  function slide() { return DATA.slides[VIEW.i]; }

  function paint() {
    var s = slide(), v = VIEW.el, total = DATA.slides.length;
    v.querySelector('[data-n]').textContent = (VIEW.i + 1) + '/' + total;
    v.querySelector('[data-t]').textContent = (s.label ? s.label + ' · ' : '') + (s.title || '');
    v.querySelector('[data-cap]').textContent = s.caption || '';
    v.querySelector('[data-prev]').disabled = VIEW.i === 0;
    v.querySelector('[data-next]').disabled = VIEW.i === total - 1;

    var fig = v.querySelector('[data-fig]');
    fig.innerHTML = '';
    var ph = s.placeholder || !s.src;
    if (ph) {
      var d = document.createElement('div');
      d.className = 'sv-ph';
      d.innerHTML = '<em>' + esc(s.label || '') + '</em><b>' + esc(s.title || '') + '</b>' +
        '<span style="font-size:12px;opacity:.85;line-height:1.6">' + esc(s.caption || '') + '</span>';
      fig.appendChild(d);
      return;
    }
    var img = document.createElement('img');
    img.className = 'sv-img';
    img.src = url(s.src);
    img.alt = s.alt || s.title || '';
    img.addEventListener('error', function () {
      fig.innerHTML = '';
      var d2 = document.createElement('div');
      d2.className = 'sv-ph';
      d2.innerHTML = '<em>' + esc(s.label || '') + '</em><b>' + esc(s.title || '') + '</b>';
      fig.appendChild(d2);
    });
    fig.appendChild(img);
  }

  function open(i) {
    if (!DATA || !DATA.slides || !DATA.slides.length) return;
    if (!VIEW || !VIEW.el || !document.body.contains(VIEW.el)) {
      VIEW = { el: buildView(), i: 0 };
    }
    VIEW.i = Math.max(0, Math.min(DATA.slides.length - 1, i || 0));
    VIEW.el.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    paint();
    var x = VIEW.el.querySelector('[data-x]');
    if (x) x.focus({ preventScroll: true });
    try {
      history.replaceState(null, '', location.pathname + location.search + '#story-' + (VIEW.i + 1));
    } catch (e) {}
  }

  function close() {
    if (!VIEW || !VIEW.el) return;
    VIEW.el.classList.remove('on');
    document.documentElement.style.overflow = '';
    try {
      if (location.hash.indexOf('#story-') === 0) history.replaceState(null, '', location.pathname + location.search);
    } catch (e) {}
  }

  function step(d) {
    if (!VIEW) return;
    var n = VIEW.i + d;
    if (n < 0 || n >= DATA.slides.length) return;
    VIEW.i = n; paint();
    try { history.replaceState(null, '', location.pathname + location.search + '#story-' + (n + 1)); } catch (e) {}
  }

  function toast(msg) {
    if (!VIEW || !VIEW.el._toast) return;
    var t = VIEW.el._toast;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(T); T = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }

  /* ---------- 저장 ---------- */
  function saveImage() {
    var s = slide();
    if (!s || !s.src) { toast('이미지 파일이 아직 없습니다'); return; }
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () {
      try {
        var c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        var a = document.createElement('a');
        a.href = c.toDataURL('image/png');
        a.download = 'paris-studio-설명자료-' + (s.no || 1) + '.png';
        document.body.appendChild(a); a.click(); a.remove();
        toast('이미지로 저장했어요');
      } catch (e) { openInNewTab(url(s.src), '이미지를 길게 눌러 저장해 주세요'); }
    };
    img.onerror = function () { openInNewTab(url(s.src), '이미지 파일을 열지 못했어요'); };
    img.src = url(s.src);
  }

  /* 카톡 공유용 320×400 미리보기 파일(가로 320)을 그대로 내려받는다 */
  function saveSmall() {
    var s = slide();
    var u = s && (s.thumb || s.src);
    if (!u) { toast('미리보기 파일이 아직 없습니다'); return; }
    var a = document.createElement('a');
    a.href = url(u);
    a.download = 'paris-studio-설명자료-' + (s.no || 1) + '-카톡용.png';
    document.body.appendChild(a); a.click(); a.remove();
    toast('카톡용 320 미리보기를 저장했어요');
  }

  function openInNewTab(u, msg) {
    var w = null;
    try { w = window.open(u, '_blank', 'noopener'); } catch (e) {}
    toast(w ? msg : '새 창이 막혔어요 — 다시 눌러 주세요');
  }

  function savePdf() {
    var s = slide();
    if (!s || !s.src) { toast('이미지 파일이 아직 없습니다'); return; }
    var u = url(s.src);
    var html = '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">' +
      '<title>PARIS STUDIO 설명 자료 ' + esc(s.no || 1) + '</title><style>' +
      '@page{size:A4 portrait;margin:12mm}body{margin:0;font-family:-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;color:#33242C}' +
      '.p{display:block;max-width:100%;max-height:250mm;margin:0 auto}figcaption{font-size:11pt;color:#4A3A44;margin-top:6mm;line-height:1.6}' +
      'h1{font-size:12pt;font-weight:800;color:#8F4162;margin:0 0 3mm}</style></head><body>' +
      '<h1>PARIS STUDIO · 설명 자료 ' + esc(s.no || 1) + '</h1>' +
      '<img class="p" src="' + esc(u) + '" alt="">' +
      '<figcaption>' + esc(s.caption || '') + '</figcaption>' +
      '<script>window.onload=function(){setTimeout(function(){window.print();},350);};<\/script></body></html>';
    var w = null;
    try { w = window.open('', '_blank'); } catch (e) {}
    if (!w) { toast('새 창이 막혔어요 — 팝업을 허용해 주세요'); return; }
    w.document.open(); w.document.write(html); w.document.close();
    toast('인쇄 창에서 "PDF로 저장"을 고르세요');
  }

  /* ---------- 시작 ---------- */
  function keyHandler(e) {
    if (!VIEW || !VIEW.el || !VIEW.el.classList.contains('on')) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  }

  function boot() {
    HOSTS = [].slice.call(document.querySelectorAll('[data-story]'));
    if (!HOSTS.length) return;
    ensureCss();
    fetch(BASE + 'data/story.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        DATA = j || { slides: [] };
        HOSTS.forEach(renderHost);
        var m = /^#story-(\d+)$/.exec(location.hash || '');
        if (m) open(Number(m[1]) - 1);
      })
      .catch(function () {
        HOSTS.forEach(function (h) { h.innerHTML = '<p class="sv-note">설명 자료를 불러오지 못했어요.</p>'; });
      });
    document.addEventListener('keydown', keyHandler);
  }

  window.ParisStory = { open: open, close: close, data: function () { return DATA; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
