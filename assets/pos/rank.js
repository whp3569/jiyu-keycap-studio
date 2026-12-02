/* 순위 탭 — 서버(구글 앱스크립트)가 계산해 둔 값만 받아 표로 그린다.
   계산식·가중치는 이 파일에 없다. 정렬·색·보류 표시만 여기서 한다. */

const $ = (id) => document.getElementById(id);

function numt(v, n) {
  if (v === null || v === undefined || !isFinite(v)) return '—';
  const s = Number(v).toFixed(n === undefined ? 2 : n);
  return s.indexOf('.') >= 0 ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}
function money(v) {
  if (v === null || v === undefined || !isFinite(v)) return '—';
  const n = Number(v);
  return n.toLocaleString('en-US', { minimumFractionDigits: n < 1 ? 4 : 2, maximumFractionDigits: n < 1 ? 4 : 2 });
}
function comma(n) {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  return Number(n).toLocaleString('en-US');
}
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SESS_KO = { regular: '정규', pre: '프리', after: '애프터', overnight: '데이' };
const PHASE_KO = { open: '개장', mid: '중간', close: '마감' };
const RES_KO = { t1: '1차', t2: '2차', stop: '손절', nofill: '미체결', none: '변동 없음', lost: '기록 없음', pending: '진행 중' };
const DIR_KO = { U: '상승', D: '하락', F: '무변' };

