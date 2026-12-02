/* ============================================================================
   현황판 — 색 상태 분류 (assets/pos/statecolor.js)      2026-12-03
   ----------------------------------------------------------------------------
   무엇: 종목 하나의 '지금 모양'을 1분봉만으로 네 가지 색으로 나눈다.
        상승 우위(초록) · 중립(회색) · 약화(주황) · 하락 우위(빨강).
        매매 권유가 아니라 지금 값이 어디에 있는지 사실만 적는 표시다.
   재료: 시세 프록시(pq=book)가 함께 주는 1분봉 [{t(초), v(거래량), c(종가)}].
        서버·유료 API·학습 모델은 쓰지 않는다 — 계산은 이 파일 한 곳에서만 한다.
   규칙(눈금은 종목마다 그 종목의 움직임 크기로 잡는다):
        thr  = 최근 20봉 1분 변동폭 평균 × 1.5 (최소 0.05%)   ← '움직였다'고 볼 크기(%)
        A    = (가격 − 20이평) / 20이평 × 100 / thr            ← 이평에서 얼마나 떨어졌나
        B    = (20이평 − 5봉 전 20이평) / 5봉 전 × 100 / thr    ← 기울기
        거래량이 1.5배 이상 붙었으면 최근 3봉 방향으로 B 를 ±0.4 민다(거래량 방향 반영).
        · A ≥ 0.5 & B ≥ 0.2   → 상승 우위
        · A ≥ 0.5 & B ≤ −0.2  → 약화   (이평 위인데 기울기가 꺾였다)
        · A ≤ −0.5 & B ≤ −0.2 → 하락 우위
        · A ≤ −0.5 (그 밖)    → 약화   (이평 아래에 머물고 기울기도 힘없다)
        · 가격이 이평 근처: B ≥ 0.5 & A ≥ 0 → 상승 우위, B ≤ −0.5 & A ≤ 0 → 하락 우위, 그 밖 → 중립
        20이평을 내려면 21봉이 필요하다 — 그보다 적으면 판정하지 않고 '자료 적음'.
   경계: 값을 못 받으면 0으로 채우지 않는다. 화면은 직전 값을 '이전 값'으로 두거나 '자료 적음'으로 둔다.
   ========================================================================== */

export const STATE_WORDS = { up: '상승 우위', flat: '중립', weak: '약화', down: '하락 우위', na: '자료 적음' };
export const STATE_ORDER = ['up', 'weak', 'flat', 'down'];   /* 위 → 아래 */

const NEED = 21;        /* 20이평을 내려면 21봉 */
const SLOPE_N = 5;      /* 기울기를 재는 구간(봉) */
const VOL_N = 20;       /* 거래량 평균 구간 */
const VOL_REC = 3;      /* 최근 몇 봉의 거래량을 볼지 */
const VOL_BOOST = 1.5;  /* 이 배수 이상이면 '거래량이 붙었다' */
const VOL_TILT = 0.4;   /* 붙은 방향으로 기울기를 미는 크기 */
const STALE_MS = 10 * 60 * 1000;   /* 마지막 봉이 이보다 오래됐으면 '이전 값' */

