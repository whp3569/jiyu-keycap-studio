/* ============================================================================
   현황판 — 점수의 '왜' (assets/pos/score.js)                    2026-12-03
   ----------------------------------------------------------------------------
   무엇: 순위 점수(0~100)를 그대로 두고, 1분봉으로 본 '지금 모양'을 같은 규칙으로
        더하고 빼서 화면에 한 줄로 설명한다. 계산은 순위 서버(RankScore.gs)가 하고,
        이 파일은 ① 서버가 보낸 가감(base·adj·adjw)을 그대로 읽는 일,
        ② 서버 값이 없을 때(순위에 없는 종목) 같은 식으로 화면에서 재는 일을 맡는다.
   왜: 가격이 계속 빠지는 종목이 '자리만 가깝다'는 이유로 높은 점수로 남던 문제
        (2026-12-03 00:5x 사장님: "SNAP가 아직도 74점이야. 이럴 수가 있나?").
   가감 다섯 가지(사장님이 오늘 장에서 직접 말한 기준):
        ① 20이평 위/아래와 거리   ② 20이평 기울기(5봉)
        ③ 거래량 배수(1.5배 이상이면 방향에 힘 · 0.7배 미만의 위쪽 돌파는 '얇은 돌파' 감점)
        ④ 고점은 내려오고 저점은 올라오는 수렴 → 방향 미정 → 50 쪽으로 당김
        ⑤ 상장 초기·일봉 부족 → '자료 적음' 감점
   경계: 눈금(thr)·20이평은 assets/pos/statecolor.js 의 계산을 그대로 쓴다(중복 계산 없음).
        값이 없으면 0으로 채우지 않고 '자료 적음'으로 둔다. 매매 권유가 아니라 사실 서술.
   숫자는 순위 서버 RankConfig.gs 의 RKG.SHAPE 와 같게 유지한다 — 한쪽을 고치면 다른 쪽도 고친다.
   ========================================================================== */

import { classify } from './statecolor.js';

/* 서버 RKG.SHAPE.W · RKG.SHAPE 와 같은 값(2026-12-03) */
export const SHAPE_W = { trend: 12, vol: 4, convFrac: 0.4, convMax: 6, few: 8 };
export const SHAPE_C = {
  A_FULL: 1.2, B_FULL: 0.7,
  VOL_BOOST: 1.5, VOL_THIN: 0.7, THIN_MOVE: 1.0,
  CONV_N: 10, CONV_SHRINK: 0.8,
  NEW_D: 60, FEW_D: 20
};

const clamp = (x, a, b) => Math.max(a === undefined ? -1 : a, Math.min(b === undefined ? 1 : b, x));
const sgn = (v) => { const n = Math.round(v * 10) / 10; return (n > 0 ? '+' : '') + (Number.isInteger(n) ? String(n) : n.toFixed(1)); };

/* 봉 목록 정리 — t(초·ms) · c(종가) · h · l · v */
function clean(bars) {
  return (Array.isArray(bars) ? bars : [])
    .map((b) => ({ c: Number(b && b.c), h: Number((b && b.h) || (b && b.c)), l: Number((b && b.l) || (b && b.c)), v: Number(b && b.v) }))
    .filter((b) => isFinite(b.c) && b.c > 0);
}

/**
 * shapeOf(bars, opts) → 모양 다섯 가지
 *   opts.price : 지금 현재가(없으면 마지막 봉 종가)
 *   opts.firstDate : 일봉 첫 날짜('YYYY-MM-DD') — 상장 초기 판정(없으면 넘긴다)
 *   opts.nD : 일봉 개수
 * 돌려주는 값: { na, n, A, B, rvol, dir3, move3, conv, early, days }
 */
