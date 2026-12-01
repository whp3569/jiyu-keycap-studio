/**
 * book.js — 「세력 물량 측정기」 계산 모듈 (순수 함수만)
 *
 * 이 모듈은 네트워크도, DOM 도 건드리지 않는다. 화면(현황판)이 받아 온 값과
 * 프록시(?pq=book)가 준 값을 인자로 넣으면 숫자만 돌려준다.
 *
 * ⚠ 이 계산은 시세·체결 물량을 보여 주는 참고용 집계다. 앞으로의 가격을 예측하지 않고,
 *    어떤 결과도 보장하지 않는다. 매매 판단과 그 결과는 사용자 본인에게 있다.
 *    (제품 고지 — docs/pos-book.md 1절)
 *
 * 단어 규칙(사장님 확정 2026-12-01): '추천·신호·승률·적중·예측' 같은 말은 쓰지 않는다.
 *   쓸 수 있는 말은 가격·체결 물량·잔량·위치·비중(%)·매수 우위·매도 우위 뿐이다.
 *   그래서 함수 이름도 signal/recommend 를 쓰지 않는다.
 */

/* ── 1. 가격 눈금 ───────────────────────────────────────────── */
/** 1달러 이상은 0.01, 그 아래는 0.0001 눈금(주식 호가 단위). */
export function tickFor(price) {
  const p = Number(price);
  if (!isFinite(p) || p <= 0) return 0.01;
  return p >= 1 ? 0.01 : 0.0001;
}

/** 가격을 눈금에 맞춰 내림한다(부동소수 오차 방지용 반올림 포함). */
export function snapDown(price, tick) {
  const t = tick || tickFor(price);
  const d = t === 0.0001 ? 4 : 2;
  return Number((Math.floor(Number(price) / t + 1e-9) * t).toFixed(d));
}

/* ── 2. 가격대별 체결 물량 ──────────────────────────────────── */
/**
 * bucketTrades(trades, price, opts) → { levels, total, price, tick, n, win }
 *   trades: [{ p, sz, t | tms }, ...]  체결 목록(프록시 ?pq=price·?pq=book 의 trades)
 *   price : 기준선(현재가). 이 값보다 위=매도 쪽, 아래=매수 쪽.
 *   levels: [{ p, sz, n }] 체결 물량 큰 순. n = 그 가격대 체결 건수.
 *   opts.windowMin : 계산 창(분). 기본 1. 2·3·5 를 넣으면 마지막 그 분 동안의 체결만 묶는다.
 *     (창이 다르면 체결량 합계가 달라진다 — 1분 창과 3분 창은 같은 목록이라도 다른 값이다.)
 *
 * 값을 못 받으면 0으로 채우지 않고 { empty:true, levels:[] } 를 돌려준다.
 */
export function bucketTrades(trades, price, opts) {
  const o = opts || {};
  const tick = o.tick || tickFor(price);
  const winMin = normWin(o.windowMin);
  const all = (Array.isArray(trades) ? trades : []).filter((t) => {
    if (!t) return false;
    const p = Number(t.p), sz = Number(t.sz);
    return isFinite(p) && p > 0 && isFinite(sz) && sz > 0;
  });
  /* 창을 **지정했을 때만** 그 창으로 자른다(1분도 포함). 지정이 없으면 받은 목록 그대로 —
     기존 호출(bucketTrades(trades, price))의 결과가 바뀌지 않게 한다. */
  const hasWin = o.windowMin != null && o.windowMin !== '';
  const list = hasWin ? windowOf(all, winMin) : all;
  const map = new Map();
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    const b = snapDown(Number(t.p), tick);
    const sz = Number(t.sz);
    const cur = map.get(b) || { p: b, sz: 0, n: 0 };
    cur.sz += sz;
    cur.n += 1;
    map.set(b, cur);
    total += sz;
  }
  const win = { min: hasWin ? winMin : null, n: list.length, from: list.length ? (list[0].t ?? null) : null,
    to: list.length ? (list[list.length - 1].t ?? null) : null };
  if (!map.size || total <= 0) return { empty: true, levels: [], total: 0, price: num(price), tick, win };
  const levels = [...map.values()].sort((a, b) => b.sz - a.sz || b.p - a.p);
  levels.forEach((l) => { l.share = l.sz / total; });
  return { empty: false, levels, total, price: num(price), tick, win };
}