function mean(a) {
  if (!a || !a.length) return 0;
  let s = 0, n = 0;
  for (let i = 0; i < a.length; i++) { const v = Number(a[i]); if (isFinite(v)) { s += v; n++; } }
  return n ? s / n : 0;
}
/* 가격 표기 — 1달러 위는 둘째 자리, 그 아래는 넷째 자리까지(값이 작을수록 자리를 늘린다) */
function px(v) {
  const n = Number(v);
  if (!isFinite(n)) return '—';
  return n >= 1 ? n.toFixed(2) : n.toFixed(4);
}
function sgn(v, digits) {
  const n = Number(v);
  if (!isFinite(n)) return '—';
  return (n > 0 ? '+' : '') + n.toFixed(digits == null ? 2 : digits);
}
/* 봉 시각(초 또는 ms) → ms */
function toMs(t) {
  const n = Number(t);
  if (!isFinite(n) || n <= 0) return 0;
  return n > 1e11 ? n : n * 1000;
}
function hhmmKst(ms) {
  if (!ms) return '';
  const d = new Date(ms + 9 * 3600 * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return hh + ':' + mm;
}

/**
 * classify(bars, opts) → 색 상태 하나
 *   bars : [{ t: 초(또는 ms), v: 거래량, c: 종가 }]  ← 프록시 pq=book 의 yahoo.bars
 *   opts.price : 지금 현재가(있으면 마지막 봉 종가 대신 이 값을 '가격'으로 쓴다)
 *   opts.now   : 이 시각(ms) 기준으로 봉이 낡았는지 본다
 * 돌려주는 값: { key, word, why, short, price, ema, diffPct, slopePct, thr, rvol, barsN, barAt, stale }
 */
export function classify(bars, opts) {
  const o = opts || {};
  const now = Number(o.now) > 0 ? Number(o.now) : Date.now();
  const list = (Array.isArray(bars) ? bars : [])
    .map((b) => ({ t: Number(b && b.t) || 0, v: Number(b && b.v), c: Number(b && b.c) }))
    .filter((b) => isFinite(b.c) && b.c > 0);
  const n = list.length;
  const barAt = n ? toMs(list[n - 1].t) : 0;
  const stale = !!barAt && (now - barAt) > STALE_MS;

  if (n < NEED) {
    return {
      key: 'na', word: STATE_WORDS.na, short: '1분봉 ' + n + '개',
      why: '1분봉이 ' + n + '개라 20이평을 못 내요 — ' + NEED + '개부터 판정합니다.',
      barsN: n, barAt: barAt, stale: stale
    };
  }

  const closes = list.map((b) => b.c);
  const vols = list.map((b) => (isFinite(b.v) && b.v > 0 ? b.v : 0));

  /* 20이평 — 첫 20봉은 단순평균으로 두고 그 뒤로 지수평활 */
  const kEma = 2 / (20 + 1);
  const ema = new Array(n);
  ema[19] = mean(closes.slice(0, 20));
  for (let i = 20; i < n; i++) ema[i] = closes[i] * kEma + ema[i - 1] * (1 - kEma);
  const emaLast = ema[n - 1];
  const iPrev = Math.max(19, n - 1 - SLOPE_N);
  const emaPrev = ema[iPrev];

  const price = (Number(o.price) > 0) ? Number(o.price) : closes[n - 1];
  const diffPct = emaLast > 0 ? (price / emaLast - 1) * 100 : 0;
  const slopePct = emaPrev > 0 ? (emaLast / emaPrev - 1) * 100 : 0;

  /* 눈금 — 최근 20봉의 1분 변동폭 평균. 종목마다 움직이는 크기가 달라서 고정 %를 쓰지 않는다. */
  const moves = [];
  for (let i = Math.max(1, n - VOL_N); i < n; i++) {
    const a = closes[i - 1], b = closes[i];
    if (a > 0 && b > 0) moves.push(Math.abs(b / a - 1) * 100);
  }
  const thr = Math.max(0.05, mean(moves) * 1.5);

  /* 거래량 방향 — 최근 3봉 평균이 그 앞 20봉 평균보다 몇 배인지 */
  const vRec = mean(vols.slice(-VOL_REC));
  const vPrev = mean(vols.slice(Math.max(0, n - VOL_REC - VOL_N), n - VOL_REC));
  const rvol = vPrev > 0 ? vRec / vPrev : null;
  const d3 = closes[n - 1] - closes[Math.max(0, n - 1 - VOL_REC)];
  const dir3 = d3 > 0 ? 1 : (d3 < 0 ? -1 : 0);
  const tilt = (rvol != null && rvol >= VOL_BOOST && dir3 !== 0) ? VOL_TILT * dir3 : 0;

  const A = diffPct / thr;
  const B = slopePct / thr + tilt;

  let key;
  if (A >= 0.5) key = (B >= 0.2) ? 'up' : (B <= -0.2 ? 'weak' : 'flat');
  else if (A <= -0.5) key = (B <= -0.2) ? 'down' : 'weak';
  else if (B >= 0.5 && A >= 0) key = 'up';
  else if (B <= -0.5 && A <= 0) key = 'down';
  else key = 'flat';

  /* 화면 한 줄 — 왜 그 색인지 숫자로만 적는다(해석·권유 없음)
     표시 자리와 같은 자리수로 반올림해 '위/아래'를 정한다 — 1.42 위 1.42 처럼 보이지 않게 */
  const side = px(price) === px(emaLast) ? '근처' : (diffPct > 0 ? '위' : '아래');
  const bits = [
    '가격 ' + px(price) + ' · 20이평 ' + px(emaLast) + ' ' + side,
    '기울기 ' + sgn(slopePct) + '% (5봉)',
    '거래량 ' + (rvol == null ? '—' : rvol.toFixed(1) + '배')
  ];
  if (barAt) bits.push('1분봉 ' + hhmmKst(barAt) + '분대');
  const why = (stale ? '이전 값 · ' : '') + bits.join(' · ');

  const short = '20이평 ' + side + ' · 기울기 ' + (Math.abs(slopePct) < 0.005 ? '보합' : (slopePct > 0 ? '↑' : '↓'));

  return {
    key: key, word: STATE_WORDS[key], why: why, short: short,
    price: price, ema: emaLast, diffPct: diffPct, slopePct: slopePct, thr: thr,
    rvol: rvol, A: A, B: B, barsN: n, barAt: barAt, stale: stale
  };
}
