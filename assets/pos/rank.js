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

export function createRank(opts) {
  let url = opts.url;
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
