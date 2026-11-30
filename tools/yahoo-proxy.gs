/**
 * PARIS — Yahoo 시세 프록시 (Apps Script)  2026-11-30
 *
 * 왜 필요한가: 야후 주가 API 는 CORS 헤더를 주지 않아 브라우저가 직접 못 부른다.
 * 이 웹앱이 구글 서버에서 대신 받아 JSON 으로 넘긴다. (앱스크립트 응답은 브라우저에서 읽힌다)
 *
 * 붙이는 법
 *   1) https://script.new 를 연다 (whp3569@gmail.com)
 *   2) 이 파일 내용 전체를 Code.gs 에 붙여 넣고 저장 (Ctrl+S)
 *   3) 배포 → 새 배포 → 유형 '웹 앱'
 *        설명: paris-yahoo-proxy
 *        다음 사용자 인증 정보로 실행: 나
 *        액세스 권한이 있는 사용자: 모든 사용자
 *      → 배포 → (처음이면) 액세스 승인
 *   4) 나오는 웹 앱 URL(.../exec)을 data/pos.config.json 의 price.proxy 에 넣는다.
 *
 * 부르는 법: <웹앱 URL>?pq=price&sym=SLS
 * 돌려주는 값:
 *   { ok, sym, regular, fullday, prevClose, cur, at }
 *   regular   정규장 종가(regularMarketPrice)
 *   fullday   오버나이트(BOATS) 포함 최신가(fulldayPrice). 없으면 null
 *   at        구글이 야후에서 받아온 시각(ISO). 화면에서는 '갱신' 시각으로만 쓴다.
 */

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (String(p.pq || '') !== 'price') {
    return out({ ok: true, service: 'paris-yahoo-proxy', hint: 'pq=price&sym=SLS 또는 pq=price&syms=SLS,BRAI' });
  }
  var raw = String(p.syms || p.sym || '').toUpperCase().split(',');
  var syms = [];
  for (var i = 0; i < raw.length; i++) {
    var s = raw[i].replace(/[^A-Z0-9.\-]/g, '');
    if (s && syms.indexOf(s) < 0) syms.push(s);
  }
  if (!syms.length) return out({ ok: false, err: 'no symbol' });

  if (syms.length === 1) return out(priceFor(syms[0]));

  /* 여러 종목은 한 번에 — 화면이 4번 부르지 않게(앱스크립트 동시 실행 한도·속도) */
  var list = {}, okAny = false;
  for (var j = 0; j < syms.length; j++) {
    var b = priceFor(syms[j]);
    list[syms[j]] = b;
    if (b && b.ok) okAny = true;
  }
  return out({ ok: okAny, list: list, at: new Date().toISOString() });
}

function priceFor(sym) {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('q:' + sym);
  if (hit) {
    try { return JSON.parse(hit); } catch (err) {}
  }

  var body;
  try {
    var url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) +
      '?interval=1m&range=1d&includePrePost=true';
    var r = UrlFetchApp.fetch(url, {
      muteHttpExceptions: true,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'application/json,text/plain,*/*'
      }
    });
    var code = r.getResponseCode();
    if (code !== 200) {
      body = { ok: false, sym: sym, code: code, err: 'upstream ' + code };
    } else {
      var j = JSON.parse(r.getContentText());
      var res = ((j.chart || {}).result || [])[0] || {};
      var m = res.meta || {};
      body = {
        ok: true, sym: sym, code: 200,
        regular: (m.regularMarketPrice != null ? m.regularMarketPrice : null),
        fullday: (m.fulldayPrice != null ? m.fulldayPrice : null),
        prevClose: (m.chartPreviousClose != null ? m.chartPreviousClose : (m.previousClose != null ? m.previousClose : null)),
        cur: m.currency || 'USD',
        pre: (m.hasPrePostMarketData === true),
        at: new Date().toISOString()
      };
    }
  } catch (err) {
    body = { ok: false, sym: sym, code: 0, err: String(err).slice(0, 120) };
  }

  if (body.ok) {
    try { cache.put('q:' + sym, JSON.stringify(body), 50); } catch (err) {}
  }
  return body;
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o))
    .setMimeType(ContentService.MimeType.JSON);
}
