/* ==========================================================================
   PARIS STUDIO — 공유 (v6.3)
   · navigator.share 1순위(모바일에서 카카오톡이 목록에 뜸)
   · 실패/미지원: 링크 복사 + X 문구 복사 (앱 키·SDK 없이 동작)
   · 초대 코드(?ref=)를 붙여 공유한다. 코드는 localStorage 에만 저장.
   v6.3 — 페이지별 문구·표식을 몸통 속성으로 넘길 수 있게 (다른 페이지는 그대로):
     <body data-share-title="…" data-share-text="…" data-share-extra="sh=1">
   · 공유 시트 성공·링크 복사 성공 때 document 에 'paris-share-done' 을 쏘고,
     듣는 쪽이 e.detail.msg 를 적으면 그 문구로 토스트를 띄운다(적립 안내 등).
   ========================================================================== */
(function () {
  'use strict';
  var KEY = 'paris-user-v1';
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
    if (!msg) msg = how === 'share' ? '공유했어요' : (how === 'copy-x' ? 'X에 붙여 넣을 문구를 복사했어요' : '링크를 복사했어요');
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
      '<button data-a="copy" style="display:block;width:100%;text-align:left;padding:10px;border:0;background:none;border-radius:9px;cursor:pointer">링크 복사</button>' +
      '<button data-a="x" style="display:block;width:100%;text-align:left;padding:10px;border:0;background:none;border-radius:9px;cursor:pointer">X에 올릴 문구 복사</button>' +
      '<a data-a="kakao" href="#" style="display:block;padding:10px;border-radius:9px;color:#7A6470;font-weight:600;text-decoration:none">카카오톡은 휴대폰에서 더 편해요</a>';
    document.body.appendChild(box);
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]');
      if (!b) return;
      e.preventDefault();
      var a = b.dataset.a;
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
      if (navigator.share) {
        navigator.share(payloadFor(url)).then(function () { done(url, 'share'); })
          .catch(function () { menu(el, url); });
      } else {
        menu(el, url);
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
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.ParisShare = { url: pageUrl, code: code };
})();
