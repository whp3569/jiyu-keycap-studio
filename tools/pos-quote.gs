/**
 * pospub 자동 시세 + 서버 기록 — Alpaca 오버나이트(Blue Ocean ATS) 호가를 Firestore pospub/{ticker} 에 쓴다.
 *   2026-12-01 판올림: RETO 추가 · .log 기록 · credit/est(실행 수) 를 이 트리거 안에서 한 번에 쓴다.
 *
 * 쓰는 곳 (한 문서에 한 번의 PATCH 로):
 *   pospub/{ticker}.auto  {bid, ask, bs, as, last, lastat, at(KST 'HH:mm'), iso(쓴 시각), q(호가 시각 ISO), feed}
 *   pospub/{ticker}.log   [{t, ss, p, pct, up, d1, d2, near, rej, br}]  ← 화면 기록 표의 '서버 기록'
 *   credit/est            {count, runs, ok, fails, run_ms, last_ok_at, updated_at, ...}  ← 실행 수 게이지
 *   man(직접 입력)·ref(기준가)·levels(자리)·history 는 건드리지 않는다.
 *
 * 인증: 스크립트 소유자(whp3569@gmail.com) 토큰 — Firestore 규칙 isOperator() 와 같은 계정.
 * 키: 스크립트 속성(ALPACA_KEY_ID/ALPACA_SECRET_KEY) 또는 poscfg/alpaca(운영자만 읽는 칸).
 * 실행: posQuoteTick() — 1분 트리거(posQuoteInstallTrigger) 또는 웹앱 ?pq=tick
 */

var PQ = {
  PROJ: 'paris-studio-points',
  DOCS: 'https://firestore.googleapis.com/v1/projects/paris-studio-points/databases/(default)/documents/',
  SNAP: 'https://data.alpaca.markets/v2/stocks/snapshots',
  FEED: 'overnight',
  SYMS: [['brai', 'BRAI'], ['reto', 'RETO'], ['sls', 'SLS'], ['aixi', 'AIXI'], ['crmn', 'CRMN']],
  LOG_MAX: 240,          /* 기록 표에 남기는 줄 수 — 화면과 같은 상한 */
  LOG_GAP_MIN: 5,        /* 값이 그대로여도 이만큼 지나면 한 줄 남긴다(표가 비어 보이지 않게) */
  LIMIT_MIN: 90,         /* 하루 트리거 실행 한도(분) — 소비자 계정 */
  PROP: 'PQ_STATE'
};

function pqSp_() { return PropertiesService.getScriptProperties(); }

function pqDocUrl_(path) { return PQ.DOCS + path; }

function pqKst_(d, fmt) { return Utilities.formatDate(d, 'Asia/Seoul', fmt); }

function pqIso_(d) { return pqKst_(d, "yyyy-MM-dd'T'HH:mm:ss") + '+09:00'; }

/** Alpaca 키 — 스크립트 속성 우선, 없으면 Firestore poscfg/alpaca(운영자 전용 칸). 값은 밖으로 내보내지 않는다. */
function pqKeys_() {
  var sp = pqSp_();
  var kid = sp.getProperty('ALPACA_KEY_ID'), sec = sp.getProperty('ALPACA_SECRET_KEY');
  if (kid && sec) return { kid: kid, sec: sec, from: 'props' };
  try {
    var r = UrlFetchApp.fetch(pqDocUrl_('poscfg/alpaca'), {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
    });
    if (r.getResponseCode() === 200) {
      var f = JSON.parse(r.getContentText() || '{}').fields || {};
      var g = function (k) { return (f[k] || {}).stringValue || ''; };
      if (g('key') && g('secret')) return { kid: g('key'), sec: g('secret'), from: 'firestore' };
    }
  } catch (e) { }
  return null;
}

function pqTok_() { return ScriptApp.getOAuthToken(); }

