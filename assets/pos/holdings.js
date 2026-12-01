/* ============================================================================
   보유 · 손익 계산 (assets/pos/holdings.js)
   ----------------------------------------------------------------------------
   무엇: 현황판이 '보고 있는 탭 하나'가 아니라 **보유한 종목 전부**의 평가손익·
        손절선·진입 후 최고가·오늘 실현손익을 한 화면에 보여 주기 위한 계산만 한다.
   어디서 읽나: data/holdings.json (보유 종목·수량·평단·진입일·청산 기록).
        새 종목을 그 파일에 넣으면 줄이 하나 늘어난다 — 화면 코드는 손대지 않는다.
   무엇을 안 하나: 값을 지어내지 않는다. 시세가 없으면 null 을 돌려주고 화면이
        '이전 값'이나 '—'로 표시한다. 0으로 채우지 않는다.
   규칙(사장님 기준, 2026-12-01):
        · 손절선 = 평단 −6%
        · 최고 수익의 절반을 반납하면 '청산 검토'
        · 하루 합계 −15%면 그날 매매 중단
   이 모듈은 전역을 읽지 않는다 — 페이지가 넘긴 값만 본다(assets/ps/core.js 규약).
   ========================================================================== */

export const DEFAULT_RULES = { stop_pct: 6, giveback_pct: 50, day_stop_pct: 15 };

const numOr = (v, d) => {
  const n = Number(v);
  return isFinite(n) ? n : d;
};
const clampPct = (v, d) => {
  const n = numOr(v, d);
  return n > 0 && n <= 100 ? n : d;
};

/* 규칙 — 설정에 적힌 값이 있으면 그것, 없거나 말이 안 되면 기본값 */
export function rulesOf(cfg) {
  const r = (cfg && cfg.rules) || {};
  return {
    stop_pct: clampPct(r.stop_pct, DEFAULT_RULES.stop_pct),
    giveback_pct: clampPct(r.giveback_pct, DEFAULT_RULES.giveback_pct),
    day_stop_pct: clampPct(r.day_stop_pct, DEFAULT_RULES.day_stop_pct)
  };
}

/* 누가 낸 매매인가 — self = 사장님 직접, jarvis = 내가 처리. 모르면 빈 값(라벨 없음) */
export function byOf(v) {
  const s = String(v || '').toLowerCase();
  return (s === 'self' || s === 'jarvis') ? s : '';
}
export const BY_LABEL = { self: '직접', jarvis: '자비스' };

/* 보유 목록 — 수량·평단이 숫자로 있는 줄만 쓴다(빈 줄·오타 줄은 건너뛴다) */
export function holdingsOf(cfg) {
  const arr = (cfg && Array.isArray(cfg.holdings)) ? cfg.holdings : [];
  const out = [];
  for (const h of arr) {
    if (!h) continue;
    const sym = String(h.sym || '').trim().toUpperCase();
    const qty = numOr(String(h.qty).replace(/,/g, ''), 0);
    const avg = numOr(String(h.avg).replace(/[$,]/g, ''), 0);
    if (!sym || !(qty > 0) || !(avg > 0)) continue;
    out.push({
      sym: sym,
      name: String(h.name || sym),
      qty: qty,
      avg: avg,
      by: byOf(h.by),
      entry: h.entry ? String(h.entry).slice(0, 10) : '',
      entry_at: h.entry_at ? String(h.entry_at) : '',
      hi: numOr(h.hi, 0) || null
    });
  }
  return out;
}

/* 오늘(KST) 청산 기록만 — 날짜가 다르거나 단가가 빠진 줄은 세지 않는다 */
export function tradesToday(cfg, today) {
  const arr = (cfg && Array.isArray(cfg.trades)) ? cfg.trades : [];
  const out = [];
  for (const t of arr) {
    if (!t) continue;
    const at = String(t.at || t.date || '').slice(0, 10);
    if (at !== today) continue;
    const qty = numOr(String(t.qty).replace(/,/g, ''), 0);
    const buy = numOr(String(t.buy).replace(/[$,]/g, ''), 0);
    const sell = numOr(String(t.sell).replace(/[$,]/g, ''), 0);
    if (!(qty > 0) || !(buy > 0) || !(sell > 0)) continue;
    out.push({
      sym: String(t.sym || '').toUpperCase(), qty: qty, buy: buy, sell: sell,
      by: byOf(t.by), at: at, pnl: (sell - buy) * qty
    });
  }
  return out;
}

