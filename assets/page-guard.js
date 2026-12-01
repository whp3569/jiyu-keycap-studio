/* PARIS STUDIO — 미아 방지 가드 (v2, 2026-11-29)
   목적: 처음 온 사람이 어떤 화면에 들어와도 '파리 카페 홈(/cafe/)'으로 돌아가는 길을 항상 보게 한다.
         (현욱 님 지시: 카페 홈이 이 사이트의 메인 홈이다 — docs/site-concept.md)
   1) 화면을 열었을 때 늘 보이는 자리에 카페 홈 링크가 없으면
      왼쪽 아래에 [지금 · 화면이름] [☕ 카페 홈] [‹ 뒤로] 단추를 붙인다. (44px, 하단 탭·고정 바 위)
      — 넓은 인쇄용 화면처럼 고정 위치가 화면 밖으로 밀리면 문서 맨 위 고정 바로 바꾼다.
      — 이미 가드 단추가 있으면 두 번 붙이지 않고, 페이지가 제 단추를 만들면 스스로 사라진다.
      — 카페 홈(/cafe/) 자신과 다른 화면에 끼워 넣은 틀(iframe) 안에는 붙이지 않는다.
   2) Esc 를 누르면 열려 있는 시트·모달을 닫는다. (✕·닫기·close 단추 → 없으면 바깥 층)
      '확인'·'취소' 같은 확정 단추는 절대 누르지 않는다 — Esc 가 결제·삭제를 확정하면 안 되니까.
   3) 바깥 사이트로 나가는 링크는 새 탭으로 연다. (target=_blank rel=noopener)
   페이지마다 규격을 고치지 않아도 되도록 이 파일 하나만 불러온다.
   규격: docs/page-template.md · 개념: docs/site-concept.md · 색: assets/shell.css 변수와 같음
   켜는 곳: 전 페이지의 </body> 앞 한 줄 <script src="../assets/page-guard.js" defer></script>
            (assets/og/og.html 은 OG 그림 템플릿이라 뺐다 — 그림 안에 단추가 찍히면 안 된다) */
