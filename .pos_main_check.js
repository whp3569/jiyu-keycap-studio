
const HASH = '97c08bf6c0ffb61cfe20e9ac999ee822762dea6fe6a1d2f82767ffc97d4f1b5d';
const OWNER_HASH = 'ed05aa360a68567961fd00925c436a619e0e0fe2f1c6a43643d8e84ebad9d404';
const PROJECT = 'paris-studio-points';
/* 자동 시세: Apps Script 1분 트리거가 Firestore pospub/{ticker}.auto 에 매수호가를 쓴다.
   화면은 그 값을 먼저 쓰고, 3분 넘게 새로 안 바뀌었으면 자동값을 쓰지 않는다.
   ※ 화면은 서버(앱스크립트)를 부르지 않는다 — 1분 트리거가 적어 둔 값만 읽는다.
     보는 사람 수만큼 실행이 늘던 ?pq=tick 호출은 2026-11-30에 없앴다. */
const AUTO_FRESH_MS = 3 * 60 * 1000;
const VIEWER_UID = 'lQojZECrOcgP8aX7njOXKml2zkJ3';
const VIEWER_EMAIL = 'share-viewer@paris-studio-points.firebaseapp.com';
/* 신호 임계값 T(%) — research/threshold-2026-11-30.md 권고값.
   T = max(1.5×스프레드%, 0.2×최근10일 일중범위 중앙값%, 1%).
   data/pos.config.json 의 sig.t 로 덮어쓸 수 있다(배포 없이 값을 바꾸려면 그 파일). */
const SIG_T = { brai: 2.0, sls: 2.5, aixi: 8.0, crmn: 8.5 };
/* 신호 점수 상한 E(점) — research/signal-accuracy-2026-11-30.md 실측에서 기준가 괴리만으로는
   3분 뒤 방향 적중이 기본값과 구분되지 않았다(매도 +0~3%p, 매수 0). 그래서 98% 같은 큰 숫자 대신
   50±E 로 묶는다. data/pos.config.json 의 sig.edge · sig.dead 로 배포 없이 조정할 수 있다. */
const SIG_EDGE = { sell: 4.0, buy: 4.0 };
const SIG_DEAD = 2;   /* |점수−50| 이 이보다 작으면 중립 */
const T = { brai: { sym: 'BRAI' }, sls: { sym: 'SLS' }, crmn: { sym: 'CRMN' }, aixi: { sym: 'AIXI' } };

const $ = (id) => document.getElementById(id);
const hex = (b) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = (s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(hex);
const num = (v, n = 2) => Number(v).toFixed(n);
/* 끝의 0을 떼고 보여 준다 — 1.5484는 그대로, 1.5500은 1.55로. 소수 자리는 값이 작을수록 늘린다. */
const numt = (v, n = 2) => { const s = Number(v).toFixed(n); return s.indexOf('.') >= 0 ? s.replace(/0+$/, '').replace(/\.$/, '') : s; };
const decOf = (v) => (Math.abs(Number(v) || 0) < 10 ? 4 : 2);
const fsUrl = (p) => `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${p}`;
const dbl = (f) => f ? Number(f.doubleValue ?? f.integerValue) : null;

let fb = null, user = null, token = '', sel = 'brai', timer = null;
let userPicked = false, sorting = false;   /* 사장님이 직접 탭을 고르기 전에는 맨 왼쪽(매수 우위 1위)을 골라 둔다 */
const S = { quotes: {}, pubs: {}, poss: {}, manual: {}, sigT: Object.assign({}, SIG_T),
  sigEdge: Object.assign({}, SIG_EDGE), sigDead: SIG_DEAD,
  localPos: {}, spareProxy: '', spare: {}, refreshSec: 60, logAll: false, calcOpen: false, isOwner: false,
  priceProxy: 'https://script.google.com/macros/s/AKfycbyEItMAVKBbZF92yDHe_1MvWZr2z4m00Uo2JO0lJnyGDYMI5kT_kIfmEUGNuAn-MiKDIw/exec',
  priceFallback: '',
  /* 조회수는 앱스크립트(?pq=hit)에만 있다 — 시세 프록시를 바꿔도 이 주소는 그대로 둔다 */
  hitProxy: 'https://script.google.com/macros/s/AKfycbyEItMAVKBbZF92yDHe_1MvWZr2z4m00Uo2JO0lJnyGDYMI5kT_kIfmEUGNuAn-MiKDIw/exec' };   /* 시세 프록시 기본값 — data/pos.config.json 의 price.proxy 가 있으면 그것을 쓴다 */
const SIGOBS = {};   /* 이 기기에서 본 신호 표본(적중률 실측용) */

function setSel(t, push) {
  sel = (t === 'eng' || T[t]) ? t : 'brai';
  [...document.querySelectorAll('#tabs button')].forEach(b => b.classList.toggle('on', b.dataset.t === sel));
  paintTabs();
  const isEn = sel === 'eng';
  const sv = $('stockview'), ev = $('engview');
  if (sv) sv.classList.toggle('hide', isEn);
  if (ev) ev.classList.toggle('hide', !isEn);
  if (isEn) renderWords();
  if (push !== false) history.replaceState(null, '', '#' + sel);
  loadTabLogs();
  paint();
}

(async function boot() {
  /* 조회수는 로그인·게이트를 기다리지 않는다: 저장해 둔 값으로 즉시 그리고, 서버 값은 오는 대로 덮는다 */
  hitPaintFromCache();
  hitFromFs();     /* Firestore 사본이 있으면 앱스크립트를 기다리지 않고 바로 그린다 */
  hitCount();
  const k = new URLSearchParams(location.search).get('k') || '';
  const keyOk = !!k && (await sha256(k)) === HASH;
  /* 잠금 키가 없어도 비밀번호로 들어올 수 있다. 키가 새어 나가지 않게 공유 링크에는 키를 넣지 않는다. */
  if (!keyOk) {
    const kl = document.querySelector('.keyline');
    if (kl) kl.remove();
  }
  if (keyOk) {
  const kt = $('keytxt');
  if (kt) kt.textContent = k;
  const kc = $('keycopy');
  if (kc) kc.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(k); } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = k; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e2) {}
      ta.remove();
    }
    kc.textContent = '복사됨';
    setTimeout(() => { kc.textContent = '복사'; }, 1500);
  });
  }
  /* 게이트 화면 처리: "이 기기에서 이미 들어왔는가" 하나로만 결정한다.
     - 처음이면 바로 게이트
     - 들어온 적이 있으면 '불러오는 중'을 보여 주고, 20초 안에 인증이 살아나면 그대로 화면
     - 그 안에 안 되면 게이트  (인증 복원이 늦으면 로그인한 사람까지 튕겨내던 문제 수정) */
  /* SDK·설정을 못 받아오면 영원히 '불러오는 중'에 머무르지 않게 잡아 준다 */
  const authP = loadAuth().catch(function (e) {
    console.warn('auth load failed', e);
    try { gateMsg('연결이 늦어요. 화면을 다시 열어 주세요.'); } catch (_) {}
  });     /* 계정 설정·SDK 불러오기를 먼저 띄운다(아래 pos 설정과 동시에) */
  const seenBefore = (function () {
    try { return sessionStorage.getItem('ps_ok') === '1' || localStorage.getItem('ps_ok') === '1'; }
    catch (e) { return false; }
  })();
  /* 들어온 적이 있으면 빈 '불러오는 중' 대신 저장된 값을 먼저 띄운다(새로고침·당겨서 새로고침 때 흰 화면 대기 제거).
     인증이 늦어도 보던 화면이 그대로 있고, 값은 곧 새로 받은 값으로 덮인다. */
  if (seenBefore) {
    /* 들어온 적이 있으면 대기 화면을 아예 거치지 않는다: 저장된 값이 있으면 그대로 그리고, 없으면 빈 값으로 띄운 뒤 채운다 */
    show('view');
    try { if (loadCache()) paint(); } catch (e) {}
  } else {
    show('gate');
  }
  /* 18초가 지나도 화면이 안 떴으면(인증 복원이 끝내 안 됨) 게이트로 넘긴다 */
  setTimeout(function () {
    try {
      const v = $('view'), gt = $('gate');
      if (v && v.classList.contains('hide') && gt && gt.classList.contains('hide')) gateMsg('연결이 늦어요. 화면을 다시 열어 주세요.');
    } catch (e) {}
  }, 18000);

  try {
    const c = await fetch('../data/pos.config.json?v=3', { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
    if (c && c.refresh_sec) S.refreshSec = c.refresh_sec;
    if (c && (c.spareProxy || c.spare_proxy)) S.spareProxy = String(c.spareProxy || c.spare_proxy);
    if (c && c.sig && c.sig.t) for (const k in c.sig.t) {
      const v = Number(c.sig.t[k]);
      if (T[k] && v > 0) S.sigT[k] = v;
    }
    if (c && c.sig && c.sig.edge) {
      const es = Number(c.sig.edge.sell), eb = Number(c.sig.edge.buy);
      if (es >= 0 && es <= 20) S.sigEdge.sell = es;
      if (eb >= 0 && eb <= 20) S.sigEdge.buy = eb;
    }
    if (c && c.sig) {
      const dl = Number(c.sig.dead);
      if (dl >= 0 && dl <= 10) S.sigDead = dl;
    }
    /* 설정 파일이 낡은(죽은) 옛 프록시를 가리키면 기본값을 유지한다 */
    if (c && c.price && c.price.proxy && String(c.price.proxy).indexOf('AKfycbzF3') < 0) S.priceProxy = String(c.price.proxy).trim();
    /* 예비 서버가 죽으면 앱스크립트로 조용히 돌아간다(화면에는 그대로 값이 뜬다) */
    if (c && c.price && c.price.fallback) S.priceFallback = String(c.price.fallback).trim();
  } catch (e) {}
  loadManualAll();
  loadLocalPos();
  setSel((location.hash || '#brai').slice(1), false);
  window.addEventListener('hashchange', () => setSel(location.hash.slice(1), false));
  [...document.querySelectorAll('#tabs button')].forEach(b => b.addEventListener('click', () => { userPicked = true; setSel(b.dataset.t); }));
  kickQuotes();                 /* 시세도 로그인과 무관하게 미리 받아 둔다 */
  await authP;
})();

function show(which) { for (const id of ['load', 'bad', 'gate', 'view']) $(id).classList.toggle('hide', id !== which); }
const LBL = { brai: 'BRAI', sls: 'SLS', crmn: 'CRMN', aixi: 'AIXI', eng: '\uC601\uC5B4' };
function paintTabs() {
  [...document.querySelectorAll('#tabs button')].forEach(b => {
    const t = b.dataset.t, s = t === 'eng' ? null : tabDev(t);
    b.textContent = (LBL[t] || t) + (s === null ? '' : ' ' + s.toFixed(2));
    b.classList.remove('buyt', 'sellt', 'engt');
    if (t === 'eng' || s === null || s === 50) b.classList.add('engt');
    else b.classList.add(s < 50 ? 'buyt' : 'sellt');
  });
}

