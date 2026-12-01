/* ============================================================================
   현황판 — 매수·매도 우위 점수 (assets/pos/signal.js)
   ----------------------------------------------------------------------------
   책임: 호가·기준가를 받아 0~100 점수 하나를 만든다. 화면·저장소·네트워크를 모른다.
   경계: 임계값·상한은 페이지 설정(data/pos.config.json)에서 받는다 — 여기 값은 기본값뿐.
        값을 새로 넣고 빼는 일(호가 수집·세션 판정)은 이 모듈의 일이 아니다.

   계산(2026-11-30 research/threshold-2026-11-30.md · signal-accuracy-2026-11-30.md):
     d  = (중간가/기준가 − 1)×100
     f  = min(1, |d| / T0)                  ← T0 = 종목 기본 임계값(%) — 스프레드로 키우지 않는다
     감점 = min(0.5, 스프레드% / T0)
     g  = E × f × (1 − 감점)                 ← E = 상한(기본 4점)
     점수 = 50 + sign(d) × g                 ← 50=중립, 50보다 크면 매도 우위
     호가가 10분 넘게 낡았으면 g 를 절반으로.
   ========================================================================== */

export function createSignal(ctx) {
  const C = ctx || {};
  const threshold = C.threshold || (() => ({}));      /* () => ({ brai: 2.0, ... }) */
  const edge = C.edge || (() => ({ sell: 4, buy: 4 }));
  const defaultT = Number(C.defaultT) > 0 ? Number(C.defaultT) : 2.0;
  const staleMin = Number(C.staleMin) > 0 ? Number(C.staleMin) : 10;
  const now = C.now || (() => Date.now());
  const isoMs = C.isoMs || ((iso) => {
    if (!iso) return 0;
    const t = new Date(String(iso).replace(/(\.\d{3})\d+/, '$1')).getTime();
    return isNaN(t) ? 0 : t;
  });

  /* 점수 하나. 호가가 없어 계산할 수 없으면 null (0이나 50을 지어내지 않는다) */
  function score(k, q, ref) {
    if (!q || !ref || !q.price) return null;
    /* 매도호가 기록이 없으면 마지막 체결가로 계산한다(스프레드 0) — 신규 종목이 숫자를 못 내던 문제(2026-12-01) */
    const bid = Number(q.price);
    const ask = Number(q.ask) > 0 ? Number(q.ask) : Number(q.price);
    const mid = (bid + ask) / 2;
    if (!mid) return null;
    const T0 = Number((threshold() || {})[k]) || defaultT;
    const spread = (ask - bid) / mid * 100;
    const T = Math.max(T0, 1.5 * spread);
    const d = (mid / ref - 1) * 100;
    const f = Math.min(1, Math.abs(d) / T0);
    const e = edge() || {};
    const E = d >= 0 ? Number(e.sell) : Number(e.buy);
    const costFrac = Math.min(0.5, spread / T0);
    let g = (isFinite(E) ? E : 4) * f * (1 - costFrac);
    const qt = q.q ? isoMs(q.q) : 0;
    const ageMin = qt ? (now() - qt) / 60000 : 0;
    const stale = !!qt && ageMin > staleMin;
    if (stale) g = g / 2;
    const raw = 50 + Math.sign(d) * g;                   /* 중립으로 뭉개기 전 원값 — 탭 순서는 이걸 쓴다 */
    const dev = Math.round(raw * 100) / 100;
    return {
      bid, ask, mid, bs: q.bs || 0, as: q.as || 0, T, T0, d, spread, f, E,
      costFrac, g, dev, raw, stale, ageMin,
      side: dev > 50 ? 'sell' : dev < 50 ? 'buy' : 'flat'
    };
  }

  return { score };
}
