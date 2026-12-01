/* ============================================================================
   현황판 — 자리(뚫을·지킬) 계산  (assets/pos/levels.js)
   ----------------------------------------------------------------------------
   책임: 어떤 종목이든 **같은 규칙**으로 '기준가'와 '자리 목록'을 숫자로 만든다.
        종목 이름으로 갈라지는 분기(RETO·BRAI …)는 이 파일에 없다(2026-12-01 사장님 지시).
   경계: 화면·저장소·네트워크를 모른다. 받은 값만 쓴다.

   입력은 **있는 만큼** 쓴다(전부 없어도 멈추지 않는다):
     quotes  현재가·오늘 고가·저가·전일 종가·정규장 종가
     avg     pos/avg.json — 10일 고가(h10)·저가(l10)·평균(ref)·전일 종가(pc)·오늘 고점(hi)
   자리 만드는 순서(위 → 아래):
     위 = 오늘 고가 → 10일 고가 → 오늘 고점 → 현재가×(1+임계값)
     아래 = 전일 종가 → 10일 저가 → 10일 평균 → 현재가×(1−임계값)
   위·아래가 하나도 없으면 **현재가 기준 ±0.5%·±1%** 자리를 만든다(calc 표시).
   현재가마저 없으면 빈 목록과 함께 ok:false 를 돌려준다 — 화면은 0 + '데이터 없음'으로 그린다.
   ========================================================================== */