/* ── 탭 순서: 매수 우위가 센 종목을 왼쪽부터 ──
   정렬 키 = 매수 우위 원점수 = 50 − sign(d)×g (소수 그대로). 높을수록 매수 쪽.
   ※ 화면이 보여 주는 dev(정수·중립 폭 ±2 안이면 50)는 정렬에 쓰지 않는다.
     dev 로 줄을 세우면 네 종목이 다 '중립 50'이 되어 순서가 영영 안 바뀐다(2026-11-30 실사용 확인).
     판정 문구('중립' 등)은 그대로 dev — 정렬에만 원점수를 쓴다. 낡은 호가 반감(stale)은 g 에 이미 반영됨.
   시세·문서가 갱신되어 화면을 다시 그릴 때마다 순서를 다시 매긴다(통화 중 요청: 계속 바뀌어도 된다).
   · 선택된 탭(class="on")과 화면 내용은 그대로 — 버튼 요소만 옮기고 상태는 건드리지 않는다
   · 점수가 같은·모르는 종목은 지금 순서 유지(안정 정렬), 값이 하나도 없으면(로그인 전·기준가 없음) 손대지 않는다
   · 순서가 실제로 달라졌을 때만 DOM 을 만진다(같은 순서로 다시 붙이면 깜빡임) */
function tabDev(k) {
  const sg = sigOf(k, cur(k), (S.pubs[k] || {}).ref || null);
  if (!sg) return null;                        /* 매도호가가 없어 점수를 못 내면 표시하지 않는다 */
  return sg.raw;                               /* 중립 폭에 뭉개기 전 원값 — 순서가 멈추지 않게 */
}
/* 정렬용: 0~100 축 그대로 (작을수록 매수라 왼쪽) */
function tabBuy(k) { return tabDev(k); }
function sortTabs() {
  const box = $('tabs');
  if (!box || sorting) return;
  const btns = [...box.querySelectorAll('button')];
  const eng = btns.filter(b => b.dataset.t === 'eng')[0] || null;
  const rows = btns.filter(b => b !== eng).map((b, i) => ({ b, i, s: tabBuy(b.dataset.t) }));
  if (!rows.some(r => r.s !== null)) return;      /* 값이 없으면 기존 순서 그대로 */
  const want = rows.map(r => ({ b: r.b, i: r.i, s: r.s === null ? 50 : r.s }))
    .sort((a, b) => (a.s - b.s) || (a.i - b.i)).map(r => r.b);
  if (eng) want.push(eng);                        /* '영어'는 정렬 대상 아님 · 항상 맨 오른쪽 */
  const now0 = [...box.querySelectorAll('button')];
  if (now0.length === want.length && want.every((b, i) => b === now0[i])) return;   /* 이미 맞음 */
  for (const b of want) box.appendChild(b);       /* 요소를 옮기기만 한다 — 선택·리스너 그대로 */
  /* 아직 직접 고른 적이 없으면 맨 왼쪽(=매수 우위 1위)을 선택해 둔다. 순서와 선택이 따로 놀지 않게. */
  if (!userPicked) {
    const first = want.filter(b => b.dataset.t !== 'eng')[0];
    if (first && sel !== first.dataset.t) {
      sorting = true;
      try { setSel(first.dataset.t, false); } finally { sorting = false; }
    }
  }
}

async function loadAuth() {
  const cfg = await fetch('../data/account.config.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!cfg || !cfg.firebase || !cfg.firebase.apiKey) return gateMsg('로그인 설정을 읽지 못했어요.');
  const ver = cfg.sdk || '10.12.2';
  const base = 'https://www.gstatic.com/firebasejs/' + ver + '/';
  const [appM, authM] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js')]);
  let app; try { app = appM.getApp(); } catch (e) { app = appM.initializeApp(cfg.firebase); }
  const auth = authM.getAuth(app);
  try { await authM.setPersistence(auth, authM.browserLocalPersistence); } catch (e) {}
  try { auth.languageCode = 'ko'; } catch (e) {}
  fb = { auth, authM };
  authM.getRedirectResult(auth).catch(() => {});
  authM.onAuthStateChanged(auth, (u) => { user = u; onUser(); });
  on('gbtn', 'click', signIn);
  on('pinbtn', 'click', signInPin);
  on('pin', 'keydown', (e) => { if (e.key === 'Enter') signInPin(); });
  /* 로그아웃: 이 기기의 '들어온 적 있음' 표시까지 지운다.
     표시만 남으면 다시 열 때 저장된 비밀번호로 조용히 재입장해 버려 로그아웃이 안 된 것처럼 보였다. */
  on('out', 'click', () => {
    try { sessionStorage.removeItem('ps_ok'); localStorage.removeItem('ps_ok'); localStorage.removeItem('ps_pin'); } catch (e) {}
    gateMsg('');
    try { Promise.resolve(authM.signOut(auth)).catch(() => {}); } catch (e) {}
  });
  /* '사이트 공유'(id=siteshare)는 아래 별도 스크립트에서 처리한다. 여기 있던 옛 sharebtn 처리는 id가 바뀌어 null 참조로 아래 버튼 연결까지 끊고 있어 제거했다. */
  on('refsave', 'click', () => saveRef(false));
  on('possave', 'click', savePos);
  on('sig', 'click', (e) => {
    const t = e.target;
    if (t && t.closest && t.closest('.qbtn')) {
      S.calcOpen = !S.calcOpen;
      $('calc').classList.toggle('on', S.calcOpen);
    }
  });
  on('refresh', 'click', hardRefresh);
  on('manok', 'click', saveManualNow);
  on('more', 'click', () => { S.logAll = !S.logAll; loadTabLogs(); });
  on('manin', 'keydown', (e) => { if (e.key === 'Enter') saveManualNow(); });
  on('auto', 'click', () => saveRef(true));
}

function on(id, ev, fn) { const el = $(id); if (el) el.addEventListener(ev, fn); }

function gateMsg(t) { show('gate'); $('gmsg').textContent = t || ''; }

async function signInPin() {
  const el = $('pin'), btn = $('pinbtn');
  const pin = String(el.value || '').replace(/[^0-9]/g, '').slice(0, 4);
  if (pin.length !== 4) { gateMsg('숫자 4자리를 넣어 주세요.'); return; }
  gateMsg(''); btn.disabled = true; el.disabled = true;
  try {
    await fb.authM.signInWithEmailAndPassword(fb.auth, VIEWER_EMAIL, 'psx-' + pin + '-v');
    try { localStorage.setItem('ps_pin', pin); } catch (e) {}
  } catch (e) {
    const code = (e && e.code) || '';
    gateMsg(code === 'auth/too-many-requests' ? '시도가 많았어요. 잠시(10분쯤) 뒤에 다시 해 주세요.' : '비밀번호가 맞지 않습니다.');
    el.value = '';
  } finally {
    setTimeout(() => { btn.disabled = false; el.disabled = false; el.focus(); }, 1000);
  }
}

async function signIn() {
  gateMsg('');
  const b = $('gbtn'); b.disabled = true;
  const p = new fb.authM.GoogleAuthProvider();
  try { p.setCustomParameters({ prompt: 'select_account' }); } catch (e) {}
  const ua = navigator.userAgent || '';
  const inapp = /KAKAOTALK|Instagram|FBAN|FBAV|FBIOS|Line\/|NAVER\(inapp|DaumApps|Twitter|Snapchat/i.test(ua)
    || (/iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua)) || (/;\s*wv\)/i.test(ua));
  try {
    if (inapp) { await fb.authM.signInWithRedirect(fb.auth, p); return; }
    await fb.authM.signInWithPopup(fb.auth, p);
  } catch (e) {
    const code = (e && e.code) || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
    try { await fb.authM.signInWithRedirect(fb.auth, p); return; } catch (e2) {}
    gateMsg('로그인을 마치지 못했어요. 한 번 더 눌러 주세요.');
  } finally { b.disabled = false; }
}

async function onUser() {
  if (!user) {
    let ok = false, pin = '';
    try { ok = sessionStorage.getItem('ps_ok') === '1' || localStorage.getItem('ps_ok') === '1'; pin = localStorage.getItem('ps_pin') || ''; } catch (e) {}
    /* 이 기기에서 한 번 들어왔고 비밀번호를 저장해 두었으면, 세션이 끊겨도 조용히 다시 연다 */
    if (ok && pin && pin.length === 4 && fb) {
      try {
        await fb.authM.signInWithEmailAndPassword(fb.auth, VIEWER_EMAIL, 'psx-' + pin + '-v');
        return;
      } catch (e) {}
    }
    /* 들어온 적은 있지만 자동 재입장이 안 됐다(세션 만료, 비밀번호를 저장하지 않은 기기 등).
       예전에는 여기서 그냥 return 해서 값이 빈 현황판에 갇혔다(자동 갱신도 안 되고 게이트로도 못 감).
       빈 화면 대신 게이트로 보낸다 — 비밀번호를 넣으면 바로 열린다. */
    if (ok) {
      gateMsg(fb ? '다시 들어와 주세요. 비밀번호를 넣으면 바로 열립니다.' : '연결이 늦어요. 화면을 다시 열어 주세요.');
      return;
    }
    show('gate'); try { sessionStorage.removeItem('ps_ok'); } catch (e) {} return;
  }
  try { sessionStorage.setItem('ps_ok', '1'); localStorage.setItem('ps_ok', '1'); } catch (e) {}
  const isOwner = (await sha256(String(user.email || '').toLowerCase())) === OWNER_HASH;
  const isViewer = user.uid === VIEWER_UID;
  S.isOwner = isOwner;
  if (!isOwner && !isViewer) {
    show('gate');
    $('gbtn').classList.add('hide');
    $('gmsg').textContent = '이 계정으로는 볼 수 없어요.';
    if (!$('otheracc')) {
      const o = document.createElement('button');
      o.id = 'otheracc'; o.className = 'gbtn'; o.textContent = '다른 계정으로';
      o.onclick = () => { fb.authM.signOut(fb.auth); location.reload(); };
      $('gate').appendChild(o);
    }
    return;
  }
  show('view');
  if (loadCache()) {
    paint();
    const n = $('mnote');
    if (n) { n.textContent = '저장된 값 · 새 값 불러오는 중'; n.classList.remove('hide'); }
  }
  /* 시세·공개값(tick)은 토큰이 필요 없다 → 토큰을 기다리지 않고 먼저 띄운다.
     포지션 문서(loadPos)는 토큰이 나오는 대로 옆에서 같이 받는다. */
  const tickP = tick();
  token = await user.getIdToken();
  const posP = loadPos();
  await Promise.all([tickP, posP]);
  paint();      /* 포지션 값까지 다 온 뒤 한 번 더 그린다 */
  if (!timer) timer = setInterval(tick, Math.max(30, S.refreshSec) * 1000);
}

