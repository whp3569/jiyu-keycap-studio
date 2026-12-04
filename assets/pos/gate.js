/* 현황판 인증 모듈 — 창구(?pq=auth) 하나로 비밀번호·데모·세션을 다룬다 (2026-12-02)
 *
 * 왜 모듈인가: 게이트(비밀번호 입력)·관리자 메뉴·교육용 데모가 페이지 안에 흩어져 있으면
 *   같은 일을 두 곳에서 하게 되고, 비밀번호를 바꿀 때 한쪽만 고쳐진다. 계산·통신·화면 부품은
 *   여기서만 하고, 페이지(다른 페이지 포함)는 이 모듈을 부르기만 한다.
 *
 * 다른 페이지가 그대로 쓰는 법:
 *   import { createGate } from '../assets/pos/gate.js?v=…';
 *   const GATE = createGate({ auth, authM, api: AUTH_URL, sha256,
 *                             viewerEmail, viewerUid, ownerHash });
 *   await GATE.enter(pin) / await GATE.reauth() / GATE.isAuthed() / GATE.isOwner()
 *   GATE.mountAdmin(el)   — 운영자에게만 관리 화면
 *
 * 값은 넘겨받은 것만 쓴다(페이지 전역을 읽지 않는다). 주소(api)·판정값(ownerHash)은 페이지가 넣는다.
 */

const SESS_KEY = 'ps_sess';     /* 세션 토큰 — sessionStorage 에만(기기 영구 저장 금지) */
const PIN_OLD = 'ps_pin';       /* 옛 버전이 남긴 평문 비밀번호 — 찾으면 지운다 */

