/* 풀셋 수집기 탭 (2026-12-08) — 베이비 적재기가 계산해 둔 요약 한 칸을 10초마다 읽어 그린다.
 *
 *   사장님 지시(2026-12-08 15:45): "그쪽 수집기에서 저장되는 정보는 실시간으로 한눈에 볼 수 있게
 *   현황판에서 보일 수 있도록 … 거래에 도움 되는 정보들로. 숫자를 잘 계산해서."
 *
 *   원칙
 *     · 계산은 서버(베이비)가 한다. 브라우저는 원본 jsonl 을 읽지 않는다 — 요약 문서 한 칸만 읽는다.
 *     · 값이 같으면 화면을 다시 그리지 않는다(10초마다 숫자만 갱신, 깜빡임 없음).
 *     · 추천·매수신호 문구를 만들지 않는다. 숫자와 그 근거(법칙 24의 0.5%·1% 기준선)만 보여 준다.
 *     · 수집이 멈추면 카드 전체를 회색으로 만들어 '지금 값이 아니다'를 바로 알 수 있게 한다.
 */
const DOC = 'https://firestore.googleapis.com/v1/projects/paris-studio-points/databases/(default)/documents/pospool/META';

const isNum = (v) => v !== null && v !== undefined && !isNaN(Number(v));
const fmt = (v, n = 2) => isNum(v) ? Number(v).toFixed(n) : '—';
const pctTxt = (v, n = 2) => isNum(v) ? (Number(v) > 0 ? '+' : '') + Number(v).toFixed(n) + '%' : '—';
const intTxt = (v) => isNum(v) ? Math.round(Number(v)).toLocaleString('en-US') : '—';
/* 거래량은 좁은 칸에 들어가야 해서 k·M 으로 줄인다(1,586,890 → 1.59M). 원래 값은 title 에 둔다. */
const volTxt = (v) => {
  if (!isNum(v)) return '—';
  const n = Number(v);
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(Math.round(n));
};
const secTxt = (s) => {
  if (!isNum(s)) return '—';
  const v = Math.max(0, Math.round(Number(s)));
  if (v < 60) return v + '초 전';
  if (v < 3600) return Math.round(v / 60) + '분 전';
  return Math.round(v / 3600) + '시간 전';
};
/* 스프레드 색 — 법칙 24: 정규장 0.5% 안쪽이면 좋고, 1%를 넘으면 들어가지 않는다. */
function sprClass(p) {
  if (!isNum(p)) return '';
  const v = Number(p);
  if (v <= 0.5) return 'g';
  if (v <= 1.0) return 'y';
  return 'r';
}