/** 장 세션 — 미국 동부시각 기준. overnight(데이마켓) 20:00~04:00 · pre 04:00~09:30 · regular 09:30~16:00 · after 16:00~20:00. */
function pqSess_(d) {
  var dow = Number(Utilities.formatDate(d, 'America/New_York', 'u'));   /* 1=월 … 7=일 */
  var hm = Utilities.formatDate(d, 'America/New_York', 'HH:mm');
  var h = Number(hm.slice(0, 2)), m = Number(hm.slice(3, 5));
  var t = h + m / 60;
  if (dow === 6) return 'closed';
  if (dow === 7) return t >= 20 ? 'overnight' : 'closed';
  if (t < 4) return 'overnight';
  if (t < 9.5) return 'pre';
  if (t < 16) return 'regular';
  if (t < 20) return 'after';
  return (dow === 5) ? 'closed' : 'overnight';
}
var PQ_SESS_KO = { overnight: '데이', pre: '프리', regular: '정규', after: '애프터', closed: '마감' };

/** 한 종목 문서를 한 번에 PATCH — auto(+log) 만. HTTP 상태 코드를 돌려준다. */
function pqPatch_(ticker, fields, mask) {
  var body = { fields: fields };
  var res = UrlFetchApp.fetch(pqDocUrl_('pospub/' + ticker) + '?updateMask.fieldPaths=' + mask.join('&updateMask.fieldPaths='), {
    method: 'patch', contentType: 'application/json', payload: JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + pqTok_() }, muteHttpExceptions: true
  });
  return { status: res.getResponseCode(), body: res.getResponseCode() < 300 ? '' : String(res.getContentText()).slice(0, 180) };
}

/** 여러 문서를 한 번에 쓴다(Firestore commit) — 종목 수만큼 왕복하지 않게. */
function pqCommit_(writes) {
  try {
    var r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PQ.PROJ + '/databases/(default)/documents:commit', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + pqTok_() },
      payload: JSON.stringify({ writes: writes })
    });
    var code = r.getResponseCode();
    return { ok: code < 300, status: code, body: code < 300 ? '' : String(r.getContentText()).slice(0, 180) };
  } catch (e) { return { ok: false, status: 0, body: String(e).slice(0, 160) }; }
}

/** 지금 문서들 읽기(batchGet 1회) — auto·log·ref·levels 를 함께 받는다. */
function pqReadDocs_(tks) {
  var docs = [], out = {};
  for (var i = 0; i < tks.length; i++) docs.push('projects/' + PQ.PROJ + '/databases/(default)/documents/pospub/' + tks[i]);
  try {
    var r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PQ.PROJ + '/databases/(default)/documents:batchGet', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + pqTok_() },
      payload: JSON.stringify({ documents: docs })
    });
    if (r.getResponseCode() !== 200) return out;
    var arr = JSON.parse(r.getContentText());
    for (var j = 0; j < arr.length; j++) {
      var f = arr[j] && arr[j].found && arr[j].found.fields;
      if (!f) continue;
      var tk = String(arr[j].found.name || '').split('/').pop();
      var ref = (f.ref && f.ref.doubleValue != null) ? Number(f.ref.doubleValue) : null;
      var lv = [];
      var lva = (f.levels && f.levels.arrayValue && f.levels.arrayValue.values) || [];
      for (var k = 0; k < lva.length; k++) {
        var lf = (lva[k].mapValue && lva[k].mapValue.fields) || {};
        var pp = (lf.p && lf.p.doubleValue != null) ? Number(lf.p.doubleValue) : null;
        if (pp > 0) lv.push({ p: pp, l: (lf.l || {}).stringValue || '', k: (lf.k || {}).stringValue || 'up' });
      }
      var lg = [];
      var lga = (f.log && f.log.arrayValue && f.log.arrayValue.values) || [];
      for (var q = 0; q < lga.length; q++) {
        var mf = (lga[q].mapValue && lga[q].mapValue.fields) || {};
        var num = function (key) {
          var v = mf[key];
          return (v && (v.doubleValue != null || v.integerValue != null))
            ? Number(v.doubleValue != null ? v.doubleValue : v.integerValue) : null;
        };
        lg.push({ t: (mf.t || {}).stringValue || '', ss: (mf.ss || {}).stringValue || '',
          p: num('p'), pct: num('pct'), up: num('up'), d1: num('d1'), d2: num('d2'),
          near: num('near'), rej: num('rej'), br: num('br') });
      }
      out[tk] = { ref: ref, levels: lv, log: lg };
    }
  } catch (e) { }
  return out;
}