async function readDoc(path, tok) {
  try {
    const r = await fetch(fsUrl(path), tok ? { headers: { Authorization: 'Bearer ' + tok } } : undefined);
    if (!r.ok) return null;
    const f = (await r.json()).fields || {};
    const hist = f.history && f.history.arrayValue ? (f.history.arrayValue.values || []).map(v => ({
      at: (v.mapValue.fields.at || {}).stringValue || '', ref: dbl(v.mapValue.fields.ref || {})
    })) : [];
    const levels = f.levels && f.levels.arrayValue ? (f.levels.arrayValue.values || []).map(v => ({
      p: dbl(v.mapValue.fields.p || {}), l: (v.mapValue.fields.l || {}).stringValue || '',
      k: (v.mapValue.fields.k || {}).stringValue || 'up'
    })) : [];
    const lg = f.log && f.log.arrayValue ? (f.log.arrayValue.values || []).map(v => {
      const m = (v.mapValue && v.mapValue.fields) || {};
      const g = (k) => (m[k] || {}).stringValue || '';
      const n = (k) => (m[k] && (m[k].doubleValue !== undefined || m[k].integerValue !== undefined))
        ? Number(m[k].doubleValue !== undefined ? m[k].doubleValue : m[k].integerValue) : null;
      return { t: g('t'), ss: g('ss'), p: n('p'), pct: n('pct'), up: n('up'),
        dn: [n('d1'), n('d2')].filter(x => x), near: n('near'), rej: n('rej'), pub: true };
    }) : [];
    const mf = f.man && f.man.mapValue ? (f.man.mapValue.fields || {}) : null;
    const man = mf ? { p: dbl(mf.p || {}), at: (mf.at || {}).stringValue || '',
      iso: (mf.iso || {}).stringValue || '', ss: (mf.ss || {}).stringValue || '' } : null;
    const af = f.auto && f.auto.mapValue ? (f.auto.mapValue.fields || {}) : null;
    const auto = af ? { bid: dbl(af.bid || {}), ask: dbl(af.ask || {}),
      bs: dbl(af.bs || {}), as: dbl(af.as || {}), feed: (af.feed || {}).stringValue || '',
      at: (af.at || {}).stringValue || '', iso: (af.iso || {}).stringValue || '',
      q: (af.q || {}).stringValue || '', last: dbl(af.last || {}),
      lastat: (af.lastat || {}).stringValue || '' } : null;
    return { ref: dbl(f.ref), mode: (f.mode || {}).stringValue || '', at: (f.at || {}).stringValue || '',
      buy: dbl(f.buy), shares: dbl(f.shares), history: hist, levels: levels, man: man, log: lg, auto: auto,
      lv10at: (f.lv10at || {}).stringValue || '' };
  } catch (e) { return null; }
}

async function loadPos() {
  const ks = Object.keys(T);
  const res = await Promise.all(ks.map(k => readDoc('pos/' + k, token)));
  ks.forEach((k, i) => { S.poss[k] = res[i]; });
}

async function quotes() {
  const syms = Object.keys(T).map(k => T[k].sym).join('|');
  const u = 'https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol'
    + '?symbols=' + encodeURIComponent(syms) + '&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1';
  const j = await fetch(u, { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
  const arr = j && j.FormattedQuoteResult && j.FormattedQuoteResult.FormattedQuote || [];
  for (const q of arr) {
    const k = Object.keys(T).find(x => T[x].sym === (q.symbol || '').toUpperCase());
    if (!k) continue;
    const st = (q.curmktstatus || '').toUpperCase();
    const ext = q.ExtendedMktQuote || null;
    let price = Number(q.last), sess = '정규장';
    if ((st === 'PRE_MKT' || st === 'POST_MKT') && ext && Number(ext.last)) {
      price = Number(ext.last); sess = st === 'PRE_MKT' ? '프리마켓' : '애프터마켓';
    } else if (st === 'CLOSED' || st === '') { sess = '장 마감'; }
    S.quotes[k] = { price, sess, date: q.last_timedate || '', high: q.high, low: q.low,
      at: new Date().toISOString(), gotAt: Date.now(), regular: null, fullday: null, delayed: false };
  }
}

/* ── 야후 시세 — 프록시(Apps Script)가 있으면 그쪽에서 받는다.
   · regular = 정규장 종가, fullday = 오버나이트 포함 최신가 (없으면 정규장 값)
   · 실패(403·429·시간 초과)하면 직전 값을 그대로 두고 '지연'만 표시한다. 값을 지어내지 않는다.
   · 시각은 '갱신(조회) 시각'이다 — 야후는 체결 시각을 주지 않는다. */
async function quotesYahoo() {
  const base = S.priceProxy;
  if (!base) return false;
  const ks = Object.keys(T);
  /* 네 종목을 한 번에 받는다 — 앱스크립트를 네 번 부르면 동시 실행 한도·콜드스타트로 일부가 늦는다 */
  async function pull(b) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000);
    try {
      let u = b + (b.indexOf('?') >= 0 ? '&' : '?') + 'pq=price&syms=' + encodeURIComponent(ks.map(k => T[k].sym).join(','));
      if (forceNext) u += '&t=' + Date.now();
      const r = await fetch(u, { cache: 'no-store', signal: ctl.signal });
      if (!r.ok) return null;
      const d = await r.json();
      return (d && d.ok && d.list) ? d : null;
    } catch (e) { return null; } finally { clearTimeout(timer); }
  }
  let data = await pull(base);
  /* 주 프록시가 죽었으면 예비(앱스크립트)로 한 번 더 */
  if (!data && S.priceFallback && S.priceFallback !== base) data = await pull(S.priceFallback);
  const list = (data && data.ok && data.list) ? data.list : null;
  let ok = 0;
  ks.forEach((k) => {
    const j = list ? list[T[k].sym] : null;
    const prev = S.quotes[k];
    if (!j || !j.ok) { if (prev) prev.delayed = true; return; }   /* 실패 → 직전 값 유지 + 지연 */
    const reg = (j.regular != null && isFinite(Number(j.regular))) ? Number(j.regular) : null;
    const full = (j.fullday != null && isFinite(Number(j.fullday))) ? Number(j.fullday) : null;
    const price = (full != null ? full : reg);
    if (price == null) { if (prev) prev.delayed = true; return; }
    /* 마지막 봉의 실제 체결가가 있으면 그 값을 쓴다(반올림 없는 4자리) */
    const lastN = (j.last != null && isFinite(Number(j.last))) ? Number(j.last) : null;
    /* 프록시가 직전 성공값을 그대로 내려보낸 경우(stale) — 숫자는 유지하고 '이전 값'으로 표시한다 */
    const isStale = !!j.stale;
    const staleMinV = (j.staleMin != null && isFinite(Number(j.staleMin))) ? Number(j.staleMin) : null;
    S.quotes[k] = {
      price: (lastN != null ? lastN : price), regular: reg, fullday: full,
      last: (j.last != null && isFinite(Number(j.last))) ? Number(j.last) : null,
      lastAt: j.lastAt ? Date.parse(j.lastAt) : null,
      sess: SESS_KO[j.market] || ((full != null && reg != null && full !== reg) ? '애프터마켓' : '정규장'),
      date: '', high: prev ? prev.high : null, low: prev ? prev.low : null,
      at: new Date().toISOString(), gotAt: Date.now(), yahoo: true,
      delayed: isStale, stale: isStale, staleMin: staleMinV,
      staleAt: j.staleAt ? Date.parse(j.staleAt) : null, srcTag: j.src || ''
    };
    ok++;
  });
  return ok > 0;
}

/* ── 나스닥 시세 — 프리마켓·정규장 '마지막 체결가'를 준다. 야후 프록시는 밤 값을 12분쯤 늦게 준다(2026-11-30 확인).
   나스닥이 더 새 값을 주면 그 값으로 덮어쓴다. 못 받은 종목은 야후 값을 그대로 둔다(값을 지어내지 않는다). */
async function quotesNasdaq() {
  const ks = Object.keys(T);
  let ok = 0;
  await Promise.all(ks.map(async (k) => {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 6000);
      const u = 'https://api.nasdaq.com/api/quote/' + T[k].sym + '/info?assetclass=stocks';
      const r = await fetch(u, { cache: 'no-store', signal: ctl.signal, headers: { 'Accept': 'application/json' } });
      clearTimeout(timer);
      if (!r.ok) return;
      const j = await r.json();
      const p = (j && j.data && j.data.primaryData) ? j.data.primaryData : null;
      if (!p || !p.lastSalePrice) return;
      const price = Number(String(p.lastSalePrice).replace(/[^0-9.]/g, ''));
      if (!isFinite(price) || price <= 0) return;
      const st = String(j.data.marketStatus || '').toLowerCase();
      const prev = S.quotes[k] || {};
      S.quotes[k] = {
        price, regular: prev.regular != null ? prev.regular : price,
        fullday: price,
        sess: st.indexOf('pre') >= 0 ? '프리마켓' : st.indexOf('after') >= 0 ? '애프터마켓' : st.indexOf('closed') >= 0 ? '장 마감' : '정규장',
        date: p.lastTradeTimestamp || '', high: prev.high != null ? prev.high : null,
        low: prev.low != null ? prev.low : null,
        at: new Date().toISOString(), gotAt: Date.now(), yahoo: false, nasdaq: true, delayed: false
      };
      ok++;
    } catch (e) {}
  }));
  return ok > 0;
}

/* 시세 한 바퀴 — 프록시 한 곳에서 받는다(2026-11-30 사용자 규칙).
   프록시가 세션을 판정해 데이마켓(오버나이트)=야후 / 그 외(프리·정규·애프터·마감)=나스닥 값을 준다.
   CNBC·직접 나스닥 호출은 쓰지 않는다. 실패하면 프록시가 직전 성공값을 stale:true 로 내려 화면은 그 숫자를 '이전 값'으로 표시한다. */
async function prices() {
  if (S.priceProxy) { try { await quotesYahoo(); } catch (e) {} }
}

/* 시세는 공개 값이라 로그인·토큰을 기다릴 이유가 없다.
   화면이 열리기 전에 미리 띄워 두고, tick 은 그 요청을 그대로 기다린다(두 번 부르지 않는다). */
let quotesP = null, quotesAt = 0;
/* 새로고침 버튼을 누르면 15초 캐시를 건너뛰고 서버에 새로 물어본다 */
let forceNext = false;
function kickQuotes() {
  loadFx();                     /* 환율도 같이 받아 둔다 */
  if (!quotesP) {
    quotesP = prices().catch(() => {}).then(() => { quotesP = null; quotesAt = Date.now(); });
  }
  return quotesP;
}
/* 방금 받았으면 다시 부르지 않는다(열 때 두 번 부르던 것 방지) */
/* 예비 우회 서버 값 — 지금 쓰는 프록시와 나란히 놓고 비교하려고 받아 둔다.
   실패·미설정이면 아무것도 안 그리고, 값을 지어내지 않는다. */