/** 창(분) 정리 — 1·2·3·5·10·15 만 받고 나머지는 1. */
export function normWin(v) {
  const n = Number(v);
  return [1, 2, 3, 5, 10, 15].indexOf(n) >= 0 ? n : 1;
}

/** 마지막 winMin 분의 체결만. tms(자정부터 ms)가 있으면 그걸, 없으면 t 문자열을 읽는다. */
function windowOf(trades, winMin) {
  const withMs = trades.map((t) => ({ t, ms: msOfTrade(t) })).filter((x) => x.ms != null);
  if (!withMs.length) return trades;
  const mx = withMs.reduce((m, x) => Math.max(m, x.ms), 0);
  const cut = mx - winMin * 60000;
  const kept = withMs.filter((x) => x.ms >= cut).map((x) => x.t);
  return kept.length ? kept : [withMs[withMs.length - 1].t];
}
function msOfTrade(t) {
  if (t == null) return null;
  if (isFinite(Number(t.tms)) && Number(t.tms) > 0) return Number(t.tms);
  const s = String(t.t || '');
  const m = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3] || 0)) * 1000;
}

/* ── 2-b. 1분봉 → 가격대별 체결 물량 (야후 대체 경로) ─────────
 *
 * 나스닥이 체결 내역을 안 줄 때(휴장·데이마켓)는 야후 1분봉만 남는다.
 * 봉 하나에는 그 1분 동안 체결된 수량(v)과 그 분의 **마지막 체결가(c)** 만 있다.
 * 그래서 봉의 종가를 그 봉의 가격으로 보고 묶는다 — 같은 1분 안에서 가격이 여러 번
 * 바뀐 경우는 한 가격대로 모이므로 **근사값**이다(0·지어낸 값은 만들지 않는다).
 *
 * bucketsFromBars(bars, opts) → bucketTrades 와 같은 모양 + { barsN, from, to, approx:'close' }
 *   bars: [{ t: 초(또는 ms), v: 거래량, c: 종가 }]  ← 프록시 yahoo.bars
 *   opts.price : 기준선(현재가). 눈금(tick)을 정하는 데만 쓴다. 없으면 마지막 봉 종가.
 *   opts.windowMin : 마지막 몇 분만 볼지(없으면 받은 봉 전부)
 * 값을 못 받으면 0으로 채우지 않고 { empty:true, levels:[] } 를 돌려준다.
 */
export function bucketsFromBars(bars, opts) {
  const o = opts || {};
  const list = (Array.isArray(bars) ? bars : []).filter((b) => {
    if (!b) return false;
    const v = Number(b.v), c = Number(b.c);
    return isFinite(v) && v > 0 && isFinite(c) && c > 0;
  });
  if (!list.length) return { empty: true, levels: [], total: 0, barsN: 0, from: null, to: null, approx: 'close' };
  const last = list[list.length - 1];
  const price = Number(o.price) > 0 ? Number(o.price) : Number(last.c);
  /* 봉 시각 t 는 초(1796049000)로 온다. ms 로 넘겨 창(windowMin) 계산이 맞게 한다. */
  const trades = list.map((b) => {
    const sec = Number(b.t);
    const ms = (isFinite(sec) && sec > 0) ? (sec > 1e11 ? sec : sec * 1000) : null;
    return { p: Number(b.c), sz: Number(b.v), tms: ms };
  });
  const hasWin = o.windowMin != null && o.windowMin !== '';
  const r = bucketTrades(trades, price, hasWin ? { windowMin: o.windowMin } : {});
  return Object.assign({}, r, {
    barsN: list.length,
    from: isFinite(Number(list[0].t)) ? (Number(list[0].t) > 1e11 ? Number(list[0].t) : Number(list[0].t) * 1000) : null,
    to: isFinite(Number(last.t)) ? (Number(last.t) > 1e11 ? Number(last.t) : Number(last.t) * 1000) : null,
    approx: 'close',
  });
}

