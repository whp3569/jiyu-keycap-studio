/* 파리 시네마 · 공통 플레이어 (v7.7)
 * 사용법:
 *   <div class="cp" data-cp data-src="…mp4" data-poster="…jpg" data-title="제목" tabindex="0">
 *     <video playsinline preload="metadata" aria-label="제목"></video>
 *   </div>
 *   — 가운데 큰 ▶ 는 그리지 않는다. 영상 탭 = 재생/일시, 아래 컨트롤 바는 3초 뒤 숨김.
 *   — 옵션: data-autoplay="1"(사용자 손짓 안에서만), data-muted="1", data-hint="재생" (정지 안내 칩)
 *   — 제어: el.cpApi.play() / pause() / seek(t) / show() / setSource(src, poster, title)
 */
(function () {
  'use strict';

  var ICON = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.2 5.6c0-.8.9-1.3 1.6-.9l9 5.7c.7.4.7 1.4 0 1.8l-9 5.7c-.7.4-1.6-.1-1.6-.9z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.6" y="5.2" width="3.8" height="13.6" rx="1.3" fill="currentColor"/><rect x="13.6" y="5.2" width="3.8" height="13.6" rx="1.3" fill="currentColor"/></svg>',
    sound: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.6v12.8L7.2 14.5H4z"/><path d="M15.6 9.2a4 4 0 0 1 0 5.6M18.2 6.8a7.2 7.2 0 0 1 0 10.4"/></svg>',
    muted: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.2L12 5.6v12.8L7.2 14.5H4z"/><path d="M16 9.6l5 4.8M21 9.6l-5 4.8"/></svg>',
    fs: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    exitfs: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>'
  };

  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    var s = Math.floor(t + 0.001);
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  function txt(elXML, s) { elXML.innerHTML = s; }

  function init(el) {
    if (el.cpApi) return el.cpApi;
    var v = el.querySelector('video');
    if (!v) return null;
    var src = el.getAttribute('data-src');
    var poster = el.getAttribute('data-poster');
    var title = el.getAttribute('data-title') || v.getAttribute('aria-label') || '영상';
    if (src && !v.getAttribute('src')) v.setAttribute('src', src);
    if (poster) v.setAttribute('poster', poster);
    if (v.getAttribute('aria-label') === null) v.setAttribute('aria-label', title);
    if (el.getAttribute('data-muted') === '1') v.muted = true;

    /* ---- 컨트롤 바 ---- */
    /* 소리 트랙이 없는 파일(data-silent)은 '음소거 버튼' 대신 '무음' 표시만 — 눌러도 아무 일 없는 가짜 컨트롤을 두지 않는다. */
    var silent = el.getAttribute('data-silent') === '1';
    var bar = document.createElement('div');
    bar.className = 'cp-bar';
    bar.innerHTML =
      '<button class="cp-b cp-play" type="button" aria-label="재생">' + ICON.play + '</button>' +
      '<span class="cp-t cp-now" aria-hidden="true">0:00</span>' +
      '<input class="cp-seek" type="range" min="0" max="1000" step="1" value="0" aria-label="재생 위치">' +
      '<span class="cp-t cp-dur" aria-hidden="true">0:00</span>' +
      (silent
        ? '<span class="cp-t cp-silent" title="이 영상에는 소리가 없습니다">무음</span>'
        : '<button class="cp-b cp-mute" type="button" aria-label="음소거">' + ICON.sound + '</button>') +
      '<button class="cp-b cp-fs" type="button" aria-label="전체 화면">' + ICON.fs + '</button>';
    el.appendChild(bar);
    el.classList.add('uihide');

    var bPlay = bar.querySelector('.cp-play');
    var bMute = bar.querySelector('.cp-mute'); /* null when silent */
    var bFs = bar.querySelector('.cp-fs');
    var seek = bar.querySelector('.cp-seek');
    var now = bar.querySelector('.cp-now');
    var dur = bar.querySelector('.cp-dur');

    /* ---- 정지 안내 칩 (가운데 큰 ▶ 대신, 왼쪽 아래 작게) ---- */
    var hint = null;
    var hintTxt = el.getAttribute('data-hint');
    if (hintTxt !== 'off') {
      hint = document.createElement('button');
      hint.type = 'button';
      hint.className = 'cp-hint';
      hint.innerHTML = ICON.play + '<span>' + (hintTxt || '재생') + '</span>';
      hint.setAttribute('aria-label', title + ' 재생');
      el.appendChild(hint);
      hint.addEventListener('click', function (e) { e.stopPropagation(); start(); });
    }

    var hideT = null;
    function show() {
      el.classList.remove('uihide');
      clearTimeout(hideT);
      if (!v.paused && !v.ended) hideT = setTimeout(function () { el.classList.add('uihide'); }, 3000);
    }
    function hideSoon(ms) {
      clearTimeout(hideT);
      hideT = setTimeout(function () { el.classList.add('uihide'); }, ms == null ? 3000 : ms);
    }
    function sync() {
      var d = v.duration;
      dur.textContent = fmt(d);
      now.textContent = fmt(v.currentTime);
      if (isFinite(d) && d > 0) seek.value = String(Math.round((v.currentTime / d) * 1000));
      bPlay.innerHTML = v.paused ? ICON.play : ICON.pause;
      bPlay.setAttribute('aria-label', v.paused ? (v.ended ? '다시 재생' : '재생') : '일시정지');
      if (bMute) {
        var st = v.muted || v.volume === 0;
        bMute.innerHTML = st ? ICON.muted : ICON.sound;
        bMute.setAttribute('aria-label', st ? '소리 켜기' : '음소거');
        bMute.setAttribute('aria-pressed', st ? 'true' : 'false');
      }
    }
    function start() {
      var p = v.play();
      if (p && p.catch) p.catch(function () { /* 자동재생 차단 → 정지 상태 유지 */ sync(); show(); });
      show();
    }
    function toggle() {
      if (v.paused || v.ended) {
        if (v.ended) { try { v.currentTime = 0; } catch (e) {} }
        start();
      } else {
        v.pause();
        show();
      }
    }

    /* 화면 탭 = YouTube와 같은 동작
       · 바가 숨어 있으면 먼저 꺼내기만 하고, 바가 떠 있을 때 재생/일시 */
    el.addEventListener('click', function (e) {
      if (bar.contains(e.target) || (hint && hint.contains(e.target))) return;
      if (el.classList.contains('uihide')) { show(); return; }
      toggle();
    });
    el.addEventListener('pointermove', show);
    el.addEventListener('focus', show);
    el.addEventListener('blur', function () { if (!v.paused) hideSoon(1200); });

    bPlay.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
    if (bMute) bMute.addEventListener('click', function (e) {
      e.stopPropagation();
      v.muted = !v.muted;
      if (!v.muted) v.volume = 1;
      sync(); show();
    });
    bFs.addEventListener('click', function (e) {
      e.stopPropagation();
      goFs();
    });
    seek.addEventListener('input', function () {
      var d = v.duration;
      if (isFinite(d) && d > 0) { v.currentTime = (parseFloat(seek.value) / 1000) * d; sync(); }
    });
    seek.addEventListener('pointerdown', function () { clearTimeout(hideT); });
    seek.addEventListener('pointerup', function () { show(); });

    function goFs() {
      if (document.fullscreenElement) { document.exitFullscreen().catch(function () {}); return; }
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(function () {
          if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
        });
      } else if (v.webkitEnterFullscreen) {
        v.webkitEnterFullscreen();
      }
    }
    document.addEventListener('fullscreenchange', function () {
      bFs.innerHTML = document.fullscreenElement ? ICON.exitfs : ICON.fs;
      bFs.setAttribute('aria-label', document.fullscreenElement ? '전체 화면 닫기' : '전체 화면');
    });

    /* 키보드: Space 재생/일시, ←→ 5초, M 음소거, F 전체화면 */
    el.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k === ' ' || k === 'Spacebar' || k === 'Enter') { e.preventDefault(); toggle(); }
      else if (k === 'ArrowLeft') { e.preventDefault(); v.currentTime = Math.max(0, v.currentTime - 5); show(); sync(); }
      else if (k === 'ArrowRight') { e.preventDefault(); v.currentTime = Math.min(v.duration || 0, v.currentTime + 5); show(); sync(); }
      else if (k === 'm' || k === 'M') { e.preventDefault(); if (bMute) bMute.click(); }
      else if (k === 'f' || k === 'F') { e.preventDefault(); goFs(); }
    });

    v.addEventListener('play', function () { el.classList.add('is-started'); sync(); show(); });
    v.addEventListener('pause', function () { sync(); show(); clearTimeout(hideT); });
    v.addEventListener('ended', function () { sync(); show(); clearTimeout(hideT); });
    v.addEventListener('timeupdate', function () { if (!seek.matches(':active')) sync(); });
    v.addEventListener('loadedmetadata', sync);
    v.addEventListener('durationchange', sync);
    v.addEventListener('volumechange', sync);
    v.addEventListener('error', function () {
      el.classList.add('cp-error');
      el.classList.remove('uihide');
    });

    var api = {
      el: el, video: v,
      play: start,
      pause: function () { try { v.pause(); } catch (e) {} },
      seek: function (t) { try { v.currentTime = t; } catch (e) {} },
      show: show,
      sync: sync,
      setSource: function (s, p, t) {
        try { v.pause(); } catch (e) {}
        if (s) v.setAttribute('src', s);
        if (p) v.setAttribute('poster', p);
        if (t) { el.setAttribute('data-title', t); v.setAttribute('aria-label', t); }
        el.classList.remove('is-started');
        try { v.load(); } catch (e) {}
        sync();
      }
    };
    el.cpApi = api;
    sync();

    if (el.getAttribute('data-autoplay') === '1') {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    }
    return api;
  }

  function all(root) {
    return Array.prototype.slice.call((root || document).querySelectorAll('[data-cp]')).map(init);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { all(); });
  } else { all(); }

  window.CinemaPlayer = { init: init, all: all, fmt: fmt };
})();
