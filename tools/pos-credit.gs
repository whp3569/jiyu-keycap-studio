/**
 * PARIS /pos/ — 실행 수 실제값 기록 (새 파일)   2026-11-30
 *
 * 왜 이 파일이 필요한가
 *   /pos/ 위의 '실행' 숫자는 Firestore credit/est 문서를 읽어 표시한다. 그런데 그 문서를 쓰던
 *   쪽이 11-30 13:06(8회)에서 멈춰, 화면이 경과 시간만큼 1씩 더해 294회로 보였다(사용자 오해).
 *   이 파일은 1분 트리거가 한 바퀴 돌 때마다
 *     · 시세를 실제로 받아왔는지(성공) / 못 받았는지(실패)를 세고
 *     · 이 트리거가 쓴 실행 시간(ms)을 더해
 *   Firestore credit/est 에 '실제 값'만 적는다. 화면은 그 값을 읽기만 한다(추정·외삽 없음).
 *   기존 PosQuote.gs 는 한 줄도 고치지 않는다 — 이 파일이 그 함수를 감싸서 부른다.
 *
 * ── 붙이는 법 (5분) ───────────────────────────────────────────────
 *  1) 1분 트리거가 도는 프로젝트를 연다. (PARIS 계약·견적 자동발송 — PosQuote.gs 가 있는 곳)
 *     script.new 로 새로 만들면 안 된다. 그 프로젝트의 1분 트리거를 그대로 써야 한다.
 *  2) 왼쪽 파일 목록의 + → '스크립트' → 이름을 PosCredit 로 → 이 파일 내용 전체를 붙여 넣고 저장(Ctrl+S)
 *  3) 편집기 위 함수 선택에서 posCreditSelfTest 를 골라 [실행].
 *     - 처음이면 권한 승인 창이 뜬다 → 지금 쓰는 계정 그대로 [허용]
 *     - 아래 실행 로그에 'credit/est 지금 값: ...' 줄이 나오고 count/run_ms 가 숫자면 성공
 *  4) 왼쪽 시계 모양(트리거) → 기존 1분 트리거(posQuoteTick) 편집
 *     → '실행할 함수'를 posQuoteTick → posQuoteCountTick 으로 바꾸고 [저장]
 *       (되돌리려면 같은 자리에서 다시 posQuoteTick 으로 바꾸면 된다. 코드는 그대로 둔다.)
 *  5) 2~3분 뒤 /pos/ 화면 위 줄이 '오늘 실행 N회 · 0.x분 / 90분 · 방금 갱신' 처럼 실제 숫자로 바뀌는지 본다.
 *
 * ── 기록하는 값 (credit/est) ──────────────────────────────────────
 *   count        오늘 시세를 실제로 받아온 실행 수(이 숫자를 화면에 보여 준다)
 *   runs         오늘 전체 실행 수(성공+실패)
 *   ok / hits / fails   종목 단위 집계 — ok 새 값, hits 같은 호가(새 체결 없음), fails 못 받음
 *   run_ms       오늘 이 트리거가 쓴 시간(ms). 화면 막대 = run_ms / (limit_min×60초)
 *   limit_min    하루 트리거 실행 한도(분). 기본 90 — 소비자 계정 기준
 *   last_ok_at   마지막으로 값이 들어온 시각(ISO)
 *   day / updated_at / reset_at / interval_min / cycle / schema  기존 화면 호환용
 *   ※ run_ms 는 이 트리거 한 바퀴의 시간만 센다. 같은 계정의 다른 트리거·웹앱 실행은 안 들어간다.
 *
 * ── 안전장치 ─────────────────────────────────────────────────────
 *   · posQuoteTick 이 없거나 던져도 이 함수는 예외를 밖으로 내보내지 않는다(트리거가 멈추지 않게).
 *   · Firestore 쓰기가 실패해도 카운터는 스크립트 속성에 남아 있고 다음 분에 다시 쓴다.
 *   · pospub 읽기는 공개 읽기라 인증이 필요 없다(실패 판정용). 쓰기만 인증이 필요하다:
 *       1순위 이 스크립트 자신의 토큰(ScriptApp) → 2순위 스크립트 속성에 있는 서비스 계정 JSON
 *       (속성 이름은 가리지 않고 private_key 가 든 값을 찾아 쓴다 — 예: FB_SA_JSON)
 */