export function createGate(o) {
  const auth = o.auth, authM = o.authM, api = o.api, sha256 = o.sha256;
  const viewerEmail = o.viewerEmail, viewerUid = o.viewerUid, ownerHash = o.ownerHash;
  const store = o.storage || window.sessionStorage;
  const $ = (id) => document.getElementById(id);

  let role = '';            /* '' | 'viewer' | 'owner' */
  let demo = false;         /* 서버(창구)가 알려 준 '교육용 데모' 상태 */
  let pinSet = false;
  let lastWhy = '';
  let onChangeRole = null, onChangeDemo = null;

  /* ── 세션 토큰 ── */
  function readSess() {
    try {
      const r = JSON.parse(store.getItem(SESS_KEY) || 'null');
      if (r && r.t && Number(r.e) > Date.now()) return r;
    } catch (e) {}
    return null;
  }
  function saveSess(t, e) { try { store.setItem(SESS_KEY, JSON.stringify({ t: String(t), e: Number(e) || 0 })); } catch (x) {} }
  function dropSess() { try { store.removeItem(SESS_KEY); } catch (x) {} }

  /* ── 창구 호출 ──
     6초 안에 답이 없으면 실패로 본다 — 영업 자리에서 버튼이 멈춘 것처럼 보이면 안 된다. */
  async function call(params) {
    const q = new URLSearchParams(Object.assign({ pq: 'auth' }, params)).toString();
    const ac = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const t = ac ? setTimeout(() => { try { ac.abort(); } catch (e) {} }, 6000) : 0;
    try {
      const r = await fetch(api + (api.indexOf('?') >= 0 ? '&' : '?') + q, { cache: 'no-store', signal: ac ? ac.signal : undefined });
      if (!r.ok) throw new Error('http ' + r.status);
      return await r.json();
    } finally { if (t) clearTimeout(t); }
  }

  async function idToken() {
    const u = auth && auth.currentUser;
    if (!u) return '';
    try { return await u.getIdToken(); } catch (e) { return ''; }
  }

  /* ── 비밀번호로 들어오기 ── */
  async function enter(pin) {
    const p = String(pin == null ? '' : pin).replace(/[^0-9]/g, '').slice(0, 4);
    if (p.length !== 4) return { ok: false, why: 'short' };
    let j = null;
    try { j = await call({ action: 'pin', pin: p }); } catch (e) { j = null; }
    if (j && !j.ok) {
      lastWhy = j.why || 'pin';
      /* 창구가 '비밀번호 틀림'이라고 하면 파이어베이스에 더 시도하지 않는다(시도 수 낭비). */
      if (j.why === 'pin' || j.why === 'auth') return { ok: false, why: j.why };
    }
    try {
      await authM.signInWithEmailAndPassword(auth, viewerEmail, 'psx-' + p + '-v');
    } catch (e) {
      const code = (e && e.code) || '';
      lastWhy = code;
      return { ok: false, why: code === 'auth/too-many-requests' ? 'many' : 'auth' };
    }
    /* 창구가 살아 있었으면 12시간 세션을 받아 둔다 — 다른 페이지도 다시 묻지 않는다. */
    if (j && j.ok) { saveSess(j.sess, j.exp); demo = !!j.demo; }
    lastWhy = '';
    return { ok: true, demo: demo, shared: !!(j && j.ok) };
  }

  /* ── 이 기기의 세션이 아직 살아 있는지 ── */
  async function reauth() {
    const s = readSess();
    if (!s) return false;
    try {
      const j = await call({ action: 'session', sess: s.t });
      if (!j || !j.ok) { dropSess(); return false; }
      demo = !!j.demo;
      return true;
    } catch (e) {
      return true;     /* 창구가 잠깐 죽어도, 아직 안 지난 세션이면 막지 않는다 */
    }
  }

  /* ── 지금 로그인한 사람이 누구인가 ── */
  async function syncRole(user) {
    let r = '';
    if (user) {
      if (user.uid === viewerUid) r = 'viewer';
      else if (user.email && (await sha256(String(user.email).toLowerCase())) === ownerHash) r = 'owner';
    }
    const changed = r !== role;
    role = r;
    if (changed && onChangeRole) { try { onChangeRole(role); } catch (e) {} }
    return role;
  }

  /* ── 운영자 구글 로그인 ── */
  async function ownerLogin() {
    if (!authM) return false;
    const p = new authM.GoogleAuthProvider();
    try { p.setCustomParameters({ prompt: 'select_account' }); } catch (e) {}
    const ua = navigator.userAgent || '';
    const inapp = /KAKAOTALK|Instagram|FBAN|FBAV|FBIOS|Line\/|NAVER\(inapp|DaumApps|Twitter|Snapchat/i.test(ua)
      || (/iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua)) || (/;\s*wv\)/i.test(ua));
    try {
      if (inapp) { await authM.signInWithRedirect(auth, p); return true; }
      await authM.signInWithPopup(auth, p);
      return true;
    } catch (e) {
      const code = (e && e.code) || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return false;
      try { await authM.signInWithRedirect(auth, p); return true; } catch (e2) {}
      return false;
    }
  }

  function signOut() {
    dropSess(); demo = false; role = '';
    try { authM && authM.signOut(auth); } catch (e) {}
  }

  /* ── 교육용 데모 ── */
  async function refreshDemo() {
    try {
      const j = await call({ action: 'state' });
      if (j && j.ok) { demo = !!j.demo; pinSet = !!j.pinSet; }
    } catch (e) { /* 창구가 죽어도 마지막 상태를 그대로 둔다 */ }
    return demo;
  }
  async function setDemo(on) {
    if (role !== 'owner') return { ok: false, why: 'owner' };
    let j = null;
    try { j = await call({ action: 'demo', on: on ? 1 : 0, id: await idToken() }); }
    catch (e) { return { ok: false, why: 'net' }; }
    if (j && j.ok) {
      demo = !!j.demo;
      if (onChangeDemo) { try { onChangeDemo(demo); } catch (e) {} }
    }
    return j || { ok: false, why: 'net' };
  }

  /* ── 비밀번호 바꾸기 (운영자만) ── */
  async function changePin(pin) {
    if (role !== 'owner') return { ok: false, why: 'owner' };
    const p = String(pin == null ? '' : pin).replace(/[^0-9]/g, '').slice(0, 4);
    if (p.length !== 4) return { ok: false, why: 'short' };
    let j = null;
    try { j = await call({ action: 'setpin', pin: p, id: await idToken() }); }
    catch (e) { return { ok: false, why: 'net' }; }
    if (j && j.ok) pinSet = true;
    return j || { ok: false, why: 'net' };
  }

  /* ── 원본 3단(가격·잔량) — 데모가 켜져 있고 세션이 살아 있을 때만 창구가 넘겨준다 ── */
  async function book(sym) {
    const s = readSess();
    if (!s || !demo) return null;
    try {
      const j = await call({ action: 'book', sym: String(sym || ''), sess: s.t });
      return (j && j.ok && j.book) ? j.book : null;
    } catch (e) { return null; }
  }

  /* ── 관리자 화면 (운영자에게만 붙는다) ── */
  function mountAdmin(el) {
    if (!el) return;
    el.innerHTML =
      '<p class="adm-h">관리자 <span id="admst">—</span></p>' +
      '<label class="adm-row"><input type="checkbox" id="admdemo"><span>교육용 데모 보이기</span></label>' +
      '<div class="adm-row"><input id="admpin" type="password" inputmode="numeric" maxlength="4" ' +
        'autocomplete="off" placeholder="새 비밀번호 4자리"><button id="admpinok" type="button">저장</button></div>' +
      '<p class="adm-msg" id="admmsg"></p>' +
      '<p class="adm-note">켜면 비밀번호로 들어온 사람 모두에게 교육용 캡처와 호가 원본 3단이 보입니다. ' +
        '끄면 예전처럼 운영자만 봅니다.</p>';
    const cb = $('admdemo'), inp = $('admpin'), ok = $('admpinok'), msg = $('admmsg'), st = $('admst');
    const say = (t, bad) => { if (msg) { msg.textContent = t || ''; msg.classList.toggle('bad', !!bad); } };
    const stat = () => { if (st) st.textContent = (demo ? '데모 켜짐' : '데모 꺼짐') + ' · ' + (pinSet ? '비밀번호 설정됨' : '비밀번호 미설정'); };
    stat();
    refreshDemo().then(() => { if (cb) cb.checked = demo; stat(); });
    if (cb) cb.addEventListener('change', async () => {
      cb.disabled = true; say('');
      const r = await setDemo(!!cb.checked);
      cb.disabled = false;
      if (!r.ok) { cb.checked = !cb.checked; say(r.why === 'net' ? '서버에 닿지 못했어요. 잠시 뒤 다시.' : '바꾸지 못했어요.', true); }
      else say(cb.checked ? '켰어요 · 지금 들어온 사람도 바로 봅니다.' : '껐어요 · 이제 운영자만 봅니다.');
      stat();
    });
    if (ok) ok.addEventListener('click', async () => {
      const v = String(inp.value || '').replace(/[^0-9]/g, '');
      if (v.length !== 4) { say('숫자 4자리를 넣어 주세요.', true); return; }
      ok.disabled = true; say('');
      const r = await changePin(v);
      ok.disabled = false;
      if (r.ok) { inp.value = ''; say('바꿨어요 · 다음부터 새 비밀번호로 들어옵니다.'); stat(); }
      else if (r.why === 'boot') say('먼저 현재 비밀번호로 한 번 들어와 주세요.', true);
      else if (r.why === 'net') say('서버에 닿지 못했어요. 잠시 뒤 다시.', true);
      else if (r.why === 'owner') say('운영자 로그인에서만 바꿀 수 있어요.', true);
      else say('바꾸지 못했어요(' + (r.why || '?') + ').', true);
    });
  }

  /* ── 게이트 화면(비밀번호 칸·구글 버튼) 연결 ── */
  function bindGate() {
    const pin = $('pin'), btn = $('pinbtn'), g = $('gbtn');
    const say = (t) => { const m = $('gmsg'); if (m) m.textContent = t || ''; };
    /* 2026-12-04 밤: 아이폰 사파리에서 4자리가 '입력되지 않는다'는 말 —
       type=password 가 숫자 키패드(inputmode)를 무시하거나, 들어온 글자가 숫자가 아니어서
       아무것도 안 찍힌 것처럼 보이는 경우가 있다. 그래서 칸은 text+inputmode 로 두고(가림은 CSS),
       ① 가림 속성을 모르는 브라우저는 password 로 되돌리고 ② 숫자만 남긴다. */
    try {
      if (pin && pin.type === 'text' && !(window.CSS && CSS.supports && CSS.supports('-webkit-text-security', 'disc'))) pin.type = 'password';
    } catch (e) {}
    if (pin) {
      const only = () => {
        const v = String(pin.value || '').replace(/[^0-9]/g, '').slice(0, 4);
        if (v !== pin.value) pin.value = v;
      };
      pin.addEventListener('input', only);
      pin.addEventListener('paste', () => setTimeout(only, 0));
      pin.addEventListener('focus', () => { try { pin.select(); } catch (e) {} });
      const box = pin.parentNode;      /* 칸 옆 빈 곳을 눌러도 칸에 커서가 가게 */
      if (box && box.addEventListener) box.addEventListener('click', (e) => {
        if (e.target === pin || (e.target && e.target.tagName === 'BUTTON')) return;
        try { pin.focus(); } catch (x) {}
      });
    }
    async function go() {
      const v = String(pin ? pin.value : '').replace(/[^0-9]/g, '');
      if (v.length !== 4) { say('숫자 4자리를 넣어 주세요.'); return; }
      say(''); if (btn) btn.disabled = true; if (pin) pin.disabled = true;
      const r = await enter(v);
      if (!r.ok) {
        say(r.why === 'many' ? '시도가 많았어요. 잠시(10분쯤) 뒤에 다시 해 주세요.' : '비밀번호가 맞지 않습니다.');
        if (pin) { pin.value = ''; pin.focus(); }
      } else {
        say('');
        if (pin) pin.value = '';     /* 들어간 뒤에는 칸을 비워 둔다(다시 로그아웃했을 때 보이지 않게) */
      }
      if (btn) btn.disabled = false; if (pin) pin.disabled = false;
    }
    if (btn) btn.addEventListener('click', go);
    if (pin) pin.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    if (g) g.addEventListener('click', async () => {
      g.disabled = true; say('');
      const r = await ownerLogin();
      if (!r) say('로그인을 마치지 못했어요. 한 번 더 눌러 주세요.');
      g.disabled = false;
    });
    /* 옛 버전이 이 기기에 남긴 평문 비밀번호는 여기서 지운다(마이그레이션). */
    try { localStorage.removeItem(PIN_OLD); } catch (e) {}
  }

  return {
    enter, reauth, syncRole, ownerLogin, signOut,
    refreshDemo, setDemo, changePin, book, mountAdmin, bindGate,
    isOwner: () => role === 'owner',
    isAuthed: () => !!role,
    role: () => role,
    demoOn: () => demo,
    pinSet: () => pinSet,
    session: () => readSess(),
    onChangeRole: (fn) => { onChangeRole = fn; },
    onChangeDemo: (fn) => { onChangeDemo = fn; }
  };
}
