/* JB AI DB 탭 (2026-12-04) — 우리가 만든 DB(JBAIDB)의 현황 화면을 그대로 건다.
 *
 *   사장님 지시(2026-12-04 22:47): 두 번째 탭을 'JB AI DB'로, 게시판은 자비스 베이비 안으로.
 *   실제로 살아 있는 화면: 베이비 서버의 JBAIDB 대시보드 + /api/db (영상·프레임·샘플·원장 수치).
 *
 *   원칙
 *     - 새 화면을 만들지 않는다. 있는 대시보드를 iframe 으로 그대로 보여 준다.
 *     - 주소는 assets/pos/jbaidb.json 한 곳에서 읽는다(터널이 바뀌면 그 파일만 고친다).
 *     - 대시보드는 CORS 헤더를 주지 않아 github.io 에서 /api/db 를 직접 읽을 수 없다.
 *       그래서 수치는 대시보드 안에서 보여 주고, 이 화면은 '연결됐는지'만 확인한다
 *       (mode:'no-cors' — 응답이 오면 연결, 안 오면 연결 안 됨. 값을 지어내지 않는다).
 */

const CFG_URL = new URL('./jbaidb.json', import.meta.url);
const PROBE_MS = 8000;

function hhmm(d) {
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getHours()) + ':' + p(d.getMinutes());
}

export function createJbaidb(o) {
  o = o || {};
  const $ = (id) => document.getElementById(id);
  const frame = $(o.frame || 'dbframe');
  const box = $(o.box || 'dbbox');
  const stat = $(o.status || 'dbstat');
  const retry = $(o.retry || 'dbretry');
  const links = [$(o.link || 'dblink'), $(o.link2 || 'dblink2')].filter(Boolean);
  if (!frame || !stat) return null;

  let base = '';
  let loaded = false;
  let busy = false;

  function say(txt, bad) {
    stat.textContent = txt;
    stat.classList.toggle('bad', !!bad);
  }

  function setLinks(u) {
    links.forEach(function (a) {
      if (!u) { a.removeAttribute('href'); return; }
      a.href = u;
    });
  }

  function probe(u) {
    /* no-cors: 응답이 오면 resolve(내용은 못 읽는다), 연결이 안 되면 reject */
    return new Promise(function (resolve) {
      const ctl = typeof AbortController === 'function' ? new AbortController() : null;
      const t = setTimeout(function () { if (ctl) ctl.abort(); }, PROBE_MS);
      fetch(u + '/api/db?_=' + Date.now(), {
        mode: 'no-cors', cache: 'no-store',
        signal: ctl ? ctl.signal : undefined,
      }).then(function () {
        clearTimeout(t); resolve({ ok: true });
      }).catch(function (e) {
        clearTimeout(t);
        resolve({
          ok: false,
          why: e && e.name === 'AbortError'
            ? '응답이 ' + Math.round(PROBE_MS / 1000) + '초 안에 오지 않았습니다'
            : '주소에 연결하지 못했습니다',
        });
      });
    });
  }

  async function check(force) {
    if (busy) return;
    busy = true;
    if (retry) retry.disabled = true;
    say('연결 확인 중…', false);
    try {
      if (!base) {
        try {
          const r = await fetch(CFG_URL.href + '?x=' + Date.now(), { cache: 'no-store' });
          const j = await r.json();
          base = String((j && j.base) || '').replace(/\/+$/, '');
        } catch (e) { base = ''; }
      }
      if (!base) {
        if (box) box.classList.add('hide');
        setLinks('');
        say('연결 안 됨 — 주소 설정(jbaidb.json)을 읽지 못했습니다 · ' + hhmm(new Date()), true);
        return;
      }
      setLinks(base + '/');
      const r = await probe(base);
      if (r.ok) {
        if (box) box.classList.remove('hide');
        if (!loaded) { frame.src = base + '/'; loaded = true; }
        else if (force) { frame.src = base + '/'; }
        say('연결됨 — JBAIDB 화면 · ' + hhmm(new Date()) + ' 확인', false);
      } else {
        if (box) box.classList.add('hide');
        say('연결 안 됨 — ' + r.why + ' · ' + hhmm(new Date()) + ' 확인', true);
      }
    } finally {
      busy = false;
      if (retry) retry.disabled = false;
      try { if (o.ready) o.ready(); } catch (e) {}
    }
  }

  if (retry) retry.addEventListener('click', function () { check(true); });
  check(false);

  return { check: check };
}