/** 기록 한 줄 — 지금 값과 자리로 만든다. 값을 지어내지 않는다(받은 값만). */
function pqLogRow_(p, ref, levels, sess, now, lastRow) {
  var pct = (ref > 0) ? Math.round((p / ref - 1) * 10000) / 100 : null;
  var up = null, dn = [];
  for (var i = 0; i < levels.length; i++) {
    var x = levels[i];
    if (x.p > p && (up === null || x.p < up)) up = x.p;
    if (x.p < p) dn.push(x.p);
  }
  dn.sort(function (a, b) { return b - a; });
  var near = (up && p >= up * 0.995) ? up : null;
  var rej = (lastRow && lastRow.near && p < lastRow.near * 0.995) ? lastRow.near : null;
  var lastLv = lastRow ? (lastRow.near || lastRow.rej) : null;
  var br = (lastLv && p > lastLv * 1.002) ? lastLv : null;
  return {
    t: pqKst_(now, 'HH:mm'), ss: sess, p: p, pct: pct, up: up,
    d1: dn[0] || null, d2: dn[1] || null, near: near, rej: rej, br: br
  };
}
function pqRowVal_(r) {
  var f = { t: { stringValue: String(r.t || '') }, ss: { stringValue: String(r.ss || '') } };
  if (r.p != null) f.p = { doubleValue: r.p };
  if (r.pct != null) f.pct = { doubleValue: r.pct };
  if (r.up != null) f.up = { doubleValue: r.up };
  if (r.d1 != null) f.d1 = { doubleValue: r.d1 };
  if (r.d2 != null) f.d2 = { doubleValue: r.d2 };
  if (r.near != null) f.near = { doubleValue: r.near };
  if (r.rej != null) f.rej = { doubleValue: r.rej };
  if (r.br != null) f.br = { doubleValue: r.br };
  return { mapValue: { fields: f } };
}
/** 마지막 기록에서 몇 분 지났나 — 같은 값이어도 이만큼 지나면 한 줄 남긴다. */
function pqLogGapMin_(lastRow, now) {
  if (!lastRow || !lastRow.t) return 1e9;
  var mm = String(lastRow.t).match(/^(\d{1,2}):(\d{2})$/);
  if (!mm) return 1e9;
  var nowMin = Number(pqKst_(now, 'HH')) * 60 + Number(pqKst_(now, 'mm'));
  var lastMin = Number(mm[1]) * 60 + Number(mm[2]);
  var diff = nowMin - lastMin;
  if (diff < -600) diff += 1440;      /* 자정을 넘긴 경우 */
  return diff;
}

