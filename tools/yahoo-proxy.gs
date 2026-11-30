/**
 * PARIS — 시세 프록시 (Apps Script)  2026-11-30
 *
 * 왜 필요한가: 야후·나스닥 주가 API 는 CORS 헤더를 주지 않아 브라우저가 직접 못 부른다.
 * 이 웹앱이 구글 서버에서 대신 받아 JSON 으로 넘긴다.
 *
 * 부르는 법:
 *   <웹앱 URL>?pq=price&syms=SLS,BRAI   → 야후(정규장 종가 + 오버나이트 fullday)
 *   <웹앱 URL>?pq=nasdaq&syms=SLS,BRAI  → 나스닥 마지막 체결가 + 체결 시각(프리마켓 포함, 가장 새 값)
 *
 * pq=nasdaq 돌려주는 값: { ok, sym, price, ts: 'Nov 30, 2026 5:49 AM ET', status, at }
 *   대시보드는 나스닥이 값을 주면 그 값을 쓴다(야후 프록시는 프리마켓 값을 12분쯤 늦게 준다 — 2026-11-30 확인).
 */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var mode = String(p.pq || 'price');
  if (mode !== 'price' && mode !== 'nasdaq') {
    return out({ ok: true, service: 'paris-quote-proxy', hint: 'pq=price|nasdaq&syms=SLS,BRAI' });
  }
  var raw = String(p.syms || p.sym || '').toUpperCase().split(',');
  var syms = [];
  for (var i = 0; i < raw.length; i++) {
    var s = raw[i].replace(/[^A-Z0-9.\-]/g, '');
    if (s && syms.indexOf(s) < 0) syms.push(s);
  }
  if (!syms.length) return out({ ok: false, err: 'no symbol' });

  var fn = (mode === 'nasdaq') ? nasdaqFor : priceFor;
  if (syms.length === 1) return out(fn(syms[0]));

  /* 여러 종목은 한 번에 — 화면이 4번 부르지 않게(앱스크립트 동시 실행 한도·속도) */
  var list = {}, okAny = false;
  for (var j = 0; j < syms.length; j++) {
    var b = fn(syms[j]);
    list[syms[j]] = b;
    if (b && b.ok) okAny = true;
  }
  return out({ ok: okAny, list: list, at: new Date().toISOString() });
}

var UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

/* 나스닥 — 마지막 체결가와 체결 시각. 프리마켓·정규장 모두 새 값이 온다. */
function nasdaqFor(sym) {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('n:' + sym);
  if (hit) {
    try { return JSON.parse(hit); } catch (err) {}
  }

  var body;
  try {
    var r = UrlFetchApp.fetch('https://api.nasdaq.com/api/quote/' + encodeURIComponent(sym) + '/info?assetclass=stocks', {
      muteHttpExceptions: true,
      headers: {
        'User-Agent': UA,
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Origin': 'https://www.nasdaq.com',
        'Referer': 'https://www.nasdaq.com/'
      }
    });
    var code = r.getResponseCode();
    if (code !== 200) {
      body = { ok: false, sym: sym, code: code, err: 'upstream ' + code };
    } else {
      var j = JSON.parse(r.getContentText());
      var d = (j && j.data) || {};
      var pd = d.primaryData || {};
      var price = Number(String(pd.lastSalePrice == null ? '' : pd.lastSalePrice).replace(/[^0-9.]/g, ''));
      if (!isFinite(price) || price <= 0) {
        body = { ok: false, sym: sym, code: 200, err: 'no price' };
      } else {
        body = {
          ok: true, sym: sym, code: 200,
          price: price,
          ts: pd.lastTradeTimestamp || '',
          status: d.marketStatus || '',
          at: new Date().toISOString()
        };
      }
    }
  } catch (err) {
    body = { ok: false, sym: sym, code: 0, err: String(err).slice(0, 120) };
  }

  if (body.ok) {
    try { cache.put('n:' + sym, JSON.stringify(body), 20); } catch (err) {}
  }
  return body;
}

/* 야후 — 정규장 종가(regular)와 오버나이트 포함 최신가(fullday). 나스닥이 빠지는 종목의 보충용. */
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
        'User-Agent': UA,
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
      /* 1분봉 실제 체결가·시각 — meta 는 소수 둘째 자리로 반올림돼 1.5484 를 1.55 로 보여 준다.
         봉의 close 는 자리수가 살아 있어 '마지막 체결가'를 그대로 쓸 수 있다. */
      var lastP = null, lastT = null;
      try {
        var ts = (((res.timestamp || [])).slice()).reverse();
        var cl = ((((res.indicators || {}).quote || [])[0] || {}).close || []).slice().reverse();
        for (var q = 0; q < cl.length && q < ts.length; q++) {
          if (cl[q] != null && isFinite(cl[q])) { lastP = cl[q]; lastT = ts[q]; break; }
        }
      } catch (e2) {}
      body = {
        ok: true, sym: sym, code: 200,
        regular: (m.regularMarketPrice != null ? m.regularMarketPrice : null),
        fullday: (m.fulldayPrice != null ? m.fulldayPrice : null),
        prevClose: (m.chartPreviousClose != null ? m.chartPreviousClose : (m.previousClose != null ? m.previousClose : null)),
        cur: m.currency || 'USD',
        pre: (m.hasPrePostMarketData === true),
        last: lastP,
        lastAt: (lastT ? new Date(lastT * 1000).toISOString() : null),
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