var PC_PUB = 'paris-studio-points';
var PC_SYMS = ['brai', 'sls', 'aixi', 'crmn'];
var PC_FRESH_MS = 150 * 1000;   /* 이 시간 안에 auto.iso 가 새로 찍혔으면 이번 실행이 값을 받아온 것 */
var PC_LIMIT_MIN = 90;          /* 하루 트리거 실행 한도(분) — 소비자 계정 기준 */

/* ── 트리거가 부르는 함수: 기존 한 바퀴를 그대로 돌리고 결과만 센다 ── */
function posQuoteCountTick() {
  var t0 = Date.now();
  var ret = null, err = '';
  try {
    if (typeof posQuoteTick === 'function') ret = posQuoteTick();
    else err = 'posQuoteTick 함수를 찾지 못함';
  } catch (e) {
    err = String(e).slice(0, 160);
  }
  var ms = Date.now() - t0;
  if (!err && ret && ret.ok === false) err = String(ret.err || 'tick ok:false').slice(0, 160);
  try {
    pcRecord_(ms, ret, err);
  } catch (e) {
    pcLog_('pcRecord 실패: ' + e);
  }
}

/* 한 바퀴 결과를 세서 credit/est 에 적는다. */
function pcRecord_(ms, ret, err) {
  var st = pcState_();
  var now = Date.now();
  var n = PC_SYMS.length;
  var ok = 0, hits = 0, fails = 0, hitsKnown = false;

  /* 1) 트리거가 쓴 종목 수를 스스로 알려 주면 그걸 쓴다(추가 조회 없음). */
  var wrote = (ret && typeof ret === 'object' && ret.wrote != null) ? Number(ret.wrote) : null;
  if (wrote != null && isFinite(wrote)) {
    ok = Math.max(0, Math.min(n, wrote));
    fails = n - ok;
  } else {
    /* 2) 모르면 pospub 문서를 한 번에 읽어 판정한다(공개 읽기 · batchGet 1회). */
    var auto = pcReadAuto_();
    var prev = pcPrev_();
    var next = {};
    for (var i = 0; i < PC_SYMS.length; i++) {
      var s = PC_SYMS[i], a = auto[s] || {};
      next[s] = a.q || '';
      var t = a.iso ? pcTime_(a.iso) : 0;
      if (!t || now - t > PC_FRESH_MS) { fails++; continue; }
      if (a.q && prev[s] && a.q === prev[s]) hits++; else ok++;
    }
    hitsKnown = true;
    try { PropertiesService.getScriptProperties().setProperty('pc_prev', JSON.stringify(next)); } catch (e) {}
  }

  st.runs += 1;
  st.ok += ok;
  st.fails += fails;
  if (hitsKnown) st.hits += hits;
  st.runMs += ms;
  if (ok > 0) { st.count += 1; st.lastOk = new Date(now).toISOString(); }
  st.err = err || '';
  st.at = pcStamp_(now);
  pcSave_(st);

  var doc = {
    schema: 1, day: st.day, count: st.count, runs: st.runs,
    ok: st.ok, fails: st.fails, hits: hitsKnown ? st.hits : null,
    run_ms: st.runMs, limit_min: PC_LIMIT_MIN,
    last_ok_at: st.lastOk, last_err: st.err,
    updated_at: st.at, reset_at: st.day + 'T00:00:00+09:00',
    interval_min: 1, cycle: 1
  };
  pcWrite_(doc);
}