let spareP = null, spareAt = 0;
function spareSoon() {
  if (!S.spareProxy) return Promise.resolve();
  if (spareP) return spareP;
  if (spareAt && Date.now() - spareAt < 15000) return Promise.resolve();
  const base = S.spareProxy;
  const u = base + (base.indexOf('?') >= 0 ? '&' : '?') + 'pq=price&syms=' + encodeURIComponent(sel ? T[sel].sym : '');
  spareP = fetch(u, { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(j => {
      const it = j && j.ok && j.list ? j.list[T[sel].sym] : null;
      if (it && it.ok && it.last != null && isFinite(Number(it.last))) {
        S.spare[sel] = { last: Number(it.last), at: it.lastAt ? Date.parse(it.lastAt) : null,
          stale: !!it.stale, src: it.src || '' };
      } else { delete S.spare[sel]; }
    })
    .catch(() => {})
    .then(() => { spareP = null; spareAt = Date.now(); });
  return spareP;
}

/* 원화 환산용 실시간 환율 — 프록시의 야후 경로로 달러/원을 받아 둔다(실패하면 이전 값 유지). */
let fxRate = 0, fxAt = 0, fxP = null;
function loadFx() {
  if (fxP) return fxP;
  if (!S.priceProxy) return Promise.resolve();
  const base = S.priceProxy;
  const u = base + (base.indexOf('?') >= 0 ? '&' : '?') + 'syms=KRW%3DX&force=overnight';
  fxP = fetch(u, { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(j => {
      const it = j && j.ok && j.list ? j.list['KRW=X'] : null;
      if (it && it.last) { fxRate = Number(it.last); fxAt = Date.now(); try { paint(); } catch (e) {} }
    })
    .catch(() => {})
    .then(() => { fxP = null; });
  return fxP;
}

function quotesSoon() {
  if (!quotesP && quotesAt && Date.now() - quotesAt < 15000) return Promise.resolve();
  return quotesP || kickQuotes();
}

async function tick() {
  /* 네트워크가 안 끝나면 화면이 영영 '불러오는 중'에 멈춘다 → 15초에서 끊고 지금 가진 값으로 그린다 */
  const work = Promise.all([quotesSoon(), spareSoon(), credit(),
    ...Object.keys(T).map(async k => { S.pubs[k] = await readDoc('pospub/' + k, ''); })]);
  const lr = lastRefs();
  for (const k of Object.keys(T)) {
    const pub = S.pubs[k] || {};
    if (pub.ref > 0) { keepRef(k, pub.ref); if (pub.refPrev) delete pub.refPrev; }
    else if (lr[k] > 0) S.pubs[k] = Object.assign({}, pub, { ref: lr[k], refPrev: true });
  }
  let okNet = false;
  try { await Promise.race([work, new Promise(r => setTimeout(r, 15000))]); okNet = true; } catch (e) {}
  work.catch(() => {}); work.then(() => { try { for (const k of Object.keys(T)) logRow(k); paint(); saveCache(); } catch (e) {} });
  for (const k of Object.keys(T)) logRow(k);
  paint();
  saveCache();
  const n = $('mnote');
  if (n && !okNet && /불러오는 중/.test(n.textContent || '')) {
    n.textContent = '연결이 느려요 · 지금 값은 저장된 값';
  } else if (n && okNet && /불러오는 중/.test(n.textContent || '')) {
    n.classList.add('hide');
  }
  hitFsSoon();     /* 사본이 있으면 30초마다 다시 읽어 다른 사람 조회를 반영 */
  hitCountSoon();
}

/* 지난번에 본 값을 기기에 저장해 두었다가, 열자마자 그걸로 먼저 그린다.
   네트워크(로그인·시세)를 기다리느라 흰 화면이 길어지던 문제를 줄인다. */
const CACHE_KEY = 'ps_snap_v1';

/* 직전에 받은 기준가를 기기에 남긴다 — 서버 문서 읽기가 잠깐 실패해도 '기준가가 없어요'로
   튀지 않고, 마지막으로 확인된 값을 '이전 기준가'라고 밝혀서 계속 쓴다. */
const REF_KEY = 'ps_ref_v1';
function lastRefs() { try { return JSON.parse(localStorage.getItem(REF_KEY) || '{}') || {}; } catch (e) { return {}; } }
function keepRef(k, r) {
  if (!(r > 0)) return;
  try { const m = lastRefs(); m[k] = r; localStorage.setItem(REF_KEY, JSON.stringify(m)); } catch (e) {}
}

function saveCache() {
  try {
    const p = {};
    for (const k of Object.keys(T)) if (S.pubs[k]) p[k] = S.pubs[k];
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: new Date().toISOString(), q: S.quotes, p }));
  } catch (e) {}
}

function loadCache() {
  try {
    const s = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (!s || !s.q) return false;
    const ageMin = (Date.now() - new Date(s.at).getTime()) / 60000;
    if (!(ageMin >= 0 && ageMin < 360)) return false;
    Object.assign(S.quotes, s.q);
    for (const k in (s.p || {})) S.pubs[k] = s.p[k];
    return true;
  } catch (e) { return false; }
}

/* 여기 있던 serverTick(?pq=tick)은 없앴다 — 화면을 연 사람마다 서버 실행이 하나씩 늘어
   하루 실행 한도를 나눠 쓰던 원인이다. 지금은 앱스크립트 1분 트리거가 pospub/{ticker}.auto 를
   적고, 화면은 30초마다 그 문서만 다시 읽는다(누가 몇 명 보든 서버 실행은 1분에 1회). */

function hhmmNow() {
  const d = new Date();
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

/* 새로고침: 누르자마자 표시가 바뀌고, 네트워크가 늦어도 12초 안에 반드시 풀린다.
   (예전에는 tick()이 끝나지 않으면 버튼이 disabled 로 남아 '안 눌리는' 것처럼 보였다.) */
async function hardRefresh() {
  const b = $('refresh');
  if (!b || b.disabled) return;
  const wasView = !$('view').classList.contains('hide');
  b.disabled = true; b.classList.add('busy');
  const note = $('mnote');
  note.textContent = '불러오는 중';
  note.classList.remove('hide');
  quotesAt = 0; spareAt = 0; forceNext = true;   /* 15초 캐시 무시하고 새로 받기 */
  try {
    await Promise.race([tick(), new Promise(r => setTimeout(r, 12000))]);
  } catch (e) {}
  /* 새로고침이 화면을 바꾸지 않게 한다: 보고 있던 화면으로 돌린다 */
  if (wasView && user) show('view');
  forceNext = false;
  b.disabled = false; b.classList.remove('busy');
  note.textContent = '새로고침 · ' + hhmmNow() + ' 갱신';
  note.classList.remove('hide');
}


/* ── 실행 수 게이지 — 서버가 적은 실제 값만 보여 준다 ──
   credit/est 문서는 앱스크립트 1분 트리거가 쓴다(도구: tools/pos-credit.gs).
   필드: count(오늘 값을 새로 받아온 실행 수) · runs(전체 실행) · ok · hits · fails ·
         run_ms(이 트리거가 쓴 시간) · limit_min(하루 트리거 한도) · last_ok_at · day
   화면은 경과 시간으로 1씩 더하지 않는다(예전엔 그렇게 부풀려 294회로 보였다). */
let CRED = null;
function credInt(f, k) {
  const v = f[k];
  if (!v || (v.integerValue === undefined && v.doubleValue === undefined)) return null;
  return Number(v.integerValue !== undefined ? v.integerValue : v.doubleValue);
}
async function credit() {
  try {
    const r = await fetch(fsUrl('credit/est'), { cache: 'no-store' });
    if (!r.ok) { CRED = null; paintCredit(); return; }
    const f = (await r.json()).fields || {};
    CRED = {
      count: credInt(f, 'count') || 0,
      runs: credInt(f, 'runs'), ok: credInt(f, 'ok'), hits: credInt(f, 'hits'),
      fails: credInt(f, 'fails'), runMs: credInt(f, 'run_ms'), limitMin: credInt(f, 'limit_min'),
      day: (f.day || {}).stringValue || '',
      updated: (f.updated_at || {}).stringValue || '',
      lastOk: (f.last_ok_at || {}).stringValue || '',
      resetAt: (f.reset_at || {}).stringValue || ''
    };
  } catch (e) { CRED = null; }
  paintCredit();
}

/* 한국 날짜(YYYY-MM-DD) — 기기 시간대와 무관하게 KST로 센다. */
function todayKst() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0')
    + '-' + String(d.getUTCDate()).padStart(2, '0');
}

function paintCredit() {
  const el = $('ctext'), fill = $('cfill');
  if (!CRED) { el.textContent = '실행 기록 아직 없음'; fill.style.width = '0%'; fill.className = ''; return; }
  const n = CRED.count || 0;
  const isToday = !!CRED.day && CRED.day === todayKst();
  let txt = !CRED.day ? '실행 <b>' + n + '회</b>'
    : isToday ? '오늘 실행 <b>' + n + '회</b>'
    : CRED.day + ' 기록 · <b>' + n + '회</b>';
  if (isToday && CRED.fails > 0) txt += ' · 실패 ' + CRED.fails + '건';

  /* 값이 마지막으로 들어온 때 — 사실만 적고, 늦었으면 '마지막 기록 N분 전' */
  const t = CRED.lastOk ? new Date(CRED.lastOk).getTime() : 0;
  if (t) {
    const m = Math.floor((Date.now() - t) / 60000);
    txt += ' · ' + (m < 1 ? '방금 갱신' : m >= 10 ? '마지막 기록 ' + m + '분 전' : m + '분 전 갱신');
  } else if (CRED.updated) {
    txt += ' · 마지막 기록 ' + CRED.updated;
  }

  /* 막대 = 이 트리거가 오늘 쓴 실행 시간 / 하루 트리거 한도(기본 90분, 서버가 적은 측정값) */
  const lim = CRED.limitMin > 0 ? CRED.limitMin : 90;
  if (isToday && CRED.runMs != null) {
    const min = Math.round(CRED.runMs / 6000) / 10;
    const pct = Math.min(100, Math.round(min / lim * 1000) / 10);
    fill.style.width = pct + '%';
    fill.className = pct > 80 ? 'warn' : '';
    txt += ' · <b>' + min.toFixed(1) + '분</b> / ' + lim + '분'
      + (pct > 80 ? ' <span class="tmp">한도 임박</span>' : '');
  } else {
    fill.style.width = '0%'; fill.className = '';
  }
  el.innerHTML = txt;
}

/* ── 오늘 조회수 — 표시용 값은 Firestore 사본(pospub/hits)을 바로 읽는다(빠름).
   세는 진실은 프록시(?pq=hit)의 스크립트 속성이고, 프록시가 셀 때마다 사본을 갱신한다.
   화면이 열릴 때 한 번 세고, 열려 있는 동안의 정기 갱신은 세지 않고 값만 다시 읽는다(ro=1).
   Firestore 읽기가 실패하거나 날짜가 다르면 지난 값 캐시 → 프록시 응답 순서로 떨어진다.
   값을 못 받으면 항목 자체를 숨긴다 — 0이나 추정값을 만들지 않는다. */
let HIT = null, hitAt = 0, hitBusy = false;
const HIT_DOC = 'pospub/hits';
function hitInt(f, k) {
  const v = f[k];
  if (!v || (v.integerValue === undefined && v.doubleValue === undefined)) return null;
  const n = Number(v.integerValue !== undefined ? v.integerValue : v.doubleValue);
  return isFinite(n) && n >= 0 ? n : null;
}
/* Firestore 사본을 읽어 그린다. 못 읽거나 날짜가 다르거나 0이면 아무것도 바꾸지 않는다 */
async function hitFromFs() {
  try {
    const r = await fetch(fsUrl(HIT_DOC) + '?_=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return false;
    const f = (await r.json()).fields || {};
    const day = (f.day || {}).stringValue || '';
    const today = hitInt(f, 'today');
    const total = hitInt(f, 'total');
    if (!day || day !== todayKst() || today === null || today < 1) return false;
    if (HIT && HIT.day === day && HIT.today > today) return true;   /* 값은 하루 동안 줄지 않는다 */
    HIT = { day: day, today: today, total: total === null ? today : total };
    try { localStorage.setItem(HIT_KEY, JSON.stringify(HIT)); } catch (e) {}
    paintHits();
    return true;
  } catch (e) { return false; }
}
/* 30초에 한 번만 다시 읽는다(다른 사람 조회가 늘면 곧 반영) */
let hitFsAt = 0;
function hitFsSoon() {
  if (hitFsAt && Date.now() - hitFsAt < 30 * 1000) return;
  hitFsAt = Date.now();
  hitFromFs();
}
/* 조회수는 서버(앱스크립트) 응답을 기다려야 해서 늦게 뜬다 → 지난번 값을 기기에 남겨 두고 열자마자 그린다 */
const HIT_KEY = 'ps_hit_v1';
function hitCache() { try { return JSON.parse(localStorage.getItem(HIT_KEY) || 'null'); } catch (e) { return null; } }
function hitPaintFromCache() {
  const c = hitCache();
  if (c && c.day === todayKst()) { HIT = c; paintHits(); return true; }
  return false;
}
const PV_KEY = 'pos-pv-at';
async function hitCount(mayCount) {
  if (hitBusy) return;
  hitBusy = true;
  hitAt = Date.now();
  let skip = !mayCount;
  try {
    const at = Number(localStorage.getItem(PV_KEY) || 0);
    if (mayCount && at > 0 && (Date.now() - at) < 5 * 1000) skip = true;
  } catch (e) {}
  try {
    const hp = S.hitProxy || S.priceProxy;
    const sep = hp.indexOf('?') < 0 ? '?' : '&';
    const u = hp + sep + 'pq=hit' + (skip ? '&ro=1' : '') + '&_=' + Date.now();
    const j = await fetch(u, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
    hitAt = Date.now();
    if (j && j.ok && j.day === todayKst()) {
      const t = Number(j.today) || 0;
      /* 사본(Firestore)이 이미 더 큰 값을 보여 주고 있으면 되돌리지 않는다 */
      if (!(HIT && HIT.day === j.day && HIT.today > t)) {
        HIT = { day: j.day, today: t, total: Number(j.total) || 0 };
        try { localStorage.setItem(HIT_KEY, JSON.stringify(HIT)); } catch (e) {}
      }
      if (!skip) { try { localStorage.setItem(PV_KEY, String(Date.now())); } catch (e) {} }
    } else if (!HIT) HIT = null;
  } catch (e) { HIT = null; }
  hitBusy = false;
  paintHits();
}
/* 5분에 한 번만 다시 읽는다(세지 않고 값만) */
function hitCountSoon() {
  if (hitAt && Date.now() - hitAt < 5 * 60 * 1000) return;
  hitCount(false);
}
function paintHits() {
  const el = $('chits');
  if (!el) return;
  if (!HIT || HIT.day !== todayKst()) { el.classList.add('hide'); el.textContent = ''; return; }
  /* 오늘(2026-11-30)은 카운터를 붙이기 전에 열린 횟수가 기록에 없다.
     사장님이 그만큼 줄여 잡아 81회를 시작점으로 정했다 — 이 날만 더하고, 다음 날부터는 실제 값만. */
  const BASE = { '2026-11-30': 81 };
  const shown = HIT.today + (BASE[HIT.day] || 0);
  el.innerHTML = '오늘 조회 <b>' + shown + '</b>회';
  el.classList.remove('hide');
}

/* ── 기록 (탭별, 이 기기에만) ── */
function logKey(k) { return 'pos-log-' + k.toUpperCase(); }
function logRow(k) {
  const q = cur(k), pub = S.pubs[k];
  if (!q || !pub || !pub.ref) return;
  /* 자동 시세일 때도 기록을 쌓는다(2026-11-30 사용자 지적) — 값은 큰 숫자와 같은 체결가. */
  const d = new Date();
  const t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const pct = (q.price / pub.ref - 1) * 100;
  const lv = pub.levels || [];
  const upL = lv.filter(l => l.p > q.price).sort((a, b) => a.p - b.p)[0];
  const dnL = lv.filter(l => l.p < q.price).sort((a, b) => b.p - a.p).slice(0, 2);
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem(logKey(k)) || '[]'); } catch (e) {}
  const last = rows[rows.length - 1];
  if (last && last.t === t && last.p === q.price) return;
  const nearLv = (upL && q.price < upL.p && q.price >= upL.p * 0.995) ? upL.p : null;
  let rej = null;
  if (last && last.near && q.price < last.near * 0.995) rej = last.near;
  rows.push({ t, p: q.price, ref: pub.ref, pct: Math.round(pct * 100) / 100,
              src: q.src || 'auto', ss: q.ss || autoSess(q.sess),
              up: upL ? upL.p : null, dn: dnL.map(x => x.p),
              near: nearLv, rej: rej });
  if (rows.length > 240) rows = rows.slice(-240);
  try { localStorage.setItem(logKey(k), JSON.stringify(rows)); } catch (e) {}
}

function loadTabLogs() {
  if (sel === 'eng') return;
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem(logKey(sel)) || '[]'); } catch (e) {}
  const plog = ((S.pubs[sel] || {}).log || []).filter(r => r && r.p);
  if (plog.length) {
    const seen = new Set(plog.map(r => r.t + '|' + r.p));
    rows = plog.slice().reverse().concat(rows.filter(r => !seen.has(r.t + '|' + r.p)))
      .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
  }
  const body = $('logbody');
  const shown = S.logAll ? rows.slice(-60) : rows.slice(-20);
  $('more').classList.toggle('hide', rows.length <= 20);
  $('more').textContent = S.logAll ? '접기' : '이전 기록 더 보기 (' + rows.length + '줄)';
  const buyP = ((S.pubs[sel] || {}).buy) || null;
  body.innerHTML = shown.reverse().map(r => {
    const c = r.pct > 0 ? 's' : r.pct < 0 ? 'b' : '';
    const ssTxt = (r.ss || sessLabel(r)) + (buyP ? ' <i class="mb">(매수가 ' + num(buyP, buyP < 1 ? 3 : 2) + ')</i>' : '');
    const upTxt = r.up ? num(r.up, r.up < 1 ? 3 : 2) : '—';
    const dnTxt = (r.dn || []).map(x => num(x, x < 1 ? 3 : 2)).join(' ') || '—';
    /* 뚫을·지킬을 두 칸으로 나눴다. 근접·막힘 표지는 뚫을 쪽 값에 붙는다. */
    const mk = r.rej ? '<i class="rj">막힘</i>' : r.near ? '<i class="nr">근접</i>' : '';
    return `<tr${r.rej ? ' class="rejrow"' : ''}><td>${r.t}</td><td>${ssTxt}</td>`
      + `<td class="p">${num(r.p, r.p < 1 ? 3 : 2)}</td>`
      + `<td class="${c}">${r.pct > 0 ? '+' : ''}${num(r.pct)}%</td>`
      + `<td class="s">${upTxt}${mk}</td><td class="b">${dnTxt}</td></tr>`;
  }).join('');
  const today = new Date().toISOString().slice(0, 10);
  const stats = rows.filter(r => r.t);
  if (stats.length) {
    const hi = stats.reduce((a, b) => b.pct > a.pct ? b : a);
    const lo = stats.reduce((a, b) => b.pct < a.pct ? b : a);
    $('logstats').textContent = `오늘(기록 ${stats.length}줄) 기준가 대비 최고 ${num(hi.pct)}% ${hi.t} · 최저 ${num(lo.pct)}% ${lo.t}`;
  } else { $('logstats').textContent = '기록이 아직 없어요.'; }
  $('logsum').textContent = '최근 기록 ' + Math.min(rows.length, S.logAll ? 60 : 20) + '줄 (탭별)' + (rows.length > 20 ? ' · 전체 ' + rows.length + '줄' : '');
}



