/* ============================================================================
   현황판 — 자리(뚫을·지킬)·기준가·물량 계산  (assets/pos/levels.js)
   ----------------------------------------------------------------------------
   책임: 어떤 종목이든 **같은 규칙**으로 '기준가'와 '자리 목록', '큰 물량 줄'을 숫자로 만든다.
        종목 이름으로 갈라지는 분기(RETO·BRAI …)는 이 파일에 한 줄도 없다(2026-12-01 사장님 지시).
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
  const T = c.T || {};                                /* key → { sym } 수집 목록 */
  const quotes = c.quotes || (() => ({}));
  const avg = c.avg || (() => null);
  const threshold = c.threshold || (() => ({}));       /* () => ({ brai: 2.0, … }) 종목별 임계값 T(%) */

  /* 종목 key 의 심볼 */
  const symOf = (k) => (T[k] && T[k].sym) || '';
  /* 쓸 수 있는 양수만 숫자로 (그 밖은 0) */
  const num = (v) => { const n = Number(v); return isFinite(n) && n > 0 ? n : 0; };
  /* 종목 key 의 한글 10일 요약(avg.json) */
  const avgOf = (k) => {
    const a = avg();
    const s = symOf(k);
    return (a && a[s]) || null;
  };
  /* 종목 key 의 현재 시세 묶음 */
  const qOf = (k) => (quotes() || {})[k] || {};

  /* ── 자리 하나 추가기 ── 같은 값이 두 번 들어가지 않게, 현재가와 같은 값은 넣지 않는다.
        l = 근거 이름, k = 현재가 위(up)/아래(dn), calc = '값이 아니라 계산한 자리' 표시 */
  function makeAdder(out, p) {
    return (v, l, opt) => {
      const n = num(v);
      if (!n) return;
      if (n === p) return;
      if (out.some((x) => Math.abs(x.p - n) < Math.max(0.00005, n * 0.0002))) return;
      out.push({ p: n, l: l || '', k: n > p ? 'up' : 'dn', calc: !!(opt && opt.calc) });
    };
  }

  /* ── 자리 목록(종목 무관) ── 있는 값만 쓴다. 현재가만 있어도 만든다.
        돌려줌: {ok, price, levels[], up(가장 가까운 위), dns(가까운 아래 2개)} */
  function computeLevels(k, qIn) {
    const q = qIn || qOf(k);
    const av = avgOf(k) || {};
    const p = num(q.price) || num(q.bid) || num(q.regular) || num(q.last);
    const out = [];
    if (!p) return { ok: false, price: 0, levels: [], up: null, dns: [] };
    const add = makeAdder(out, p);
    /* 임계값은 종목별 값(S. sigT[k]). 모르는 종목이면 2% — 새 종목도 그대로 계산된다. */
    const tPct = Math.max(0.2, Number((threshold() || {})[k]) || 2);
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
        순서: 직접 입력(manual) → 10거래일 종가 평균 → 정규장 종가 → 전일 종가
        돌려줌: {ref(쓸 값), src(근거 글자), saved(저장된 값), calc(직접 입력을 뺀 계산값),
                calcSrc(계산 근거), manual(직접 입력인지)} */
  function computeRef(k, qIn) {
    const p = (c.pubs ? (c.pubs() || {})[k] || {} : {});
    const q = qIn || qOf(k);
    const av = avgOf(k) || {};
    const manual = (p.mode === 'manual')
      ? (num(p.ref) || num(p.man && p.man.p)) : 0;
    /* 직접 입력을 빼고 계산만 했을 때의 값 — 화면이 '계산값 4.699'처럼 나란히 보여 준다 */
    const calc = num(av.ref) || num(q.regular) || num(q.prevClose) || 0;
    const calcSrc = num(av.ref) ? '10거래일 종가 평균' + (av.last ? ' ' + String(av.last).slice(5) + '까지' : '')
      : (num(q.regular) ? '정규장 종가' : (num(q.prevClose) ? '전일 종가' : ''));
    const src = manual > 0 ? '직접 입력' : (calcSrc ? '계산 · ' + calcSrc : '');
    const val = manual > 0 ? manual : calc;
    return { ref: val, src: src, saved: num(p.ref), calc: calc, calcSrc: calcSrc, manual: manual > 0 };
  }

  /* ── 소수 자릿수 — 1달러 미만 4자리 · 이상 2자리 (2026-12-01 사장님 확정) ── */
  function fmtDec(v) { const n = Math.abs(Number(v) || 0); return n > 0 && n < 1 ? 4 : 2; }
  /* 값 하나를 그 자릿수로 */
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

  /* ── 물량 줄 정리 ── 가격·수량 배열을 {p, size, side} 로 통일한다.
        side 는 'sell'(매도·위쪽) / 'buy'(매수·아래쪽) 둘뿐이고, 빠져 있으면 sell 로 둔다. */
  function normLots(rows) {
    return (Array.isArray(rows) ? rows : []).map((r) => {
      const p = num(r && (r.p != null ? r.p : r.price));
      const size = num(r && (r.size != null ? r.size : (r.sz != null ? r.sz : r.qty)));
      return { p: p, size: size, side: (r && r.side === 'buy') ? 'buy' : 'sell', k: (r && r.k) || 'print' };
    }).filter((r) => r.p > 0 && r.size > 0);
  }

  /* ── 물량 거르기 ── min 이상만, limit>0 이면 큰 순으로 그만큼만(0 = 걸리는 대로 전부).
        돌려주는 rows 는 **낮은 가격이 먼저** — 화면이 아래에서 위로 쌓기 때문이다.
        돌려줌: {rows, min, top(가장 큰 잔량), n(줄 수)} — 걸리는 게 없으면 rows 는 빈 배열 */
  function filterLots(rows, min, limit) {
    const th = num(min);
    const cap = num(limit) > 0 ? Math.floor(num(limit)) : 0;
    const list = normLots(rows);
    const top = list.reduce((m, r) => Math.max(m, r.size), 0);
    let pick = list.filter((r) => r.size >= th).sort((a, b) => b.size - a.size);
    if (cap) pick = pick.slice(0, cap);
    pick.sort((a, b) => a.p - b.p);
    return { rows: pick, min: th, top: top, n: pick.length };
  }

  /* ── 자동 측정 기준 ── 그때 그 종목의 물량 규모에 맞춘 임계값.
        수량을 큰 순으로 세워 n번째(기본 3번째) 값을 기준으로 삼는다 → 세 줄이 자연스럽게 찬다.
        줄이 모자라면 가장 작은 값까지 내린다. 아무것도 없으면 0. */
  function autoLotMin(rows, n) {
    const want = Math.max(1, Number(n) || 3);
    const sizes = normLots(rows).map((r) => r.size).sort((a, b) => b - a);
    if (!sizes.length) return 0;
    return sizes[Math.min(want, sizes.length) - 1];
  }

  /* ── 자동 측정 기준(거래량 기반) ── 최근 분봉·일봉 거래량으로 '이 정도면 큰 물량'을 계산한다.
        순수 함수: 인자로 받은 봉만 본다(네트워크·저장소를 모른다). 식을 바꾸려면 이 함수 하나만 고치면 된다.
        bars: [{ t: 시각, v: 거래량(주) }] — 최근 순서대로 와도, 섞여 와도 된다.
        opt: { bars: 쓸 봉 수(기본 20), mult: 배수(기본 3) }
        봉이 없으면 0 을 돌려준다 — 화면은 1,000 같은 값으로 메우지 않고 직전 계산값을 '이전 값'으로 쓴다. */
  function computeAutoThreshold(bars, opt) {
    const o = opt || {};
    const mult = Number(o.mult) > 0 ? Number(o.mult) : 3;
    const n = Math.max(1, Number(o.bars) || 20);
    const vs = (Array.isArray(bars) ? bars : [])
      .map((b) => num(b && (b.v != null ? b.v : (b.volume != null ? b.volume : b.sz))))
      .filter((v) => v > 0);
    if (!vs.length) return 0;
    const tail = vs.slice(-n);
    const avg = tail.reduce((a, b) => a + b, 0) / tail.length;
    return Math.round(avg * mult);
  }

  /* 예전 이름 유지 — 화면 여러 곳이 쓴다 */
  function refOf(k, qOnce) { return computeRef(k, qOnce).ref || null; }        /* 기준가 숫자만 */
  function synthLevels(k, q) { return computeLevels(k, q).levels; }           /* 자리 배열만 */
  /* 자리 한 쌍 고르기 — 지금 시세로 계산하고, 안 되면 기록 표에 남은 마지막 줄을 쓴다 */
  function pick(k, price, fallbackRow) {
    const r = computeLevels(k, Object.assign({}, qOf(k), { price: price }));
    if (r.ok) return { levels: r.levels, up: r.up, dns: r.dns };
    if (fallbackRow && (fallbackRow.up || (fallbackRow.dn || []).length)) {
      return { levels: [], up: fallbackRow.up ? { p: Number(fallbackRow.up), l: '' } : null,
               dns: (fallbackRow.dn || []).filter(Boolean).map((x) => ({ p: Number(x), l: '' })) };
    }
    return { levels: [], up: null, dns: [] };
  }

  return { refOf, synthLevels, pick, computeLevels, computeRef, fillMissing, fmt, fmtDec,
           filterLots, autoLotMin, normLots, computeAutoThreshold };
}