/* ── 오늘 카운터 (스크립트 속성) ─────────────────────────────────── */
function pcState_() {
  var raw = '';
  try { raw = PropertiesService.getScriptProperties().getProperty('pc_state') || ''; } catch (e) {}
  var st = null;
  try { st = JSON.parse(raw || 'null'); } catch (e) {}
  var day = pcToday_();
  if (!st || st.day !== day) {
    st = { day: day, count: 0, runs: 0, ok: 0, hits: 0, fails: 0, runMs: 0, lastOk: '', err: '', at: '' };
  }
  return st;
}
function pcSave_(st) {
  try { PropertiesService.getScriptProperties().setProperty('pc_state', JSON.stringify(st)); } catch (e) {}
}

/* ── pospub 읽기 (공개 읽기 · 인증 불필요) ───────────────────────── */
function pcReadAuto_() {
  var out = {};
  var docs = [];
  for (var i = 0; i < PC_SYMS.length; i++) {
    docs.push('projects/' + PC_PUB + '/databases/(default)/documents/pospub/' + PC_SYMS[i]);
  }
  try {
    var r = UrlFetchApp.fetch(
      'https://firestore.googleapis.com/v1/projects/' + PC_PUB + '/databases/(default)/documents:batchGet',
      { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        payload: JSON.stringify({ documents: docs }) });
    if (r.getResponseCode() !== 200) { pcLog_('pospub batchGet ' + r.getResponseCode()); return out; }
    var arr = JSON.parse(r.getContentText());
    for (var j = 0; j < arr.length; j++) {
      var f = arr[j] && arr[j].found && arr[j].found.fields;
      if (!f) continue;
      var sym = String(arr[j].found.name || '').split('/').pop();
      var af = (f.auto && f.auto.mapValue && f.auto.mapValue.fields) || {};
      out[sym] = { iso: (af.iso || {}).stringValue || '', q: (af.q || {}).stringValue || '' };
    }
  } catch (e) { pcLog_('pospub batchGet 예외 ' + e); }
  return out;
}
function pcPrev_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('pc_prev') || '{}'); }
  catch (e) { return {}; }
}

/* ── credit/est 쓰기 ─────────────────────────────────────────────── */
function pcWrite_(doc) {
  var mask = [], fields = {};
  for (var k in doc) {
    var v = doc[k];
    if (v === null || v === undefined) continue;
    mask.push('updateMask.fieldPaths=' + k);
    fields[k] = (typeof v === 'number') ? { integerValue: String(Math.round(v)) } : { stringValue: String(v) };
  }
  var url = 'https://firestore.googleapis.com/v1/projects/' + PC_PUB +
    '/databases/(default)/documents/credit/est?' + mask.join('&');
  var body = JSON.stringify({ fields: fields });
  var toks = pcTokens_();
  for (var i = 0; i < toks.length; i++) {
    try {
      var r = UrlFetchApp.fetch(url, {
        method: 'patch', contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + toks[i] }, payload: body });
      var code = r.getResponseCode();
      if (code < 300) {
        try { PropertiesService.getScriptProperties().setProperty('pc_tok', String(i)); } catch (e) {}
        return true;
      }
      pcLog_('credit 쓰기 ' + code + ' (토큰 ' + i + ') ' + r.getContentText().slice(0, 140));
    } catch (e) { pcLog_('credit 쓰기 예외 ' + e); }
  }
  return false;
}

/* 쓸 수 있는 토큰을 순서대로: 이 스크립트 자신 → 속성에 있는 서비스 계정 */
function pcTokens_() {
  var cache = CacheService.getScriptCache();
  var out = [];
  try {
    var st = ScriptApp.getOAuthToken();
    if (st) out.push(st);
  } catch (e) {}
  try {
    var sa = pcSa_();
    if (sa) {
      var hit = cache.get('pc:fbtok');
      if (hit) out.push(hit);
      else {
        var tok = pcMint_(sa);
        if (tok) { try { cache.put('pc:fbtok', tok, 3000); } catch (e) {} out.push(tok); }
      }
    }
  } catch (e) {}
  return out;
}