/* 세션: KST 기준. 데이 09:00~17:00 · 프리 17:00~23:30 · 정규 23:30~06:00 · 애프터 06:00~09:00
   (미국 서머타임이 끝나면 정규장이 23:30→22:30 로 한 시간 당겨진다. 그때 이 두 줄만 고치면 된다.) */
/* 프록시가 알려 주는 세션(market) → 화면 표기 */
const SESS_KO = { overnight: '데이마켓', pre: '프리마켓', regular: '정규장', after: '애프터마켓', closed: '장 마감' };

/* 야후 값 한 줄: '정규장 종가 · 오버나이트 · 갱신 HH:MM(+지연)'
   시각은 체결 시각이 아니라 조회(갱신) 시각이다 — 야후는 체결 시각을 주지 않는다. */
function yLine(y) {
  if (!y) return '';
  const reg = (y.regular != null) ? numt(y.regular, decOf(y.regular)) : null;
  const full = (y.fullday != null) ? numt(y.fullday, decOf(y.fullday)) : null;
  const last = (y.last != null) ? numt(y.last, decOf(y.last)) : null;
  const g = y.gotAt ? kstHHMM(y.gotAt) : '';
  let s2 = reg ? '정규장 종가 <b>' + reg + '</b>' : '정규장 종가 —';
  if (full) s2 += ' · 오버나이트 <b>' + full + '</b>';
  /* 마지막 체결가와 그 체결 시각 — 소수 둘째 자리 반올림으로 '늦은 값'처럼 보이던 문제를 없앤다 */
  if (last) s2 += '<br>마지막 체결 <b>' + last + '</b>' + (y.lastAt ? ' · ' + kstHHMM(y.lastAt) + ' 체결' : '');
  if (y.sess) s2 += ' · ' + y.sess;
  if (g) s2 += ' · 갱신 ' + g;
  if (y.delayed) s2 += y.stale
    ? ' · <span class="old">이전 값' + (y.staleMin != null ? ' · ' + y.staleMin + '분 전' : '') + '</span>'
    : ' · <span class="old">지연</span>';
  return s2;
}

