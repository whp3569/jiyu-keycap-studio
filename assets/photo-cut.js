/* ==========================================================================
   PARIS STUDIO — 사진 배경 따기 (브라우저에서, 무료, 서버 없음)
   ──────────────────────────────────────────────────────────────────────────
   지원서 사진을 올리면 이 파일이 브라우저 안에서 배경을 따서 컷아웃 PNG 를
   만든다. 모델은 @imgly/background-removal(WASM) 을 필요할 때만 CDN 에서
   받는다(첫 1회 수십 MB, 그 뒤 브라우저 캐시).

   원칙: 억지로 따지 않는다. 품질 기준을 못 넘으면 null 을 돌려주고,
   부르는 쪽은 원본 사진을 그대로 쓴다(사용자 지시 2026-12-01).

   쓰는 법
     PhotoCut.run(file)            → Promise<{cut:'data:image/png;…'|null, why:'…'}>
     PhotoCut.available()          → 이 브라우저에서 WASM 이 도는지
   ========================================================================== */
(function (root) {
  'use strict';
  var MODULE = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.8/+esm';
  var TIMEOUT = 20000;      /* 20초 — 넘으면 원본 유지 */
  var modP = null;

  function available() {
    try {
      if (typeof WebAssembly !== 'object') return false;
      var c = document.createElement('canvas');
      return !!(c.getContext && c.getContext('2d'));
    } catch (e) { return false; }
  }

  function loadModule() {
    if (modP) return modP;
    modP = new Promise(function (res, rej) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; rej(new Error('timeout')); } }, TIMEOUT);
      import(/* webpackIgnore: true */ MODULE).then(function (m) {
        if (done) return; done = true; clearTimeout(t); res(m);
      })['catch'](function (e) {
        if (done) return; done = true; clearTimeout(t); rej(e);
      });
    });
    return modP;
  }

  /* dataURL → Image */
  function toImage(src) {
    return new Promise(function (res, rej) {
      var i = new Image();
      i.onload = function () { res(i); };
      i.onerror = function () { rej(new Error('image')); };
      i.src = src;
    });
  }

  /* 컷아웃 품질 판정 — 하나라도 걸리면 버린다. */
  function verdict(img) {
    var W = 160, H = Math.max(1, Math.round(160 * img.height / img.width));
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    var d;
    try { d = g.getImageData(0, 0, W, H).data; } catch (e) { return 'read'; }
    var n = W * H, opaque = 0, edge = 0, skin = 0, skinN = 0;
    var minX = W, maxX = -1, minY = H, maxY = -1;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var i = (y * W + x) * 4, a = d[i + 3] / 255;
        if (a > 0.5) {
          opaque++;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
        if (a > 0.05 && a < 0.95) edge++;
        /* 얼굴 프록시 — 화면 가운데 위쪽의 살색 픽셀 */
        if (x > W * 0.25 && x < W * 0.75 && y > H * 0.08 && y < H * 0.55 && a > 0.5) {
          var r = d[i], gg = d[i + 1], b = d[i + 2];
          skinN++;
          if (r > 60 && r > gg && gg > b * 0.8 && r - gg > 10 && r - b > 15 && r < 250) skin++;
        }
      }
    }
    var cover = opaque / n;
    if (cover < 0.08) return 'too-small';
    if (cover > 0.92) return 'too-full';
    if (edge / n > 0.12) return 'fringe';
    if (skinN < n * 0.02 || skin / skinN < 0.05) return 'no-face';
    if ((maxY - minY) < H * 0.3) return 'small-person';
    if (minY < 1 && cover > 0.6) return 'cropped';
    return '';
  }

  function pack(img) {
    var maxW = 640, maxH = 800;
    var k = Math.min(1, maxW / img.width, maxH / img.height);
    var w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(img, 0, 0, w, h);
    var out = '';
    try { out = cv.toDataURL('image/webp', 0.86); } catch (e) { out = ''; }
    if (!out || out.indexOf('data:image/webp') !== 0) {
      try { out = cv.toDataURL('image/png'); } catch (e) { out = ''; }
    }
    if (!out) return '';
    /* Firestore 문서 한도(1MB) 보호 — 컷아웃은 380,000자 이하만 */
    if (out.length > 380000) {
      var k2 = Math.sqrt(380000 / out.length) * 0.98;
      cv.width = Math.max(1, Math.round(w * k2)); cv.height = Math.max(1, Math.round(h * k2));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      try { out = cv.toDataURL('image/webp', 0.8); } catch (e) { return ''; }
      if (out.length > 380000) return '';
    }
    return out;
  }

  async function run(src) {
    if (!available()) return { cut: null, why: 'no-wasm' };
    if (typeof src === 'string' && /^data:image\/(png|webp)/.test(src)) return { cut: null, why: 'already-cut' };
    var m;
    try { m = await loadModule(); } catch (e) { return { cut: null, why: 'module' }; }
    if (!m || typeof m.removeBackground !== 'function') return { cut: null, why: 'module' };

    var blob;
    try {
      blob = await Promise.race([
        m.removeBackground(src),
        new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, TIMEOUT); })
      ]);
    } catch (e) { return { cut: null, why: 'remove' }; }
    if (!blob) return { cut: null, why: 'remove' };

    var cut;
    try { cut = await toImage(URL.createObjectURL(blob)); }
    catch (e) { return { cut: null, why: 'decode' }; }
    var why = verdict(cut);
    if (why) return { cut: null, why: why };
    var packed = pack(cut);
    if (!packed) return { cut: null, why: 'pack' };
    return { cut: packed, why: '' };
  }

  root.PhotoCut = { run: run, available: available, verdict: verdict };
})(typeof window !== 'undefined' ? window : this);
