/* ============================================================================
   PARIS STUDIO — 공통 모듈 (assets/ps/core.js)
   ----------------------------------------------------------------------------
   단위를 정한 근거: 카카오 SDK for JavaScript 는
     · Kakao(공통 모듈: init / isInitialized / VERSION)
     · 서비스 모듈(Kakao.Auth · Kakao.Share · Kakao.API · Kakao.Channel …)
   로 나뉘고, 서비스 모듈에는 화면에 붙이는 API(Kakao.Share.createDefaultButton
   = container 를 주면 버튼을 만들어 끼운다)와 동작만 하는 API(sendDefault)가 같이 있다.
   https://developers.kakao.com/sdk/reference/js/release/Kakao.html
   https://developers.kakao.com/sdk/reference/js/release/Kakao.Share.html

   이 사이트의 표준도 같은 단위를 쓴다.
     1) 공통 모듈  assets/ps/core.js      — 초기화, 숫자·시각 서식, JSON 받기, DOM 쓰기
     2) 서비스 모듈 assets/pos/*.js       — 한 가지 일만 하는 계산/통신(자리·신호·시세)
     3) 화면 모듈   assets/ps/share.js    — 만들어서 화면에 끼우는 데까지 책임지는 부품

   규칙: 서비스·화면 모듈은 전역을 읽지 않는다. 필요한 값은 create({...}) 로 받는다.
   (전역을 읽으면 페이지마다 다른 값이 섞여 '같은 오류'가 다시 난다.)
   ========================================================================== */

export const VERSION = '1.0.0';

/* ── 초기화 ── 카카오의 Kakao.init(appKey) 처럼 한 번만 부른다. */
let CFG = null;

export function init(cfg) {
  CFG = Object.assign({ name: 'paris-studio' }, CFG || {}, cfg || {});
  return CFG;
}
export function isInitialized() { return !!CFG; }
export function config(key) { return key == null ? CFG : (CFG || {})[key]; }

/* ── 숫자 서식 ── 시장 표기: 1달러 미만은 넷째 자리, 그 이상은 둘째 자리 */
export const num = (v, n = 2) => Number(v).toFixed(n);
export const decOf = (v) => (Math.abs(Number(v) || 0) < 1 ? 4 : 2);
/* 자리만 채운다 — 반올림도, 끝자리 0 떼기도 하지 않는다(0.9 → 0.9000) */
export const dec4 = (v) => {
  const d = decOf(v);
  const t = Number(v).toFixed(d + 2);
  const i = t.indexOf('.');
  return i < 0 ? t : t.slice(0, i + d + 1);
};
/* 부호 붙인 숫자: sgn(6.60) → '+6.6', sgn(-9.9) → '−9.9' */
export const sgn = (v, n) => (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), n === undefined ? 1 : n);

/* ── 시각 ── ISO(나노초 소수점 포함)을 밀리초로. 사파리는 9자리 소수를 못 읽는다. */
export function isoMs(iso) {
  if (!iso) return 0;
  const t = new Date(String(iso).replace(/(\.\d{3})\d+/, '$1')).getTime();
  return isNaN(t) ? 0 : t;
}
/* KST 'HH:MM' — Intl 이 시간대를 못 쓰는 환경은 UTC+9 고정(한국은 서머타임 없음) */
export function kstHHMM(t) {
  if (!t) return '';
  try {
    const s = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' }).format(new Date(t));
    if (s && /\d/.test(s)) return s;
  } catch (e) {}
  const d = new Date(t + 9 * 3600 * 1000);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}
export function agoText(t) {
  if (!t) return '';
  const m = Math.floor((Date.now() - t) / 60000);
  return m < 1 ? '방금' : m + '분 전';
}
/* 한국 날짜 YYYY-MM-DD — 기기 시간대와 무관하게 KST */
export function todayKst() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}

/* ── JSON 받기 ──
   같은 주소를 동시에 두 번 부르면 요청을 합친다(중복 요청 제거).
   cache:
     'no-store'   값이 조금이라도 낡으면 안 되는 것(Firestore 문서·시세)
     'revalidate' 자주 안 바뀌는 설정 파일 — 브라우저에 물어보고 안 바뀌었으면 304로 끝난다.
                  (예전엔 ?v=시각 으로 주소를 바꿔 매번 통째로 받았다)
     'default'    브라우저 캐시를 그대로 믿는다 */
const inflight = new Map();
export function loadJSON(url, opt) {
  const o = opt || {};
  const mode = o.cache || 'revalidate';
  const key = mode + ' ' + url;
  if (inflight.has(key)) return inflight.get(key);
  const init = mode === 'no-store' ? { cache: 'no-store' } : (mode === 'revalidate' ? { cache: 'no-cache' } : {});
  const p = fetch(url, init)
    .then((r) => { if (!r.ok) return { ok: false, status: r.status, data: null }; return r.json().then((d) => ({ ok: true, status: r.status, data: d })); })
    .catch(() => ({ ok: false, status: 0, data: null }))
    .then((res) => {
      if (o.keepSeconds) {
        store.set(key, { at: Date.now(), res: res });
      }
      inflight.delete(key);
      return res;
    });
  inflight.set(key, p);
  return p;
}
/* 마지막으로 잘 받은 값을 꺼낸다(네트워크가 끊겨도 화면을 비우지 않게) */
export function cachedJSON(url, key) {
  const v = store.get('revalidate ' + url);
  if (!v || !v.res) return null;
  if (key && Date.now() - v.at > key * 1000) return null;
  return v.res.ok ? v.res.data : null;
}

/* ── 저장소 ── 사생활 보호 모드·용량 초과로 던지는 예외를 한 곳에서 막는다 */
export const store = {
  get(k) { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  raw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  rawSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};

/* ── DOM 쓰기 ── 값이 그대로면 쓰지 않는다.
   같은 문자열을 다시 넣어도 브라우저는 그 노드를 새로 만들고 레이아웃을 다시 잡는다.
   시세 화면은 1분마다 여러 번 다시 그리므로 이 한 줄이 레이아웃 횟수를 크게 줄인다.
   ※ '이 노드에 마지막으로 쓴 값'을 따로 기억하지 않고 지금 DOM과만 비교한다 —
     다른 코드가 같은 노드에 직접 쓴 뒤에도 판단이 어긋나지 않게. */
export function setText(node, text) {
  if (!node) return false;
  const v = String(text == null ? '' : text);
  if (node.textContent === v) return false;
  node.textContent = v;
  return true;
}
export function setHTML(node, html) {
  if (!node) return false;
  const v = String(html == null ? '' : html);
  if (node.innerHTML === v) return false;
  node.innerHTML = v;
  return true;
}
export function toggle(node, cls, on) {
  if (!node) return false;
  const has = node.classList.contains(cls);
  if (has === !!on) return false;
  node.classList.toggle(cls, !!on);
  return true;
}
/* 프레임당 한 번만 그린다 — 연달아 들어오는 갱신(시세·기준가·조회수)을 한 번의 그림으로 합친다 */
export function createFrameQueue(run) {
  let queued = false;
  return function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; run(); });
  };
}