function sessOf(date) {
  const h = date.getHours(), m = date.getMinutes();
  const t = h * 60 + m;
  if (t >= 540 && t < 1020) return '데이';
  if (t >= 1020 && t < 1410) return '프리';
  if (t >= 1410 || t < 360) return '정규';
  return '애프터';
}
function sessLabel(r) { return r.sess && r.sess !== '장 마감' ? r.sess : '—'; }
function autoSess(s) { return s === '프리마켓' ? '프리' : s === '정규장' ? '정규' : s === '애프터마켓' ? '애프터' : '마감'; }
/* 호가 자체가 10분 넘게 안 움직였는지(장이 쉬는 시간 등) — 값이 멈춘 상태를 화면에 밝힌다. */
function quoteStale(q) {
  if (!q || !q.q) return false;
  const t = qTime(q.q);
  return !!t && (Date.now() - t) > 10 * 60 * 1000;
}

/* ── 호가 시각: 알파카 원본 호가 시각(auto.q, ISO) → KST 'HH:mm' · 'n분 전' ──
   ISO의 나노초 소수점은 밀리초 3자리로 줄여야 사파리에서도 해석된다. */
function qTime(iso) {
  if (!iso) return 0;
  const t = new Date(String(iso).replace(/(\.\d{3})\d+/, '$1')).getTime();
  return isNaN(t) ? 0 : t;
}
function kstHHMM(t) {
  if (!t) return '';
  try {
    const s = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit',
      hourCycle: 'h23', timeZone: 'Asia/Seoul' }).format(new Date(t));
    if (s && /\d/.test(s)) return s;
  } catch (e) {}
  /* Intl 시간대를 못 쓰는 환경 대비 — 한국은 서머타임이 없어 UTC+9 고정. */
  const d = new Date(t + 9 * 3600 * 1000);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}
function agoText(t) {
  if (!t) return '';
  const m = Math.floor((Date.now() - t) / 60000);
  return m < 1 ? '방금' : m + '분 전';
}
/* 부호 붙인 숫자: sgn(6.60) → '+6.6', sgn(-9.9) → '−9.9' */
function sgn(v, n) { return (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), n === undefined ? 1 : n); }

/* ── 신호: 기준가 대비 중간가의 '자리'를 점수로 나타낸다 ──
   T_eff = max(T, 1.5×스프레드%)      ← 왕복 비용보다 작은 움직임에는 신호를 켜지 않는다
   d     = (중간가/기준가 − 1)×100
   f     = min(1, |d| / T_eff)        ← 1T 에서 포화
   감점  = f × min(0.5, 스프레드% / T_eff)
   점수 g = E × (f − 감점)             ← E = 4 (실측 상한, SIG_EDGE)
   매도 우위 = 50 + sign(d) × g        ← |점수−50| < 2 면 중립
   호가가 3분 넘게 낡았으면 g 를 절반으로 줄인다.
   돌려주는 dev 는 0~100 의 '매도 우위' 값이다(50=중립, 46=매수 우위 54%).
   값은 규칙 점수이지 과거 승률이 아니다 — 실측은 research/signal-accuracy-2026-11-30.md. */
/* 신호 점수: 50이 중립, 높으면 매도 우위·낮으면 매수 우위.
   한 단계씩 계산해 두고 값을 그대로 돌려준다(화면 계산식 표시에 쓴다).
   1) 중간가와 기준가의 거리 d(%), 2) 임계값 T = max(기본값, 호가벌어짐×1.5)
   3) 거리 비율 f = |d|/T (최대 1), 4) 호가 비용 감점, 5) 10분 이상 안 바뀐 호가는 반감,
   6) 50 기준으로 옮기고 중립 폭 안이면 50 */
function sigOf(k, q, ref) {
  if (!q || !ref || !q.price || !q.ask || q.ask <= 0) return null;
  const bid = Number(q.price), ask = Number(q.ask);
  const mid = (bid + ask) / 2;
  if (!mid) return null;
  const T0 = S.sigT[k] || SIG_T[k] || 2.0;
  const spread = (ask - bid) / mid * 100;       /* 호가 벌어짐(%) */
  const T = Math.max(T0, 1.5 * spread);         /* 이 정도 움직여야 신호로 본다 */
  const d = (mid / ref - 1) * 100;              /* 기준가 대비(%) — 음수면 매수 쪽 */
  /* 거리 판정(f)은 기본 임계값(T0)만 본다. 스프레드가 크다고 T 를 키우면
     프리마켓·오버나이트에서 괴리가 커도 전부 중립이 된다(2026-11-30 실사용 지적).
     스프레드는 아래 감점으로만 반영한다. */
  const f = Math.min(1, Math.abs(d) / T0);      /* 기본 임계값 대비 얼마나 왔는가 */
  const E = d >= 0 ? S.sigEdge.sell : S.sigEdge.buy;
  const costFrac = Math.min(0.5, spread / T0);  /* 벌어진 호가만큼 점수 깎기 */
  let g = E * f * (1 - costFrac);
  const qt = q.q ? qTime(q.q) : 0;
  const ageMin = qt ? (Date.now() - qt) / 60000 : 0;
  const stale = !!qt && ageMin > 10;            /* 10분 넘게 안 바뀐 호가 */
  if (stale) g = g / 2;
  /* 중립으로 뭉개지 않는다: 계산값을 그대로 보여 준다(51이면 매도 우위 51).
     50 으로 떨어지는 건 g 가 0.5 미만으로 반올림될 때뿐이다. */
  const raw = 50 + Math.sign(d) * g;                          /* 중립으로 뭉개기 전 원값 — 탭 순서는 이걸 쓴다 */
  let dev = Math.round(raw * 100) / 100;                      /* 소수 둘째 자리까지 보여 준다 */
  return { bid, ask, mid, bs: q.bs || 0, as: q.as || 0, T, T0, d, spread, f, E,
           costFrac, g, dev, raw, stale, ageMin,
           side: dev > 50 ? 'sell' : dev < 50 ? 'buy' : 'flat' };
}

/* ── 이 기기에서 본 신호의 3분 뒤 결과(실측 적중률) ──
   화면을 열어 둔 동안 45초에 한 점만 남기고, 3~8분 뒤 이 기기에서 본 중간가와 비교한다.
   표본이 20건 미만이면 화면에 쓰지 않는다(지어내지 않음). */
function sigObsKey(k) { return 'pos-sig-obs-' + k.toUpperCase(); }
function sigObsLoad(k) {
  if (SIGOBS[k]) return SIGOBS[k];
  let a = [];
  try { a = JSON.parse(localStorage.getItem(sigObsKey(k)) || '[]'); } catch (e) { a = []; }
  SIGOBS[k] = Array.isArray(a) ? a : [];
  return SIGOBS[k];
}
function sigObserve(k, sg) {
  if (!sg || !sg.mid) return;
  try {
    const a = sigObsLoad(k), now = Date.now();
    const rec = { t: now, m: sg.mid, dev: sg.dev };
    const last = a[a.length - 1];
    if (last && now - last.t < 45000) a[a.length - 1] = rec;
    else a.push(rec);
    while (a.length > 400) a.shift();
    localStorage.setItem(sigObsKey(k), JSON.stringify(a));
  } catch (e) {}
}
function sigStats(k) {
  const a = sigObsLoad(k);
  let n = 0, hit = 0;
  for (const o of a) {
    if (!o || o.dev === 50) continue;
    const gap = a.find(x => x && x.t - o.t >= 180000 && x.t - o.t <= 480000);
    if (!gap) continue;
    n++;
    if ((o.dev > 50 && gap.m < o.m) || (o.dev < 50 && gap.m > o.m)) hit++;
  }
  return n >= 20 ? { n, hit } : null;
}

/* ── 매수단가·수량: 이 기기에 저장하고, 운영자 로그인일 때만 Firestore pos/{ticker} 에도 ──
   pospub 는 누구나 읽는 칸(get 공개)이라 매수단가·수량은 두지 않는다. */
function posKey(k) { return 'pos-buy-' + k.toUpperCase(); }
function loadLocalPos() {
  for (const k of Object.keys(T)) {
    try {
      const v = JSON.parse(localStorage.getItem(posKey(k)) || 'null');
      if (v && v.set) S.localPos[k] = v;
    } catch (e) {}
  }
}
function posVals(k) {
  const lp = S.localPos[k], fp = S.poss[k] || {};
  if (lp && lp.set) return { buy: lp.buy || null, shares: Number(lp.shares) || 0, src: 'local' };
  return { buy: fp.buy || null, shares: Number(fp.shares) || 0, src: 'fs' };
}
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/* ── 지금 화면에 쓸 값: 자동 조회 · 내가 불러준 값(수동) ── */
function manKey(k) { return 'pos-man-' + k.toUpperCase(); }
function loadManual() {
  for (const k of Object.keys(T)) {
    try { S.manual[k] = JSON.parse(localStorage.getItem(manKey(k)) || 'null'); } catch (e) { S.manual[k] = null; }
  }
}
function cur(k) {
  const q = S.quotes[k], pub0 = S.pubs[k] || {}, pm = pub0.man || null, lm = S.manual[k], pa = pub0.auto || null;
  const tOf = (x) => (x && x.iso ? new Date(x.iso).getTime() : 0);
  const m = tOf(lm) >= tOf(pm) ? lm : (pm && pm.p ? pm : lm);
  /* 자동 매수호가(1분 트리거가 쓴 값) — 최근 3분 이내이고, 직접 입력값보다 새로우면 그것을 쓴다. */
  const autoAt = tOf(pa);
  if (pa && pa.bid && autoAt && (Date.now() - autoAt) <= AUTO_FRESH_MS && (!m || autoAt >= tOf(m))) {
    /* 큰 숫자는 마지막 체결가(auto.last) — 10분 안에 적힌 것만 믿고, 없으면 매수호가. */
    /* 큰 숫자 = 사용자가 다른 앱에서 보는 그 값 — 야후 최신가(오버나이트·프리마켓 포함).
       없을 때만 자동으로 적어 둔 체결가, 그것도 없으면 매수호가. */
    const lastAt = pa.lastiso ? new Date(pa.lastiso).getTime() : 0;
    const freshLast = pa.last && lastAt && (Date.now() - lastAt) <= 10 * 60 * 1000;
    const yLive = (q && q.yahoo && q.price) ? q.price : null;
    const main = yLive != null ? yLive : (freshLast ? pa.last : pa.bid);
    return { price: main, bid: pa.bid, last: (yLive != null || freshLast) ? main : null,
             ask: pa.ask, bs: pa.bs, as: pa.as, feed: pa.feed, sess: '자동', date: '',
             high: q ? q.high : null, low: q ? q.low : null,
             src: 'live', at: pa.at, iso: pa.iso, q: pa.q, ss: sessOf(new Date(pa.iso || Date.now())) };
  }
  if (!m) return q ? Object.assign({ src: 'auto', ss: autoSess(q.sess) }, q) : null;
  const manualAt = m.iso ? new Date(m.iso).getTime() : 0;
  if (!q) return { price: m.p, sess: '직접 입력', date: '', src: 'manual', at: m.at, iso: m.iso, ss: m.ss };
  const stale = true;   // 사용자가 불러준 값을 기준으로 본다(자동 값은 참고)
  if (stale || manualAt > new Date(q.at || 0).getTime()) {
    return { price: m.p, sess: '직접 입력', date: '', high: q.high, low: q.low,
             src: 'manual', at: m.at, iso: m.iso, ss: m.ss };
  }
  return Object.assign({ src: 'auto', ss: autoSess(q.sess) }, q);
}

