/**
 * 새로고침 제한 — PS 시세 프록시(앱스크립트 웹앱)에 2026-12-01 더한 부분.
 *
 * 이 파일은 "추가분만" 담은 조각이다. 실제 배포본은 PS 시세 프록시 프로젝트
 * (스크립트 ID 1Tz9-uB_BCbgro6zVoX374XgmPssbPLWB8vcvSmUPHpk2xPLsBVLfsZCk)의
 * Code.gs 안에 이 블록이 그대로 들어 있고,
 * doGet 의 `if (pq === 'hit') ...` 바로 아래에 아래 한 줄이 있다.
 *
 *   if (pq === 'rlimit') return rlTap_(String(p.d || ''));
 *
 * 같은 프로젝트의 다른 함수(json·fetchText·quote·pvHit2 등)를 그대로 쓴다.
 * 되살릴 때는 프로젝트의 Code.gs 를 열어 위 한 줄과 이 블록만 다시 넣으면 된다.
 * (저장소의 tools/yahoo-proxy.gs 는 2026-11-30 v1 초기본이라 지금 배포본과 다르다.)
 *
 * 부르는 법: {배포URL}?pq=rlimit&d=<기기 표식 — 영숫자·-·_ 32자 이내>
 * 응답: {ok:true, locked:false, n:3}  /  {ok:true, locked:true, remain:27, n:6}
 * 기록: CacheService(스크립트 캐시)에만. Firestore·스크립트 속성·시트에 아무것도 쓰지 않는다.
 *       키 TTL 90초 — 최근 60초 창 값만 담기므로 1분 남짓이면 저절로 사라진다.
 */

var RL_WINDOW = 60000, RL_MAX = 6, RL_KEY = 'rl:', RL_TTL = 90;

function rlTap_(d) {
  var dev = String(d || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  if (!dev) return json({ ok: true, locked: false, n: 0, note: 'no device' });
  var now = Date.now();
  var key = RL_KEY + dev;
  var cache = CacheService.getScriptCache();
  var lock = null, got = false;
  try { lock = LockService.getScriptLock(); got = lock.tryLock(1500); } catch (e) { got = false; }
  try {
    var arr = [];
    try { var raw = cache.get(key); if (raw) { var j = JSON.parse(raw); if (j && j.length) arr = j; } } catch (e) { arr = []; }
    var win = [];
    for (var i = 0; i < arr.length; i++) { var t = Number(arr[i]); if (isFinite(t) && t > 0 && now - t < RL_WINDOW) win.push(t); }
    win.sort(function (a, b) { return a - b; });
    var n = win.length;
    if (n >= RL_MAX) {
      /* 잠금 — 이 호출은 세지 않는다. 가장 오래된 1건이 60초를 지나면 풀린다. */
      var remain = Math.max(1, Math.ceil((win[0] + RL_WINDOW - now) / 1000));
      return json({ ok: true, locked: true, remain: remain, n: n });
    }
    if (got) {
      win.push(now);
      if (win.length > 12) win = win.slice(win.length - 12);
      try { cache.put(key, JSON.stringify(win), RL_TTL); } catch (e) {}
      n = win.length;
    }
    return json({ ok: true, locked: false, n: n });
  } catch (e) {
    return json({ ok: true, locked: false, n: 0, note: 'pass' });
  } finally {
    if (got && lock) { try { lock.releaseLock(); } catch (e) {} }
  }
}