/** 본체 — 스냅샷 1회 + 종목별 PATCH(1회씩). 트리거와 웹앱이 함께 쓴다. */
function posQuoteTick(from) {
  var t0 = Date.now();
  var out = { ok: false, from: from || 'trigger' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return { ok: false, err: 'busy' };
  try {
    var k = pqKeys_();
    if (!k) return { ok: false, err: 'no-keys' };
    var tks = [], syms = [];
    for (var i = 0; i < PQ.SYMS.length; i++) { tks.push(PQ.SYMS[i][0]); syms.push(PQ.SYMS[i][1]); }
    var res = UrlFetchApp.fetch(PQ.SNAP + '?symbols=' + encodeURIComponent(syms.join(',')) + '&feed=' + PQ.FEED, {
      headers: { 'APCA-API-KEY-ID': k.kid, 'APCA-API-SECRET-KEY': k.sec, accept: 'application/json' },
      muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) {
      pqCredit_(0, 0, 1, 'alpaca ' + res.getResponseCode());
      return { ok: false, err: 'alpaca ' + res.getResponseCode(), body: String(res.getContentText()).slice(0, 160) };
    }
    var tSnap = Date.now() - t0;
    var data = JSON.parse(res.getContentText() || '{}');
    var now = new Date(), rows = [], okN = 0, failN = 0, writes = [];
    var docs = pqReadDocs_(tks);
    var tRead = Date.now() - t0 - tSnap;
    var sessNow = PQ_SESS_KO[pqSess_(now)] || '데이';
    for (var j = 0; j < PQ.SYMS.length; j++) {
      var tk = PQ.SYMS[j][0], sym = PQ.SYMS[j][1];
      var d0 = data[sym] || {};
      var lq = d0.latestQuote || {};
      var tr = d0.latestTrade || {};
      if (!lq.bp) { failN++; rows.push(tk + ':none'); continue; }
      var doc = docs[tk] || { ref: null, levels: [], log: [] };
      var price = Number(lq.bp);
      var fields = {
        auto: { mapValue: { fields: {
          bid: { doubleValue: Number(lq.bp) },
          ask: { doubleValue: Number(lq.ap || 0) },
          bs: { integerValue: String(lq.bs || 0) },
          as: { integerValue: String(lq.as || 0) },
          at: { stringValue: pqKst_(now, 'HH:mm') },
          iso: { stringValue: pqIso_(now) },
          q: { stringValue: lq.t || tr.t || '' },
          feed: { stringValue: PQ.FEED }
        } } }
      };
      if (tr.p) {
        fields.auto.mapValue.fields.last = { doubleValue: Number(tr.p) };
        fields.auto.mapValue.fields.lastat = { stringValue: tr.t || '' };
      }
      var mask = ['auto'];
      /* 기록 — 한 바퀴에 한 줄(분당 한 줄). 값이 그대로여도 남긴다 — 기록 표가 비지 않게(2026-12-01).
         기준가(ref)가 없는 종목(오늘 새로 넣은 RETO 등)은 pct 를 비워 둔다 — 기준가를 지어내지 않는다. */
      /* 기록 줄의 '현재가'는 화면 큰 숫자와 같은 값(마지막 체결, 없으면 매수호가) — 서버 줄과 화면 줄이 어긋나지 않게 */
      var logPrice = (tr.p && Number(tr.p) > 0) ? Number(tr.p) : price;
      try {
        var lastRow = doc.log.length ? doc.log[doc.log.length - 1] : null;
        var row = pqLogRow_(logPrice, doc.ref, doc.levels, sessNow, now, lastRow);
        var lg = doc.log.slice();
        /* 같은 분(HH:mm) 줄이 이미 있으면 새 값으로 바꾼다 — 수동 실행·재실행으로 같은 분이 두 줄 생기지 않게 */
        if (lg.length && lg[lg.length - 1] && lg[lg.length - 1].t === row.t) lg.pop();
        lg = lg.slice(-(PQ.LOG_MAX - 1));
        lg.push(row);
        fields.log = { arrayValue: { values: lg.map(pqRowVal_) } };
        mask.push('log');
      } catch (e) { }
      /* 한 번에 모아 커밋한다(종목별 5번 왕복 → 1번) — 1분 트리거가 하루 90분 한도에 여유를 두기 위해 */
      writes.push({ update: { name: 'projects/' + PQ.PROJ + '/databases/(default)/documents/pospub/' + tk, fields: fields },
                    updateMask: { fieldPaths: mask } });
      rows.push(tk + ' ' + lq.bp);
    }
    var tBuild = Date.now() - t0 - tSnap - tRead;
    if (writes.length) {
      var c = pqCommit_(writes);
      if (c.ok) okN = writes.length;
      else { failN = writes.length; rows.push('commit:HTTP' + c.status + (c.body ? ' ' + c.body : '')); }
    }
    out.ok = okN > 0; out.wrote = okN; out.fails = failN; out.rows = rows.join(' · '); out.ms = Date.now() - t0;
    out.t = { snap: tSnap, read: tRead, build: tBuild, commit: Date.now() - t0 - tSnap - tRead - tBuild };
    out.at = pqKst_(now, 'MM-dd HH:mm:ss');
    pqCredit_(okN, failN, Date.now() - t0, '');
    return out;
  } catch (e) {
    out.err = String((e && e.message) || e);
    try { pqCredit_(0, PQ.SYMS.length, Date.now() - t0, out.err); } catch (e2) { }
    return out;
  } finally {
    try { lock.releaseLock(); } catch (e3) { }
  }
}

/* ── credit/est — 오늘 실행 수·성공·실패·쓴 시간(분) ───────────────── */
function pqCredit_(okN, failN, ms, err) {
  var sp = pqSp_(), now = new Date();
  var day = pqKst_(now, 'yyyy-MM-dd');
  var st = null;
  try { st = JSON.parse(sp.getProperty(PQ.PROP) || 'null'); } catch (e) { st = null; }
  if (!st || st.day !== day) st = { day: day, runs: 0, ok: 0, fails: 0, ms: 0, lastOk: '' };
  st.runs += 1; st.ok += (okN || 0); st.fails += (failN || 0); st.ms += (ms || 0);
  if (okN > 0) st.lastOk = pqIso_(now);
  st.err = String(err || '').slice(0, 120);
  try { sp.setProperty(PQ.PROP, JSON.stringify(st)); } catch (e) { }
  var doc = {
    schema: 1, day: day, count: st.ok, runs: st.runs, ok: st.ok, fails: st.fails,
    run_ms: st.ms, limit_min: PQ.LIMIT_MIN, last_ok_at: st.lastOk, last_err: st.err,
    updated_at: pqKst_(now, 'MM-dd HH:mm'), reset_at: day + 'T00:00:00+09:00',
    interval_min: 1, cycle: 1
  };
  var fields = {}, mask = [];
  for (var key in doc) {
    var v = doc[key];
    if (v === null || v === undefined) continue;
    mask.push(key);
    fields[key] = (typeof v === 'number') ? { integerValue: String(Math.round(v)) } : { stringValue: String(v) };
  }
  try {
    UrlFetchApp.fetch(pqDocUrl_('credit/est') + '?updateMask.fieldPaths=' + mask.join('&updateMask.fieldPaths='), {
      method: 'patch', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + pqTok_() },
      payload: JSON.stringify({ fields: fields })
    });
  } catch (e) { }
  return doc;
}

/** 1분 트리거 등록(같은 이름 트리거는 지우고 새로). 다른 트리거는 건드리지 않는다. */
function posQuoteInstallTrigger() {
  var ts = ScriptApp.getProjectTriggers(), removed = 0;
  for (var i = 0; i < ts.length; i++) {
    if (ts[i].getHandlerFunction() === 'posQuoteTick') { ScriptApp.deleteTrigger(ts[i]); removed++; }
  }
  var tr = ScriptApp.newTrigger('posQuoteTick').timeBased().everyMinutes(1).create();
  return { ok: true, removed: removed, created: !!tr, at: pqKst_(new Date(), 'MM-dd HH:mm:ss'),
           all: ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction() + '/' + t.getEventType(); }) };
}