/* ── 3. 자동 측정 임계값 ─────────────────────────────────────
 *
 * 목적: "몇 주 이상이면 세력일 가능성이 높다"의 그 '몇 주'를 종목마다 자동으로 정한다.
 *       (사장님 정의 2026-12-01 — 세력 검색기는 그 기간의 거래량을 보고
 *        이 정도 거래량이면 세력 물량이겠구나 하는 값을 분봉·일봉으로 찾아낸다.
 *        그 값이 자동으로 적용되는 개념.)
 *
 * 공식 (하나로 확정):
 *   Vd   = 오늘(지금 세션) 1분봉 체적의 합 — 실제로 체결된 양 그대로
 *   m    = 체결이 있던 1분봉 개수(활성 분)
 *   P    = 0.01  ← 한 가격대에 하루 체적의 1%가 쌓이면 세력 규모로 본다
 *          (기관 주문 규모를 보는 통상 기준이 'ADV의 1%'다)
 *   auto = P × Vd
 *
 * 왜 이렇게 두는가:
 *   · 가격대 하나의 체적은 '그날 전체 체적 중 그 가격에서만 체결된 몫'이다. 비중으로 재야
 *     종목 크기(ADV 4만 주든 3,000만 주든)와 무관하게 같은 잣대가 된다.
 *     실측(2026-12-01, RETO·BRAI·SLS·AIXI 11-30 세션)에서 상위 가격대 비중이 대략 1~10%였다.
 *     1%를 하한으로 두면 그날 크게 쌓인 가격대 몇 개만 걸리고 나머지 칸은 비어 있게 된다.
 *     (빈 칸은 정상 동작이다 — 3칸을 채우려고 임계값을 낮추지 않는다, 사장님 2026-12-01.)
 *   · '몇 분어치 체결'이 아니라 '하루 체적의 비중'으로 두는 이유: 장 초반과 장 막판을
 *     같은 잣대로 재기 위해서다. 분 단위로 두면 개장 5분에 임계값이 폭발하고 마감엔 0에 붙는다.
 *   · 최근 가중: Vd 는 '오늘 지금까지 실제로 체결된 양'이라 그 자체가 최근 값이다.
 *     장기 평균(20일 단순평균)을 쓰면 RETO 처럼 하루 만에 체제가 바뀐 종목(20일 중앙값 7.9만 주
 *     → 최근 이틀 1,600만·3,100만 주)에서 이미 죽은 값을 오늘 잣대로 쓰게 된다.
 *   · 창(windowMin): 체적은 1분·2분·3분 창마다 다르다(사장님 2026-12-01).
 *     1분봉만 받아 두고 groupBars 로 2·3·5분 봉을 합산해 같은 식을 돌린다.
 *     창이 w 면 임계값에 'w분 봉 중앙값 / 1분 봉 중앙값' 배수(kw)를 곱한다.
 *     w = 1 이면 kw = 1 이므로 기존 값과 같다.
 *   · 세션 보정: rvol = V1m / Vmed (V1m = 최근 30분 지수가중 1분 평균, Vmed = 오늘 1분봉 중앙값)을
 *     함께 돌려준다. '지금이 오늘 평소보다 몇 배 뜨거운가'를 화면이 쓸 수 있고,
 *     why 문장에도 붙는다. 개장·마감처럼 물량이 몰리는 시간대의 판단 근거가 된다.
 *
 * 일봉(d1) 의존 경로는 제거했다(사장님 2026-12-01 "1분봉 한 종류만").
 * 1분봉이 모자라면(활성 분 10개 미만) 직전 계산값(prev)을 그대로 쓰고 why 에 '이전 값'을 남긴다.
 * 0 이나 1,000 같은 임의값은 절대 만들지 않는다.
 *
 * self-calibration(자리만): calib() 는 지금 항상 1.0. 겹침 기록이 쌓였을 때 어떻게
 *   움직일지는 docs/pos-book.md 6절에 적어 두었다. 데이터 없이 학습시키면 그냥 틀린 값이다.
 */
