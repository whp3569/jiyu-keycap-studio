/* ==========================================================================
   PARIS STUDIO — 화면 버전 전환 스위치 (v6.1)
   드래그 · 탭 · 키보드로 PC ↔ 모바일을 바꾸고, 선택을 저장한다.
   의존성 없음. 실패하면 기존 링크 방식으로도 동작한다.
   ========================================================================== */
(function () {
  'use strict';
  var KEY = 'paris-view-mode';

  function mode() {
    return document.documentElement.getAttribute('data-view') === 'web' ? 'web' : 'mobile';
  }
  function store(m) { try { localStorage.setItem(KEY, m); } catch (e) {} }

  function paint(root) {
    var m = mode();
    root.setAttribute('data-mode', m);
    root.setAttribute('aria-checked', m === 'web' ? 'true' : 'false');
    root.setAttribute('aria-label', m === 'web'
      ? '화면 버전: PC. 눌러서 모바일로 바꾸기'
      : '화면 버전: 모바일. 눌러서 PC로 바꾸기');
    root.setAttribute('title', m === 'web' ? 'PC 버전으로 보는 중 — 끌거나 눌러 모바일' : '모바일 버전으로 보는 중 — 끌거나 눌러 PC');
  }

  function go(next) {
    if (next !== 'web' && next !== 'mobile') return;
    if (next === mode()) return;
    store(next);
    var u;
    try { u = new URL(location.href); } catch (e) { u = null; }
    if (u) {
      u.searchParams.set('view', next);
      location.replace(u.toString());
    } else {
      location.search = '?view=' + next;
    }
  }

  function wire(root) {
    paint(root);
    var knob = root.querySelector('.vws-knob');
    var down = false, startX = 0, moved = 0, startMode = 'mobile', width = 0, pid = null;

    function knobTo(px) {
      if (!knob) return;
      var max = root.clientWidth - 8 - (root.clientWidth - 8) / 2;
      var x = Math.max(0, Math.min(max, px));
      knob.style.transform = 'translateX(' + x + 'px)';
    }
    function release() {
      if (knob) knob.style.transform = '';
      root.classList.remove('dragging');
    }

    root.addEventListener('pointerdown', function (ev) {
      if (ev.button != null && ev.button !== 0) return;
      down = true; startX = ev.clientX; moved = 0; startMode = mode();
      width = root.clientWidth;
      pid = ev.pointerId;
      root.classList.add('dragging');
      try { root.setPointerCapture(pid); } catch (e) {}
      ev.preventDefault();
    });
    root.addEventListener('pointermove', function (ev) {
      if (!down) return;
      moved = ev.clientX - startX;
      var half = (width - 8) / 2;
      knobTo(startMode === 'web' ? half + moved : moved);
      ev.preventDefault();
    });
    function finish(ev) {
      if (!down) return;
      down = false;
      var dx = moved;
      root.classList.remove('dragging');
      if (Math.abs(dx) < 8) {              /* 짧은 탭 = 토글 */
        go(mode() === 'web' ? 'mobile' : 'web');
        release();
        return;
      }
      var half = (width - 8) / 2;
      var pos = (startMode === 'web' ? half : 0) + dx;
      var next = pos > half / 2 + 4 ? 'web' : 'mobile';
      if (next !== mode()) go(next);
      else { release(); paint(root); }
    }
    root.addEventListener('pointerup', finish);
    root.addEventListener('pointercancel', function () { down = false; release(); paint(root); });

    root.addEventListener('keydown', function (ev) {
      var k = ev.key;
      if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'Home' || k === 'End' ||
          k === 'Enter' || k === ' ' || k === 'Spacebar') {
        ev.preventDefault();
        if (k === 'ArrowLeft' || k === 'Home') go('mobile');
        else if (k === 'ArrowRight' || k === 'End') go('web');
        else go(mode() === 'web' ? 'mobile' : 'web');
      }
    });
    root.addEventListener('click', function (ev) { ev.preventDefault(); });
  }

  function boot() {
    var list = document.querySelectorAll('[data-vws]');
    for (var i = 0; i < list.length; i++) wire(list[i]);
    /* 예전 세그먼트 버튼이 남아 있는 페이지도 같은 값으로 동작하게 */
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var seg = t.closest('[data-view-go]');
      if (seg) { e.preventDefault(); go(seg.getAttribute('data-view-go')); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.ViewSwitch = { mode: mode, go: go, paint: paint };
})();