function pcSa_() {
  var all = {};
  try { all = PropertiesService.getScriptProperties().getProperties() || {}; } catch (e) { return null; }
  for (var k in all) {
    var v = all[k];
    if (!v || v.indexOf('private_key') < 0) continue;
    try {
      var sa = JSON.parse(v);
      if (sa && sa.client_email && sa.private_key) return sa;
    } catch (e) {}
  }
  return null;
}

function pcMint_(sa) {
  try {
    var now = Math.floor(Date.now() / 1000);
    var head = pcB64_(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    var claim = pcB64_(JSON.stringify({
      iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3500
    }));
    var toSign = head + '.' + claim;
    var sig = Utilities.computeRsaSha256Signature(toSign, sa.private_key);
    var jwt = toSign + '.' + Utilities.base64EncodeWebSafe(sig);
    var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
      method: 'post', muteHttpExceptions: true,
      payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt } });
    if (r.getResponseCode() !== 200) { pcLog_('token ' + r.getResponseCode()); return ''; }
    return JSON.parse(r.getContentText()).access_token || '';
  } catch (e) { pcLog_('token 예외 ' + e); return ''; }
}
function pcB64_(s) { return Utilities.base64EncodeWebSafe(s).replace(/=+$/, ''); }

/* ── 한 번만 돌려 확인하는 자가 점검 ─────────────────────────────── */
function posCreditSelfTest() {
  var out = [];
  out.push('posQuoteTick: ' + (typeof posQuoteTick === 'function' ? '있음' : '없음 — 함수 이름을 확인해야 함'));
  var sa = pcSa_();
  out.push('서비스 계정 속성: ' + (sa ? sa.client_email : '없음(이 스크립트 토큰으로 시도)'));
  var t = Date.now();
  posQuoteCountTick();
  out.push('한 바퀴 실행 ' + (Date.now() - t) + 'ms');
  var st = pcState_();
  out.push('오늘 ' + st.day + ' · 실행 ' + st.runs + ' · 성공 ' + st.count + ' · ok ' + st.ok
    + ' · 실패 ' + st.fails + ' · ' + (Math.round(st.runMs / 100) / 10) + '분'
    + (st.err ? ' · 오류: ' + st.err : ''));
  var auto = pcReadAuto_();
  for (var i = 0; i < PC_SYMS.length; i++) {
    var a = auto[PC_SYMS[i]] || {};
    out.push('  ' + PC_SYMS[i] + ' iso=' + (a.iso || '-'));
  }
  var got = pcReadDoc_();
  out.push('credit/est 지금 값: ' + JSON.stringify(got));
  var s = out.join('\n');
  pcLog_(s);
  return s;
}

function pcReadDoc_() {
  try {
    var r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PC_PUB +
      '/databases/(default)/documents/credit/est', { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return { code: r.getResponseCode() };
    var f = (JSON.parse(r.getContentText()).fields) || {};
    var o = {};
    for (var k in f) {
      var v = f[k];
      o[k] = (v.integerValue !== undefined) ? Number(v.integerValue)
        : (v.doubleValue !== undefined ? Number(v.doubleValue) : v.stringValue);
    }
    return o;
  } catch (e) { return { err: String(e).slice(0, 120) }; }
}

/* ── 잔심부름 ───────────────────────────────────────────────────── */
function pcToday_() {
  var d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}
function pcStamp_(t) {
  var d = new Date(t + 9 * 3600 * 1000);
  return ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2) + ' '
    + ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2);
}
function pcTime_(iso) {
  var t = new Date(String(iso).replace(/(\.\d{3})\d+/, '$1')).getTime();
  return isNaN(t) ? 0 : t;
}
function pcLog_(m) { try { console.log(m); } catch (e) {} }