export const AUTO_SHARE = 0.01;     /* 하루 체적의 1% — 위 주석의 근거 */
export const AUTO_HALFLIFE = 5;     /* 지수가중 반감기(봉) */
export const AUTO_WINDOW = 30;      /* rvol 을 낼 최근 분봉 수 */
export const AUTO_MIN_MINUTES = 10; /* 분봉 경로를 쓰려면 활성 분이 최소 이만큼 */

export function autoThreshold(bars) {
  const b = bars || {};
  const winMin = normWin(b.windowMin);
  const m1 = Array.isArray(b.m1) ? b.m1.filter((x) => x && isFinite(Number(x.v)) && Number(x.v) > 0) : [];
  const prev = isFinite(Number(b.prev)) && Number(b.prev) > 0 ? Number(b.prev) : null;
  const k = calib(b.hits);

  if (m1.length >= AUTO_MIN_MINUTES) {
    /* 분봉 배열이 최근 30개만 와도 되도록, 프록시가 준 세션 전체 체적(vd)을 우선 쓴다. */
    const vdIn = Number(b.vd);
    const vd = (isFinite(vdIn) && vdIn > 0) ? vdIn : m1.reduce((s, x) => s + Number(x.v), 0);
    const vols1 = m1.map((x) => Number(x.v));
    const buckets = groupBars(m1, winMin);
    const volsW = buckets.map((x) => Number(x.v));
    const med1 = median(vols1), medW = median(volsW);
    /* 창이 길어지면 봉 하나의 체적이 그만큼 커진다 → 임계값도 같은 배수(kw)로 키운다.
       창이 1이면 kw = 1 이므로 기존 값과 완전히 같다. */
    const kw = (winMin > 1 && med1 > 0 && medW > 0) ? medW / med1 : 1;
    const lastN = vols1.slice(-AUTO_WINDOW * winMin);
    const vmed = median(lastN);
    const rvol = vmed > 0 ? ewma(lastN, AUTO_HALFLIFE) / vmed : null;
    const v = Math.max(1, Math.round(AUTO_SHARE * vd * kw * k));
    return {
      v, k, kw, win: winMin, src: 'minute', rvol, vd, m: buckets.length, barsN: m1.length,
      v1m: Math.round(ewma(volsW.slice(-AUTO_WINDOW), AUTO_HALFLIFE)),
      why: `오늘 체적 ${fmt(vd)}주 × ${pct(AUTO_SHARE)}` +
        (winMin > 1 ? ` × ${winMin}분 봉배수 ${kw.toFixed(2)}` : '') +
        (k !== 1 ? ` × 보정 ${k}` : '') + (rvol ? ` · 지금 흐름 ${rvol.toFixed(2)}배` : ''),
    };
  }

  if (prev) return { v: prev, k, kw: 1, win: winMin, src: 'prev', rvol: null, vd: null, m: 0, barsN: m1.length,
    why: `${fmt(prev)}주 · 이전 값(1분봉이 모자람)` };
  return { v: null, k, kw: 1, win: winMin, src: 'none', rvol: null, vd: null, m: 0, barsN: m1.length, why: '1분봉 없음' };
}

/**
 * groupBars(bars, windowMin) → [{ t, v, c, n }]
 *   1분봉을 windowMin 분 봉으로 합산한다(네트워크 없음, 순수 계산).
 *   창이 1이면 그대로 돌려준다. 2·3·5분은 1분봉을 더해서 만들 뿐 따로 받지 않는다.
 */
export function groupBars(bars, windowMin) {
  const w = normWin(windowMin);
  const list = Array.isArray(bars) ? bars : [];
  if (w === 1) return list.map((b) => ({ t: b.t, v: Number(b.v), c: b.c, n: 1 }));
  const span = w * 60;
  const out = [];
  let cur = null;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const key = Math.floor(Number(b.t) / span);
    if (!cur || cur.key !== key) { cur = { key, t: b.t, v: 0, c: b.c, n: 0 }; out.push(cur); }
    cur.v += Number(b.v); cur.c = b.c; cur.n += 1;
  }
  return out.map((x) => ({ t: x.t, v: x.v, c: x.c, n: x.n }));
}

