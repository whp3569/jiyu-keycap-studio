/* PARIS STUDIO — 미아 방지 가드 (v1, 2026-11-29)
   목적: 처음 온 사람이 어떤 화면에 들어와도 '나가는 길'을 항상 볼 수 있게 한다.
   1) 첫 화면에 홈(또는 파리 홈 /cafe/) 링크나 뒤로 가는 단추가 없으면
      왼쪽 아래에 [‹ 뒤로] [홈] 알약 단추를 붙인다. (44px, 하단 탭·고정 바 위)
      — 넓은 인쇄용 화면처럼 고정 위치가 화면 밖으로 밀리면 문서 맨 위 고정 바로 바꾼다.
      — 이미 가드 단추가 있으면 두 번 붙이지 않고, 페이지가 제 단추를 만들면 스스로 사라진다.
   2) Esc 를 누르면 열려 있는 시트·모달을 닫는다. (✕·닫기·close 단추 → 없으면 바깥 층)
      '확인'·'취소' 같은 확정 단추는 절대 누르지 않는다 — Esc 가 결제·삭제를 확정하면 안 되니까.
   3) 바깥 사이트로 나가는 링크는 새 탭으로 연다. (target=_blank rel=noopener)
   페이지마다 규격을 고치지 않아도 되도록 이 파일 하나만 불러온다.
   규격: docs/page-template.md · 색: assets/shell.css 변수와 같음
   켜는 곳: 전 페이지의 </body> 앞 한 줄 <script src="../assets/page-guard.js" defer></script>
            (index.html·studio.html·비공개 자산은 자체 상단 바가 있어 뺐다) */