/* 한 종목 — 값이 모자라면 그 칸만 null 로 두고 나머지는 계산한다 */
export function rowOf(h, rules, quote, hiSeen) {
  const q = quote || null;
  const price = (q && q.price > 0) ? q.price : null;
  const stop = h.avg * (1 - rules.stop_pct / 100);
  const cost = h.avg * h.qty;
  const row = {
    sym: h.sym, name: h.name, qty: h.qty, avg: h.avg, stop: stop, cost: cost, by: h.by,
    entry: h.entry, price: price, stale: !!(q && q.stale), staleMin: (q && q.staleMin) || null,
    value: null, gain: null, gainPct: null,
    stopGap: null, stopGapPct: null, stopGapUsd: null,
    high: null, highSrc: '', dropFromHighPct: null, givebackPct: null, halfPrice: null,
    peakProfit: null, atStop: false, exitReview: false
  };
  /* 최고가 — 설정에 적어 둔 값(hi)과 이 기기가 본 값 중 큰 쪽 */
  const seen = numOr(hiSeen, 0);
  const cfgHi = h.hi || 0;
  const high = Math.max(cfgHi, seen);
  if (high > 0) {
    row.high = high;
    row.highSrc = cfgHi >= seen && cfgHi > 0 ? '설정' : '이 기기';
    row.peakProfit = high - h.avg;
    row.halfPrice = h.avg + row.peakProfit / 2;   /* 수익 절반을 반납하는 가격 */
  }
  if (price == null) return row;

  row.value = price * h.qty;
  row.gain = (price - h.avg) * h.qty;
  row.gainPct = (price / h.avg - 1) * 100;
  row.stopGap = price - stop;                       /* 한 주당 손절선까지 남은 금액 */
  row.stopGapPct = (price / stop - 1) * 100;        /* 손절선까지 남은 비율 */
  row.stopGapUsd = row.stopGap * h.qty;             /* 수량 전체로 남은 금액 */
  row.atStop = stop > 0 && price <= stop;
  if (row.high && row.peakProfit > 0) {
    row.dropFromHighPct = (price / row.high - 1) * 100;
    row.givebackPct = (row.high - price) / row.peakProfit * 100;   /* 번 것 중 반납한 비율 */
    row.exitReview = row.givebackPct >= rules.giveback_pct;
  } else if (row.high) {
    row.dropFromHighPct = (price / row.high - 1) * 100;
    row.givebackPct = null;      /* 번 것이 없으면 '반납'할 것도 없다 */
  }
  return row;
}

/* 전체 — rows(종목별) + day(오늘 실현손익·중단선) */
export function compute(cfg, ctx) {
  const rules = rulesOf(cfg);
  const today = (ctx && ctx.today) || '';
  const priceOf = (ctx && typeof ctx.priceOf === 'function') ? ctx.priceOf : () => null;
  const hiOf = (ctx && typeof ctx.hiOf === 'function') ? ctx.hiOf : () => 0;

  const rows = holdingsOf(cfg).map(h => rowOf(h, rules, priceOf(h.sym), hiOf(h.sym)));

  /* 오늘 실현손익 — 청산 기록이 하나도 없으면 null(0원이라고 말하지 않는다) */
  const trades = tradesToday(cfg, today);
  const realized = trades.length ? trades.reduce((n, t) => n + t.pnl, 0) : null;
  /* 누가 낸 몫인지 나눠 센다(self = 사장님 직접 / jarvis = 내가 처리) */
  const split = { self: { pnl: null, n: 0 }, jarvis: { pnl: null, n: 0 } };
  for (const s of ['self', 'jarvis']) {
    const mm = trades.filter(t => t.by === s);
    if (mm.length) split[s] = { pnl: mm.reduce((n, t) => n + t.pnl, 0), n: mm.length };
  }

  /* −15% 중단선의 기준 금액(=그날 시작한 계좌 금액): 설정 day.base_usd 가 있을 때만 계산한다.
     없으면 null — 보유 원가 같은 다른 값으로 대신 채우지 않는다(2026-12-01 확인: 값이 없으면 '미설정'). */
  const dcfg = (cfg && cfg.day) || {};
  const cfgBase = numOr(String(dcfg.base_usd).replace(/,/g, ''), 0);
  const base = cfgBase > 0 ? cfgBase : null;
  const baseSrc = base ? '설정' : '';
  const limit = base ? base * rules.day_stop_pct / 100 : null;   /* 잃어도 되는 금액 */
  const used = realized != null && realized < 0 ? -realized : 0;     /* 오늘 잃은 금액 */
  const remaining = (limit != null) ? Math.max(0, limit - used) : null;

  return {
    rules: rules,
    rows: rows,
    day: {
      realized: realized,
      tradesN: trades.length,
      trades: trades,
      base: base,
      baseSrc: baseSrc,
      limit: limit,
      used: used,
      remaining: remaining,
      stopped: !!(limit != null && used >= limit),
      hasToday: trades.length > 0,
      split: split
    }
  };
}

/* ── 진입 후 최고가를 이 기기에 쌓는다 ──
   값은 30~60초마다 오므로, 그 사이 고점도 놓치지 않게 매번 큰 값을 남긴다.
   진입일이 바뀌면(새로 들어간 종목) 그 종목 기록만 지운다. */
const storageKey = (sym) => 'pos_hi_' + sym.toUpperCase();

export function trackHigh(sym, entry, price, store) {
  if (!(price > 0)) return 0;
  const s = store || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!s) return 0;
  let rec = null;
  try { rec = JSON.parse(s.getItem(storageKey(sym)) || 'null'); } catch (e) { rec = null; }
  const day = String(entry || '').slice(0, 10);
  if (!rec || rec.entry !== day) rec = { entry: day, hi: 0 };
  if (price > numOr(rec.hi, 0)) {
    rec.hi = price;
    try { s.setItem(storageKey(sym), JSON.stringify(rec)); } catch (e) {}
  }
  return numOr(rec.hi, 0);
}

export function seenHigh(sym, entry, store) {
  const s = store || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!s) return 0;
  try {
    const rec = JSON.parse(s.getItem(storageKey(sym)) || 'null');
    if (!rec || rec.entry !== String(entry || '').slice(0, 10)) return 0;
    return numOr(rec.hi, 0);
  } catch (e) { return 0; }
}