/**
 * calib(hits) — 겹침 기록으로 임계값을 보정하는 계수.
 * 지금은 기록이 없으므로 항상 1.0(중립). 움직이는 조건은 docs/pos-book.md 6절.
 */
export function calib(hits) {
  const n = Array.isArray(hits) ? hits.length : 0;
  if (n < 200) return 1.0;      /* 표본 200건 미만에서는 손대지 않는다 */
  return 1.0;                    /* 지금은 중립 고정 — 학습은 화면 담당이 기록을 쌓은 뒤 */
}

/* ── 4. 칸 채우기 (3칸 고정) ─────────────────────────────────
 *
 * pickRows(levels, threshold, mode, levelList) → 항상 길이 3 배열, 못 채운 칸은 null.
 *   levels    : bucketTrades().levels 또는 프록시가 준 [{p,sz,share}]
 *   threshold : autoThreshold().v  (또는 사장님이 고른 1,000/500/200/100)
 *   mode      : 'auto' | 'fixed'
 *   levelList : nearLevel 판정에 쓸 { up:[...], dns:[...] } (없으면 m=null)
 *
 * auto  : 임계값 **이상**인 것만, 물량 큰 순 3칸. 모자라면 그대로 빈 칸.
 *         (3칸을 억지로 채우려고 임계값을 낮추지 않는다 — 사장님 2026-12-01.)
 * fixed : 같은 규칙(그 값 이상 전부)이지만 칸은 여전히 3개.
 */
export function pickRows(levels, threshold, mode, levelList) {
  const out = [null, null, null];
  const th = Number(threshold);
  const list = Array.isArray(levels) ? levels : [];
  if (!isFinite(th) || th <= 0 || !list.length) return out;
  const hit = list
    .filter((l) => l && isFinite(Number(l.sz)) && Number(l.sz) >= th)
    .sort((a, b) => Number(b.sz) - Number(a.sz));
  for (let i = 0; i < 3 && i < hit.length; i++) {
    const l = hit[i];
    const nv = levelList ? nearLevel(l.p, levelList) : { hit: null, distPct: null, levelPrice: null };
    out[i] = {
      p: Number(l.p), sz: Number(l.sz),
      share: (l.share != null && isFinite(Number(l.share))) ? Number(l.share) : null,
      m: nv.hit,                 /* 'up' | 'dns' | null — 뚫을자리/지킬자리 겹침 */
      d: nv.distPct,             /* 그 자리까지 거리(%) */
      mode: mode === 'fixed' ? 'fixed' : 'auto',
    };
  }
  return out;
}

/** 한 종목의 위(매도)·아래(매수) 두 쪽을 한 번에 → { sell:[3], buy:[3], filled } */
export function rows(book, threshold, mode, levelList) {
  const bk = book || {};
  const price = Number(bk.price);
  const all = Array.isArray(bk.levels) ? bk.levels : [];
  const up = all.filter((l) => Number(l.p) > price);
  const dns = all.filter((l) => Number(l.p) < price);
  const sell = pickRows(up, threshold, mode, levelList);
  const buy = pickRows(dns, threshold, mode, levelList);
  return { sell, buy, filled: sell.filter(Boolean).length + buy.filter(Boolean).length };
}

/* ── 5. 뚫을자리·지킬자리 겹침 ─────────────────────────────── */
/**
 * nearLevel(price, levels, tolPct=0.5) → { hit:'up'|'dns'|null, distPct, levelPrice }
 *   levels = { up:[{p}|number], dns:[{p}|number] }   (levels.js 의 뚫을자리·지킬자리)
 *   price  = 그 체결 가격대
 * tolPct 안에 들어오는 가장 가까운 자리를 고른다. up 이 dns 보다 가까우면 up.
 */