export function createRank(opts) {
  let url = opts.url;
  let ledUrl = opts.ledgerUrl || String(opts.url || '').replace('pq=rank', 'pq=rankledger');
  const key = opts.storageKey || 'ps_rank_v1';
  const disclaimer = opts.disclaimer || '';
  const state = { data: null, at: 0, busy: false, err: '', shown: false };
  let timer = null;

  function readLocal() {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const j = JSON.parse(raw);
      return (j && j.rows && j.rows.length) ? j : null;
    } catch (e) { return null; }
  }
  function writeLocal(d) {
    try { localStorage.setItem(key, JSON.stringify(d)); } catch (e) { }
  }

  function sessionLabel(d) {
    if (!d) return '';
    return (d.sessionKo || d.session || '');
  }

  /* 점수의 '왜' 한 줄 — 기본 점수에서 1분봉 모양(이평·기울기·거래량·수렴·자료 부족)을
     얼마나 더하고 뺐는지. 서버가 계산한 base·adj·adjw 를 그대로 읽는다(2026-12-03).
     가감이 없으면 줄을 만들지 않는다 — 빈 줄로 목록을 늘리지 않는다. */
  function adjHtml(r) {
    const adj = Number(r.adj);
    const base = Number(r.base);
    if (!r.adjw || !isFinite(adj) || Math.abs(adj) < 0.5) return '';
    const cls = adj > 0 ? ' up' : ' down';
    const head = isFinite(base)
      ? `<b>기본 ${Math.round(base)}</b> ${adj > 0 ? '+' : '−'}${Math.abs(Math.round(adj))} → <b>${esc(r.score)}</b>`
      : `<b>${adj > 0 ? '+' : '−'}${Math.abs(Math.round(adj))}</b> → <b>${esc(r.score)}</b>`;
    /* '→ -9' 꼬리는 위 숫자와 겹치므로 뺀다 */
    const why = String(r.adjw).replace(/\s*→\s*[+-]?\d+(\.\d+)?\s*$/, '');
    return `<div class="rk-adj${cls}">${head} · ${esc(why)}</div>`;
  }

  function rowHtml(r) {
    const hold = r.hold ? '<span class="rk-badge hold">보류 Hold</span>' : '';
    const wall = r.wall ? `<span class="rk-wall ${r.wall === '매도 우위' ? 'ask' : 'bid'}">${esc(r.wall)}</span>` : '';
    const staleChip = r.stale ? `<span class="rk-badge stale">이전 값${r.stmin ? ' ' + r.stmin + '분 전' : ''}</span>` : '';
    const dcol = (r.dist > 0) ? 'up' : (r.dist < 0 ? 'down' : '');
    const distTxt = (r.dist === null || r.dist === undefined) ? '—'
      : (r.dist > 0 ? '+' : '') + numt(r.dist, 2) + '%';

    let depth;
    if (r.bs === null || r.bs === undefined || r.as === null || r.as === undefined) {
      depth = `<span class="rk-d">매수잔량 Bid <b>—</b> · 매도잔량 Ask <b>—</b> · 스프레드 <b>—</b></span>`;
    } else {
      depth = `<span class="rk-d${r.ds ? ' old' : ''}">매수잔량 Bid <b>${comma(r.bs)}</b> · ` +
        `매도잔량 Ask <b>${comma(r.as)}</b> · 스프레드 <b>${r.sp === null || r.sp === undefined ? '—' : numt(r.sp, 2) + '%'}</b>` +
        `${r.ds ? ' <i class="rk-old">이전 호가' + (r.dq ? ' ' + r.dq + '분 전' : '') + '</i>' : ''}</span>`;
    }
    return `<div class="rk-row${r.hold ? ' holdrow' : ''}">
      <div class="rk-h">
        <span class="rk-n">${r.r}</span>
        <b class="rk-s">${esc(r.sym)}</b>
        <span class="rk-sc">${esc(r.score)}<i>점</i></span>
        ${hold}${staleChip}
      </div>
      ${adjHtml(r)}
      <div class="rk-l1">
        <span>현재 Price <b>$${money(r.price)}</b></span>
        <span>자리 Entry <b>$${money(r.entry)}</b></span>
        <span class="${dcol}">${distTxt}</span>
      </div>
      <div class="rk-l2">지정가 Limit <b>$${money(r.limit)}</b> · 1차 T1 <b>$${money(r.t1)}</b> · 2차 T2 <b>$${money(r.t2)}</b> · 손절 Stop <b>$${money(r.stop)}</b></div>
      <div class="rk-l3">${depth}${wall}</div>
      ${r.note ? `<div class="rk-note">${esc(r.note)}</div>` : ''}
    </div>`;
  }

  /* ── 판정 vs 결과 — 결과 숫자와 표본 수만 그린다(계산식·가중치는 받지 않는다) ── */
  function ledBit(h, p) {
    if (!p) return '';
    if (!p.shown) return `<i class="rk-led-na">${h}분 표본 부족(${p.n})</i>`;
    return `<span class="rk-led-h">${h}분 <b>${p.dir === null ? '—' : p.dir + '%'}</b> <i>(${p.n})</i></span>`;
  }
  function ledSessBlock(title, obj) {
    if (!obj || !obj.phases) return '';
    const phases = Object.keys(obj.phases);
    if (!phases.length) return '';
    let out = '';
    phases.forEach((ph) => {
      const o = obj.phases[ph];
      if (!o || !o.P) return;
      const has = Object.keys(o.P).some((h) => o.P[h] && o.P[h].n);
      if (!has) return;
      const conf = Object.keys(o.P).some((h) => o.P[h] && o.P[h].conf);
      const bits = ['1', '3', '5'].map((h) => ledBit(h, o.P[h])).filter(Boolean).join(' · ');
      out += `<div class="rk-led-line"><span class="rk-led-tag">${esc(title)}${ph === title ? '' : ' · ' + esc(PHASE_KO[ph] || ph)}</span>${bits}`
        + `<span class="rk-led-flag ${conf ? 'ok' : ''}">${conf ? '방향이 보인다' : '참고용'}</span></div>`;
    });
    return out;
  }
  function ledHtml(j) {
    if (!j || !j.ok) return '';
    const all = j.all || {};
    const today = j.today || {};
    let rows = '';
    (j.rows || []).slice(0, 12).forEach((r) => {
      const res = r.k === 'D'
        ? (RES_KO[r.res] || '진행 중')
        : ['r1', 'r3', 'r5'].map((k, i) => (r[k] ? `<i>${[1, 3, 5][i]}분 ${DIR_KO[String(r[k]).split(':')[0]] || '—'}</i>` : '')).filter(Boolean).join(' ');
      rows += `<tr><td>${esc(r.at || '')}</td><td><b>${esc(r.sym)}</b></td>`
        + `<td>${esc((SESS_KO[r.sess] || r.sess || '') + (r.ph && r.ph !== r.sess ? ' ' + (PHASE_KO[r.ph] || r.ph) : ''))}</td>`
        + `<td>${esc(r.sc)}</td><td>${r.wall ? esc(r.wall) : '—'}</td><td>${res || '—'}</td></tr>`;
    });
    let dline = '';
    const d = (all.bySess && all.bySess.regular && all.bySess.regular.phases) || {};
    Object.keys(d).forEach((ph) => {
      const o = d[ph];
      if (!o || !o.D || !o.D.samples) return;
      dline += `<div class="rk-led-line"><span class="rk-led-tag">하루 판정 · ${esc(PHASE_KO[ph] || ph)}</span>`
        + (o.D.shown
          ? `<span class="rk-led-h">1차 <b>${o.D.t1}%</b></span><span class="rk-led-h">2차 <b>${o.D.t2}%</b></span><span class="rk-led-h">손절 <b>${o.D.stop}%</b></span><i>(${o.D.n})</i>`
          : `<i class="rk-led-na">표본 부족(${o.D.n})</i>`)
        + `</div>`;
    });
    const order = ['regular', 'pre', 'after', 'overnight'];
    let sessHtml = '';
    order.forEach((k) => { sessHtml += ledSessBlock(SESS_KO[k] || k, (all.bySess || {})[k]); });
    return `<h3 class="rk-led-h3">판정 vs 결과 <i>일치율 · 표본</i></h3>`
      + (sessHtml || '<p class="rk-led-empty">아직 쌓인 기록이 없어요.</p>')
      + dline
      + (rows ? `<table class="rk-led-t"><thead><tr><th>시각</th><th>종목</th><th>세션</th><th>점수</th><th>호가</th><th>결과</th></tr></thead><tbody>${rows}</tbody></table>` : '')
      + `<p class="rk-led-foot">누적 기록 ${j.days || 0}거래일 · 기준 ${esc(j.at || '')} · 표본 20건 미만이면 숫자를 내지 않습니다. 세션·구간별 표본 300건과 일치율 55%를 넘고 3세션 이상 쌓이기 전에는 참고용입니다.</p>`;
  }
  async function loadLedger() {
    if (!ledUrl) return;
    try {
      const r = await fetch(ledUrl + '&_=' + Date.now(), { cache: 'no-store' });
      const j = await r.json();
      const box = $('rkled');
      if (box && j && j.ok) box.innerHTML = ledHtml(j);
    } catch (e) { }
  }

  function paint() {
    const box = $('rkrows');
    if (!box) return;
    const d = state.data;
    if (!d) {
      box.innerHTML = `<p class="rk-empty">${state.err ? esc(state.err) : '순위를 아직 받지 못했어요.'}</p>`;
      return;
    }
    const meta = $('rkmeta');
    if (meta) {
      /* 화면 왼쪽부터 1·2·3위 — 창은 사장님이 직접 놓으므로 '어느 자리에 어느 종목'만 적는다 */
      const top3 = (d.rows || []).slice(0, 3).map((r) => r.r + '위 ' + r.sym).join(' · ');
      meta.textContent = `기준 ${d.at || '—'} · ${sessionLabel(d)} · 후보 ${d.count || 0}종목`
        + (top3 ? ` · 화면 왼쪽부터 ${top3}` : '');
      meta.classList.toggle('old', !!state.err);
    }
    box.innerHTML = (d.rows || []).map(rowHtml).join('') ||
      '<p class="rk-empty">표시할 후보가 없어요.</p>';
    const err = $('rkerr');
    if (err) {
      if (state.err) { err.textContent = state.err; err.classList.remove('hide'); }
      else { err.textContent = ''; err.classList.add('hide'); }
    }
    const leg = $('rklegal');
    if (leg && disclaimer) leg.textContent = disclaimer;
    loadLedger();
  }

  async function load(force) {
    if (state.busy) return;
    state.busy = true;
    const btn = $('rkrefresh');
    if (btn) btn.classList.add('busy');
    try {
      const ctl = (typeof AbortController === 'function') ? new AbortController() : null;
      const to = setTimeout(() => { try { if (ctl) ctl.abort(); } catch (e) { } }, 20000);
      const r = await fetch(url + (force ? '&_=' + Date.now() : ''), { cache: 'no-store', signal: ctl ? ctl.signal : undefined });
      clearTimeout(to);
      const j = await r.json();
      if (!j || !j.ok || !j.rows) throw new Error('bad');
      state.data = j;
      state.at = Date.now();
      state.err = '';
      writeLocal(j);
    } catch (e) {
      const old = state.data || readLocal();
      if (old) {
        state.data = old;
        state.err = '새 값을 못 받아 이전 값을 보여 줍니다.';
      } else {
        state.err = '순위를 받지 못했어요. 잠시 뒤 다시 시도합니다.';
      }
    } finally {
      state.busy = false;
      if (btn) btn.classList.remove('busy');
      paint();
    }
  }

  return {
    setUrl(u) { if (u) url = u; return this; },
    /* 순위 줄 — 다른 화면(수집 대상 목록·점수)이 같은 값을 쓴다. 없으면 빈 배열. */
    rows() { return (state.data && state.data.rows) ? state.data.rows : []; },
    mount() {
      const btn = $('rkrefresh');
      if (btn) btn.addEventListener('click', () => load(true));
      const cached = readLocal();
      if (cached) { state.data = cached; paint(); }
      else load(false);
      loadLedger();
      if (timer) clearInterval(timer);
      timer = setInterval(() => { if (state.shown) load(false); }, 300000);
      return this;
    },
    show() {
      state.shown = true;
      if (!state.at || Date.now() - state.at > 60000) load(false);
    },
    /* 새로고침 버튼이 부를 수 있게 밖으로 연다 — 캐시를 건너뛰고 반드시 새로 받는다 */
    reload() { state.busy = false; return load(true); },
    hide() { state.shown = false; }
  };
}