function saveManual(k, value) {
  const d = new Date();
  const at = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const m = { p: value, at: at, iso: d.toISOString(), ss: sessOf(d) };
  S.manual[k] = m;
  try { localStorage.setItem(manKey(k), JSON.stringify(m)); } catch (e) {}
  return m;
}

function crossText(k, prevP, p) {
  const pub = S.pubs[k] || {}, levels = pub.levels || [];
  if (!prevP || !p || prevP === p) return '';
  const hits = [];
  for (const l of levels) {
    if (prevP < l.p && p >= l.p) hits.push('[' + T[k].sym + '] ' + num(p, p < 1 ? 3 : 2) + ' · ' + num(l.p, l.p < 1 ? 3 : 2) + ' 돌파');
    else if (prevP >= l.p && p < l.p) hits.push('[' + T[k].sym + '] ' + num(p, p < 1 ? 3 : 2) + ' · ' + num(l.p, l.p < 1 ? 3 : 2) + ' 깨짐');
  }
  return hits.slice(0, 2).join(' / ');
}


function loadManualAll() { loadManual(); }

/* ── 영어 단어장 (data/words.json) ── */
let WORDS = null;
async function renderWords() {
  const box = $('wbody');
  if (!box) return;
  if (!WORDS) {
    box.innerHTML = '<p class="wnote">불러오는 중</p>';
    try { WORDS = await fetch('../data/words.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null); } catch (e) { WORDS = null; }
  }
  if (!WORDS || !WORDS.days || !WORDS.days.length) { box.innerHTML = '<p class="wnote">단어장을 읽지 못했어요.</p>'; return; }
  $('wupd').textContent = '최근 갱신 ' + (WORDS.updated || '') + ' · ' + WORDS.days.reduce((n, d) => n + (d.rows || []).length, 0) + '개';
  box.innerHTML = WORDS.days.slice().reverse().map(d =>
    '<div class="wday"><p>' + d.date + (d.title ? ' · ' + d.title : '') + '</p>'
    + '<table class="wtbl"><thead><tr><th>영어</th><th>발음</th><th>뜻</th></tr></thead><tbody>'
    + (d.rows || []).map(r => '<tr><td class="en">' + r.en + '</td><td class="say">' + (r.say || '') + '</td><td>' + (r.ko || '') + '</td></tr>').join('')
    + '</tbody></table></div>').join('');
}

function saveManualNow() {
  const el = $('manin');
  const v = Number(String(el.value).replace(/[^0-9.]/g, ''));
  if (!v || v <= 0) { el.value = ''; return; }
  const prev = cur(sel);
  const before = prev ? prev.price : null;
  const m = saveManual(sel, v);
  el.value = '';
  const msg = crossText(sel, before, v);
  const note = $('mnote');
  note.textContent = msg || ('[' + T[sel].sym + '] ' + num(v, v < 1 ? 3 : 2) + ' · ' + m.ss + ' ' + m.at + ' 기록');
  note.classList.remove('hide');
  logRow(sel);
  paint();
  loadTabLogs();
}

function paint() {
  sortTabs();
  try { paintTabs(); } catch (e) {}
  if (sel === 'eng') return;
  const k = sel, q = cur(k), pub = S.pubs[k] || {};
  const ref = pub.ref || null;
  if (q) {
    const d = new Date();
    const hhmm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const dec = decOf(q.price);
    /* 원본 호가 시각(auto.q)이 3분 넘게 낡았는지 — 서버가 쓴 시각(iso)이 아니라 호가 자체의 나이 */
    const qt = q.src === 'live' ? qTime(q.q) : 0;
    const stale = !!qt && (Date.now() - qt) > AUTO_FRESH_MS;
    $('price').innerHTML = '<small>$</small>' + numt(q.price, dec);
    /* 실시간(빨강) = 마지막 체결이 1분 이내. 넘으면 기본색으로 식힌다. */
    const srcAt = q.src === 'live' ? qTime(q.q) : (q.lastAt || 0);
    const ageMin2 = srcAt ? (Date.now() - srcAt) / 60000 : 999;
    const liveSrc = q.src === 'live' || q.srcTag === 'nasdaq';
    $('price').classList.toggle('live', liveSrc && ageMin2 <= 1);
    $('price').classList.toggle('stale', q.src === 'live' && stale);
    if (q.src === 'live') {
      /* 호가 색: 매수호가(현재가)는 빨강, 매도호가는 파랑. */
      let line = (q.last ? '체결 <b>' + num(q.last, dec) + '</b> · ' : '')
        + '매수 <b class="bq">' + num(q.bid || q.price, dec) + '</b>'
        + (q.ask ? ' · 매도 <b class="aq">' + num(q.ask, q.ask < 1 ? 3 : 2) + '</b>' : '');
      if (qt) {
        line += '<br>호가 ' + kstHHMM(qt) + ' · ' + agoText(qt)
          + (stale ? ' · <span class="old">낡음</span>' : '');
        if (stale && q.at) line += '<br><span class="srv">서버는 ' + q.at + '에 기록했어요</span>';
      } else if (q.at) {
        line += '<br>자동 ' + q.at + ' 갱신';
      }
      const yq = S.quotes[k];
      if (yq && yq.yahoo) line += '<br>' + yLine(yq);
      const sp = S.spare[k];
      if (sp) {
        const dq = q.price ? (sp.last / q.price - 1) * 100 : 0;
        line += '<br><span class="spare">우회 ' + num(sp.last, decOf(sp.last))
          + (sp.at ? ' · ' + kstHHMM(sp.at) : '')
          + (Math.abs(dq) >= 0.01 ? ' · ' + sgn(dq) + '%' : ' · 같음')
          + (sp.stale ? ' · 이전 값' : '') + '</span>';
      }
      $('sub').innerHTML = line;
    } else if (q.yahoo) {
      $('sub').innerHTML = yLine(q);
      $('price').classList.toggle('stale', !!q.delayed);
    } else {
      $('sub').textContent = q.src === 'manual'
        ? '직접 입력 · ' + (q.ss || '') + ' ' + q.at + ' 기록'
        : q.sess + (q.date ? ' · ' + q.date : '') + ' · ' + hhmm + ' 갱신 · 몇 분 늦을 수 있어요';
    }
    /* 예비 서버에서 받은 값이면 출처를 작은 글씨로 밝힌다(사장님 요청) */
    if (S.priceProxy && /ps-price-spare/.test(S.priceProxy)) {
      /* 현재 주가 바로 밑, 다른 설명보다 먼저 작게 */
      $('sub').innerHTML = '<span class="spare">예비 서버</span><br>' + $('sub').innerHTML;
    }
    /* 1분 안에 들어온 값이면 검은색, 그보다 오래됐으면 회색 — 신선도를 색으로 보여 준다 */
    const freshAge = q.gotAt ? (Date.now() - q.gotAt) : Infinity;
    $('sub').style.color = freshAge <= 60 * 1000 ? 'var(--ink)' : 'var(--dim)';
  } else {
    $('price').innerHTML = '<small>$</small>—';
    $('price').classList.remove('live', 'stale');
    $('sub').textContent = '시세를 못 받았어요';
  }
  $('refv').textContent = ref ? num(ref, ref < 1 ? 3 : 2) : '미정';
  if (document.activeElement !== $('refin')) $('refin').value = ref ? num(ref, ref < 1 ? 3 : 2) : '';
  $('auto').classList.toggle('hide', pub.mode !== 'manual');
  /* 화면 문구는 쉬운 말로, 날짜는 '11월 30일 09:10' 형태로 풀어 쓴다 */
  const atTxt = (() => {
    const t = String(pub.at || '');
    const m = t.match(/(\d{1,2})[-\/](\d{1,2})(?:\s+(\d{1,2}:\d{2}))?/) || t.match(/(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}:\d{2}))?/);
    if (!m) return '';
    if (m[1] && m[1].length === 4) return Number(m[2]) + '월 ' + Number(m[3]) + '일' + (m[4] ? ' ' + m[4] : '');
    return Number(m[1]) + '월 ' + Number(m[2]) + '일' + (m[3] ? ' ' + m[3] : '');
  })();
  $('refnote').textContent = !ref ? '기준가를 넣어 주세요.'
    : pub.refPrev ? '새 값을 못 받아서 예전 기준가를 쓰고 있어요'
    : pub.mode === 'manual' ? '직접 넣은 기준가예요 · 자동 계산은 멈춤'
    : (atTxt ? '최근 10거래일 종가 평균이에요 · ' + atTxt + ' 계산' : '최근 10거래일 종가 평균이에요');

  const sig = $('sig');
  sig.classList.remove('buy', 'sell');
  const sg = (q && ref) ? sigOf(k, q, ref) : null;
  if (!q || !ref) {
    $('call').textContent = !ref ? '기준가가 없어요' : '—';
    $('pct').textContent = ''; $('why').innerHTML = '';
    $('calc').innerHTML = ''; $('calc').classList.remove('on');
  } else if (!sg) {
    /* 매도호가가 없으면 스프레드를 모르므로 확률을 내지 않는다(지어내지 않음). */
    const dd = (q.price / ref - 1) * 100;
    if (dd < 0) { sig.classList.add('buy'); $('call').textContent = '기준가보다 ' + num(-dd) + '% 아래'; }
    else if (dd > 0) { sig.classList.add('sell'); $('call').textContent = '기준가보다 ' + num(dd) + '% 위'; }
    else { $('call').textContent = '기준가 자리예요'; }
    $('pct').textContent = '';
    $('why').textContent = '매도호가가 없어 확률은 내지 않아요 · 기준가 ' + sgn(dd) + '%';
    $('calc').innerHTML = ''; $('calc').classList.remove('on');
  } else {
    if (sg.side === 'sell') sig.classList.add('sell');
    else if (sg.side === 'buy') sig.classList.add('buy');
    $('call').textContent = sg.side === 'flat' ? '중립'
      : (sg.dev > 50 ? '매도 ' : '매수 ') + sg.dev.toFixed(2);
    $('pct').textContent = '';
    $('why').innerHTML = '기준가 ' + sgn(sg.d) + '% · 스프레드 ' + num(sg.spread, 1)
      + '% · 임계값 ' + num(sg.T, 1) + '% → '
      + (sg.side === 'flat' ? '중립(±' + S.sigDead + '점 안)' : sg.dev.toFixed(2) + '%')
      + (sg.stale ? ' · 호가 낡음' : '')
      + '<button class="qbtn" type="button" aria-label="계산 자세히">?</button>';
    sigObserve(k, sg);
    const obs = sigStats(k);
    const gTxt = num(sg.g, 1), fTxt = num(sg.f, 2), cTxt = num(sg.costFrac, 2);
    $('calc').innerHTML = '<div>중간가 ' + num(sg.mid, sg.mid < 1 ? 4 : 3) + ' · 기준가 ' + num(ref, ref < 1 ? 3 : 2)
      + ' → 괴리 ' + sgn(sg.d) + '% (임계값의 '
      + num(Math.abs(sg.d) / sg.T, 2) + '배)'
      + '\n임계값 = ' + num(sg.T0, 1) + '% (스프레드가 커도 안 키움) · 스프레드 ' + num(sg.spread, 1) + '%'
      + '\n자리 f = min(1, |' + sgn(sg.d) + '%| ÷ ' + num(sg.T0, 1) + '%) = ' + fTxt
      + '\n감점 = min(0.5, ' + num(sg.spread, 1) + '% ÷ ' + num(sg.T0, 1) + '%) = ' + cTxt
      + '\n점수 = 상한 ' + num(sg.E, 1) + ' × ' + fTxt + ' × (1 − ' + cTxt + ') = ' + gTxt
      + (sg.stale ? ' → 호가가 ' + Math.round(sg.ageMin) + '분 낡아 절반' : '')
      + '\n매도 우위 = 50 ' + (sg.d >= 0 ? '+' : '−') + ' ' + gTxt + ' = ' + sg.dev.toFixed(2) + '%'
      + (sg.dev === 50 ? '\n점수가 중립 폭(±' + S.sigDead + ') 안이라 중립으로 보여요.' : '')
      + '\n<b class="rule">규칙 점수 · 과거 승률 아님</b>'
      + '\n<b class="rule">상한 4점의 근거</b> 2026-11 1분봉 4종목 22거래일 실측 — 이 자리에서 3분 뒤 같은 방향 적중은 매도 +0~3%p, 매수 0(그날 기본값 대비). 기준가 괴리만으로는 큰 확신을 줄 근거가 없어, 상한을 50점에서 4점으로 낮췄어요.'
      + (obs ? '\n이 기기 관측 ' + obs.n + '건 · 3분 뒤 적중 ' + Math.round(obs.hit / obs.n * 100) + '%' : '')
      + '</div>';
    $('calc').classList.toggle('on', S.calcOpen);
  }

  const levels = pub.levels || [];
  const up = q ? levels.filter(l => l.p > q.price).sort((a, b) => a.p - b.p)[0] : null;
  const dns = q ? levels.filter(l => l.p < q.price).sort((a, b) => b.p - a.p).slice(0, 2) : [];
  const dec = (v) => num(v, 2);   /* 뚫을자리·지킬자리 모두 소수 둘째 자리까지 */
  $('upv').textContent = up ? dec(up.p) + (up.l ? ' · ' + up.l : '') : '—';
  /* '10일선' 자리가 보이는 칸에 마지막 자동 계산 시각을 아주 작게 붙인다(PosLevels.gs).
     뚫을자리면 라벨에 '10일선'이 이미 있으니 시각만, 지킬자리면 어느 값인지 함께 적는다. */
  const ma10 = levels.filter(l => /^10\s*일/.test(l.l || ''))[0] || null;
  const now0 = new Date();
  const md0 = ('0' + (now0.getMonth() + 1)).slice(-2) + '-' + ('0' + now0.getDate()).slice(-2);
  const at0 = pub.lv10at || '';
  const when0 = !at0 ? '' : (at0.slice(0, 5) === md0 ? '오늘 갱신' : at0.slice(0, 5) + ' 갱신');
  $('l10').textContent = (up && ma10 && up === ma10) ? when0 : '';
  $('l10d').textContent = (ma10 && when0 && dns.indexOf(ma10) >= 0 && up !== ma10) ? '10일선 · ' + when0 : '';
  $('uppct').textContent = up && q ? '+' + num((up.p / q.price - 1) * 100) + '%' : '';
  $('dnv').textContent = dns.length ? dns.map(x => dec(x.p)).join(' / ') : '—';
  $('dnpct').textContent = dns.length && q ? num((dns[0].p / q.price - 1) * 100) + '%' : '';

  $('hi').textContent = (q && Number(q.high) > 0 && Number(q.low) > 0)
    ? '오늘 고 ' + num(q.high, q.price < 1 ? 3 : 2) + ' · 저 ' + num(q.low, q.price < 1 ? 3 : 2) : '';

  const pv = posVals(k);
  if (pv.buy) {
    $('buyk').textContent = '매수단가';
    $('buyv').textContent = num(pv.buy, pv.buy < 1 ? 3 : 2) + (pv.shares ? ' × ' + pv.shares : '');
    $('buyv').className = 'v';
  } else {
    $('buyk').textContent = '보유';
    $('buyv').textContent = '없음';
    $('buyv').className = 'v';
  }
  /* 평가손익 — 수량이 0이면 칸을 숨긴다. */
  if (pv.buy && pv.shares > 0 && q) {
    const amount = q.price * pv.shares;
    const gain = (q.price - pv.buy) * pv.shares;
    const gpct = (q.price / pv.buy - 1) * 100;
    $('pnl').className = 'note ' + (gain >= 0 ? 'up' : 'dn');
    /* 달러 / 원화를 슬래시로 나란히 — 환율을 못 받으면 달러만 보여 준다 */
    const krw = fxRate ? (v) => Math.round(v * fxRate).toLocaleString('ko-KR') : null;
    $('pnl').textContent = '평가금액 $' + amount.toFixed(2)
      + (krw ? ' / ' + krw(amount) + '원' : '')
      + ' · 평가손익 ' + (gain >= 0 ? '+' : '−') + '$' + Math.abs(gain).toFixed(2)
      + (krw ? ' / ' + (gain >= 0 ? '+' : '−') + krw(Math.abs(gain)) + '원' : '')
      + ' (' + sgn(gpct, 2) + '%)';
  } else {
    $('pnl').className = 'note'; $('pnl').textContent = '';
  }
  if (document.activeElement !== $('buyin')) $('buyin').value = pv.buy ? num(pv.buy, pv.buy < 1 ? 3 : 2) : '';
  if (document.activeElement !== $('shin')) $('shin').value = pv.shares > 0 ? String(pv.shares) : '';
}

