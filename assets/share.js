/* ==========================================================================
   PARIS STUDIO — 공유 (v6.2)
   · navigator.share 1순위(모바일에서 카카오톡이 목록에 뜸)
   · 실패/미지원: 링크 복사 + X 문구 복사 (앱 키·SDK 없이 동작)
   · 초대 코드(?ref=)를 붙여 공유한다. 코드는 localStorage 에만 저장.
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
  function pageUrl() {
    var u = location.origin + location.pathname;
    return u + (u.indexOf('?') >= 0 ? '&' : '?') + 'ref=' + encodeURIComponent(code());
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
      if (a === 'copy') { toast(copy(url) ? '링크를 복사했어요' : '복사가 안 돼요 — 길게 눌러 복사해 주세요'); }
      if (a === 'x') {
        var txt = document.title + ' ' + url;
        toast(copy(txt) ? 'X에 붙여 넣을 문구를 복사했어요' : '복사가 안 돼요');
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
      var payload = { title: document.title, text: '파리 스튜디오 — ' + document.title, url: url };
      if (navigator.share) {
        navigator.share(payload).then(function () { toast('공유했어요'); })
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