export function nearLevel(price, levels, tolPct) {
  const p = Number(price);
  const tol = (tolPct == null ? 0.5 : Number(tolPct));
  const out = { hit: null, distPct: null, levelPrice: null };
  if (!isFinite(p) || p <= 0 || !levels || !(tol > 0)) return out;
  let best = null;
  const scan = (arr, tag) => {
    /* levels.js 는 up 을 객체 하나로, dns 를 배열로 준다 — 둘 다 받는다. */
    const list = Array.isArray(arr) ? arr : (arr && typeof arr === 'object' ? [arr] : []);
    list.forEach((x) => {
      const lv = Number(x && typeof x === 'object' ? x.p : x);
      if (!isFinite(lv) || lv <= 0) return;
      const d = Math.abs(lv - p) / p * 100;
      if (d > tol) return;
      if (!best || d < best.distPct) best = { hit: tag, distPct: Number(d.toFixed(3)), levelPrice: lv };
    });
  };
  scan(levels.up, 'up');
  scan(levels.dns, 'dns');
  return best || out;
}

/* ── 6. 매수 우위·매도 우위 입력값 (벡터) ────────────────────
 *
 * features(book) → 화면의 '매수 우위 · 매도 우위 %'를 계산할 때 쓰는 입력.
 *   up = 기준선 위(매도 쪽) 체결 물량 합, down = 아래(매수 쪽) 합.
 *   buyRatio = down / (up + down)   ← 매수 쪽 물량이 많으면 1에 가까워진다(매수 우위).
 *   값이 없는 항목은 0이 아니라 null 로 둔다. 0은 '중립'이 아니라 '없음'이고,
 *   0으로 채우면 나중에 비율을 낼 때 거짓 정보가 된다.
 *
 * 정규화(0~1)는 아래 주석의 식 그대로. 화면은 이 값을 그대로 보여 주거나,
 * 나중에 비율 계산에 넣는다. 점수·등급·추천은 만들지 않는다.
 */
export function features(book) {
  const bk = book || {};
  const above = Array.isArray(bk.above) ? bk.above : (Array.isArray(bk.levels) ? bk.levels.filter((l) => Number(l.p) > Number(bk.price)) : []);
  const below = Array.isArray(bk.below) ? bk.below : (Array.isArray(bk.levels) ? bk.levels.filter((l) => Number(l.p) < Number(bk.price)) : []);
  const price = Number(bk.price);
  const sum = (a) => a.reduce((s, l) => s + (Number(l && l.sz) || 0), 0);
  const upSz = above.length ? sum(above) : null;
  const downSz = below.length ? sum(below) : null;
  const tot = (upSz != null && downSz != null) ? upSz + downSz : null;
  const all = [...above, ...below].filter((l) => isFinite(Number(l && l.sz)));
  const top = all.slice().sort((a, b) => Number(b.sz) - Number(a.sz))[0] || null;
  const auto = Number(bk.auto && bk.auto.v != null ? bk.auto.v : bk.auto);
  const rowsSell = Array.isArray(bk.rows && bk.rows.sell) ? bk.rows.sell : null;
  const rowsBuy = Array.isArray(bk.rows && bk.rows.buy) ? bk.rows.buy : null;
  const filled = (rowsSell && rowsBuy)
    ? rowsSell.filter(Boolean).length + rowsBuy.filter(Boolean).length
    : (isFinite(Number(bk.rowsFilled)) ? Number(bk.rowsFilled) : null);
  const hitRows = [...(rowsSell || []), ...(rowsBuy || [])].filter((r) => r && r.m);
  const hitSz = hitRows.reduce((s, r) => s + (Number(r.sz) || 0), 0);

  return {
    segUpSz: upSz,
    segDownSz: downSz,
    /* (up-down)/(up+down) — -1(전부 매수)~+1(전부 매도). 화면 표시용 */
    segImbalance: (tot && tot > 0) ? (upSz - downSz) / tot : null,
    /* buyRatio = down/(up+down) — 1에 가까울수록 매수 우위 */
    segBuyRatio: (tot && tot > 0) ? downSz / tot : null,
    /* 1위 가격대 비중과 현재가에서 떨어진 정도 */
    segTopShare: top ? (Number(top.share) || null) : null,
    segTopDistPct: (top && isFinite(price) && price > 0) ? Number((Math.abs(Number(top.p) - price) / price * 100).toFixed(3)) : null,
    segHitUp: hitRows.some((r) => r.m === 'up') ? 1 : (rowsSell || rowsBuy ? 0 : null),
    segHitDns: hitRows.some((r) => r.m === 'dns') ? 1 : (rowsSell || rowsBuy ? 0 : null),
    segHitSzRatio: (tot && tot > 0 && hitSz > 0) ? hitSz / tot : null,
    segRvol: isFinite(Number(bk.rvol)) && bk.rvol > 0 ? Number(bk.rvol) : null,
    segAuto: (isFinite(auto) && auto > 0) ? auto : null,
    segRowsFilled: filled,
    /* 정규화(0~1) — 위 값을 비율 계산에 바로 넣을 수 있게 */
    n: {
      up: normLog(upSz, 1e4, 1e8),
      down: normLog(downSz, 1e4, 1e8),
      imbalance: (tot && tot > 0) ? (upSz - downSz) / tot : null,      /* -1~1 그대로 */
      topShare: pct01(Number(top && top.share)),                        /* 비중은 이미 0~1 */
      topDist: clamp01((isFinite(price) && price > 0 && top) ? (Math.abs(Number(top.p) - price) / price * 100) / 5 : null),
      rvol: clamp01(isFinite(Number(bk.rvol)) ? Math.log2(Number(bk.rvol)) / 3 : null), /* 0.125배=0, 8배=1 */
      auto: normLog(auto, 100, 1e7),
      rowsFilled: isFinite(filled) ? Math.min(1, filled / 6) : null,
    },
  };
}