function posQuoteRemoveTrigger() {
  var ts = ScriptApp.getProjectTriggers(), n = 0;
  for (var i = 0; i < ts.length; i++) {
    if (ts[i].getHandlerFunction() === 'posQuoteTick') { ScriptApp.deleteTrigger(ts[i]); n++; }
  }
  return { removed: n };
}

/** 지금 상태 — 마지막 실행 시각·오늘 실행 수·트리거 목록 (값은 내보내지 않는다). */
function posQuoteStatus_() {
  var sp = pqSp_(), st = null;
  try { st = JSON.parse(sp.getProperty(PQ.PROP) || 'null'); } catch (e) { st = null; }
  var auto = {};
  try {
    var docs = pqReadDocs_([PQ.SYMS[0][0]]);
    auto.first = docs[PQ.SYMS[0][0]] ? 'read-ok' : 'none';
  } catch (e) { auto.first = 'ERR'; }
  return {
    ok: true, now: pqKst_(new Date(), "yyyy-MM-dd HH:mm:ss"),
    sess: pqSess_(new Date()),
    triggers: ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction() + '/' + t.getEventType(); }),
    state: st
  };
}

/** 웹앱 입구 — ?pq=tick|probe|install|keys|status|lv10…
 *  lv10(계산만) · lv10go(강제로 계산하고 씀) · lv10run(트리거와 같음·하루 한 번 가드) · lv10install · lv10state · lv10probe — PosLevels.gs */