/* ── 기준가 직접 입력 ── */
function toVal(v) {
  return {
    fields: {
      schema: { integerValue: '1' }, ref: { doubleValue: Number(v.ref) },
      mode: { stringValue: v.mode }, at: { stringValue: v.at },
      history: { arrayValue: { values: (v.history || []).slice(0, 5).map(x => ({
        mapValue: { fields: { at: { stringValue: String(x.at) }, ref: { doubleValue: Number(x.ref) } } }
      })) } },
      levels: { arrayValue: { values: (v.levels || []).slice(0, 12).map(x => ({
        mapValue: { fields: { p: { doubleValue: Number(x.p) }, l: { stringValue: String(x.l || '') }, k: { stringValue: String(x.k || 'up') } } }
      })) } }
    }
  };
}

async function saveRef(toAuto) {
  const pub = S.pubs[sel] || {};
  let v = pub.ref;
  if (!toAuto) {
    v = Number(String($('refin').value).replace(/[^0-9.]/g, ''));
    if (!v || v <= 0) { $('refin').value = pub.ref ? num(pub.ref) : ''; return; }
  }
  const at = new Date().toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const hist = (pub.history || []).slice();
  if (!toAuto) hist.unshift({ at, ref: v });
  const doc = { ref: v, mode: toAuto ? 'auto' : 'manual', at, history: hist.slice(0, 5), levels: pub.levels || [] };
  const btn = $('refsave'); btn.disabled = true;
  refMsg('');
  let ok = false, code = 0;
  try {
    /* updateMask 필수 — 없으면 문서를 통째로 바꿔 man·log·auto 를 지운다. */
    const mask = ['ref', 'mode', 'at', 'history', 'levels']
      .map(f => 'updateMask.fieldPaths=' + f).join('&');
    const r = await fetch(fsUrl('pospub/' + sel) + '?' + mask, {
      method: 'PATCH', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(toVal(doc))
    });
    ok = r.ok; code = r.status;
  } catch (e) {}
  btn.disabled = false;
  if (ok) S.pubs[sel] = Object.assign({}, pub, doc);
  $('refsave').textContent = ok ? '저장됨' : '실패';
  setTimeout(() => { $('refsave').textContent = '저장'; }, 1300);
  if (!ok) {
    refMsg(code === 403
      ? '공유 비밀번호 입구로는 저장할 수 없어요. 구글 로그인(운영자)으로 들어오면 저장돼요.'
      : '저장 실패' + (code ? ' (' + code + ')' : '') + ' · 잠시 뒤 다시 해 주세요.');
  }
  paint();
  loadTabLogs();
}

function refMsg(t) {
  const el = $('refmsg');
  if (!el) return;
  el.textContent = t || '';
  el.classList.toggle('hide', !t);
}

/* ── 매수단가·수량 저장: 이 기기(localStorage) + 운영자 로그인일 때 Firestore pos/{ticker} ── */
async function savePos() {
  const buy = Number(String($('buyin').value).replace(/[^0-9.]/g, '')) || 0;
  const shares = Math.round(Number(String($('shin').value).replace(/[^0-9]/g, '')) || 0);
  if (buy < 0 || shares < 0 || (buy && buy > 100000) || shares > 10000000) {
    posMsg('값이 너무 커요. 다시 확인해 주세요.', true); return;
  }
  const rec = { set: 1, buy: buy > 0 ? buy : null, shares: shares, iso: new Date().toISOString() };
  S.localPos[sel] = rec;
  try { localStorage.setItem(posKey(sel), JSON.stringify(rec)); } catch (e) {}
  paint();
  const btn = $('possave'); btn.disabled = true;
  let note = '이 기기에 저장했어요.';
  if (S.isOwner) {
    /* 없는 칸(기존 기록 없음)에도 만들 수 있게 schema 를 함께 보낸다.
       값이 없으면 mask 에만 넣어 그 필드를 지운다(규칙: shares 는 0을 둘 수 없다). */
    const fields = { schema: { integerValue: '1' }, updated_at: { stringValue: todayStr() } };
    const paths = ['schema', 'updated_at'];
    if (buy > 0) { fields.buy = { doubleValue: buy }; paths.push('buy'); }
    else paths.push('buy');
    if (shares > 0) { fields.shares = { integerValue: String(shares) }; paths.push('shares'); }
    else paths.push('shares');
    try {
      const r = await fetch(fsUrl('pos/' + sel) + '?' + paths.map(p => 'updateMask.fieldPaths=' + p).join('&'), {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: fields })
      });
      note = r.ok ? '저장했어요.' : (r.status === 403 ? '이 기기에만 저장했어요(서버 권한 없음).' : '이 기기에만 저장했어요(서버 ' + r.status + ').');
    } catch (e) { note = '이 기기에만 저장했어요(연결 오류).'; }
  } else {
    note = '이 기기에 저장했어요. (서버 저장은 구글 로그인에서)';
  }
  btn.disabled = false;
  posMsg(note, false);
  setTimeout(() => posMsg('', false), 4000);
}

function posMsg(t, bad) {
  const el = $('posmsg');
  if (!el) return;
  el.textContent = t || '';
  el.style.color = bad ? 'var(--up)' : '#0E9384';
  el.classList.toggle('hide', !t);
}
