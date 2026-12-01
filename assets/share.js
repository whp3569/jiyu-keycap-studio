/* ==========================================================================
   PARIS STUDIO — 공유 (v6.4)
   · 카카오톡 1순위 — 카카오 JavaScript SDK 의 Kakao.Share.sendDefault 로
     공유 창을 거치지 않고 카카오톡을 바로 연다(2026-11-29 요청: "카톡 문자를 누르면
     카톡으로 넘어가지 않는데"). SDK·키가 없거나 실패하면 아래로 넘어간다.
   · navigator.share 2순위(휴대폰 공유 창)
   · 실패/미지원: 링크 복사 + X 문구 복사
   · 초대 코드(?ref=)를 붙여 공유한다. 코드는 localStorage 에만 저장.
   v6.3 — 페이지별 문구·표식을 몸통 속성으로 넘길 수 있게 (다른 페이지는 그대로):
     <body data-share-title="…" data-share-text="…" data-share-extra="sh=1">
   · 공유 시트 성공·링크 복사 성공 때 document 에 'paris-share-done' 을 쏘고,
     듣는 쪽이 e.detail.msg 를 적으면 그 문구로 토스트를 띄운다(적립 안내 등).
   ========================================================================== */
(function () {
  'use strict';
  var KEY = 'paris-user-v1';

  /* ---------------- 카카오톡 공유 ----------------
     developers.kakao.com 앱 '파리 스튜디오'(앱 ID 1670934, 2026-11-29 등록).
     아래 JavaScript 키는 공개돼도 되는 키다 — REST·Admin 키와 클라이언트 시크릿은 쓰지도 넣지도 않는다.
     SDK 도메인 https://whp3569.github.io 등록됨(플랫폼 키 > JavaScript SDK 도메인).
     다른 이름을 쓸 페이지는 <meta name="kakao-js-key" content="..."> 또는
     window.PARIS_KAKAO_KEY 로 덮어쓸 수 있다. */
  var KAKAO_KEY = '44690e699bc89fb784b41b60d02aeb84';
  /* 공식 CDN 의 SDK for JavaScript 2.7.4.
     (developers.kakao.com/sdk/js/kakao.min.js 는 구버전 v1 로 301 이라 쓰지 않는다 — API 가 Kakao.Link 였다.) */
  var KAKAO_SDK = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js';

  function kakaoKey() {
    try { if (window.PARIS_KAKAO_KEY) return String(window.PARIS_KAKAO_KEY); } catch (e) {}
    var m = document.querySelector('meta[name="kakao-js-key"]');
    if (m) return String(m.getAttribute('content') || '').trim();
    return KAKAO_KEY;
  }
  function kakaoReady() {
    var K = window.Kakao;
    return !!(K && K.Share && K.isInitialized && K.isInitialized());
  }
  /* SDK 는 페이지가 뜬 뒤 미리 불러 둔다. 누른 순간에 불러오면 그 사이 제스처가 끊겨
     휴대폰에서 카카오톡이 열리지 않을 수 있어서, 누를 때는 이미 준비돼 있게 한다. */
  function loadKakao(cb) {
    cb = cb || function () {};
    if (kakaoReady()) return cb(true);
    if (!kakaoKey()) return cb(false);
    var q = window.__parisKakaoQ || (window.__parisKakaoQ = []);
    q.push(cb);
    if (window.__parisKakaoBusy) return;
    window.__parisKakaoBusy = true;
    function finish(ok) {
      var list = window.__parisKakaoQ || [];
      window.__parisKakaoQ = [];
      window.__parisKakaoBusy = false;
      window.__parisKakaoOk = ok;
      for (var i = 0; i < list.length; i++) { try { list[i](ok); } catch (e) {} }
    }
    try {
      if (window.Kakao && window.Kakao.init) {
        if (!window.Kakao.isInitialized()) window.Kakao.init(kakaoKey());
        return finish(kakaoReady());
      }
      var s = document.createElement('script');
      s.src = KAKAO_SDK;
      s.async = true;
      s.onload = function () {
        try { if (window.Kakao && !window.Kakao.isInitialized()) window.Kakao.init(kakaoKey()); } catch (e) {}
        finish(kakaoReady());
      };
      s.onerror = function () { finish(false); };
      document.head.appendChild(s);
      setTimeout(function () { if (window.__parisKakaoBusy) finish(false); }, 8000);
    } catch (e) { finish(false); }
  }
  /* 카드 그림 — 페이지의 og:image, 없으면 사이트 공통 카드 */
  function kakaoImage() {
    var m = document.querySelector('meta[property="og:image"]');
    var src = m ? String(m.getAttribute('content') || '').trim() : '';
    if (!src) src = (location.pathname.indexOf('/jiyu-keycap-studio/') === 0 ? '/jiyu-keycap-studio/' : '/') + 'assets/og/cafe.jpg';
    try { return new URL(src, location.href).href; } catch (e) { return src; }
  }
  /* 카카오 기본 템플릿(feed) — 제목·설명·그림·링크, 단추 하나('보러 가기') */
  function kakaoPayload(url) {
    var p = payloadFor(url);
    var link = { mobileWebUrl: url, webUrl: url };
    return {
      objectType: 'feed',
      content: {
        title: String(p.title || document.title).slice(0, 100),
        description: String(p.text || '').slice(0, 200),
        imageUrl: kakaoImage(),
        imageWidth: 1200,
        imageHeight: 630,
        link: link
      },
      buttons: [{ title: '보러 가기', link: link }]
    };
  }
  function kakaoSend(url, fail) {
    if (!kakaoReady()) return fail();
    try { window.Kakao.Share.sendDefault(kakaoPayload(url)); }
    catch (e) { return fail(); }
    done(url, 'kakao');   /* 카카오톡으로 넘긴 시점에 알린다 — 휴대폰에서는 이 화면이 잠들어 결과를 못 받는다 */
  }
  function kakaoShare(url, fail) {
    fail = fail || function () {};
    if (!kakaoKey()) return fail();
    if (kakaoReady()) return kakaoSend(url, fail);
    loadKakao(function (ok) { if (ok) kakaoSend(url, fail); else fail(); });
  }
  function state() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function code() {
    var s = state();
    if (!s.code) {
      var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = '';
      for (var i = 0; i < 4; i++) out += abc[Math.floor(Math.random() * abc.length)];
      s.code = 'P-' + out; save(s);
    }
    return s.code;
  }
  function attr(name) {
    try { return (document.body && document.body.getAttribute(name)) || ''; } catch (e) { return ''; }
  }
  function pageUrl() {
    var u = location.origin + location.pathname;
    var qs = ['ref=' + encodeURIComponent(code())];
    var extra = attr('data-share-extra').replace(/^[?&]+/, '').trim();
    if (extra) qs.push(extra);
    return u + '?' + qs.join('&');
  }
  function payloadFor(url) {
    return {
      title: attr('data-share-title') || document.title,
      text: attr('data-share-text') || ('파리 스튜디오 — ' + document.title),
      url: url
    };
  }
  /* 공유가 실제로 끝났을 때(시트 성공·복사 성공) — 페이지가 포인트를 줄 수 있게 알린다. */
  function done(url, how) {
    var detail = { url: url, how: how };
    try { document.dispatchEvent(new CustomEvent('paris-share-done', { detail: detail })); } catch (e) {}
    var msg = detail.msg;
    if (!msg) msg = how === 'kakao' ? '카카오톡으로 보내요'
      : (how === 'share' ? '공유했어요' : (how === 'copy-x' ? 'X에 붙여 넣을 문구를 복사했어요' : '링크를 복사했어요'));
    toast(msg);
  }
  function toast(msg) {
    var t = document.getElementById('__shareToast');
    if (!t) {
      t = document.createElement('div');
      t.id = '__shareToast';
      t.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translate(-50%,16px);background:#33242C;color:#fff;' +
        'font:700 12.5px/1.4 -apple-system,"Apple SD Gothic Neo",sans-serif;padding:10px 14px;border-radius:12px;' +
        'opacity:0;pointer-events:none;transition:.2s;z-index:9999;max-width:90vw;text-align:center';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    requestAnimationFrame(function () { t.style.opacity = '1'; t.style.transform = 'translate(-50%,0)'; });
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.style.opacity = '0'; t.style.transform = 'translate(-50%,16px)'; }, 2400);
  }
  function copy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function menu(anchor, url) {
    var old = document.getElementById('__shareMenu');
    if (old) old.remove();
    var box = document.createElement('div');
    box.id = '__shareMenu';
    box.style.cssText = 'position:fixed;z-index:9998;background:#fff;border:1px solid rgba(180,87,122,.3);' +
      'border-radius:14px;box-shadow:0 18px 40px -20px rgba(60,20,45,.5);padding:6px;min-width:196px;' +
      'font:700 12.5px/1.2 -apple-system,"Apple SD Gothic Neo",sans-serif;color:#33242C';
    var r = anchor.getBoundingClientRect();
    box.style.left = Math.min(window.innerWidth - 210, Math.max(8, r.left)) + 'px';
    box.style.top = Math.min(window.innerHeight - 150, r.bottom + 8) + 'px';
    box.innerHTML =
      (kakaoKey() ? '<button data-a="kakao" style="display:block;width:100%;text-align:left;padding:10px;border:0;background:none;border-radius:9px;cursor:pointer">카카오톡으로 보내기</button>' : '') +
      '<button data-a="copy" style="display:block;width:100%;text-align:left;padding:10px;border:0;background:none;border-radius:9px;cursor:pointer">링크 복사</button>' +
      '<button data-a="x" style="display:block;width:100%;text-align:left;padding:10px;border:0;background:none;border-radius:9px;cursor:pointer">X에 올릴 문구 복사</button>';
    document.body.appendChild(box);
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]');
      if (!b) return;
      e.preventDefault();
      var a = b.dataset.a;
      if (a === 'kakao') {
        box.remove();
        kakaoShare(url, function () {
          toast('카카오톡 연결이 안 돼요 · 링크를 복사할게요');
          if (copy(url)) done(url, 'copy');
        });
        return;
      }
      if (a === 'copy') {
        if (copy(url)) done(url, 'copy'); else toast('복사가 안 돼요 — 길게 눌러 복사해 주세요');
      }
      if (a === 'x') {
        var txt = payloadFor(url).title + ' ' + url;
        if (copy(txt)) done(url, 'copy-x'); else toast('복사가 안 돼요');
      }
      box.remove();
    });
    setTimeout(function () {
      document.addEventListener('pointerdown', function close(ev) {
        if (!box.contains(ev.target)) { box.remove(); document.removeEventListener('pointerdown', close); }
      });
    }, 30);
  }
  function wired(el) {
    if (el.__shareWired) return; el.__shareWired = true;
    el.addEventListener('click', function (e) {
      e.preventDefault();
      var url = pageUrl();
      /* 1) 카카오톡 — SDK 가 준비돼 있으면 바로 Kakao.Share.sendDefault */
      if (kakaoKey()) {
        return kakaoShare(url, fallbackShare);
      }
      fallbackShare();
      function fallbackShare() {
        if (navigator.share) {
          navigator.share(payloadFor(url)).then(function () { done(url, 'share'); })
            .catch(function () { menu(el, url); });
        } else {
          menu(el, url);
        }
      }
    });
  }
  function boot() {
    var list = document.querySelectorAll('[data-share]');
    if (!list.length) {
      var host = document.querySelector('.sg-links') || document.querySelector('.foot') || document.querySelector('.sf-links');
      if (host) {
        var a = document.createElement('a');
        a.href = '#'; a.setAttribute('data-share', ''); a.textContent = '이 페이지 공유';
        host.appendChild(a);
        list = [a];
      }
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-share]'), wired);
  }
  function warmKakao() {
    if (!kakaoKey()) return;
    var go = function () { setTimeout(function () { loadKakao(function () {}); }, 600); };
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  warmKakao();
  window.ParisShare = { url: pageUrl, code: code, kakao: kakaoShare, kakaoReady: kakaoReady };
})();
