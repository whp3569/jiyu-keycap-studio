/* ============================================================================
   현황판 — 자리(뚫을·지킬) 계산 (assets/pos/levels.js)
   ----------------------------------------------------------------------------
   책임: '기준가'와 '자리 목록'을 숫자로만 만든다. 화면·저장소·네트워크를 모른다.
   경계: 서버(pospub/{ticker})가 자리 목록을 주면 그것을 쓴다. 비었을 때만 여기서 만든다.
        (오늘 새로 넣은 종목은 서버 목록이 아직 없다)

   만드는 순서(서버 PosLevels 와 같은 정의):
     위 = 오늘 고가 → 10일 고가 → 오늘 고점
     아래 = 전일 종가 → 10일 저가 → 10일 평균
   같은 자리는 한 번만, 지금 값과 같은 자리는 넣지 않는다.
   ========================================================================== */

export function createLevels(ctx) {
  const c = ctx || {};
  const T = c.T || {};
  const pubs = c.pubs || (() => ({}));
  const quotes = c.quotes || (() => ({}));
  const avg = c.avg || (() => null);
  const symOf = (k) => (T[k] && T[k].sym) || '';
  const avgOf = (k) => { const a = avg(); const s = symOf(k); return (a && a[s]) || null; };

  /* 기준가: 서버 기록 → 없으면 그 종목 시세의 전일 종가(신규 종목용)
     qOnce 를 주면 그 값을 먼저 본다 — 화면이 이미 고른 '지금 값'(cur)을 그대로 쓰기 위해서다. */
  function refOf(k, qOnce) {
    const p = (pubs() || {})[k] || {};
    if (p.ref > 0) return p.ref;
    const q = qOnce || (quotes() || {})[k] || null;
    const pc = q ? Number(q.prevClose) : 0;
    if (pc > 0) return pc;
    const av = avgOf(k);
    return (av && av.ref > 0) ? av.ref : null;
  }

  /* 서버 자리 목록이 없는 종목의 뚫을·지킬 자리를 시세와 avg.json 에서 만든다 */
  function synthLevels(k, q) {
    const av = avgOf(k);
    const p = q ? Number(q.price) : 0;
    if (!(p > 0)) return [];
    const out = [];
    const add = (v, l) => {
      const n = Number(v);
      if (!(n > 0) || n === p) return;
      if (out.some((x) => Math.abs(x.p - n) < Math.max(0.0001, n * 0.0005))) return;
      out.push({ p: n, l: l || '', k: n > p ? 'up' : 'dn' });
    };
    add(Number(q.high), '오늘 고가');
    add(av && av.h10, '10일 고가');
    add(av && av.hi, '오늘 고점');
    add(Number(q.prevClose), '전일 종가');
    add(av && av.pc, '전일 종가');
    add(av && av.l10, '10일 저가');
    add(av && av.ref, '10일 평균');
    return out;
  }

  /* 화면에 쓸 자리 한 쌍 — 목록이 없으면 표에 남은 마지막 줄 → 시세·avg 로 채운다 */
  function pick(k, price, fallbackRow) {
    const p = (pubs() || {})[k] || {};
    let levels = (p.levels && p.levels.length) ? p.levels : synthLevels(k, { price, high: (quotes() || {})[k] && (quotes() || {})[k].high, prevClose: (quotes() || {})[k] && (quotes() || {})[k].prevClose });
    let up = levels.filter((l) => l.p > price).sort((a, b) => a.p - b.p)[0] || null;
    let dns = levels.filter((l) => l.p < price).sort((a, b) => b.p - a.p).slice(0, 2);
    if (!up && !dns.length && fallbackRow) {
      if (fallbackRow.up && fallbackRow.up > price) up = { p: Number(fallbackRow.up), l: '' };
      dns = (fallbackRow.dn || []).filter((x) => x && x < price).sort((a, b) => b - a).slice(0, 2).map((x) => ({ p: Number(x), l: '' }));
    }
    if (!up && !dns.length) {
      const av = avgOf(k);
      const q = (quotes() || {})[k] || {};
      const qh = Number(q.high) || Number(av && av.hi) || 0;
      const pc = Number(q.prevClose) || Number(av && av.pc) || 0;
      if (qh > price) up = { p: qh, l: '' };
      if (pc > 0 && pc < price) dns = [{ p: pc, l: '' }];
    }
    return { levels, up, dns };
  }

  return { refOf, synthLevels, pick, symOf, avgOf };
}