(function () {
  'use strict';

  var script = document.currentScript;
  var BASE = script && script.src ? script.src.replace(/assets\/page-guard\.js.*$/, '') : '/jiyu-keycap-studio/';
  /* 이 사이트의 다른 주소도 같은 사이트다 — 누르면 새 탭이 아니라 이 창에서 열린다.
     GitHub Pages 원래 주소와 짧은 주소(파리스KR) 둘 다(2026-12-01). */
  var SAME_SITE = ['whp3569.github.io/jiyu-keycap-studio', 'pariskr.netlify.app'];
  function sameSite(u) {
    for (var i = 0; i < SAME_SITE.length; i++) if (u.indexOf(SAME_SITE[i]) !== -1) return true;
    return false;
  }
  var ROOT = new URL(BASE, location.href).href;
  var ORIGIN = location.origin;
  /* 메인 홈 = 파리 카페 홈. 스튜디오 첫 화면(/)은 '만드는 곳' 소개 페이지다. */
  var CAFE = ROOT + 'cafe/';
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

  /* 파리 카페 홈(/cafe/) 링크인가 — 사이트의 '홈'은 여기 하나다. */
  function isCafeHome(a) {
    var u = abs(a.getAttribute('href') || '');
    if (!u) return false;
    var plain = u.replace(/#.*$/, '').replace(/index\.html$/, '');
    if (plain.charAt(plain.length - 1) !== '/') plain += '/';
    return plain === CAFE;
  }

  /* 스튜디오 첫 화면(/) 링크 — 이제 '홈'이 아니라 '스튜디오'다. */
  function isStudioLink(a) {
    var u = abs(a.getAttribute('href') || '');
    if (!u) return false;
    var plain = u.replace(/#.*$/, '').replace(/index\.html$/, '');
    return plain === ROOT || plain === ROOT.replace(/\/$/, '');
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

  function visibleTabsHome() {
    var tabs = document.querySelector('.ps-tabs, .cf-tabs');
    if (!tabs || css(tabs).display === 'none' || tabs.getBoundingClientRect().height < 10) return false;
    var links = tabs.querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) if (isCafeHome(links[i])) return true;
    return false;
  }

  function hasExit() {
    var links = document.querySelectorAll('a[href], button, [role="button"]');
    var home = false, back = false, stickyHub = false, studio = false, topLink = false;
    for (var i = 0; i < links.length; i++) {
      var el = links[i];
      if (el.closest && el.closest('#' + GUARD_ID)) continue;   /* 내가 붙인 단추는 빼고 센다 */
      if (!visible(el)) continue;
      if (el.tagName === 'A' && isCafeHome(el)) {
        /* '늘 보이는' 자리 — 화면에 붙어 있는(sticky·fixed) 자리의 카페 링크만 홈으로 센다.
           본문 첫머리의 링크는 스크롤하면 사라지므로, 그 경우엔 아래 단추를 붙인다. */
        if (stickyAncestor(el)) home = true;
        if (nearTop(el)) topLink = true;
      }
      if (isBackEl(el) && nearTop(el)) back = true;
      if (el.tagName === 'A' && isStudioLink(el) && nearTop(el)) studio = true;
    }
    /* 앱형 화면은 늘 붙은 하단 탭이 '홈'을 대신한다. 다만 넓은 화면에서 탭이 숨으면 세지 않는다. */
    var tabsHome = visibleTabsHome();
    stickyHub = home;
    return { home: home || tabsHome, back: back, stickyHub: stickyHub, studio: studio, topLink: topLink };
  }

  /* 지금 보고 있는 화면 이름 — 가드 단추 위에 작게 (어디에 있는지 보이게) */
  function pageName() {
    var b = document.body && document.body.getAttribute('data-page-name');
    if (b) return b;
    var m = document.querySelector('meta[name="paris:page-name"]');
    if (m && m.content) return m.content;
    var t = (document.title || '').split(/[·|—]/)[0].replace(/\s+/g, ' ').trim();
    if (t.length > 22) t = t.slice(0, 22).trim() + '…';
    return t;
  }

  /* 페이지가 스스로 화면 아래에 붙인 단추 줄(예: /kiosk/ '처음으로·뒤로').
     탭·고정 바와 달리 클래스 이름이 제각각이라 자리로 찾는다 — 화면 폭 절반 이상을 덮고
     화면 아래 끝에 붙은 fixed 줄이면 그 줄로 본다. (2026-11-29 B-2026-11-29-31) */
  function ownBottomRow() {
    var vw = window.innerWidth, vh = window.innerHeight, bestH = 0;
    var list = document.body ? document.body.getElementsByTagName('*') : [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if ((el.id && el.id === GUARD_ID) || (el.closest && el.closest('#' + GUARD_ID))) continue;
      if (el.id === 'cfInstall' || el.id === '__instBar') continue;   /* 설치 안내는 따로 센다 */
      var s = css(el);
      if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden') continue;
      if (parseFloat(s.opacity || '1') < 0.5 || s.pointerEvents === 'none') continue;
      var r = el.getBoundingClientRect();
      if (r.width < vw * 0.5 || r.height < 30 || r.height > vh * 0.4) continue;
      if (r.bottom < vh - 24) continue;                                /* 화면 아래 끝에 붙어 있어야 */
      if (r.height > bestH) bestH = r.height;
    }
    return bestH ? Math.round(bestH + 14) : 0;
  }

  /* 열려 있는 시트·모달이 알약 자리(왼쪽 아래)를 덮는가 —
     덮여 있으면 알약을 잠시 거둔다. 시트 안의 '열기·보내기' 단추 위에
     '카페 홈' 알약이 떠서 잘못 누르면 홈으로 튕기던 문제(2026-11-30, /piano/). */
  var SHEET_SEL = '[role="dialog"],[aria-modal="true"],#__instSheet,' +
    '.k6-sheet.on,.cf-shade.on,.overlay.on,.ps-a-sheet.on,.cf-cine,.sheet.on,.modal.on,.drawer.on,.pop.on';
  function sheetCoversChip(lift) {
    var vw = window.innerWidth, vh = window.innerHeight;
    var left = 10, right = Math.min(vw - 10, 268), bottom = vh - lift, top = bottom - 54;
    var veils = document.body.querySelectorAll(SHEET_SEL);
    for (var i = 0; i < veils.length; i++) {
      var el = veils[i];
      if (el.id === GUARD_ID) continue;
      var s = css(el);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity || '1') < 0.05) continue;
      var r = el.getBoundingClientRect();
      if (r.height < 40 || r.width < 40) continue;
      /* 알약이 놓일 네모와 조금이라도 겹치면 덮인 것으로 본다 */
      if (r.right <= left || r.left >= right || r.bottom <= top || r.top >= bottom) continue;
      return true;
    }
    return false;
  }

  function buildChip(missingHome, missingBack) {
    var old = document.getElementById(GUARD_ID);
    var tabs = document.querySelector('.ps-tabs, .cf-tabs, .mk-scope .tabs, .mtab');
    var tabsVisible = tabs && css(tabs).display !== 'none' && tabs.getBoundingClientRect().height > 10;
    var bottomBar = document.querySelector('.ps-bottom');
    var barVisible = bottomBar && css(bottomBar).display !== 'none' && bottomBar.getBoundingClientRect().height > 10;
    /* 탭·고정 바가 없을 때만 페이지 제 하단 줄을 찾는다(이미 올렸으면 겹치지 않는다). */
    var ownLift = (!tabsVisible && !barVisible) ? ownBottomRow() : 0;
    var lift = tabsVisible ? 74 : (barVisible ? 76 : (ownLift || 14));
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
    var name = pageName();
    /* 시트가 알약 자리를 덮으면 이번에는 만들지 않는다(시트가 닫히면 되돌아온다). */
    var veiled = sheetCoversChip(lift);
    /* 단추 자리(하단 탭·안내 배너·시트 유무)까지 key에 넣는다 — 상태가 바뀌면 다시 만든다. */
    var key = (missingHome ? 'h' : '') + (missingBack ? 'b' : '') + (tabsVisible ? 'T' : '_') + (barVisible ? 'B' : '_') + (bannerVisible ? 'N' : '_') + (ownLift ? 'R' + ownLift : '_') + (veiled ? 'M' : '_') + (window.innerWidth > 480 ? 'W' : 'n') + '|' + name;
    /* 같은 내용이면 다시 만들지 않는다 — 칩이 스스로 화면 변화를 일으켜
       지켜보는 쪽(MutationObserver)이 되울리는 것을 막는다. */
    if (old && old.getAttribute('data-key') === key) return;
    if (old) old.remove();
    if (veiled || (!missingHome && !missingBack)) return;

    var wrap = document.createElement('div');
    wrap.id = GUARD_ID;
    wrap.setAttribute('data-key', key);
    wrap.setAttribute('role', 'navigation');
    wrap.setAttribute('aria-label', '나가는 길 — 파리 카페 홈');
    /* 넓은 인쇄용 종이(210mm)처럼 줄여서 보는 페이지 —
       고정 위치가 화면 밖으로 밀리므로 문서 맨 위에 일반 흐름으로 붙인다. */
    var wide = (document.documentElement.scrollWidth || 0) > (document.documentElement.clientWidth || window.innerWidth) + 40;
    if (wide) {
      wrap.style.cssText = [
        'position:sticky', 'top:0', 'z-index:999', 'display:flex', 'gap:6px', 'align-items:center', 'flex-wrap:wrap',
        'padding:7px 10px', 'background:#FFFDF8', 'border-bottom:1px solid rgba(180,87,122,.22)',
        'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'
      ].join(';');
    } else {
      wrap.style.cssText = [
        'position:fixed', 'left:10px', 'z-index:999', 'pointer-events:auto',
        'bottom:calc(' + lift + 'px + env(safe-area-inset-bottom,0px))',
        'display:flex', 'gap:6px', 'align-items:center', 'flex-wrap:nowrap', 'max-width:calc(100vw - 20px)',
        'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'
      ].join(';');
    }

    /* '지금 · 화면이름' — 홈에서 어디로 들어왔는지 화면 위에서 바로 보이게. 단추 줄과 같은 줄에 둔다.
       폰(≤480px)에서는 이 이름표를 달지 않는다 — 알약이 화면 절반을 덮어
       가격 줄·작업 단추 위에 걸리면 누를 곳을 가로챘다. 넓은 화면에서만 붙인다. */
    if (name && !wide && window.innerWidth > 480) {
      var now = document.createElement('span');
      now.textContent = '지금 · ' + name;
      now.style.cssText = [
        'order:-1', 'flex:0 1 auto', 'min-width:0', 'max-width:104px',
        'padding:0 9px', 'height:28px', 'line-height:28px', 'border-radius:999px',
        'background:rgba(255,253,248,.92)', 'border:1px solid rgba(180,87,122,.22)',
        'color:#7A6470', 'font-size:9.5px', 'font-weight:800', 'letter-spacing:-.1px',
        'white-space:nowrap', 'overflow:hidden', 'text-overflow:ellipsis',
        'box-shadow:0 2px 8px -6px rgba(80,40,60,.4)'
      ].join(';');
      wrap.appendChild(now);
    }

    function pill(txt, href, onClick, primary) {
      var b = document.createElement(href ? 'a' : 'button');
      if (href) b.href = href; else b.type = 'button';
      b.textContent = txt;
      var aria = primary ? '파리 카페 홈으로 돌아가기' : (txt === '‹' ? '뒤로 가기' : txt);
      b.setAttribute('aria-label', aria);
      if (txt === '‹') b.title = '뒤로 가기';
      b.style.cssText = [
        'min-height:44px', txt === '‹' ? 'width:44px' : 'min-width:44px', txt === '‹' ? 'padding:0' : 'padding:0 13px',
        'display:inline-flex', 'align-items:center', 'justify-content:center', 'gap:4px', 'flex:none',
        'border-radius:999px', 'cursor:pointer', 'text-decoration:none', 'box-sizing:border-box',
        'border:1px solid ' + (primary ? 'transparent' : 'rgba(180,87,122,.30)'),
        'background:' + (primary ? 'rgba(143,65,98,.96)' : 'rgba(255,253,248,.94)'),
        'color:' + (primary ? '#FFFDF8' : '#4A3A44'),
        'font:inherit', 'font-size:' + (txt === '‹' ? '17px' : '12px'), 'font-weight:800', 'letter-spacing:-.2px',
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
       사이트 밖으로 내보내는 단추가 된다 — 그때는 카페 홈으로 보낸다. */
    var fromSite = false;
    try { fromSite = (document.referrer || '').indexOf(ORIGIN) === 0; } catch (e) { fromSite = false; }
    if (missingBack) {
      wrap.appendChild(pill('‹', '', function () {
        if (fromSite && history.length > 1) { history.back(); return; }
        location.href = CAFE;
      }, false));
    }
    if (missingHome) {
      /* 끼워 넣은 틀(iframe) 안이면 부모창을 카페 홈으로 옮긴다. */
      wrap.appendChild(pill('☕ 카페 홈', '', function () {
        if (window.top !== window.self) {
          try { window.top.location.href = CAFE; return; } catch (e) {}
        }
        location.href = CAFE;
      }, true));
    }
    if (wide) document.body.insertBefore(wrap, document.body.firstChild);
    else document.body.appendChild(wrap);
  }

  function pathNow() {
    var p = location.pathname;
    var i = p.indexOf('/jiyu-keycap-studio');
    if (i >= 0) p = p.slice(i + '/jiyu-keycap-studio'.length);
    return p || '/';
  }

  function run() {
    if (!document.body) return;
    /* 다른 화면에 끼워 넣은 틀(iframe) 안에는 단추를 만들지 않는다 —
       넣은 쪽 화면에 이미 출구가 있고, 틀 안 단추는 그 화면의 조작부를 덮는다. */
    if (window.top !== window.self) return;
    var p = pathNow();
    /* 카페 홈 자신은 홈이다 — 돌아갈 곳이 없으니 단추도 만들지 않는다. */
    if (/^\/cafe\/?(index\.html)?$/.test(p)) return;
    var st = hasExit();
    /* 놀이 화면처럼 늘 붙은 칩줄에 '☕ 카페 홈'이 있으면 아래에 뜨는 단추는 만들지 않는다 —
       게임판·곡 목록 위에 겹쳐 누를 수 없게 만들던 원인. */
    if (st.stickyHub) return buildChip(false, false);
    buildChip(!st.home, !st.back);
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
      if (sameSite(u)) continue;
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
      /* 시트는 class(예: .on)·hidden·aria-hidden 으로 열고 닫는다 — 그 변화도 지켜봐야
         '알약을 거뒀다가 시트가 닫히면 되돌리는' 동작이 된다. 모든 class 변화마다
         훑으면 무거우므로 이름에 sheet·modal·shade·overlay 같은 말이 든 것만 본다. */
      var VEIL_RE = /sheet|modal|dialog|shade|overlay|scrim|pop|veil|drawer|panel|\bon\b/i;
      var mo = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var m = muts[i];
          if (m.type === 'childList') {
            if (!(m.addedNodes && m.addedNodes.length)) continue;
          } else if (m.type === 'attributes') {
            var t = m.target;
            if (!t || t.nodeType !== 1) continue;
            if (t.id === GUARD_ID || (t.closest && t.closest('#' + GUARD_ID))) continue;
            var idc = (t.id || '') + ' ' + ((t.className || '') + '') + ' ' +
              (t.getAttribute('role') || '') + ' ' + (t.tagName || '');
            if (!VEIL_RE.test(idc)) continue;
          } else continue;
          if (pending) clearTimeout(pending);
          pending = setTimeout(function () { run(); externalize(document); }, 120);
          return;
        }
      });
      mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-hidden', 'open', 'style'] });
    }
    window.addEventListener('resize', run);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
