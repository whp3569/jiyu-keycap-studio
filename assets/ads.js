/* ==========================================================================
   파리(PARIS) — 광고 배너 (손님 화면 슬롯 + 관리자 화면)
   · 모든 배포 페이지가 같은 파일을 쓴다 (같은 origin 의 localStorage 공유)
   · 배너를 저장하면 그 페이지의 슬롯은 즉시, 다른 페이지는 새로 열 때 반영
   · 등록된 배너가 없으면 슬롯은 자리를 차지하지 않고 사라진다
   · 실제 광고 수주·정산·외부 광고망(애드센스)과는 연결되어 있지 않다
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'paris-ads-v1';
  var STAT = 'paris-ads-stats-v1';
  var ROTATE_MS = 8000;
  var MAX_BYTES = 2 * 1024 * 1024;

  var SLOTS = [
    { id: 'home-top', name: '통합 홈 상단', where: '통합 홈 · 상단 메뉴 아래' },
    { id: 'home-mid', name: '통합 홈 본문 중간', where: '통합 홈 · 키캡 플레이 아래' },
    { id: 'board-top', name: '게시판 목록 위', where: '커뮤니티 · 후기 목록 위' },
    { id: 'shop-top', name: '쇼핑몰 상품 위', where: '굿즈·메뉴 · 상품 그리드 위' },
    { id: 'academy-bottom', name: '아카데미 강의 아래', where: '아카데미 · 강의 목록 아래' }
  ];
  var SLOT_NAME = {};
  SLOTS.forEach(function (s) { SLOT_NAME[s.id] = s.name; });

  /* ---------------------------------------------------------------- 저장소 */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function readJSON(k, d) {
    var raw = lsGet(k);
    if (raw == null || raw === '') return d;
    try { var v = JSON.parse(raw); return v == null ? d : v; } catch (e) { return d; }
  }
  function writeJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function ads() {
    var v = readJSON(KEY, null);
    var list = (v && v.ads) || [];
    if (!Array.isArray(list)) return [];
    return list.filter(function (a) { return a && a.id && a.slot; }).map(function (a) {
      return {
        id: String(a.id), slot: String(a.slot),
        kind: a.kind === 'tile' ? 'tile' : 'img',
        src: a.src || '', link: a.link || '', alt: a.alt || '',
        start: a.start || '', end: a.end || '',
        on: a.on !== false,
        order: isFinite(a.order) ? +a.order : 0,
        tile: a.tile || null
      };
    });
  }

  function isLive(a, day) {
    if (!a || !a.on) return false;
    if (a.kind === 'tile' ? !a.tile : !a.src) return false;
    day = day || today();
    if (a.start && day < a.start) return false;
    if (a.end && day > a.end) return false;
    return true;
  }

  function slotList(slot) {
    return ads().filter(function (a) { return a.slot === slot; })
      .sort(function (a, b) { return (a.order - b.order) || (a.id < b.id ? -1 : 1); });
  }
  function liveList(slot) { return slotList(slot).filter(function (a) { return isLive(a); }); }

  function stats() {
    var s = readJSON(STAT, null);
    if (!s || typeof s !== 'object') s = {};
    if (!s.slots || typeof s.slots !== 'object') s.slots = {};
    if (!s.ads || typeof s.ads !== 'object') s.ads = {};
    return s;
  }
  function bump(slot, adId, kind) {
    var s = stats();
    [s.slots[slot] || (s.slots[slot] = {}), s.ads[adId] || (s.ads[adId] = {})]
      .forEach(function (o) { o[kind] = (o[kind] || 0) + 1; });
    writeJSON(STAT, s);
  }

  /* ---------------------------------------------------------------- 그리기 */
  var seen = {};       // 이 페이지에서 이미 노출로 센 배너 (slot|id)
  var timers = {};     // 슬롯별 회전 타이머

  function tileHTML(t) {
    t = t || {};
    return '<span class="ad-tile" style="--c1:' + esc(t.c1 || '#FFD9E8') +
      ';--c2:' + esc(t.c2 || '#E4DCFF') + ';--ink:' + esc(t.ink || '#4A2140') + '">' +
      '<span class="ad-k">' + esc(t.kicker || '') + '</span>' +
      '<b>' + esc(t.title || '') + '</b>' +
      '<span class="ad-s">' + esc(t.sub || '') + '</span>' +
      (t.em ? '<span class="ad-em" aria-hidden="true">' + esc(t.em) + '</span>' : '') +
      '</span>';
  }

  function bannerHTML(ad) {
    var body = ad.kind === 'tile'
      ? tileHTML(ad.tile)
      : '<img src="' + esc(ad.src) + '" alt="' + esc(ad.alt || '광고 배너') + '" decoding="async">';
    var label = '광고: ' + (ad.alt || (ad.tile && ad.tile.title) || '배너');
    var tag = '<span class="ad-tag" aria-hidden="true">AD</span>';
    if (ad.link) {
      return '<a class="ad-a" href="' + esc(ad.link) + '" target="_blank" rel="noopener noreferrer"' +
        ' aria-label="' + esc(label) + '">' + body + tag + '</a>';
    }
    return '<span class="ad-a" role="img" aria-label="' + esc(label) + '">' + body + tag + '</span>';
  }

  function paint(host, list, idx) {
    if (!list.length) { host.innerHTML = ''; host.hidden = true; host.dataset.idx = '0'; return; }
    idx = ((idx % list.length) + list.length) % list.length;
    var ad = list[idx];
    var dots = '';
    if (list.length > 1) {
      dots = '<span class="ad-dots" role="group" aria-label="배너 ' + list.length + '개 중 ' + (idx + 1) + '번째">' +
        list.map(function (a, i) {
          return '<button type="button" data-ad-dot="' + i + '"' + (i === idx ? ' class="on"' : '') +
            ' aria-label="' + (i + 1) + '번째 배너 보기"></button>';
        }).join('') + '</span>';
    }
    host.innerHTML = bannerHTML(ad) + dots;
    host.dataset.idx = String(idx);
    host.hidden = false;
    var img = host.querySelector('img');
    if (img) img.addEventListener('error', function () { host.hidden = true; });
    if (!seen[ad.slot + '|' + ad.id]) {
      seen[ad.slot + '|' + ad.id] = 1;
      bump(ad.slot, ad.id, 'i');
    }
  }

  function stopTimer(slot) {
    if (timers[slot]) { clearInterval(timers[slot]); delete timers[slot]; }
  }
  function startTimer(slot) {
    if (timers[slot]) return;
    timers[slot] = setInterval(function () {
      if (document.hidden) return;
      var list = liveList(slot);
      if (list.length < 2) { stopTimer(slot); return; }
      var hosts = document.querySelectorAll('.ad-slot[data-ad-slot="' + slot + '"]');
      for (var i = 0; i < hosts.length; i++) paint(hosts[i], list, (+hosts[i].dataset.idx || 0) + 1);
    }, ROTATE_MS);
  }

  function renderSlot(slot) {
    var hosts = document.querySelectorAll('.ad-slot[data-ad-slot="' + slot + '"]');
    if (!hosts.length) { stopTimer(slot); return; }
    var list = liveList(slot);
    for (var i = 0; i < hosts.length; i++) paint(hosts[i], list, +hosts[i].dataset.idx || 0);
    if (list.length > 1) startTimer(slot); else stopTimer(slot);
  }

  function renderAll() {
    SLOTS.forEach(function (s) { renderSlot(s.id); });
  }

  /* ---------------------------------------------------------------- 클릭 */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var dot = t.closest('[data-ad-dot]');
    if (dot) {
      var host = dot.closest('.ad-slot');
      if (host) {
        paint(host, liveList(host.dataset.adSlot), +dot.dataset.adDot);
        e.preventDefault();
      }
      return;
    }
    var link = t.closest('.ad-a');
    if (link && link.tagName === 'A') {
      var slotEl = link.closest('.ad-slot');
      if (!slotEl) return;
      var list = liveList(slotEl.dataset.adSlot);
      var ad = list[+slotEl.dataset.idx || 0];
      if (ad) bump(ad.slot, ad.id, 'c');
    }
  }, true);

  /* ---------------------------------------------------------------- 예시 배너 */
  var SAMPLES = [
    { slot: 'home-top', link: '../cafe/#partner', alt: 'OO커피 원두 정기구독 첫 달 30% 할인',
      tile: { c1: '#FFD6E6', c2: '#FFE7CE', ink: '#7A2140', kicker: 'OO COFFEE',
              title: '원두 정기구독 · 첫 달 30%', sub: '매주 문 앞까지, 원하는 날짜에', em: '☕' } },
    { slot: 'home-mid', link: '../cafe/#partner', alt: 'OO스튜디오 매장 사진·영상 촬영',
      tile: { c1: '#E3DDFF', c2: '#FFD9E8', ink: '#3F2A6B', kicker: 'OO STUDIO',
              title: '매장 사진·영상 촬영', sub: '반나절 촬영 · 보정본 20장', em: '📷' } },
    { slot: 'board-top', link: '../cafe/#partner', alt: 'OO베이커리 신상 소금빵 오늘 구움',
      tile: { c1: '#FFE6C7', c2: '#FFD1E3', ink: '#7A3A16', kicker: 'OO BAKERY',
              title: '신상 소금빵, 오늘 구움', sub: '오후 3시까지 주문 시 당일 픽업', em: '🥐' } },
    { slot: 'shop-top', link: '../cafe/#partner', alt: 'OO브랜드랩 메뉴판·로고 제작',
      tile: { c1: '#DCF3E6', c2: '#D9E4FF', ink: '#20584A', kicker: 'OO BRAND LAB',
              title: '메뉴판·로고 제작', sub: '소상공인 전용 · 3일 납품', em: '🎨' } },
    { slot: 'academy-bottom', link: '../academy/', alt: 'OO코딩랩 초등 파이썬반 모집',
      tile: { c1: '#DCEEFF', c2: '#E6DCFF', ink: '#25406B', kicker: 'OO CODING LAB',
              title: '초등 파이썬반 모집', sub: '주 1회 · 8주 과정 · 소수 정원', em: '💻' } }
  ];

  function loadSamples() {
    var list = ads();
    SAMPLES.forEach(function (s) {
      var cur = list.filter(function (a) { return a.slot === s.slot; }).length;
      var id = 'sample-' + s.slot;
      var old = list.filter(function (a) { return a.id === id; })[0];
      var ad = {
        id: id, slot: s.slot, kind: 'tile', src: '', link: s.link, alt: s.alt,
        start: '', end: '', on: true, order: old ? old.order : cur, tile: s.tile
      };
      if (old) list[list.indexOf(old)] = ad; else list.push(ad);
    });
    var ok = writeJSON(KEY, { v: 1, ads: list });
    renderAll();
    return ok;
  }

  /* ---------------------------------------------------------------- 관리자 */
  function bootAdmin() {
    var root = document.getElementById('view-ads');
    if (!root) return;

    var listEl = document.getElementById('adList');
    var slotsEl = document.getElementById('adSlots');
    var emptyEl = document.getElementById('adEmpty');
    var countEl = document.getElementById('adCount');
    var sheet = document.getElementById('adSheet');
    var formTitle = document.getElementById('adFormTitle');
    var fSlot = document.getElementById('adSlot');
    var fFile = document.getElementById('adFile');
    var fUrl = document.getElementById('adUrl');
    var fLink = document.getElementById('adLink');
    var fAlt = document.getElementById('adAlt');
    var fStart = document.getElementById('adStart');
    var fEnd = document.getElementById('adEnd');
    var fOn = document.getElementById('adOn');
    var fErr = document.getElementById('adErr');
    var prev = document.getElementById('adPrev');
    var prevImg = document.getElementById('adPrevImg');

    if (!listEl || !slotsEl) return;
    if (fSlot && !fSlot.options.length) {
      fSlot.innerHTML = SLOTS.map(function (s) {
        return '<option value="' + s.id + '">' + s.name + '</option>';
      }).join('');
    }

    var editing = null;      // 편집 중인 배너 id
    var pending = null;      // 새로 고른 이미지 dataURL
    var armed = null;        // 삭제 두 번 누르기 대기 id
    var armTimer = null;

    function toast(msg, ms) {
      var el = document.getElementById('cfToast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('on');
      clearTimeout(toast._t);
      toast._t = setTimeout(function () { el.classList.remove('on'); }, ms || 2400);
    }

    function sortAll(list) {
      var order = {};
      SLOTS.forEach(function (s, i) { order[s.id] = i; });
      return list.slice().sort(function (a, b) {
        return ((order[a.slot] == null ? 9 : order[a.slot]) - (order[b.slot] == null ? 9 : order[b.slot])) ||
          (a.order - b.order) || (a.id < b.id ? -1 : 1);
      });
    }

    function renderAdmin() {
      var list = sortAll(ads());
      var st = stats();
      if (countEl) countEl.textContent = String(list.length);
      if (emptyEl) emptyEl.hidden = list.length > 0;

      slotsEl.innerHTML = SLOTS.map(function (s) {
        var mine = list.filter(function (a) { return a.slot === s.id; });
        var live = mine.filter(function (a) { return isLive(a); }).length;
        var c = st.slots[s.id] || {};
        return '<div class="adw-slot' + (live ? ' on' : '') + '">' +
          '<b>' + esc(s.name) + '</b>' +
          '<i>' + esc(s.where) + '</i>' +
          '<span class="adw-st"><em>' + (live ? '게재 중 ' + live + '개' : (mine.length ? '꺼짐' : '비어 있음')) + '</em>' +
          '<u>노출 ' + (c.i || 0) + ' · 클릭 ' + (c.c || 0) + '</u></span></div>';
      }).join('');

      listEl.innerHTML = list.map(function (a) {
        var live = isLive(a);
        var c = (st.ads[a.id]) || {};
        var thumb = a.kind === 'tile'
          ? tileHTML(a.tile)
          : '<img src="' + esc(a.src) + '" alt="">';
        var span = (a.start || a.end)
          ? (a.start || '언제든') + ' ~ ' + (a.end || '계속')
          : '기간 제한 없음';
        var title = a.alt || (a.tile && a.tile.title) || (a.kind === 'img' ? '이미지 배너' : '배너');
        return '<div class="adw-row' + (live ? '' : ' off') + '" data-ad-id="' + esc(a.id) + '">' +
          '<div class="adw-th">' + thumb + '</div>' +
          '<div class="adw-mid">' +
            '<b>' + esc(title) + '</b>' +
            '<i>' + esc(SLOT_NAME[a.slot] || a.slot) + ' · ' + esc(span) + '</i>' +
            '<span class="adw-cnt">노출 ' + (c.i || 0) + ' · 클릭 ' + (c.c || 0) + ' · ' +
              (live ? '게재 중' : '꺼짐') + '</span>' +
          '</div>' +
          '<div class="adw-ops">' +
            '<button type="button" data-act="up" aria-label="위로">↑</button>' +
            '<button type="button" data-act="down" aria-label="아래로">↓</button>' +
            '<button type="button" class="sw' + (a.on ? ' on' : '') + '" data-act="toggle">' + (a.on ? '켜짐' : '꺼짐') + '</button>' +
            '<button type="button" data-act="edit">교체</button>' +
            '<button type="button" class="del' + (armed === a.id ? ' arm' : '') + '" data-act="del">' +
              (armed === a.id ? '정말 삭제' : '삭제') + '</button>' +
          '</div></div>';
      }).join('');
    }

    function save(list, msg, silent) {
      var ok = writeJSON(KEY, { v: 1, ads: list });
      if (!ok) {
        toast('저장 공간이 부족해요 · 배너를 줄이거나 더 작은 이미지를 써 주세요', 3200);
        renderAdmin();
        return false;
      }
      renderAll();
      if (window.PARIS_ADS && PARIS_ADS.renderAll) { /* 같은 페이지 슬롯 즉시 반영 */ }
      renderAdmin();
      if (!silent) toast(msg || '저장했어요');
      return true;
    }

    function openForm(ad) {
      editing = ad ? ad.id : null;
      pending = null;
      if (formTitle) formTitle.textContent = ad ? '배너 교체' : '배너 등록';
      if (fErr) fErr.hidden = true;
      if (fFile) fFile.value = '';
      if (fUrl) fUrl.value = ad ? (ad.kind === 'img' && /^https?:/i.test(ad.src) ? ad.src : '') : '';
      if (fLink) fLink.value = ad ? ad.link : '';
      if (fAlt) fAlt.value = ad ? ad.alt : '';
      if (fStart) fStart.value = ad ? ad.start : '';
      if (fEnd) fEnd.value = ad ? ad.end : '';
      if (fOn) fOn.checked = ad ? ad.on : true;
      if (fSlot) fSlot.value = ad ? ad.slot : (fSlot.value || SLOTS[0].id);
      if (fSlot) fSlot.disabled = !!ad;
      var src = ad ? (ad.kind === 'tile' ? '' : ad.src) : '';
      if (prev && prevImg) {
        if (src) { prevImg.src = src; prev.hidden = false; } else { prev.hidden = true; prevImg.removeAttribute('src'); }
      }
      if (sheet) { sheet.classList.add('on'); sheet.setAttribute('aria-hidden', 'false'); }
    }
    function closeForm() {
      if (sheet) { sheet.classList.remove('on'); sheet.setAttribute('aria-hidden', 'true'); }
      editing = null; pending = null;
    }
    function showErr(msg) { if (fErr) { fErr.textContent = msg; fErr.hidden = false; } }

    /* 이미지 파일 → dataURL (2MB 제한, 큰 사진은 폭 1400 으로 줄여 저장) */
    function readImage(file, cb) {
      if (!file) return cb(null, '이미지 파일을 골라 주세요');
      if (!/^image\//.test(file.type)) return cb(null, '이미지 파일만 올릴 수 있어요');
      if (file.size > MAX_BYTES) return cb(null, '이미지는 2MB까지 올릴 수 있어요');
      var fr = new FileReader();
      fr.onerror = function () { cb(null, '이미지를 읽지 못했어요'); };
      fr.onload = function () {
        var url = String(fr.result || '');
        if (url.length < 700000) return cb(url, null);
        var im = new Image();
        im.onload = function () {
          try {
            var maxW = 1400;
            var w = im.naturalWidth || maxW, h = im.naturalHeight || 1;
            if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
            var cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            cv.getContext('2d').drawImage(im, 0, 0, w, h);
            var out = cv.toDataURL('image/webp', 0.82);
            if (out.length > 1500000) out = cv.toDataURL('image/webp', 0.62);
            cb(out, null);
          } catch (e) { cb(url, null); }
        };
        im.onerror = function () { cb(url, null); };
        im.src = url;
      };
      fr.readAsDataURL(file);
      return null;
    }

    /* ---------------- 버튼 ---------------- */
    var btnNew = document.getElementById('adNew');
    if (btnNew) btnNew.addEventListener('click', function () { openForm(null); });
    var btnSample = document.getElementById('adSample');
    if (btnSample) btnSample.addEventListener('click', function () {
      if (loadSamples()) { renderAdmin(); toast('예시 배너 5개를 채웠어요 · 손님 화면에서 바로 보여요'); }
      else toast('저장 공간이 부족해요', 3000);
    });
    var btnClose = document.getElementById('adClose');
    if (btnClose) btnClose.addEventListener('click', closeForm);
    var btnCancel = document.getElementById('adCancel');
    if (btnCancel) btnCancel.addEventListener('click', closeForm);
    if (sheet) sheet.addEventListener('click', function (e) { if (e.target === sheet) closeForm(); });

    if (fFile) fFile.addEventListener('change', function () {
      var file = fFile.files && fFile.files[0];
      if (!file) return;
      readImage(file, function (url, err) {
        if (err) { showErr(err); pending = null; return; }
        pending = url;
        if (fUrl) fUrl.value = '';
        if (fErr) fErr.hidden = true;
        if (prev && prevImg) { prevImg.src = url; prev.hidden = false; }
      });
    });
    if (fUrl) fUrl.addEventListener('input', function () {
      pending = null;
      var v = fUrl.value.trim();
      if (prev && prevImg) {
        if (/^(https?:)?\/\//i.test(v) || /^data:image\//i.test(v)) { prevImg.src = v; prev.hidden = false; }
        else if (!editing) prev.hidden = true;
      }
    });

    var btnSave = document.getElementById('adSave');
    if (btnSave) btnSave.addEventListener('click', function () {
      var list = ads();
      var cur = editing ? list.filter(function (a) { return a.id === editing; })[0] : null;
      var slot = cur ? cur.slot : (fSlot ? fSlot.value : SLOTS[0].id);
      var url = fUrl ? fUrl.value.trim() : '';
      var src = pending || (/^data:image\//i.test(url) || /^https?:\/\//i.test(url) || /^\.{1,2}\//.test(url) ? url : '');
      var keep = cur && cur.kind === 'img' ? cur.src : '';
      src = src || keep;
      if (!src && !(cur && cur.kind === 'tile')) return showErr('배너 이미지를 올리거나 이미지 주소를 넣어 주세요');
      var start = fStart ? fStart.value : '';
      var end = fEnd ? fEnd.value : '';
      if (start && end && end < start) return showErr('종료일이 시작일보다 빨라요');
      var ad = {
        id: cur ? cur.id : 'ad-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        slot: slot, kind: 'img', src: src,
        link: fLink ? fLink.value.trim() : '',
        alt: fAlt ? fAlt.value.trim() : '',
        start: start, end: end,
        on: fOn ? fOn.checked : true,
        order: cur ? cur.order : list.filter(function (a) { return a.slot === slot; }).length,
        tile: null
      };
      if (cur) list[list.indexOf(cur)] = ad; else list.push(ad);
      if (save(list, cur ? '배너를 교체했어요' : '배너를 등록했어요')) closeForm();
    });

    listEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var row = b.closest('[data-ad-id]');
      if (!row) return;
      var id = row.dataset.adId;
      var list = ads();
      var ad = list.filter(function (a) { return a.id === id; })[0];
      if (!ad) return;
      var act = b.dataset.act;

      if (act === 'toggle') {
        ad.on = !ad.on;
        save(list, ad.on ? '배너를 켰어요' : '배너를 껐어요 · 그 자리가 사라져요');
        return;
      }
      if (act === 'edit') { openForm(ad); return; }
      if (act === 'del') {
        if (armed !== id) {
          armed = id;
          renderAdmin();
          clearTimeout(armTimer);
          armTimer = setTimeout(function () { armed = null; renderAdmin(); }, 4000);
          return;
        }
        armed = null;
        clearTimeout(armTimer);
        var left = list.filter(function (a) { return a.id !== id; });
        save(left, '배너를 삭제했어요');
        return;
      }
      if (act === 'up' || act === 'down') {
        var sibs = list.filter(function (a) { return a.slot === ad.slot; })
          .sort(function (a, b2) { return (a.order - b2.order) || (a.id < b2.id ? -1 : 1); });
        var i = sibs.indexOf(ad);
        var j = act === 'up' ? i - 1 : i + 1;
        if (j < 0 || j >= sibs.length) { toast(act === 'up' ? '이미 맨 위예요' : '이미 맨 아래예요'); return; }
        var other = sibs[j];
        var tmp = ad.order;
        ad.order = other.order;
        other.order = tmp;
        if (ad.order === other.order) { ad.order = act === 'up' ? j : j + 1; other.order = act === 'up' ? i : i + 1; }
        save(list, act === 'up' ? '한 칸 위로 올렸어요' : '한 칸 아래로 내렸어요');
      }
    });

    /* 관리자 화면 열릴 때/다른 탭 저장 시 다시 그리기 */
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.closest && (t.closest('[data-go="ads"]') || t.closest('#adBack'))) {
        setTimeout(renderAdmin, 30);
      }
    });
    window.addEventListener('storage', function (e) {
      if (e.key === KEY) { renderAll(); if (root && !root.hidden) renderAdmin(); }
    });
    var adBack = document.getElementById('adBack');
    if (adBack) adBack.addEventListener('click', function () { closeForm(); });

    window.PARIS_ADS_ADMIN = { open: renderAdmin, render: renderAdmin, close: closeForm };
    renderAdmin();
  }

  /* ---------------------------------------------------------------- 시작 */
  function boot() {
    renderAll();
    bootAdmin();
    window.addEventListener('storage', function (e) { if (e.key === KEY) renderAll(); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) renderAll(); });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) SLOTS.forEach(function (s) {
        var hosts = document.querySelectorAll('.ad-slot[data-ad-slot="' + s.id + '"]');
        var list = liveList(s.id);
        for (var i = 0; i < hosts.length; i++) {
          if (hosts[i].hidden !== !list.length) paint(hosts[i], list, +hosts[i].dataset.idx || 0);
        }
      });
    });
  }

  window.PARIS_ADS = {
    SLOTS: SLOTS, MAX_BYTES: MAX_BYTES,
    list: ads, liveList: liveList, isLive: isLive, stats: stats,
    renderAll: renderAll, renderSlot: renderSlot,
    samples: loadSamples, resetStats: function () { writeJSON(STAT, { slots: {}, ads: {} }); renderAll(); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