export function createPool(o) {
  o = o || {};
  const box = document.getElementById(o.body || 'poolbody');
  const meta = document.getElementById(o.meta || 'poolmeta');
  const head = document.getElementById(o.head || 'poolhead');
  if (!box) return null;
  const POLL = o.poll || 10000;
  let timer = null, last = '', cards = {}, snap = null, busy = false;

  function ensure(r) {
    let el = cards[r.sym];
    if (el) return el;
    const d = document.createElement('div');
    d.className = 'pl-card';
    d.innerHTML =
      '<div class="pl-ch"><b data-k="sym" class="pl-sym"></b><i data-k="grp" class="pl-grp"></i><span data-k="badge" class="pl-badge"></span></div>' +
      '<div class="pl-g">' +
      '<div class="pl-c"><label>스프레드</label><b data-k="spr"></b></div>' +
      '<div class="pl-c"><label>5단 잔량</label><b data-k="bid"></b><span data-k="ask"></span></div>' +
      '<div class="pl-c"><label>체결 강도</label><b data-k="str"></b><span data-k="strx"></span></div>' +
      '<div class="pl-c"><label>거래량 1·5·15분</label><b data-k="vol"></b><span data-k="mult"></span></div>' +
      '<div class="pl-c"><label>당일 고점 대비</label><b data-k="hi"></b></div>' +
      '<div class="pl-c"><label>이평 5 / 20</label><b data-k="ma"></b><span data-k="slope"></span></div>' +
      '</div>' +
      '<p class="pl-x" data-k="txt"></p>' +
      '<p class="pl-st"><span data-k="at"></span> · <span data-k="lag"></span> · <span data-k="today"></span>' +
      ' <i class="pl-cov" data-k="cov"></i><i class="pl-low hide" data-k="low">정확도 낮음</i></p>';
    box.appendChild(d);
    const q = (k) => d.querySelector('[data-k="' + k + '"]');
    el = { el: d, q: q };
    cards[r.sym] = el;
    return el;
  }

  function paint(d) {
    snap = d;
    const list = (d.rows || []).slice().sort((a, b) => (a.grp || 9) - (b.grp || 9) || String(a.sym).localeCompare(String(b.sym)));
    const stale = Number(d.stale_sec || 90);
    let live = 0;
    list.forEach((r) => {
      const e = ensure(r), q = e.q;
      const bad = !r.ok || (isNum(r.lag) && Number(r.lag) > stale);
      if (!bad) live++;
      e.el.classList.toggle('off', bad);
      q('sym').textContent = r.sym || '—';
      q('grp').textContent = r.grp ? r.grp + '번 풀셋' : '';
      q('grp').classList.toggle('five', r.grp === 5);
      q('badge').textContent = bad ? '중단' : '수집 중';
      q('spr').textContent = isNum(r.spr) ? fmt(r.spr) + '%' : '—';
      q('spr').className = sprClass(r.spr);
      q('bid').textContent = '매수 ' + intTxt(r.bsz);
      q('ask').textContent = '매도 ' + intTxt(r.asz);
      const st = isNum(r.str) ? Number(r.str) : null;
      q('str').textContent = st === null ? '—' : Math.round(st) + '%';
      q('str').className = st === null ? '' : (st >= 60 ? 'g' : st <= 40 ? 'r' : 'y');
      q('strx').textContent = st === null ? '체결 없음' : (st >= 60 ? '매수 우위' : st <= 40 ? '매도 우위' : '비슷');
      q('vol').textContent = volTxt(r.b1v) + ' · ' + volTxt(r.v5) + ' · ' + volTxt(r.v15);
      q('vol').title = intTxt(r.b1v) + ' / ' + intTxt(r.v5) + ' / ' + intTxt(r.v15) + '주 (1·5·15분)';
      const m = isNum(r.mult) ? Number(r.mult) : null;
      q('mult').textContent = m === null ? '평균 대비 —' : '평균 대비 ×' + m.toFixed(2);
      q('mult').className = m === null ? '' : (m >= 2 ? 'g' : m < 0.5 ? 'y' : '');
      q('hi').textContent = pctTxt(r.fhi);
      q('hi').className = !isNum(r.fhi) ? '' : (Number(r.fhi) > -1 ? 'r' : Number(r.fhi) > -3 ? 'y' : '');
      q('ma').textContent = pctTxt(r.d5) + ' / ' + pctTxt(r.d20);
      const s5 = isNum(r.s5) ? Number(r.s5) : null, s20 = isNum(r.s20) ? Number(r.s20) : null;
      const arrow = (v) => v === null ? '—' : v > 0 ? '↑' : v < 0 ? '↓' : '·';
      q('slope').textContent = (s5 === null && s20 === null) ? '' : '기울기 ' + arrow(s5) + '/' + arrow(s20);
      q('txt').textContent = r.txt || (bad ? '값이 오래됐습니다 — 수집기가 멈춘 상태입니다.' : '');
      q('at').textContent = r.at ? '저장 ' + String(r.at).slice(11) : '저장 —';
      q('lag').textContent = bad ? '지연 ' + secTxt(r.lag) : (isNum(r.lag) ? '지연 ' + secTxt(r.lag) : '지연 —');
      q('today').textContent = isNum(r.today) ? '오늘 ' + intTxt(r.today) + '건' : '';
      /* 수집률 — 뺄 구간은 이미 계산에서 빠졌고, 이 수치를 믿을 수 있는지는 이 비율로 판단한다(2026-12-08) */
      const cv = isNum(r.cov) ? Math.round(Number(r.cov) * 100) : null;
      q('cov').textContent = cv === null ? '' : '· 수집 ' + cv + '%' + (isNum(r.ms) && r.ms > 0 ? ' (못 읽음 ' + r.ms + '분)' : '');
      q('low').classList.toggle('hide', !(cv !== null && cv < 70));
      e.el.style.display = '';
    });
    Object.keys(cards).forEach((k) => {
      if (!list.some((r) => r.sym === k)) cards[k].el.style.display = 'none';
    });
    if (head) {
      head.textContent = list.length ? live + '/' + list.length + ' 수집 중' : '값 없음';
      head.className = 'pl-h ' + (live === list.length && list.length ? 'g' : live ? 'y' : 'r');
    }
    if (meta) {
      meta.textContent = '마지막 저장 ' + (d.at || '—') + ' · 서버 시각 ' + (d.srv ? String(d.srv).slice(11, 19) : '—') +
        ' · 30초 주기 · 회색은 지금 값이 아님';
    }
  }

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const r = await fetch(DOC + '?_=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('read ' + r.status);
      const f = (await r.json()).fields || {};
      const js = (f.json && f.json.stringValue) || '';
      if (!js) { if (meta) meta.textContent = '아직 쌓인 값이 없습니다 — 적재기의 첫 저장을 기다립니다.'; return; }
      if (js === last) return;      /* 값이 같으면 손대지 않는다 — 깜빡임 없음 */
      last = js;
      paint(JSON.parse(js));
    } catch (e) {
      if (meta) meta.textContent = '요약을 못 읽었습니다 — 잠시 뒤 다시 시도합니다 (' + (e && e.message ? e.message : e) + ')';
    } finally {
      busy = false;
    }
  }

  return {
    show() { if (timer) return; tick(); timer = setInterval(tick, POLL); },
    hide() { if (timer) { clearInterval(timer); timer = null; } },
    data() { return snap; },
  };
}
