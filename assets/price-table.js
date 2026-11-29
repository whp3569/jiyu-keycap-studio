/* PARIS STUDIO — 제작 가격표 (v7.6)
   데이터: data/prices.json  ·  host: <div data-price-table></div>
   숫자는 JSON만 고치면 전 페이지가 따라온다. null → '미정'. */
(function () {
  'use strict';
  var script = document.currentScript;
  var BASE = script && script.src ? script.src.replace(/assets\/price-table\.js.*$/, '') : '../';
  function esc(s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); }
  function won(n) { return '\u20a9' + Number(n).toLocaleString('ko-KR'); }

  var CSS = '\n' +
    '.pt-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
    '.pt-head h2{font-family:inherit;font-weight:800;font-size:20px;margin:0;letter-spacing:-.4px}' +
    '@media (min-width:680px){.pt-head h2{font-size:22px}}' +
    '@media (min-width:1000px){.pt-head h2{font-size:26px}}' +
    '.pt-badge{display:inline-flex;align-items:center;gap:4px;background:#EAF2FF;color:#2B5EA8;border:1px solid #CFE0FA;border-radius:999px;' +
    'font-size:11.5px;font-weight:800;padding:4px 10px;cursor:pointer;font-family:inherit}' +
    '.pt-badge.rose{background:#FFF0F6;color:#8F4162;border-color:#F3D3E0}' +
    '.pt-badge-note{flex-basis:100%;font-size:11px;color:#6B5A76;line-height:1.5;margin-top:2px}' +
    '.pt-lead{font-size:12px;color:#4A3A44;margin:6px 0 12px;line-height:1.6}' +
    '.pt-notice{display:flex;gap:8px;align-items:flex-start;background:#F3F1F4;border:1px solid rgba(120,90,130,.12);' +
    'border-radius:12px;padding:9px 12px;font-size:11px;color:#6B5A76;line-height:1.55;margin:0 0 12px}' +
    '.pt-notice b{color:#4A3A44;font-weight:800}' +
    '.pt-seg{display:flex;gap:6px;padding:4px;background:rgba(120,90,130,.07);border-radius:14px;margin-bottom:12px}' +
    '.pt-seg button{flex:1 1 0;min-height:44px;border:0;border-radius:11px;background:none;font:inherit;font-size:13px;font-weight:800;color:#4A3A44;cursor:pointer}' +
    '.pt-seg button.on{background:#fff;color:#8F4162;box-shadow:0 2px 8px -4px rgba(80,45,70,.4)}' +
    '.pt-row{display:flex;align-items:center;gap:12px;min-height:72px;padding:12px 14px;margin:0 0 10px;' +
    'background:#F1EEF2;border:1px solid rgba(120,90,130,.10);border-radius:14px;text-decoration:none;color:inherit}' +
    '.pt-ic{flex:none;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:#fff;color:#8F4162;font-size:18px}' +
    '.pt-tx{min-width:0;flex:1 1 auto}.pt-tx b{display:block;font-size:17px;font-weight:800;letter-spacing:-.3px;line-height:1.2}' +
    '.pt-tx span{display:block;font-size:11px;color:#7A6470;margin-top:3px}' +
    '.pt-pr{flex:none;text-align:right}.pt-pr b{display:block;font-size:17px;font-weight:800;font-variant-numeric:tabular-nums}' +
    '.pt-pr b.pt-mid{color:#8A6413;font-size:15px}.pt-pr small{display:block;font-size:10px;color:#7A6470;margin-top:2px}' +
    '.pt-ar{flex:none;font-size:20px;color:#9A88A4}.pt-note{font-size:11.5px;color:#7A6470;margin:0 0 10px;line-height:1.6}' +
    '.pt-foot{font-size:10.5px;color:#7A6470;margin-top:12px;line-height:1.6}.pt-rows{list-style:none;margin:0;padding:0}';
  function ensureCss() {
    if (document.querySelector('style[data-pt-css]')) return;
    var st = document.createElement('style');
    st.setAttribute('data-pt-css', '1'); st.textContent = CSS;
    document.head.appendChild(st);
  }

  function render(host, d) {
    var tabs = d.tabs || [];
    var b = d.badge || null;   /* 실제 이벤트가 있을 때만 {label, period, saving, tone} */
    /* 화면 제목(h1)과 같은 말이면 표 안에서 또 쓰지 않는다 — 같은 제목이 두 번 보이던 것(2026-11-30) */
    var head = (d.headline || '').trim();
    var pageH = document.querySelector('h1');
    var same = head && pageH && (pageH.textContent || '').replace(/\s+/g, ' ').trim() === head;
    var headHtml = head && !same ? '<h2>' + esc(head) + '</h2>' : '';
    var badgeHtml = (b && b.label) ? '<button type="button" class="pt-badge ' + esc(b.tone || '') + '" aria-expanded="false">' + esc(b.label) + '</button>' : '';
    var noteHtml = (b && b.label) ? '<span class="pt-badge-note" hidden>' + esc([b.period, b.saving].filter(Boolean).join(' · ')) + '</span>' : '';
    var headBlock = (headHtml || badgeHtml) ? '<div class="pt-head">' + headHtml + badgeHtml + noteHtml + '</div>' : '';
    var html = headBlock +
      (d.lead ? '<p class="pt-lead">' + esc(d.lead) + '</p>' : '') +
      '<div class="pt-notice"><span aria-hidden="true">i</span><span><b>' + esc(d.start_note || '가격은 재료·인쇄 단가에 따라 바뀔 수 있습니다') + '</b></span></div>' +
      '<div class="pt-seg" role="tablist">' + tabs.map(function (t, i) {
        return '<button type="button" role="tab" data-ptab="' + i + '" aria-selected="' + (i === 0) + '" class="' + (i === 0 ? 'on' : '') + '">' + esc(t.name) + '</button>';
      }).join('') + '</div><div class="pt-body"></div>';
    host.innerHTML = html;
    var body = host.querySelector('.pt-body');
    var badgeBtn = host.querySelector('.pt-badge');
    var badgeNote = host.querySelector('.pt-badge-note');
    if (badgeBtn && badgeNote) badgeBtn.addEventListener('click', function () {
      var open = badgeNote.hidden; badgeNote.hidden = !open;
      badgeBtn.setAttribute('aria-expanded', String(open));
    });
    var btns = [].slice.call(host.querySelectorAll('[data-ptab]'));
    function paint(i) {
      var t = tabs[i] || { rows: [] };
      btns.forEach(function (b, k) { b.classList.toggle('on', k === i); b.setAttribute('aria-selected', k === i); });
      body.innerHTML = (t.note ? '<p class="pt-note">' + esc(t.note) + '</p>' : '') +
        '<ul class="pt-rows">' + (t.rows || []).map(function (r) {
          var price = (r.price == null) ? '<b class="pt-mid">미정</b>' : '<b>' + won(r.price) + '</b>';
          return '<li><a class="pt-row" href="' + BASE + 'contact/">' +
            '<span class="pt-ic" aria-hidden="true">' + esc(t.icon || '◍') + '</span>' +
            '<span class="pt-tx"><b>' + esc(r.qty) + '</b><span>' + esc(r.desc || '') + '</span></span>' +
            '<span class="pt-pr">' + price + (r.unit ? '<small>' + esc(r.unit) + '</small>' : (r.price == null ? '<small>상담에서 정합니다</small>' : '')) + '</span>' +
            '<span class="pt-ar" aria-hidden="true">›</span></a></li>';
        }).join('') + '</ul>' +
        (d.footnote ? '<p class="pt-foot">' + esc(d.footnote) + '</p>' : '');
    }
    btns.forEach(function (b) { b.addEventListener('click', function () { paint(Number(b.getAttribute('data-ptab'))); }); });
    paint(0);
  }

  function boot() {
    var hosts = [].slice.call(document.querySelectorAll('[data-price-table]'));
    if (!hosts.length) return;
    ensureCss();
    fetch(BASE + 'data/prices.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d) hosts.forEach(function (h) { render(h, d); }); })
      .catch(function () { hosts.forEach(function (h) { h.innerHTML = '<p class="pt-note">가격표를 불러오지 못했어요.</p>'; }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