(function () {
  'use strict';

  var script = document.currentScript;
  var BASE = script && script.src ? script.src.replace(/assets\/page-guard\.js.*$/, '') : '/jiyu-keycap-studio/';
  var ROOT = new URL(BASE, location.href).href;
  var ORIGIN = location.origin;
  var GUARD_ID = 'pgExit';

  function css(el) { return window.getComputedStyle(el); }

  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var s = css(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity || '1') > 0.05;
  }

  function nearTop(el) {
    var r = el.getBoundingClientRect();
    var limit = Math.min(window.innerHeight * 0.62, 540);
    return r.top < limit && r.bottom > -40;
  }

  function abs(href) {
    try { return new URL(href, location.href).href; } catch (e) { return ''; }
  }

  function isHomeLink(a) {
    var u = abs(a.getAttribute('href') || '');
    if (!u) return false;
    var rootNoSlash = ROOT.replace(/\/$/, '');
    return u === ROOT || u === ROOT + 'index.html' || u === rootNoSlash || u === ORIGIN + '/' + BASE.replace(/^https?:\/\/[^/]+\//, '').replace(/\/$/, '');
  }

  function isHubLink(a) {  /* 통합 홈(파리 홈) — /cafe/ 도 홈으로 본다 */
    var u = abs(a.getAttribute('href') || '');
    return /\/cafe\/?(index\.html)?(#.*)?$/.test(u);
  }

  function label(el) {
    return ((el.innerText || '') + ' ' + (el.getAttribute && (el.getAttribute('aria-label') || '') || '')).trim();
  }

  function isBackEl(el) {
    var t = label(el);
    if (/[‹←◀]/.test(t.slice(0, 3)) || /뒤로|이전|돌아가|back/i.test(t)) return true;
    var oc = (el.getAttribute && el.getAttribute('onclick')) || '';
    return /history\.(back|go)/.test(oc);
  }

  function hasExit() {
    var links = document.querySelectorAll('a[href], button, [role="button"]');
    var home = false, back = false, tabsHome = false, stickyHub = false;
    for (var i = 0; i < links.length; i++) {
      var el = links[i];
      if (el.closest && el.closest('#' + GUARD_ID)) continue;   /* 내가 붙인 단추는 빼고 센다 */
      if (!visible(el)) continue;
      if (el.tagName === 'A' && isHomeLink(el) && nearTop(el)) home = true;
      if (isBackEl(el) && nearTop(el)) back = true;
      if (el.closest && el.closest('.ps-tabs') && el.tagName === 'A' && isHomeLink(el)) tabsHome = true;
      /* 칩줄처럼 늘 붙어 있는(sticky·fixed) 자리의 카페 링크 — 스크롤해도 보인다.
         이게 있으면 아래에 뜨는 단추는 목록을 덮기만 하므로 붙이지 않는다. */
      if (el.tagName === 'A' && isHubLink(el) && stickyAncestor(el)) stickyHub = true;
    }
    /* 파리 홈(/cafe/) 링크도 '홈'으로 인정 — 첫 화면에 있으면 */
    for (var j = 0; j < links.length; j++) {
      var a = links[j];
      if (a.closest && a.closest('#' + GUARD_ID)) continue;
      if (a.tagName === 'A' && visible(a) && nearTop(a) && (isHomeLink(a) || isHubLink(a))) home = true;
    }
    return { home: home || tabsHome, back: back, stickyHub: stickyHub };
  }

  /* 늘 붙어 있는 자리(sticky·fixed)인지 — 조상 중에 하나라도. */
  function stickyAncestor(el) {
    var p = el;
    while (p && p !== document.body) {
      var s = css(p);
      if (s.position === 'sticky' || s.position === 'fixed') return true;
      p = p.parentElement;
    }
    return false;
  }

  function buildChip(missingHome, missingBack) {
    var old = document.getElementById(GUARD_ID);
    var tabs = document.querySelector('.ps-tabs, .cf-tabs, .mk-scope .tabs');
    var tabsVisible = tabs && css(tabs).display !== 'none' && tabs.getBoundingClientRect().height > 10;
    var bottomBar = document.querySelector('.ps-bottom');
    var barVisible = bottomBar && css(bottomBar).display !== 'none' && bottomBar.getBoundingClientRect().height > 10;
    var lift = tabsVisible ? 74 : (barVisible ? 76 : 14);
    /* '홈 화면에 추가' 안내(카페·앱형 화면)가 떠 있으면 그 높이만큼 더 올린다 — 안내가 알약을 덮던 문제. */
    var banner = document.querySelector('#cfInstall.on, #__instBar');
    var bannerVisible = false;
    if (banner) {
      var br = banner.getBoundingClientRect();
      var bcs = css(banner);
      if (br.height > 10 && br.bottom > window.innerHeight - 260 && bcs.display !== 'none' && parseFloat(bcs.opacity || '1') > 0.05) {
        lift += Math.round(br.height) + 6;
        bannerVisible = true;
      }
    }
    /* 단추 자리(하단 탭·안내 배너 유무)까지 key에 넣는다 — 단추를 먼저 만들고 하단 탭이 나중에 붙으면
       lift가 14로 남아 탭 바 밑에 깔리던 문제(2026-11-29 실측). 상태가 바뀌면 다시 만든다. */
    var key = (missingHome ? 'h' : '') + (missingBack ? 'b' : '') + (tabsVisible ? 'T' : '_') + (barVisible ? 'B' : '_') + (bannerVisible ? 'N' : '_');
    /* 같은 내용이면 다시 만들지 않는다 — 칩이 스스로 화면 변화를 일으켜
       지켜보는 쪽(MutationObserver)이 되울리는 것을 막는다. */
    if (old && old.getAttribute('data-key') === key) return;
    if (old) old.remove();
    if (!missingHome && !missingBack) return;

    var wrap = document.createElement('div');
    wrap.id = GUARD_ID;
    wrap.setAttribute('data-key', key);
    wrap.setAttribute('role', 'navigation');
    wrap.setAttribute('aria-label', '나가는 길');
    /* 넓은 인쇄용 종이(210mm)처럼 줄여서 보는 페이지 —
       고정 위치가 화면 밖으로 밀리므로 문서 맨 위에 일반 흐름으로 붙인다. */
    var wide = (document.documentElement.scrollWidth || 0) > (document.documentElement.clientWidth || window.innerWidth) + 40;
    if (wide) {
      wrap.style.cssText = [
        'position:sticky', 'top:0', 'z-index:90', 'display:flex', 'gap:6px', 'align-items:center',
        'padding:7px 10px', 'background:#FFFDF8', 'border-bottom:1px solid rgba(180,87,122,.22)',
        'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'
      ].join(';');
    } else {
    wrap.style.cssText = [
      'position:fixed', 'left:10px', 'z-index:72',
      'bottom:calc(' + lift + 'px + env(safe-area-inset-bottom,0px))',
      'display:flex', 'gap:6px', 'align-items:center',
      'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'
    ].join(';');
    }

    function pill(txt, href, onClick, primary) {
      var b = document.createElement(href ? 'a' : 'button');
      if (href) b.href = href; else b.type = 'button';
      b.textContent = txt;
      b.style.cssText = [
        'min-height:44px', 'min-width:44px', 'padding:0 12px',
        'display:inline-flex', 'align-items:center', 'justify-content:center', 'gap:4px',
        'border-radius:999px', 'cursor:pointer', 'text-decoration:none', 'box-sizing:border-box',
        'border:1px solid ' + (primary ? 'transparent' : 'rgba(180,87,122,.30)'),
        'background:' + (primary ? 'rgba(143,65,98,.96)' : 'rgba(255,253,248,.94)'),
        'color:' + (primary ? '#fff' : '#4A3A44'),
        'font:inherit', 'font-size:12px', 'font-weight:800', 'letter-spacing:-.2px',
        'box-shadow:0 4px 14px -6px rgba(80,40,60,.42)',
        '-webkit-tap-highlight-color:transparent'
      ].join(';');
      if (onClick) b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      });
      return b;
    }

    /* 뒤로는 '이 사이트 안에서 들어왔을 때'만 진짜 뒤로.
       검색·메신저·QR로 바깥에서 처음 들어온 사람에게 history.back()은
       사이트 밖으로 내보내는 단추가 된다 — 그때는 홈으로 보낸다. */
    var fromSite = false;
    try { fromSite = (document.referrer || '').indexOf(ORIGIN) === 0; } catch (e) { fromSite = false; }
    if (missingBack) {
      wrap.appendChild(pill('‹ 뒤로', '', function () {
        if (fromSite && history.length > 1) { history.back(); return; }
        location.href = ROOT;
      }, false));
    }
    if (missingHome) {
      /* 카페·놀이 페이지에서는 '홈'이 스튜디오 첫 화면이 아니라 파리 카페로 간다.
         스튜디오 첫 화면으로 튕기면 카페 여정이 끊긴다(현욱 님 지적, 2026-11-29).
         카페에 embed된 놀이(iframe)는 부모창을 직접 옮긴다. */
      var path = location.pathname.replace(/^\/jiyu-keycap-studio/, '') || '/';
      var inCafe = /^\/(cafe|piano|piano-school|karaoke|ladder|yut|omok|candy|card|clover|event|contest|jiyu|taste|shop|board)(\/|$)/.test(path) || (window.top !== window.self);
      var HOME = inCafe ? (ROOT + 'cafe/') : ROOT;
      wrap.appendChild(pill(inCafe ? '카페' : '홈', '', function () {
        if (window.top !== window.self) {
          try { window.top.location.href = HOME; return; } catch (e) {}
        }
        location.href = HOME;
      }, true));
    }
    if (wide) document.body.insertBefore(wrap, document.body.firstChild);
    else document.body.appendChild(wrap);
  }

  function run() {
    if (!document.body) return;
    var st = hasExit();
    /* 카페 안 놀이 페이지(/piano/·/karaoke/ 등)는 화면 맨 밑 메뉴가 없어져 길을 잃는다.
       자기 홈 링크가 있어도 '카페' 단추를 꼭 붙인다. (/cafe/ 자체는 자기 탭바가 있다) */
    var p = location.pathname.replace(/^\/jiyu-keycap-studio/, '') || '/';
    var cafeChild = /^\/(piano|piano-school|karaoke|ladder|yut|omok|candy|card|clover|jiyu|taste|event)(\/|$)/.test(p) || (window.top !== window.self);
    /* 늘 보이는 칩줄에 '카페'가 있으면(놀이 페이지) 아래에 뜨는 단추는 만들지 않는다 —
       곡 목록·게임판 위에 겹쳐 누를 수 없게 만들던 원인(2026-11-29 B-tap). */
    buildChip((cafeChild && !st.stickyHub) ? true : !st.home, st.stickyHub ? false : !st.back);
  }

  /* 바깥 링크는 새 탭 */
  function externalize(root) {
    var links = (root || document).querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var h = a.getAttribute('href') || '';
      if (!h || h.charAt(0) === '#') continue;
      var u = abs(h);
      if (!u || u.indexOf(ORIGIN) === 0) continue;
      if (!/^https?:/i.test(u)) continue;
      /* 이 사이트 배포 주소(같은 사이트의 절대 주소)는 그대로 둔다 */
      if (u.indexOf('whp3569.github.io/jiyu-keycap-studio') !== -1) continue;
      if (!a.getAttribute('target')) a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
    }
  }

  /* Esc — 열린 시트/모달을 닫는다 */
  var CLOSE_RE = /^(✕|✖|×|╳|✗|X|x|←|‹|◀)$/;
  function bigOverlays() {
    var out = [];
    var els = document.querySelectorAll('body *');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var r = el.getBoundingClientRect();
      if (r.width < innerWidth * 0.45 || r.height < innerHeight * 0.2) continue;
      var s = css(el);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity || '1') < 0.05) continue;
      if ((s.position === 'fixed' || s.position === 'absolute') && parseFloat(s.zIndex || '0') >= 5) out.push(el);
    }
    return out;
  }

  function closeTopOverlay() {
    var ov = bigOverlays();
    if (!ov.length) return false;
    var scope = ov[ov.length - 1];
    var cands = (scope.querySelectorAll ? scope.querySelectorAll('button, a, [role="button"]') : []);
    var pool = [];
    for (var i = 0; i < cands.length; i++) if (visible(cands[i])) pool.push(cands[i]);
    /* '확인'·'취소' 같은 확정 단추는 절대 누르지 않는다 — Esc 가 결제·삭제를 확정하면 안 되니까. */
    for (var k = 0; k < pool.length; k++) {
      var el = pool[k];
      var t = ((el.innerText || '').trim() || el.getAttribute('aria-label') || '').trim();
      if (CLOSE_RE.test(t) || /^(닫기|닫어|나가기|close|dismiss)$/i.test(t)) { el.click(); return true; }
    }
    /* 단추가 없으면 바깥 어두운 층(scrim)을 누른다 */
    for (var m = 0; m < ov.length; m++) {
      var o = ov[m];
      var cls = (o.className || '') + '';
      if (/scrim|backdrop|mask|overlay/i.test(cls) && o !== scope) { o.click(); return true; }
    }
    return false;
  }

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    if (closeTopOverlay()) e.preventDefault();
  }, true);

  function boot() {
    run();
    externalize(document);
    /* 화면이 늦게 그려지는 페이지(앱형·포스터)를 위해 몇 번 더 확인한다 */
    [400, 1000, 2200].forEach(function (ms) { setTimeout(run, ms); });
    setTimeout(function () { externalize(document); }, 700);
    window.addEventListener('load', function () { run(); setTimeout(run, 500); });
    if (window.MutationObserver) {
      var pending = null;
      var mo = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          if (muts[i].addedNodes && muts[i].addedNodes.length) {
            if (pending) clearTimeout(pending);
            pending = setTimeout(function () { run(); externalize(document); }, 120);
            return;
          }
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    }
    window.addEventListener('resize', run);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