function posQuoteHttp_(p) {
  var op = String(p.pq || 'tick');
  if (op === 'tick') {
    // 같은 분에 몇 번씩 불려도 Alpaca 를 때리지 않게: 20초 안의 재요청은 건너뛴다.
    try {
      var c = CacheService.getScriptCache();
      if (c.get('qrt') && !p.force) return { ok: true, skipped: 'throttle' };
      c.put('qrt', '1', 20);
    } catch (e) { }
    return posQuoteTick('http');
  }
  if (op === 'keys') { var k = pqKeys_(); return { ok: !!k, from: k ? k.from : null }; }
  if (op === 'install') {
    try { return posQuoteInstallTrigger(); } catch (e) { return { ok: false, err: String((e && e.message) || e) }; }
  }
  if (op === 'uninstall') { return posQuoteRemoveTrigger(); }
  if (op === 'status') { try { return posQuoteStatus_(); } catch (e) { return { ok: false, err: String((e && e.message) || e) }; } }
  if (op === 'probe') return pqProbe_();
  if (op === 'lv10' || op === 'lv10go' || op === 'lv10run' || op === 'lv10install' || op === 'lv10state' || op === 'lv10probe') {
    try {
      if (typeof posLevelsRun_ !== 'function') return { ok: false, err: 'no-PosLevels' };
      if (op === 'lv10install') return posLevelsInstallTrigger();
      if (op === 'lv10state') return posLevelsState();
      if (op === 'lv10probe') return posLevelsProbe_();
      if (op === 'lv10run') return posLevelsRun_({ dry: false });   // 트리거와 같은 길(하루 한 번 가드 포함)
      return posLevelsRun_({ dry: op === 'lv10', force: op === 'lv10go' });
    } catch (e) { return { ok: false, err: String((e && e.message) || e) }; }
  }
  return { ok: false, err: 'unknown op' };
}

/** 진단: 범위·트리거·속성·캐시·Firestore 읽기/쓰기가 되는지 (값은 내보내지 않는다). */
function pqProbe_() {
  var out = {};
  try {
    var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(ScriptApp.getOAuthToken()), { muteHttpExceptions: true });
    var j = JSON.parse(r.getContentText() || '{}');
    out.scopes = String(j.scope || '').split(' ').map(function (s) { return s.replace('https://www.googleapis.com/auth/', ''); });
  } catch (e) { out.scopes = 'ERR ' + (e && e.message); }
  try {
    out.triggers = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction() + '/' + t.getEventType(); });
  } catch (e) { out.triggers = 'ERR ' + (e && e.message); }
  try { pqSp_().setProperty('PQ_PROBE', '1'); out.propsWrite = 'ok'; } catch (e) { out.propsWrite = 'ERR ' + (e && e.message); }
  try { CacheService.getScriptCache().put('pqp', '1', 30); out.cache = 'ok'; } catch (e) { out.cache = 'ERR ' + (e && e.message); }
  try { out.keys = pqKeys_() ? 'ok' : 'none'; } catch (e) { out.keys = 'ERR ' + (e && e.message); }
  try {
    var g = UrlFetchApp.fetch(pqDocUrl_('pospub/brai') + '?mask.fieldPaths=ref', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    out.firestoreRead = g.getResponseCode();
  } catch (e) { out.firestoreRead = 'ERR ' + (e && e.message); }
  try { out.state = JSON.parse(pqSp_().getProperty(PQ.PROP) || 'null'); } catch (e) { out.state = null; }
  return out;
}

/** Alpaca 키를 스크립트 속성에 한 번만 넣는다(이미 있으면 거절). 값은 응답에 찍지 않는다. */
function posQuoteKeySet_(b) {
  var sp = pqSp_();
  if (sp.getProperty('ALPACA_KEY_ID') && sp.getProperty('ALPACA_SECRET_KEY')) {
    return { ok: false, err: 'already-set' };
  }
  var kid = String((b && b.key_id) || '').trim();
  var sec = String((b && b.secret_key) || '').trim();
  if (kid.length < 16 || sec.length < 16) return { ok: false, err: 'bad-input' };
  sp.setProperty('ALPACA_KEY_ID', kid);
  sp.setProperty('ALPACA_SECRET_KEY', sec);
  return { ok: true, set: ['ALPACA_KEY_ID', 'ALPACA_SECRET_KEY'] };
}