export function createLevels(ctx) {
  const c = ctx || {};
  const T = c.T || {};
  const quotes = c.quotes || (() => ({}));
  const avg = c.avg || (() => null);
  const threshold = c.threshold || (() => 2);        /* 신호 임계값 T(%) — 마지막 대체 자리에만 쓴다 */

  const symOf = (k) => (T[k] && T[k].sym) || '';
  const num = (v) => { const n = Number(v); return isFinite(n) && n > 0 ? n : 0; };
  const avgOf = (k) => {
    const a = avg();
    const s = symOf(k);
    return (a && a[s]) || null;
  };
  const qOf = (k) => (quotes() || {})[k] || {};

  /* ── 자리 하나 ── 같은 값이 두 번 들어가지 않게, 현재가와 같은 값은 넣지 않는다 */
  function makeAdder(out, p) {
    return (v, l, opt) => {
      const n = num(v);
      if (!n) return;
      if (n === p) return;
      if (out.some((x) => Math.abs(x.p - n) < Math.max(0.00005, n * 0.0002))) return;
      out.push({ p: n, l: l || '', k: n > p ? 'up' : 'dn', calc: !!(opt && opt.calc) });
    };
  }

  /* ── 자리 목록 (종목 무관) ── 있는 값만 쓴다. 현재가만 있어도 만든다. */
  function computeLevels(k, qIn) {
    const q = qIn || qOf(k);
    const av = avgOf(k) || {};
    const p = num(q.price) || num(q.bid) || num(q.regular) || num(q.last);
    const out = [];
    if (!p) return { ok: false, price: 0, levels: [], up: null, dns: [] };
    const add = makeAdder(out, p);
    const tPct = Math.max(0.2, Number(threshold()) || 2);
    /* 위 */
    add(q.high, '오늘 고가');
    add(av.h10, '10일 고가');
    add(av.hi, '오늘 고점');
    /* 아래 */
    add(q.prevClose, '전일 종가');
    add(av.pc, '전일 종가');
    add(av.l10, '10일 저가');
    add(av.ref, '10일 평균');
    /* 오늘 정규장 종가(있으면) — 프리·애프터에서 기준선으로 쓴다 */
    add(q.regular, '정규장 종가');
    /* 10일선(이동평균) — avg.ref 와 같은 값이면 겹치지 않게 add 가 걸러 낸다 */
    add(av.ma10 || av.ref, '10일선');
    let up = out.filter((x) => x.p > p).sort((a, b) => a.p - b.p)[0] || null;
    let dns = out.filter((x) => x.p < p).sort((a, b) => b.p - a.p).slice(0, 2);
    /* 위·아래가 비면 현재가 기준 밴드로 채운다 — 칸을 비워 두지 않는다(2026-12-01 사장님 지시).
       값은 받은 데이터가 아니라 '현재가에서 계산한 자리'임을 calc 로 밝힌다. */
    if (!up) { up = { p: p * (1 + tPct / 100), l: '현재가 +' + tPct + '%', calc: true }; out.push(up); }
    if (!dns.length) {
      dns = [{ p: p * (1 - tPct / 100), l: '현재가 −' + tPct + '%', calc: true }];
      out.push(dns[0]);
    }
    return { ok: true, price: p, levels: out, up: up, dns: dns };
  }

  /* ── 기준가 ── 계산값 우선. 저장값은 비교용으로만 돌려준다.
     순서: 직접 입력(manual) → 10거래일 종가 평균 → 정규장 종가 → 전일 종가 */
  function computeRef(k, qIn) {
    const p = (c.pubs ? (c.pubs() || {})[k] || {} : {});
    const q = qIn || qOf(k);
    const av = avgOf(k) || {};
    const manual = (p.mode === 'manual')
      ? (num(p.ref) || num(p.man && p.man.p)) : 0;
    const src = manual > 0 ? '직접 입력'
      : (num(av.ref) ? '계산 · 10거래일 종가 평균' + (av.last ? ' (' + String(av.last).slice(5) + '까지)' : '')
      : (num(q.regular) ? '계산 · 정규장 종가'
      : (num(q.prevClose) ? '계산 · 전일 종가' : '')));
    const val = manual > 0 ? manual
      : (num(av.ref) || num(q.regular) || num(q.prevClose) || 0);
    return { ref: val, src: src, saved: num(p.ref) };
  }

  /* ── 소수 자릿수 — 1달러 미만 4자리 · 이상 2자리 (2026-12-01 사장님 확정) ── */
  function fmtDec(v) { const n = Math.abs(Number(v) || 0); return n > 0 && n < 1 ? 4 : 2; }
  function fmt(v) { const n = Number(v); return isFinite(n) ? n.toFixed(fmtDec(n)) : ''; }

  /* ── 빈 자리 메우기 — 받은 값만으로 무엇이든 된다. 한 종목이 실패해도 예외를 밖으로 내보내지 않는다. ── */
  function fillMissing(k, qIn) {
    try {
      const r = computeLevels(k, qIn);
      const ref = computeRef(k, qIn);
      return { ok: r.ok, price: r.price, levels: r.levels, up: r.up, dns: r.dns,
               ref: ref.ref, refSrc: ref.src, savedRef: ref.saved };
    } catch (e) {
      return { ok: false, price: 0, levels: [], up: null, dns: [], ref: 0, refSrc: '', savedRef: 0, err: String(e).slice(0, 80) };
    }
  }

  /* 예전 이름 유지 — 화면 여러 곳이 쓴다 */
  function refOf(k, qOnce) { return computeRef(k, qOnce).ref || null; }
  function synthLevels(k, q) { return computeLevels(k, q).levels; }
  function pick(k, price, fallbackRow) {
    const r = computeLevels(k, Object.assign({}, qOf(k), { price: price }));
    if (r.ok) return { levels: r.levels, up: r.up, dns: r.dns };
    if (fallbackRow && (fallbackRow.up || (fallbackRow.dn || []).length)) {
      return { levels: [], up: fallbackRow.up ? { p: Number(fallbackRow.up), l: '' } : null,
               dns: (fallbackRow.dn || []).filter(Boolean).map((x) => ({ p: Number(x), l: '' })) };
    }
    return { levels: [], up: null, dns: [] };
  }

  return { refOf, synthLevels, pick, computeLevels, computeRef, fillMissing, fmt, fmtDec, symOf, avgOf };
}
