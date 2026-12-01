import * as BK from '/workspace/work/ps-pos/assets/pos/book.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const sym = process.argv[2] || 'BRAI';

const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1m&range=1d&includePrePost=true`, { headers: { 'User-Agent': UA } });
const j = await r.json();
const res = j.chart.result[0];
const ts = res.timestamp || [];
const q = res.indicators.quote[0];
const bars = [];
let vd = 0;
for (let i = 0; i < ts.length; i++) {
  const c = q.close[i]; if (c == null) continue;
  const v = Number(q.volume[i] || 0); vd += v;
  if (v > 0) bars.push({ t: ts[i], v, c, src: 'yahoo' });
}
const out = { sym, barsN: bars.length, vd };
for (const w of [1, 2, 3, 5]) {
  const a = BK.autoThreshold({ m1: bars, vd, windowMin: w });
  const g = BK.groupBars(bars, w);
  out['w' + w] = { v: a.v, src: a.src, kw: +Number(a.kw).toFixed(3), m: a.m, rvol: a.rvol && +a.rvol.toFixed(2), why: a.why, groupedBars: g.length, firstBucketVol: g[0] && g[0].v };
}

// 체결 창 테스트 — 같은 목록, 창만 다르게
const trades = [];
const base = 14 * 3600000;
for (let i = 0; i < 60; i++) {
  const ms = base + i * 60000;
  trades.push({ p: 1.30 + (i % 5) * 0.01, sz: 100 * (i + 1), tms: ms, t: '14:' + String(i % 60).padStart(2, '0') });
}
for (const w of [1, 2, 3, 5]) {
  const b = BK.bucketTrades(trades, 1.32, { windowMin: w });
  out['trades_w' + w] = { total: b.total, n: b.win.n, levels: b.levels.length, top: b.levels[0] && { p: b.levels[0].p, sz: b.levels[0].sz } };
}
const noWin = BK.bucketTrades(trades, 1.32);
out.trades_default = { total: noWin.total, min: noWin.win.min };
console.log(JSON.stringify(out, null, 1));