/* ── 7. 겹침 기록 ────────────────────────────────────────────
 * hitRecord(sym, row, price, levelList, at) → 저장용 레코드 한 건(화면 담당이 localStorage 에 쌓는다).
 * priceAfter 는 나중에 채우는 자리 — 겹친 시점 +5·15·30분 뒤 가격을 화면이 뒤에 채워 넣는다.
 */
export function hitRecord(sym, row, price, levelList, at) {
  if (!row || !row.m) return null;
  const p = Number(price);
  const lv = Number(row.p);
  const dist = (isFinite(p) && p > 0 && isFinite(lv)) ? Number((Math.abs(lv - p) / p * 100).toFixed(3)) : null;
  return {
    sym: String(sym || '').toUpperCase(),
    ts: at || new Date().toISOString(),
    price: num(p),
    sz: Number(row.sz) || null,
    share: (row.share != null) ? Number(row.share) : null,
    hit: row.m,                                  /* 'up' | 'dns' */
    levelPrice: lv || null,
    distPct: dist,
    priceAfter: { m5: null, m15: null, m30: null },   /* 나중에 채운다 */
  };
}

/* ── 8. 작은 도구들 ────────────────────────────────────────── */
function num(v) { const n = Number(v); return isFinite(n) ? n : null; }
function fmt(v) { return Math.round(Number(v)).toLocaleString('ko-KR'); }
function pct(r) { return (Number(r) * 100).toFixed(0) + '%'; }
function median(a) {
  const s = a.slice().sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** 지수가중 평균 — 끝(최신)에 가중. half = 반감기(봉). */
function ewma(arr, half) {
  const hl = Math.max(1, Number(half) || 5);
  let wsum = 0, acc = 0;
  for (let i = 0; i < arr.length; i++) {
    const age = arr.length - 1 - i;              /* 최신 = 0 */
    const w = Math.pow(0.5, age / hl);
    acc += Number(arr[i]) * w;
    wsum += w;
  }
  return wsum > 0 ? acc / wsum : 0;
}
function clamp01(v) { return (v == null || !isFinite(v)) ? null : Math.max(0, Math.min(1, v)); }
function pct01(v) { return (v == null || !isFinite(v)) ? null : Math.max(0, Math.min(1, v)); }
/** log 정규화 — lo 이하는 0, hi 이상은 1. 값이 없으면 null. */
function normLog(v, lo, hi) {
  const n = Number(v);
  if (!isFinite(n) || n <= 0) return null;
  const x = (Math.log10(n) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo));
  return clamp01(x);
}
