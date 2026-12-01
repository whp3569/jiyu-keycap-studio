/* PARIS STUDIO — 온라인 명함(사원증 + 명함) 공통 스크립트
   QR: assets/qr.js (QR Code Generator for JavaScript, Kazuhiko Arase, MIT) 로컬 번들 — 외부 CDN·API 없음.
   쓰는 곳: /badge/ · /badge/<slug>/ · /s/<slug>/ · /join/ 미리보기 · /admin/ 미리보기
   디자인은 한 가지. 이름·직함·연락처·사진·QR만 바뀐다.
   카드에 찍히는 짧은 주소(QR)와 메일은 assets/card-id.js 한 곳에서 온다(2026-12-01). */
(function () {
  'use strict';
  var BASE = window.BADGE_BASE || '../';
  var SITE = 'https://whp3569.github.io/jiyu-keycap-studio';
  /* 카드에 찍히는 주소·메일 — assets/card-id.js 한 곳에서 온다.
     url 이 비어 있으면 카드·QR·공유 그림 어디에도 사이트 주소를 그리지 않는다(2026-12-01). */
  var CARD = window.PARIS_CARD_ID || {};
  function cardMail() { return String(CARD.mail || '').trim(); }
  /* QR이 담을 주소 — 짧은 주소(is.gd) 우선. 못 찾으면 그 카드의 긴 주소, 그것도 없으면 홈.
     글자로는 찍지 않고 QR 안에만 넣는다(2026-12-01 사장님 지시). */
  function cardQr(code, long) {
    if (CARD && typeof CARD.resolve === 'function') return CARD.resolve('', code, long);
    return String(long || '').trim();
  }
  var q = function (sel, root) { return (root || document).querySelector(sel); };
  var qa = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var el = null;

  function digits(s) { return String(s || '').replace(/[^0-9]/g, ''); }
  function telHref(s) { var d = digits(s); return d ? 'tel:' + d : ''; }
  function maskPhone(s) {
    var d = digits(s);
    if (!d) return '';
    if (d.length === 11) return d.slice(0, 3) + '-****-' + d.slice(7);
    if (d.length === 10) return d.slice(0, 3) + '-***-' + d.slice(6);
    return s;
  }
  function prettyPhone(s) {
    var d = digits(s);
    if (d.length === 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    if (d.length === 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    return s || '';
  }
  function toast(msg) {
    var t = document.getElementById('bdToast');
    if (!t) { t = document.createElement('div'); t.id = 'bdToast'; t.className = 'bd-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._tm); t._tm = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }

  /* ---------------- QR ---------------- */
  function makeQr(text) {
    try {
      var m = qrcode(0, 'M');
      m.addData(text);
      m.make();
      return m;
    } catch (e) { return null; }
  }
  function drawQr(cv, text) {
    if (!cv) return null;
    var m = makeQr(text);
    if (!m) return null;
    var n = m.getModuleCount(), quiet = 4, total = n + quiet * 2;
    var box = 256, scale = Math.max(1, Math.floor(box / total));
    var css = cv.clientWidth || 86;
    var dpr = Math.max(2, Math.min(4, window.devicePixelRatio || 2));
    var px = Math.round(css * dpr);
    cv.width = px; cv.height = px;
    var cell = px / total;
    var g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, px, px);
    g.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
      if (m.isDark(r, c)) g.fillRect(Math.floor((c + quiet) * cell), Math.floor((r + quiet) * cell), Math.ceil(cell), Math.ceil(cell));
    }
    return m;
  }
  function drawQrOnCanvas(g, m, x, y, size) {
    if (!m) return;
    var n = m.getModuleCount(), quiet = 4, total = n + quiet * 2, cell = size / total;
    g.fillStyle = '#fff'; g.fillRect(x, y, size, size);
    g.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
      if (m.isDark(r, c)) g.fillRect(x + Math.floor((c + quiet) * cell), y + Math.floor((r + quiet) * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }

  /* ---------------- 렌더 ---------------- */
  function fitText(node, text) { if (node) node.textContent = text || ''; }

  function renderPhoto(cfg, root) {
    var box = q('[data-bd="photo"]', root);
    if (!box) return;
    /* 사진이 없는 명함 — 빈 상자를 남기지 않는다(2026-12-01). */
    if (cfg.hidePhoto) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    var name = (cfg.name || '·').slice(0, 1);
    box.innerHTML = '<span class="bd-mono">' + name + '</span>';
    if (!cfg.photo) return;
    var img = new Image();
    img.alt = cfg.name || '';
    img.onload = function () { box.innerHTML = ''; box.appendChild(img); };
    img.src = /^(https?|blob|data):|^\//.test(cfg.photo) ? cfg.photo : BASE + String(cfg.photo).replace(/^\.?\//, '');
  }

  function render(cfg, root) {
    root = root || document;
    el = cfg;
    var url = (cfg.qr_url || SITE + '/badge/').trim() || SITE + '/badge/';
    var phone = cfg.phone || '';
    /* 영업용 명함은 번호를 그대로 노출한다(2026-11-29 지시). 고객용이 필요하면 설정에서 끈다. */
    var showPhone = cfg.showPhone !== false && cfg.phone_public !== false;

    fitText(q('[data-bd="name"]', root), cfg.name);
    fitText(q('[data-bd="role"]', root), cfg.title);
    fitText(q('[data-bd="co"]', root), cfg.company || 'PARIS STUDIO · 파리(PARIS)');
    fitText(q('[data-bd="intro"]', root), cfg.intro);
    fitText(q('[data-bd="empno"]', root), cfg.code || cfg.emp_no || '');
    fitText(q('[data-bd="valid"]', root), cfg.valid || '2026');
    fitText(q('[data-bd="bc-name"]', root), cfg.name);
    fitText(q('[data-bd="bc-role"]', root), cfg.title || '');
    fitText(q('[data-bd="bc-mail"]', root), cardMail());
    fitText(q('[data-bd="bc-addr"]', root), cfg.address);
    qa('[data-bd="id-logo"],[data-bd="bc-logo"]', root).forEach(function (im) {
      if (!im.getAttribute('src') || im.getAttribute('src') === '#') im.src = BASE + 'assets/logo-paris-serif.svg';
    });

    // 전화: 가림 → 1탭 공개
    var ph = q('[data-bd="bc-phone"]', root);
    if (ph) {
      if (!phone) { ph.textContent = ''; ph.hidden = true; }
      else if (showPhone) {
        ph.innerHTML = '<a href="' + telHref(phone) + '">' + prettyPhone(phone) + '</a>';
      } else { ph.textContent = maskPhone(phone); }
    }
    var CM = cardMail();
    var mail = q('[data-bd="bc-mail"]', root);
    if (mail && CM) { mail.innerHTML = '<a href="mailto:' + CM + '">' + CM + '</a>'; }
    qa('[data-bd="mail"]', root).forEach(function (n) {
      n.innerHTML = CM ? '<a href="mailto:' + CM + '">' + CM + '</a>' : '';
    });

    renderPhoto(cfg, root);
    var art = q('.bd-id', root);
    if (art) art.classList.toggle('noph', !!cfg.hidePhoto);
    /* QR — 이 사번 카드의 짧은 주소를 담는다(주소는 QR 안에만, 글자로는 찍지 않는다). */
    var qu = cfg.qr_short ? String(cfg.qr_short).trim() : cardQr(cfg.code || cfg.emp_no, cfg.qr_url);
    var q1 = q('[data-bd="qr"]', root), q2 = q('[data-bd="bc-qr"]', root);
    var m1 = (qu && q1) ? drawQr(q1, qu) : null;
    var m2 = (qu && q2) ? drawQr(q2, qu) : null;
    return { url: url, matrix: m1 || m2 };
  }

  /* ---------------- 제시 모드 ---------------- */
  var wake = null;
  function enterPresent() {
    document.body.classList.add('bd-presenting');
    try { history.pushState({ bdPresent: 1 }, ''); document.body.setAttribute('data-bd-pushed', '1'); } catch (e) {}
    if ('wakeLock' in navigator && navigator.wakeLock && navigator.wakeLock.request) {
      try { navigator.wakeLock.request('screen').then(function (l) { wake = l; }).catch(function () {}); } catch (e) {}
    }
    // 밝기: 웹 API 없음 — 화면이 어두우면 밝기를 직접 올려 달라는 안내만 남긴다.
    toast('카드를 두 번 누르거나 뒤로 가면 돌아갑니다');
  }
  function exitPresent() {
    document.body.classList.remove('bd-presenting');
    try { if (document.body.getAttribute('data-bd-pushed') === '1') { document.body.removeAttribute('data-bd-pushed'); history.back(); } } catch (e) {}
    if (wake) { try { wake.release(); } catch (e) {} wake = null; }
  }
  function bindPresent() {
    var btn = document.getElementById('bdPresent');
    if (btn) btn.addEventListener('click', function (e) { e.preventDefault(); enterPresent(); });
    var close = document.getElementById('bdPresClose');
    if (close) close.addEventListener('click', function (e) { e.preventDefault(); exitPresent(); });
    var pshare = document.getElementById('bdPresShare');
    if (pshare) pshare.addEventListener('click', function (e) { e.preventDefault(); shareLink(el || window.BADGE_CFG || {}); });
    if (pshare && !navigator.share) pshare.textContent = '주소 복사';
    window.addEventListener('popstate', function () {
      if (document.body.classList.contains('bd-presenting')) exitPresent();
    });
    var lastTap = 0;
    document.addEventListener('click', function (e) {
      if (!document.body.classList.contains('bd-presenting')) return;
      var now = Date.now();
      if (now - lastTap < 420) { exitPresent(); }
      lastTap = now;
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') exitPresent(); });
  }

  /* ---------------- 공유 이미지 (1080×1350) ---------------- */
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  function ellipsis(g, text, maxW) {
    var t = String(text || '');
    if (g.measureText(t).width <= maxW) return t;
    while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }
  function wrap(g, text, x, y, maxW, lh) {
    var words = String(text || '').split(/\s+/), line = '', yy = y;
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (g.measureText(test).width > maxW && line) { g.fillText(line, x, yy); line = words[i]; yy += lh; }
      else line = test;
    }
    if (line) g.fillText(line, x, yy);
    return yy;
  }
  function loadImg(src) {
    return new Promise(function (res) {
      if (!src) return res(null);
      var i = new Image();
      i.onload = function () { res(i); };
      i.onerror = function () { res(null); };
      i.src = /^(https?|blob|data):|^\//.test(src) ? src : BASE + String(src).replace(/^\.?\//, '');
    });
  }
  function drawCover(g, img, x, y, w, h) {
    var ir = img.width / img.height, r = w / h, sw, sh, sx, sy;
    if (ir > r) { sh = img.height; sw = sh * r; sx = (img.width - sw) / 2; sy = 0; }
    else { sw = img.width; sh = sw / r; sx = 0; sy = (img.height - sh) * 0.22; }
    g.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }
  function logoImage() {
    // 워드마크는 SVG — 캔버스에서 글자로 같은 톤을 그린다(래스터 확대 없음).
    return null;
  }
  function drawWordmark(g, x, y, size, color) {
    g.fillStyle = color || '#33242C';
    g.textBaseline = 'alphabetic';
    g.font = '400 ' + size + 'px Georgia, "Times New Roman", serif';
    var t = 'PARIS STUDIO', ls = size * 0.13;
    var cx = x;
    for (var i = 0; i < t.length; i++) { g.fillText(t[i], cx, y); cx += g.measureText(t[i]).width + ls; }
    g.strokeStyle = '#B4577A'; g.lineWidth = Math.max(1, size * 0.035);
    g.beginPath(); g.moveTo(x + 1, y + size * 0.32); g.lineTo(x + size * 1.15, y + size * 0.32); g.stroke();
    g.fillStyle = '#8F4162';
    g.font = 'italic 400 ' + Math.round(size * 0.34) + 'px Georgia, serif';
    g.fillText('maison de café', x + size * 1.35, y + size * 0.36);
  }

  function buildShare(cfg, matrix) {
    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    g.fillStyle = '#FBF4EA'; g.fillRect(0, 0, W, H);
    var grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, 'rgba(255,246,235,.9)'); grad.addColorStop(1, 'rgba(247,234,240,.6)');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);

    // ---- 사원증 ----
    var ix = 90, iy = 70, iw = 900, ih = 700;
    g.save();
    g.shadowColor = 'rgba(80,40,55,.22)'; g.shadowBlur = 34; g.shadowOffsetY = 10;
    roundRect(g, ix, iy, iw, ih, 42); g.fillStyle = '#FFFDF8'; g.fill();
    g.restore();
    g.save(); roundRect(g, ix, iy, iw, ih, 42); g.clip();
    var cg = g.createLinearGradient(ix, iy, ix + iw, iy + ih);
    cg.addColorStop(0, '#FFFDF8'); cg.addColorStop(.62, '#FBF1E4'); cg.addColorStop(1, '#F7E9F0');
    g.fillStyle = cg; g.fillRect(ix, iy, iw, ih);
    drawWordmark(g, ix + 46, iy + 74, 40);
    g.fillStyle = '#8F4162'; g.font = '700 17px -apple-system, sans-serif';
    var kind = 'EMPLOYEE ID', kx = ix + iw - 46;
    g.textAlign = 'right'; g.fillText(kind, kx, iy + 62); g.textAlign = 'left';
    g.strokeStyle = 'rgba(180,87,122,.28)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(ix + 46, iy + 104); g.lineTo(ix + iw - 46, iy + 104); g.stroke();

    var px = ix + 46, py = iy + 132, pw = 320, ph = 400;
    roundRect(g, px, py, pw, ph, 22); g.fillStyle = '#F3E6EE'; g.fill();
    if (cfg._photoImg) { g.save(); roundRect(g, px, py, pw, ph, 22); g.clip(); drawCover(g, cfg._photoImg, px, py, pw, ph); g.restore(); }
    else {
      g.fillStyle = '#8F4162'; g.font = '400 150px Georgia, serif'; g.textAlign = 'center';
      g.fillText((cfg.name || '·').slice(0, 1), px + pw / 2, py + ph / 2 + 50); g.textAlign = 'left';
    }

    var tx = px + pw + 44, tw = ix + iw - 46 - tx;
    g.fillStyle = '#33242C'; g.font = '800 62px -apple-system, "Apple SD Gothic Neo", sans-serif';
    g.fillText(cfg.name || '', tx, py + 62);
    g.fillStyle = '#8F4162'; g.font = '800 26px -apple-system, sans-serif';
    g.fillText(cfg.title || '', tx, py + 106);
    g.fillStyle = '#7A6470'; g.font = '500 22px -apple-system, sans-serif';
    g.fillText(cfg.company || 'PARIS STUDIO · 파리(PARIS)', tx, py + 140);
    g.fillStyle = '#4A3A44'; g.font = '400 25px -apple-system, sans-serif';
    var iy2 = wrap(g, cfg.intro || '', tx, py + 190, tw, 38);

    g.strokeStyle = 'rgba(180,87,122,.22)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(ix + 46, iy + ih - 150); g.lineTo(ix + iw - 46, iy + ih - 150); g.stroke();
    g.fillStyle = '#7A6470'; g.font = '700 17px -apple-system, sans-serif';
    g.fillText('사번', ix + 46, iy + ih - 104);
    g.fillText('유효', ix + 46, iy + ih - 66);
    g.fillStyle = '#4A3A44'; g.font = '800 24px -apple-system, sans-serif';
    g.fillText(cfg.code || cfg.emp_no || '—', ix + 96, iy + ih - 102);
    g.fillText(cfg.valid || '2026', ix + 96, iy + ih - 64);
    /* 사원증 오른쪽 — QR(원래 자리 168px)과 그 아래 대표 메일 한 줄(2026-12-01). */
    if (matrix) {
      var qs = 168, qx = ix + iw - 46 - qs, qy = iy + ih - 150 - qs + 6;
      g.fillStyle = '#fff'; roundRect(g, qx - 10, qy - 10, qs + 20, qs + 20, 14); g.fill();
      drawQrOnCanvas(g, matrix, qx, qy, qs);
    }
    var fm = cardMail();
    if (fm) {
      g.textAlign = 'right'; g.fillStyle = '#7A6470';
      g.font = '600 17px -apple-system, sans-serif';
      g.fillText(fm, ix + iw - 46, iy + ih - 66);
      g.textAlign = 'left';
    }
    g.restore();

    // ---- 명함 ----
    var bx = 90, by = 800, bw = 900, bh = 500;
    g.save();
    g.shadowColor = 'rgba(80,40,55,.20)'; g.shadowBlur = 30; g.shadowOffsetY = 8;
    roundRect(g, bx, by, bw, bh, 26); g.fillStyle = '#fff'; g.fill();
    g.restore();
    g.fillStyle = '#B4577A'; g.fillRect(bx, by + 26, 8, bh - 52);
    drawWordmark(g, bx + 62, by + 96, 34);
    /* 왼쪽 블록은 폭을 고정하고 넘치면 …로 자른다(오른쪽 연락처와 겹치지 않게) */
    var lx = bx + 62, lmax = 400;
    g.fillStyle = '#33242C'; g.font = '800 54px -apple-system, "Apple SD Gothic Neo", sans-serif';
    g.fillText(ellipsis(g, cfg.name || '', lmax), lx, by + 210);
    g.fillStyle = '#8F4162'; g.font = '800 24px -apple-system, sans-serif';
    g.fillText(ellipsis(g, (cfg.title || '') + ' · PARIS STUDIO', lmax), lx, by + 254);
    g.fillStyle = '#7A6470'; g.font = '500 22px -apple-system, sans-serif';
    g.fillText(ellipsis(g, cfg.company || '파리(PARIS) 목동점', lmax), lx, by + 296);

    /* 오른쪽 블록: 오른쪽 정렬, 줄 간격을 벌려 왼쪽과 같은 줄에 겹치지 않게 */
    g.textAlign = 'right';
    var rx = bx + bw - 46, cm0 = cardMail();
    g.fillStyle = '#8F4162'; g.font = '800 26px -apple-system, sans-serif';
    if (cfg.phone) g.fillText(prettyPhone(cfg.phone), rx, by + 214);
    g.fillStyle = '#4A3A44'; g.font = '500 20px -apple-system, sans-serif';
    if (cm0) g.fillText(ellipsis(g, cm0, 330), rx, by + 254);
    if (cfg.address) g.fillText(ellipsis(g, String(cfg.address).replace(/\s*,?\s*1층.*$/, ''), 340), rx, by + 284);
    g.textAlign = 'left';
    /* 명함 오른쪽 아래 — QR(원래 자리 140px). 주소는 QR 안에만(2026-12-01). */
    if (matrix) {
      var qs2 = 140, qx2 = bx + bw - 46 - qs2, qy2 = by + bh - 34 - qs2;
      g.strokeStyle = 'rgba(180,87,122,.22)'; g.lineWidth = 1.5;
      roundRect(g, qx2 - 8, qy2 - 8, qs2 + 16, qs2 + 16, 12); g.stroke();
      drawQrOnCanvas(g, matrix, qx2, qy2, qs2);
    }
    /* 하단 — 주소 대신 대표 메일 한 줄(2026-12-01). */
    if (cm0) {
      g.fillStyle = 'rgba(122,100,112,.85)'; g.font = '600 19px -apple-system, sans-serif';
      g.textAlign = 'center';
      g.fillText('메일 · ' + cm0, W / 2, H - 28);
      g.textAlign = 'left';
    }
    return cv;
  }

  function fallbackCopy(text, done) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      if (ok) done(); else toast('길게 눌러 복사해 주세요: ' + text);
    } catch (e) { toast('길게 눌러 복사해 주세요: ' + text); }
  }

  /* 공유 기본 = 휴대폰 공유 창(카톡·문자) → 안 되면 링크 복사.
     링크에 내 공유 코드(?via=share&s=…)를 붙인다 — 받은 사람도 100P, 보낸 나도 100P. */
  function shareUrl(cfg) {
    var base = String((cfg && cfg.qr_url) || (SITE + '/badge/')).split('#')[0];
    var sid = '';
    try { if (window.ParisBadgeShare) sid = window.ParisBadgeShare.sid(); } catch (e) {}
    var add = 'via=share' + (sid ? '&s=' + encodeURIComponent(sid) : '');
    return base + (base.indexOf('?') < 0 ? '?' : '&') + add;
  }
  function sharedOk() {
    try { if (window.ParisBadgeShare && window.ParisBadgeShare.reward) window.ParisBadgeShare.reward(); } catch (e) {}
  }
  function shareLink(cfg) {
    var url = shareUrl(cfg);
    var lines = [
      (cfg.name || '') + ' ' + (cfg.title || ''),
      cfg.company || 'PARIS STUDIO',
      cfg.phone ? '전화 ' + prettyPhone(cfg.phone) : '',
      cfg.address ? cfg.address : '',
      url
    ].filter(Boolean);
    var data = { title: (cfg.name || 'PARIS STUDIO') + ' · PARIS STUDIO 명함', text: lines.join('\n'), url: url };
    if (navigator.share) {
      return navigator.share(data).then(function () { sharedOk(); }, function (err) {
        if (err && err.name === 'AbortError') return;   /* 사용자가 취소 — 적립 없음 */
        copyText(url, '공유 창을 열지 못해 주소를 복사했어요 — 카카오톡에 붙여넣으면 돼요', true);
      });
    }
    copyText(url, '이 브라우저는 공유 창이 없어 주소를 복사했어요 — 카카오톡에 붙여넣으면 돼요', true);
  }
  function shareImageFile(cfg) {
    if (!navigator.share || !navigator.canShare) return Promise.resolve(false);
    return loadImg(cfg.photo).then(function (img) {
      cfg._photoImg = img;
      /* 보내는 그림에도 QR이 들어간다 — 화면 카드와 같은 짧은 주소(2026-12-01). */
      var cv = buildShare(cfg, makeQr(cardQr(cfg.code || cfg.emp_no, cfg.qr_url)));
      return new Promise(function (res) {
        cv.toBlob(function (blob) {
          if (!blob) return res(false);
          var file = new File([blob], 'paris-studio-badge.png', { type: 'image/png' });
          if (!navigator.canShare({ files: [file] })) return res(false);
          navigator.share({ files: [file], title: (cfg.name || '') + ' 명함', text: shareUrl(cfg) })
            .then(function () { res(true); })
            .catch(function () { res(false); });
        }, 'image/png');
      });
    }).catch(function () { return false; });
  }
  function copyText(text, msg, rewardOnOk) {
    var done = function () { toast(msg || '주소를 복사했어요'); if (rewardOnOk) sharedOk(); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else fallbackCopy(text, done);
  }

  /* 보조 = 이미지 저장(사원증+명함 한 장, 1080×1350) */
  function share(cfg, matrix) {
    return loadImg(cfg.photo).then(function (img) {
      cfg._photoImg = img;
      var cv = buildShare(cfg, matrix);
      return new Promise(function (res) {
        cv.toBlob(function (blob) {
          if (!blob) { toast('이미지를 만들지 못했어요'); return res(); }
          var fname = 'paris-studio-' + (digits(cfg.phone) || 'badge') + '.png';
          downloadBlob(blob, fname);
          res();
        }, 'image/png');
      });
    });
  }
  function downloadBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
    toast('이미지로 저장했어요 — 카톡에서 사진으로 보내면 됩니다');
  }

  /* ---------------- 시작 ---------------- */
  window.Badge = {
    render: function (c, root) { return render(c, root); },
    shareCanvas: function (c, matrix) { return buildShare(c, matrix); },
    shareFile: function (c, matrix) { return loadImg(c.photo).then(function (i) { c._photoImg = i; return buildShare(c, matrix); }); },
    shareLink: shareLink,
    copyLink: function (c) { copyText(shareUrl(c), '명함 주소를 복사했어요 — 카카오톡에 붙여넣으면 돼요', true); },
    phone: prettyPhone, digits: digits, maskPhone: maskPhone, makeQr: makeQr
  };

  function start(cfg) {
    var out = render(cfg, document);
    bindPresent();
    var sh = document.getElementById('bdShare');
    if (sh) {
      if (!navigator.share) sh.textContent = '링크 복사';
      sh.addEventListener('click', function (e) { e.preventDefault(); shareLink(cfg); });
    }
    /* 사원증·명함 바로 아래, 늘 보이는 공유 줄 */
    var sk = document.getElementById('bdShareKakao');
    if (sk) sk.addEventListener('click', function (e) { e.preventDefault(); shareLink(cfg); });
    var sc = document.getElementById('bdCopyLink');
    if (sc) sc.addEventListener('click', function (e) {
      e.preventDefault();
      copyText(shareUrl(cfg), '명함 주소를 복사했어요 — 카카오톡에 붙여넣으면 돼요', true);
    });
    var si = document.getElementById('bdShareImg');
    if (si) si.addEventListener('click', function (e) {
      e.preventDefault();
      si.disabled = true;
      share(cfg, out.matrix).then(function () { si.disabled = false; });
    });
    document.documentElement.setAttribute('data-badge-ready', '1');
  }

  function boot() {
    if (window.BADGE_NOBOOT) return;
    if (window.BADGE_CFG) { start(window.BADGE_CFG); return; }
    fetch(BASE + 'data/badge.config.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        start(j || { name: 'PARIS STUDIO', title: '대표', qr_url: SITE + '/badge/' });
      })
      .catch(function () { start({ name: 'PARIS STUDIO', title: '대표', qr_url: SITE + '/badge/' }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