export function shapeOf(bars, opts) {
  const o = opts || {};
  let r = null;
  try { r = classify(bars, { price: o.price, now: o.now }); } catch (e) { r = null; }
  const list = clean(bars);
  const n = list.length;
  let days = 0;
  if (o.firstDate) {
    const t = Date.parse(String(o.firstDate).slice(0, 10) + 'T00:00:00Z');
    if (isFinite(t) && t > 0) days = Math.round((Date.now() - t) / 86400000);
  }
  const early = (days > 0 && days < SHAPE_C.NEW_D) || (o.nD > 0 && o.nD < SHAPE_C.FEW_D);
  if (!r || r.key === 'na' || n < 21) {
    return { na: true, n: n, rvol: null, conv: false, dir3: 0, move3: 0, early: early, days: days };
  }
  const thr = r.thr > 0 ? r.thr : 0.05;
  const A = r.diffPct / thr;
  const B = r.slopePct / thr;

  /* 최근 3봉 방향·크기(눈금 단위) */
  const i3 = Math.max(0, n - 1 - 3);
  const ch3 = list[i3].c > 0 ? (list[n - 1].c / list[i3].c - 1) : 0;
  const dir3 = ch3 > 0 ? 1 : (ch3 < 0 ? -1 : 0);
  const move3 = Math.abs(ch3) * 100 / thr;

  /* 고점·저점 수렴 — 최근 10봉을 앞 5·뒤 5로 나눠 비교 */
  const N = Math.min(SHAPE_C.CONV_N, n);
  const half = Math.floor(N / 2);
  const a1 = list.slice(n - N, n - half), a2 = list.slice(n - half, n);
  const hi = (a) => a.reduce((m, x) => Math.max(m, x.h), -Infinity);
  const lo = (a) => a.reduce((m, x) => Math.min(m, x.l), Infinity);
  const [hi1, lo1, hi2, lo2] = [hi(a1), lo(a1), hi(a2), lo(a2)];
  const span1 = hi1 - lo1;
  const shrink = span1 > 0 ? (hi2 - lo2) / span1 : 1;
  const conv = hi2 < hi1 && lo2 > lo1 && span1 > 0 && shrink <= SHAPE_C.CONV_SHRINK;

  return { na: false, n: n, A: A, B: B, rvol: r.rvol, dir3: dir3, move3: move3,
    conv: conv, shrink: shrink, early: early, days: days, ema: r.ema, price: r.price };
}

/**
 * adjustOf(base, sh) → { adj, why, words }
 *   base : 서버(또는 순위 줄) 기본 점수 0~100
 *   sh   : shapeOf 결과
 * 서버 RankScore.gs rksAdjust_ 와 같은 순서·같은 말.
 */
export function adjustOf(base, sh) {
  const words = [];
  let add = 0;
  if (!sh || sh.na) {
    words.push('자료 적음(1분봉 ' + ((sh && sh.n) || 0) + '개)');
    add -= SHAPE_W.few;
    if (sh && sh.early) { add -= Math.round(SHAPE_W.few / 2); words.push('자료 적음(상장 ' + sh.days + '일)'); }
    return { adj: add, why: words.join(' · ') + ' → ' + sgn(add), words: words };
  }
  if (sh.early) { add -= SHAPE_W.few; words.push('자료 적음(상장 ' + sh.days + '일)'); }
  const a = clamp(sh.A / SHAPE_C.A_FULL), b = clamp(sh.B / SHAPE_C.B_FULL);
  add += Math.round(SHAPE_W.trend * clamp(0.55 * a + 0.45 * b));
  words.push(sh.A >= 0.5 ? '20이평 위' : (sh.A <= -0.5 ? '20이평 아래' : '이평 근처'));
  words.push('기울기 ' + (sh.B >= 0.2 ? '↑' : (sh.B <= -0.2 ? '↓' : '보합')));
  if (sh.rvol != null && isFinite(sh.rvol)) {
    if (sh.rvol >= SHAPE_C.VOL_BOOST && sh.dir3 !== 0) add += SHAPE_W.vol * sh.dir3;
    else if (sh.rvol < SHAPE_C.VOL_THIN && sh.dir3 > 0 && sh.move3 >= SHAPE_C.THIN_MOVE) add -= Math.round(SHAPE_W.vol * 0.75);
    words.push('거래량 ' + sh.rvol.toFixed(1) + '배');
  }
  if (sh.conv) {
    const p = Math.round(clamp((50 - (base + add)) * SHAPE_W.convFrac, -SHAPE_W.convMax, SHAPE_W.convMax));
    add += p;
    words.push('고점↓·저점↑ 수렴');
  }
  return { adj: add, why: words.join(' · ') + ' → ' + sgn(add), words: words };
}

/* 순위 줄(서버)에 실려 온 가감 — 그대로 읽는다. 없으면 null */
export function fromRow(row) {
  if (!row) return null;
  const score = Number(row.score);
  if (!isFinite(score)) return null;
  const base = Number(row.base);
  const adj = Number(row.adj);
  return {
    base: isFinite(base) ? base : score,
    adj: isFinite(adj) ? adj : 0,
    score: score,
    why: String(row.adjw || '')
  };
}

/* 화면 한 줄 — '기본 74 · 20이평 아래 · 기울기↓ → 62점' */
export function lineText(base, adj, why, score) {
  const b = Math.round(base), s = Math.round(score);
  const tail = why ? why.replace(/\s*→\s*[+-]?\d+(\.\d+)?\s*$/, '') : '';
  return '기본 ' + b + (tail ? ' · ' + tail : '') + ' → ' + s + '점'
    + (adj && Math.abs(adj) >= 0.5 ? ' (' + sgn(adj) + ')' : '');
}
