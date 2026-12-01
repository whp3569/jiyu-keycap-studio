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
 * 응답: {ok:true, locked:false, n:3}  /  {ok:true, locked:true, remain:10, n:6}
 * 기록: CacheService(스크립트 캐시)에만. Firestore·스크립트 속성·시트에 아무것도 쓰지 않는다.
 *       키 TTL 90초 — 최근 60초 창 값만 담기므로 1분 남짓이면 저절로 사라진다.
 *          6번을 넘기면 10초 잠그고, 10초가 지나면 횟수를 처음부터 다시 센다.
 */

var RL_WINDOW = 60000, RL_MAX = 6, RL_KEY = 'rl:', RL_TTL = 90, RL_LOCK_MS = 10000;

function rlTap_(d) {
  var dev = String(d || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  if (!dev) return json({ ok: true, locked: false, n: 0, note: 'no device' });
  var now = Date.now();
  var key = RL_KEY + dev;
  var cache = CacheService.getScriptCache();
  var lock = null, got = false;
  try { lock = LockService.getScriptLock(); got = lock.tryLock(4000); } catch (e) { got = false; }
  try {
    var st = { t: [], until: 0 };
    try {
      var raw = cache.get(key);
      if (raw) {
        var j = JSON.parse(raw);
        if (j && typeof j === 'object') {
          if (j.t && j.t.length) st.t = j.t;
          st.until = Number(j.until) || 0;
        }
      }
    } catch (e) { st = { t: [], until: 0 }; }
    if (st.until && now < st.until) {
      /* 잠금 중 — 세지 않고, 끝나는 시각도 미루지 않는다 */
      return json({ ok: true, locked: true, remain: Math.max(1, Math.ceil((st.until - now) / 1000)), n: RL_MAX });
    }
    if (st.until && now >= st.until) { st.t = []; st.until = 0; }   /* 10초가 지났다 → 처음부터 다시 센다 */
    var win = [];
    for (var i = 0; i < st.t.length; i++) {
      var t = Number(st.t[i]);
      if (isFinite(t) && t > 0 && now - t < RL_WINDOW) win.push(t);
    }
    win.sort(function (x, y) { return x - y; });
    if (win.length >= RL_MAX) {
      st.t = win;
      st.until = now + RL_LOCK_MS;
      try { cache.put(key, JSON.stringify(st), RL_TTL); } catch (e) {}
      return json({ ok: true, locked: true, remain: Math.round(RL_LOCK_MS / 1000), n: win.length });
    }
    if (got) {
      win.push(now);
      if (win.length > 12) win = win.slice(win.length - 12);
      st.t = win;
      try { cache.put(key, JSON.stringify(st), RL_TTL); } catch (e) {}
    }
    return json({ ok: true, locked: false, n: win.length });
  } catch (e) {
    return json({ ok: true, locked: false, n: 0, note: 'pass' });
  } finally {
    if (got && lock) { try { lock.releaseLock(); } catch (e) {} }
  }
}
