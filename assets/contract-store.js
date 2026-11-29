/* PARIS STUDIO — 계약서 보관·열람 (v1, 2026-11-29)
   ─────────────────────────────────────────────────────────────
   · 계약서를 만들면 계약/견 적 두 문서를 Firestore 에 저장하고, 각각 추측할 수 없는
     32자 토큰 링크를 만든다. 링크를 아는 사람은 그 문서 하나를 열 수 있다(목록은 없다).
   · 열람은 고객이 서명할 때 정한 6자리 비밀번호로 잠근다. 서버에는 pinHash(SHA-256)만 둔다.
   · 이메일 매직링크로 로그인한 본인(ownerEmail)은 /contract/my/ 에서 자기 계약만 본다.
   · 저장·출력·공유 횟수는 contracts/{token} 의 카운터와 events 하위 컬렉션에 남긴다.
     (클라이언트 기록이라 조작될 수 있다 — 화면에는 '기록은 참고용'으로 적는다.)
   설정: data/account.config.json 의 firebase(같은 프로젝트), data/contract.config.json 의 send.
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.ParisContracts) return;

  var SCRIPT = document.currentScript;
  var ROOT = (SCRIPT && SCRIPT.src) ? new URL(SCRIPT.src, location.href).pathname.replace(/assets\/contract-store\.js.*$/, '') : '../';
  var K = 'paris-contract-auth-v1';
  var STORE = { cfg: null, fb: null, send: null, ready: null, user: null, err: null };

  /* ---------- 작은 도구 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }
  function won(n) { var v = Number(n) || 0; return (v < 0 ? '-' : '') + Math.abs(v).toLocaleString('ko-KR'); }
  function digits(s) { return String(s || '').replace(/[^0-9]/g, ''); }
  function maskEmail(e) {
    var s = String(e || '');
    var at = s.indexOf('@');
    if (at < 1) return s ? s.slice(0, 2) + '***' : '비회원';
    var name = s.slice(0, at), host = s.slice(at);
    return (name.length <= 3 ? name.slice(0, 1) + '***' : name.slice(0, 3) + '***') + host;
  }
  function hex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function randomToken() {
    var a = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return hex(a);
  }
  async function sha256(s) {
    if (!window.crypto || !crypto.subtle) throw new Error('이 브라우저에서는 잠금을 쓸 수 없어요.');
    var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return hex(buf);
  }
  function pinProblem(pin) {
    var p = String(pin || '');
    if (!/^[0-9]{6}$/.test(p)) return '6자리 숫자로 정해 주세요.';
    if (/^(\d)\1{5}$/.test(p)) return '너무 쉬운 번호예요. 다른 번호를 정해 주세요.';
    var seq = '';
    for (var s = 0; s <= 9; s++) { for (var i = 0; i < 6; i++) seq += (s + i) % 10; }
    var seq2 = '';
    for (var s2 = 9; s2 >= 0; s2--) { for (var i2 = 0; i2 < 6; i2++) seq2 += (s2 - i2 + 10) % 10; }
    if (seq.indexOf(p) >= 0 || seq2.indexOf(p) >= 0) return '너무 쉬운 번호예요. 다른 번호를 정해 주세요.';
    return '';
  }
  function ts(v) { return v ? String(v).replace('T', ' ').slice(0, 16) : ''; }
  function ymd(d) {
    var p = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  /* ---------- 설정 ---------- */
  function loadJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function init() {
    if (STORE.ready) return STORE.ready;
    STORE.ready = Promise.all([loadJSON(ROOT + 'data/account.config.json'), loadJSON(ROOT + 'data/contract.config.json')])
      .then(function (r) {
        var acc = r[0] || {}, cc = r[1] || {};
        STORE.fb = (acc.on !== false && acc.firebase && acc.firebase.projectId && acc.firebase.apiKey) ? acc.firebase : null;
        STORE.send = (cc.send || {});
        STORE.cfg = cc;
        STORE.user = readAuth();
        return STORE;
      });
    return STORE.ready;
  }
  function project() { return STORE.fb ? STORE.fb.projectId : ''; }
  function key() { return STORE.fb ? STORE.fb.apiKey : ''; }
  function fsURL(path) {
    /* path 에 이미 쿼리(updateMask 등)가 있으면 & 로 잇는다 — ? 를 두 번 쓰면 key 가 마지막 값에 붙어 400 */
    var sep = path.indexOf('?') >= 0 ? '&' : '?';
    return 'https://firestore.googleapis.com/v1/projects/' + project() + '/databases/(default)/documents/' + path + sep + 'key=' + encodeURIComponent(key());
  }
  function authHeader() {
    var u = STORE.user;
    return (u && u.idToken && u.exp > Date.now() + 30000) ? { Authorization: 'Bearer ' + u.idToken } : {};
  }

  /* ---------- Firestore 값 변환 ---------- */
  function enc(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'string') return { stringValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
    if (typeof v === 'object') {
      var f = {};
      Object.keys(v).forEach(function (k) { f[k] = enc(v[k]); });
      return { mapValue: { fields: f } };
    }
    return { stringValue: String(v) };
  }
  function dec(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('booleanValue' in v) return !!v.booleanValue;
    if ('nullValue' in v) return null;
    if ('timestampValue' in v) return v.timestampValue;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(dec);
    if ('mapValue' in v) {
      var o = {}, f = v.mapValue.fields || {};
      Object.keys(f).forEach(function (k) { o[k] = dec(f[k]); });
      return o;
    }
    return null;
  }
  function docData(doc) {
    if (!doc || !doc.fields) return null;
    var o = {}, f = doc.fields;
    Object.keys(f).forEach(function (k) { o[k] = dec(f[k]); });
    return o;
  }

  /* ---------- 인증 (이메일 매직링크, Firebase Identity Toolkit REST) ---------- */
  function readAuth() {
    try {
      var o = JSON.parse(localStorage.getItem(K) || 'null');
      if (!o || !o.email) return null;
      return o;
    } catch (e) { return null; }
  }
  function writeAuth(o) {
    try { o ? localStorage.setItem(K, JSON.stringify(o)) : localStorage.removeItem(K); } catch (e) {}
    STORE.user = o;
  }
  function itURL(method) {
    return 'https://identitytoolkit.googleapis.com/v1/accounts:' + method + '?key=' + encodeURIComponent(key());
  }
  function continueURL() { return location.origin + ROOT + 'contract/my/'; }
  async function sendLink(email) {
    await init();
    if (!STORE.fb) throw new Error('로그인 연결이 아직 없어요.');
    var res = await fetch(itURL('sendOobCode'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestType: 'EMAIL_SIGNIN', email: email, continueUrl: continueURL(), canHandleCodeInApp: true })
    });
    var j = await res.json().catch(function () { return null; });
    if (!res.ok) throw new Error((j && j.error && j.error.message) || ('메일을 보내지 못했어요 (HTTP ' + res.status + ')'));
    try { localStorage.setItem('paris-contract-email', email); } catch (e) {}
    return true;
  }
  async function completeLink() {
    await init();
    var q = new URLSearchParams(location.search);
    var code = q.get('oobCode');
    if (!code || q.get('mode') !== 'signIn') return null;
    var email = '';
    try { email = localStorage.getItem('paris-contract-email') || ''; } catch (e) {}
    if (!email) { return { error: '이 링크를 연 브라우저에서 다시 로그인을 시작해 주세요.' }; }
    var res = await fetch(itURL('signInWithEmailLink'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, oobCode: code })
    });
    var j = await res.json().catch(function () { return null; });
    if (!res.ok) return { error: '링크가 만료됐어요. 다시 받아 주세요.' };
    writeAuth({ email: String(j.email || email).toLowerCase(), idToken: j.idToken, refreshToken: j.refreshToken, exp: Date.now() + (Number(j.expiresIn) || 3600) * 1000 });
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    return { ok: true, email: STORE.user.email };
  }
  async function refresh() {
    var u = STORE.user;
    if (!u || !u.refreshToken) return null;
    if (u.exp > Date.now() + 30000) return u;
    var res = await fetch('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(key()), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: u.refreshToken })
    });
    var j = await res.json().catch(function () { return null; });
    if (!res.ok || !j || !j.id_token) { writeAuth(null); return null; }
    writeAuth({ email: u.email, idToken: j.id_token, refreshToken: j.refresh_token || u.refreshToken, exp: Date.now() + Number(j.expires_in || 3600) * 1000 });
    return STORE.user;
  }
  async function authed(url, opt) {
    await init(); await refresh();
    var h = Object.assign({}, (opt && opt.headers) || {}, authHeader());
    var res = await fetch(url, Object.assign({}, opt, { headers: h }));
    if (res.status === 401 || res.status === 403) throw new Error('로그인이 필요해요.');
    return res;
  }
  async function logout() { writeAuth(null); }
  function user() { return STORE.user; }

  /* ---------- 저장 ---------- */
  function pinHashOf(token, pin) {
    return sha256(String(token) + ':' + String(pin));
  }
  async function putDoc(path, data) {
    var body = { fields: {} };
    Object.keys(data).forEach(function (k) { body.fields[k] = enc(data[k]); });
    var res = await fetch(fsURL(path), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      var j = await res.json().catch(function () { return null; });
      var msg = (j && j.error && j.error.status) || ('HTTP ' + res.status);
      throw new Error('보관하지 못했어요 (' + msg + ')');
    }
    return res.json();
  }
  function summaryOf(v, kind, docNo, token, pairToken) {    return {
      token: token, kind: kind, docNo: docNo, pairToken: pairToken,
      company: v.company || '', rep: v.rep || '',
      total: (v.amounts && v.amounts.total) || 0,
      issued_on: v.issuedOn || ymd(new Date()),
      ownerEmail: (v.ownerEmail || '').toLowerCase()
    };
  }
  function nameNorm(n) { return String(n || '').replace(/[\s\-_.]/g, ''); }

  /* 영업 실적 색인 — repIndex/{code}/items/{token}
     계약서 원본에는 고객 이름·번호가 있으니 여기에는 가린 이름만 둔다(김○○).
     규칙이 아직 배포되지 않았으면 조용히 실패하고, 계약 저장은 그대로 진행된다. */
  function maskPerson(n) {
    var s = String(n || '').trim();
    if (!s) return '';
    if (s.length <= 1) return s;
    return s.slice(0, 1) + new Array(s.length).join('○');
  }
  function normalizeCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function putRepIndex(v, token) {
    var code = normalizeCode(v.repCode);
    if (!code) return Promise.resolve(null);
    var idx = {
      schema: 1, code: code, token: token,
      docNo: (v.docs && v.docs.contract_no) || '',
      at: new Date().toISOString(),
      amount: (v.amounts && v.amounts.total) || 0,
      status: (v.status || 'signed'),
      repName: v.repName || '',
      repTitle: v.repTitle || '',
      repTier: v.repTier || '',
      repRate: (typeof v.repRate === 'number') ? v.repRate : 0,
      repDiscount: (typeof v.repDiscount === 'number') ? v.repDiscount : 0,
      customerMasked: maskPerson(v.customer && (v.customer.company || v.customer.rep)),
      depositWait: (v.status === 'pending')
    };
    return putDoc('repIndex/' + code + '/items/' + token, idx);
  }
  function phoneNorm(p) {
    var d = String(p || '').replace(/[^0-9]/g, '');
    if (d.length === 11) return d.slice(0, 3) + d.slice(3, 7) + d.slice(7);   /* 01012345678 */
    if (d.length === 10) return d.slice(0, 3) + d.slice(3, 6) + d.slice(6);
    return d;
  }
  async function claimHash(name, phone) {
    return sha256('claim:' + nameNorm(name) + '|' + phoneNorm(phone));
  }
  async function save(v) {
    await init();
    if (!STORE.fb) throw new Error('보관 연결이 아직 없어요.');
    var ek = (v.ownerEmail || '').toLowerCase();
    var which = v.which === 'contract' || v.which === 'quote' ? v.which : 'both';
    var makeC = which !== 'quote', makeQ = which !== 'contract';
    var ct = randomToken(), qt = randomToken();
    var ph = await claimHash(v.customer && v.customer.rep, v.customer && (v.customer.contact || v.customer.phone));
    var common = {
      ownerEmail: ek,      nameNorm: nameNorm(v.customer && v.customer.rep),
      phoneNorm: phoneNorm(v.customer && (v.customer.contact || v.customer.phone)),
      phoneHash: ph,
      claimCount: 0,
      customer: v.customer, items: v.items, amounts: v.amounts, terms: v.terms,
      signature: v.signature || '', consents: v.consents || {},
      docs: v.docs, subject: v.subject || '',
      pinFormat: '6digit', pinFailCount: 0, pinLockUntil: 0,
      savedCount: 0, printedCount: 0, sharedCount: 0, openedCount: 0,
      lastSavedAt: '', lastSavedBy: '', lastPrintedAt: '', lastPrintedBy: '', firstOpenedAt: '',
      createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 365 * 864e5).toISOString(),
      version: v.version || '',
      /* 영업자(담당) 기록 — 내부 실적용. 고객 문서·PDF·열람 화면에는 넣지 않는다. */
      repCode: (typeof v.repCode === 'string' && v.repCode) ? v.repCode : null,
      repName: v.repName || '',
      repTitle: v.repTitle || '',
      repTier: v.repTier || '',
      repRate: (typeof v.repRate === 'number') ? v.repRate : 0,
      repDiscount: (typeof v.repDiscount === 'number') ? v.repDiscount : 0
    };
    /* 계약 당시 화면 — 그때의 문서·계좌·조항·금액을 함께 보관한다(읽기 전용) */
    if (v.snapshot && typeof v.snapshot === 'object') common.snapshot = v.snapshot;
    var out = { contract: null, quote: null };
    if (makeC) {
      var cData = Object.assign({}, common, { kind: 'contract', docNo: v.docs.contract_no, quoteNo: v.docs.quote_no,
        pairToken: makeQ ? qt : '', pinHash: v.pin ? await pinHashOf(ct, v.pin) : '',
        status: v.status || 'signed', signedAt: v.signedAt || '', signedBy: v.signedBy || '' });
      await putDoc('contracts/' + ct, cData);
      out.contract = { token: ct, url: viewURL(ct), sign: signURL(ct) };
      await putDoc('owners/' + encodeURIComponent(ek || '_none') + '/items/' + ct, summaryOf(v, 'contract', v.docs.contract_no, ct, makeQ ? qt : ''));
      await putRepIndex(v, ct, cData).catch(function () { return null; });
    }
    if (makeQ) {
      var qData = Object.assign({}, common, { kind: 'quote', docNo: v.docs.quote_no, contractNo: v.docs.contract_no,
        pairToken: makeC ? ct : '', pinHash: v.pin ? await pinHashOf(qt, v.pin) : '', signature: '',
        status: v.status || 'signed', signedAt: v.signedAt || '', signedBy: v.signedBy || '' });
      await putDoc('contracts/' + qt, qData);
      out.quote = { token: qt, url: viewURL(qt), sign: signURL(qt) };
      await putDoc('owners/' + encodeURIComponent(ek || '_none') + '/items/' + qt, summaryOf(v, 'quote', v.docs.quote_no, qt, makeC ? ct : ''));
    }
    return out;
  }
  function viewURL(token) { return location.origin + ROOT + 'contract/view/?c=' + encodeURIComponent(token); }
  function signURL(token) { return location.origin + ROOT + 'contract/sign/?c=' + encodeURIComponent(token); }
  async function sign(token, opt) {
    await init();
    opt = opt || {};
    var fields = {
      pinHash: opt.pinHash || '', pinFormat: opt.pinFormat || '6digit',
      signature: opt.signature || '', signedAt: new Date().toISOString(),
      signedBy: opt.signedBy || 'guest', status: 'signed',
      pinFailCount: 0, pinLockUntil: 0
    };
    if (opt.email) fields.ownerEmail = String(opt.email).toLowerCase();
    var mask = Object.keys(fields).map(function (k) { return 'updateMask.fieldPaths=' + k; }).join('&');
    var body = { fields: {} };
    Object.keys(fields).forEach(function (k) { body.fields[k] = enc(fields[k]); });
    var res = await fetch(fsURL('contracts/' + token + '?' + mask), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('서명을 저장하지 못했어요 (HTTP ' + res.status + ')');
    return true;
  }

  /* ---------- 읽기 ---------- */
  async function get(token) {
    await init();
    if (!STORE.fb || !token) return null;
    var res = await fetch(fsURL('contracts/' + encodeURIComponent(token)));
    if (res.status === 404) return null;
    if (!res.ok) return null;
    return docData(await res.json());
  }
  async function mine() {
    await init();
    var u = await refresh();
    if (!u) return [];
    var res = await fetch(fsURL('owners/' + encodeURIComponent(u.email) + '/items'), { headers: authHeader() });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error('목록을 불러오지 못했어요 (HTTP ' + res.status + ')');
    var j = await res.json();
    var list = (j.documents || []).map(docData).filter(Boolean);
    var full = await Promise.all(list.map(function (it) { return get(it.token).catch(function () { return null; }); }));
    return list.map(function (it, i) { return Object.assign({}, it, { data: full[i] }); });
  }

  /* ---------- 이름+번호로 내 계약 찾기 (서버가 처리) ---------- */
  async function claim(name, phone) {
    await init();
    var ep = STORE.send && STORE.send.endpoint;
    if (!ep) return { ok: false, error: '연결이 아직 없어요.' };
    var u = await refresh();
    if (!u) return { ok: false, error: '먼저 로그인해 주세요.' };
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 25000);
    try {
      var res = await fetch(ep, {
        method: 'POST', body: JSON.stringify({
          key: (STORE.send && STORE.send.key) || '',
          action: 'claim', idToken: u.idToken,
          name: String(name || '').trim(), phone: String(phone || '').trim(),
          require_pin: !!((STORE.cfg && STORE.cfg.claim) || {}).requirePin
        }), signal: ctl ? ctl.signal : undefined
      });
      clearTimeout(timer);
      var j = await res.json().catch(function () { return null; });
      if (!j) return { ok: false, error: '응답을 읽지 못했어요.' };
      if (j.ok === true || j.status === 200) {
        var items = j.items || [];
        /* 서버가 ownerEmail 을 바꿔 주면, 마이페이지 목록(색인)은 내가 만든다. */
        for (var i = 0; i < items.length; i++) {
          try {
            var d = await get(items[i].token);
            if (d) await putDoc('owners/' + encodeURIComponent(u.email) + '/items/' + items[i].token,
              summaryOf({ company: d.customer && d.customer.company, rep: d.customer && d.customer.rep,
                amounts: d.amounts, ownerEmail: u.email, issuedOn: d.docs && d.docs.issued_on },
                d.kind, d.docNo, items[i].token, d.pairToken || ''));
          } catch (e) {}
        }
        return { ok: true, items: items, count: j.count || items.length, blocked: j.blocked || [] };
      }
      var st = j.status;
      if (st === 429) return { ok: false, status: 429, error: '시도가 너무 많아요. 잠시 뒤 다시 해 주세요.' };
      if (st === 400) return { ok: false, status: 400, error: j.error || '이메일 인증을 먼저 해 주세요.' };
      return { ok: false, status: st, error: j.error || '찾지 못했어요.' };
    } catch (e) {
      clearTimeout(timer);
      return { ok: false, error: (e && e.name === 'AbortError') ? '응답이 늦어 그만두었어요' : '인터넷 연결을 확인해 주세요.' };
    }
  }

  /* ---------- 카운터·잠금 ---------- */
  var LAST = {};
  async function bump(token, type, by) {
    if (!STORE.fb || !token) return null;
    by = by || (STORE.user ? STORE.user.email : 'guest');
    var map = { save: 'savedCount', print: 'printedCount', share: 'sharedCount', open: 'openedCount' };
    var f = map[type];
    if (!f) return null;
    var doc = 'projects/' + project() + '/databases/(default)/documents/contracts/' + token;
    var tf = [{ fieldPath: f, increment: { integerValue: '1' } }];
    if (type === 'print') tf.push({ fieldPath: 'lastPrintedAt', setToServerValue: 'REQUEST_TIME' });
    if (type === 'save') tf.push({ fieldPath: 'lastSavedAt', setToServerValue: 'REQUEST_TIME' });
    if (type === 'open') tf.push({ fieldPath: 'firstOpenedAt', setToServerValue: 'REQUEST_TIME' });
    var byField = type === 'print' ? 'lastPrintedBy' : type === 'save' ? 'lastSavedBy' : '';
    try {
      await fetch('https://firestore.googleapis.com/v1/projects/' + project() + '/databases/(default)/documents:commit?key=' + encodeURIComponent(key()), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ writes: [{ transform: { document: doc, fieldTransforms: tf } }] })
      });
      if (byField) {
        await fetch(fsURL('contracts/' + token + '?updateMask.fieldPaths=' + byField), {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields: { [byField]: enc(by) } })
        });
      }
      await fetch(fsURL('contracts/' + token + '/events'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { type: enc(type), by: enc(by), at: enc(new Date().toISOString()), ua: enc(String(navigator.userAgent || '').slice(0, 120)) } })
      });
      LAST[token] = LAST[token] || {};
      LAST[token][type] = by;
    } catch (e) { STORE.err = e; }
    return { type: type, by: by };
  }
  function lockState(data) {
    var until = Number(data && data.pinLockUntil) || 0;
    if (until > Date.now()) return { locked: true, mins: Math.max(1, Math.ceil((until - Date.now()) / 60000)) };
    return { locked: false, mins: 0, fails: Number(data && data.pinFailCount) || 0 };
  }
  async function failPin(token, data) {
    var n = (Number(data && data.pinFailCount) || 0) + 1;
    var lock = n >= 5 ? Date.now() + 10 * 60000 : 0;
    try {
      await fetch(fsURL('contracts/' + token + '?updateMask.fieldPaths=pinFailCount&updateMask.fieldPaths=pinLockUntil'), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { pinFailCount: enc(n), pinLockUntil: enc(lock) } })
      });
    } catch (e) {}
    return { fails: n, remaining: Math.max(0, 5 - n), locked: !!lock, mins: lock ? 10 : 0 };
  }
  async function clearPinFails(token) {
    try {
      await fetch(fsURL('contracts/' + token + '?updateMask.fieldPaths=pinFailCount&updateMask.fieldPaths=pinLockUntil'), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { pinFailCount: enc(0), pinLockUntil: enc(0) } })
      });
    } catch (e) {}
  }
  async function checkPin(token, data, pin) {
    var lk = lockState(data);
    if (lk.locked) return { ok: false, locked: true, mins: lk.mins };
    var h = await pinHashOf(token, pin);
    if (h === (data.pinHash || '')) { clearPinFails(token); return { ok: true }; }
    var r = await failPin(token, data);
    return { ok: false, fails: r.fails, remaining: r.remaining, locked: r.locked, mins: r.mins };
  }
  async function setPin(token, pin) {
    var h = await pinHashOf(token, pin);
    var res = await fetch(fsURL('contracts/' + token + '?updateMask.fieldPaths=pinHash'), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { pinHash: enc(h) } })
    });
    return res.ok;
  }
  function isOwner(data) {
    var u = STORE.user;
    return !!(u && data && String(data.ownerEmail || '').toLowerCase() === String(u.email || '').toLowerCase());
  }
  function isOperator() {
    var u = STORE.user;
    return !!(u && String(u.email || '').toLowerCase() === 'whp3569@gmail.com');
  }

  /* ---------- PDF ---------- */
  function payloadFromDoc(d, action) {
    var c = d.customer || {}, docs = d.docs || {}, t = d.terms || {};
    var company = (STORE.cfg && STORE.cfg.company_mail) || '';
    return {
      key: (STORE.send && STORE.send.key) || '',
      to: c.email || '',
      cc: 'none', reply_to: company,
      subject: '[계약·견적] ' + (c.company || '') + ' · ' + ((d.items || [])[0] || {}).name,
      doc_no: docs.contract_no || d.docNo || '',
      quote_no: docs.quote_no || '',
      action: action || '',
      customer: { company: c.company || '', rep: c.rep || '', biz: c.biz_no || '', address: c.address || '', phone: c.contact || '', email: c.email || '' },
      items: (d.items || []).map(function (it) { return { name: it.name, unit: it.unit, qty: it.qty }; }),
      discount: t.discount_plan || 0, discount2: t.discount_extra || 0, disc_reason: t.discount_reason || '',
      plan: t.plan || '', start: t.start || '', end: t.end || '', pay: t.pay || '',
      pay_mode: t.pay_mode || '', deposit_pct: (t.deposit_pct === 0 || t.deposit_pct) ? t.deposit_pct : '', balance_due: t.balance_due || '',
      partner: docs.partner || { name: '', phone: '', email: '' },
      signer: c.signer || c.rep || '',
      signature: d.signature || '',
      issued_at: docs.issued_on || '',
      quote_valid_days: docs.valid_days || 14
    };
  }
  async function pdf(d, kind, pin) {
    await init();
    var ep = STORE.send && STORE.send.endpoint;
    if (!ep) return { ok: false, error: 'PDF 저장은 연결되면 바로 돼요.' };
    var body = payloadFromDoc(d, 'pdf');
    body.which = kind || 'contract';
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 25000);
    try {
      var res = await fetch(ep, { method: 'POST', body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined });
      clearTimeout(timer);
      var j = await res.json().catch(function () { return null; });
      if (!j) return { ok: false, error: '응답을 읽지 못했어요.' };
      var st = j.status;
      if (j.ok !== true && !(st === 'sent' || st === 'ok' || st === 200 || st === 'success')) {
        return { ok: false, error: (j.error || ('발송 서버 오류(' + st + ')')) };
      }
      var list = (j.files || j.attachments || []).filter(function (f) { return f && (f.base64 || f.data_url); });
      var pick = list.filter(function (f) { return (f.kind || '') === kind; });
      var f = (pick[0] || list[0]);
      if (!f) return { ok: false, error: 'PDF 응답이 비어 있어요.' };
      var name = (kind === 'quote' ? '견적서' : '계약서') + '_' + String((d.customer && (d.customer.company || d.customer.rep)) || '고객').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 30) + '_' + (kind === 'quote' ? (d.docs && d.docs.quote_no) : (d.docs && d.docs.contract_no)) + '.pdf';
      var enc = await encryptPdf(blobOf(f.base64 || f.data_url), pin);
      return { ok: true, name: name, blob: enc.blob, encrypted: enc.encrypted };
    } catch (e) {
      clearTimeout(timer);
      return { ok: false, error: (e && e.name === 'AbortError') ? '응답이 늦어 그만두었어요' : '인터넷 연결을 확인해 주세요' };
    }
  }
  var PDFLIB = null;
  function loadPdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (PDFLIB) return PDFLIB;
    PDFLIB = new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = ROOT + 'assets/vendor/pdf-lib.min.js';
      sc.onload = function () { resolve(window.PDFLib); };
      sc.onerror = function () { PDFLIB = null; reject(new Error('암호화 도구를 불러오지 못했어요')); };
      document.head.appendChild(sc);
    });
    return PDFLIB;
  }
  function ownerPw() {
    var a = new Uint8Array(24); (window.crypto || window.msCrypto).getRandomValues(a);
    return hex(a);
  }
  async function encryptPdf(blob, pin) {
    var on = !(STORE.cfg && STORE.cfg.pdf && STORE.cfg.pdf.encrypt === false);
    if (!on || !pin) return { blob: blob, encrypted: false, reason: on ? 'pin' : 'off' };
    try {
      var lib = await loadPdfLib();
      var bytes = new Uint8Array(await blob.arrayBuffer());
      var doc = await lib.PDFDocument.load(bytes, { ignoreEncryption: true });
      doc.encrypt({
        userPassword: String(pin), ownerPassword: ownerPw(), algorithm: 'AES-128',
        permissions: { printing: false, copying: false, modifying: false, annotating: true, fillingForms: true, documentAssembly: false }
      });
      var out = await doc.save();
      return { blob: new Blob([out], { type: 'application/pdf' }), encrypted: true };
    } catch (e) {
      return { blob: blob, encrypted: false, reason: 'error' };
    }
  }
  function blobOf(b64) {
    var s = String(b64 || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
    var bin = atob(s), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: 'application/pdf' });
  }
  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a);
    try { a.click(); } catch (e) { window.open(url, '_blank'); }
    setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 3000);
    setTimeout(function () { URL.revokeObjectURL(url); }, 120000);
  }

  /* ---------- 입금 계좌 ---------- */
  function bankInfo() {
    var b = (STORE.cfg && STORE.cfg.bank) || {};
    if (!b.bank || !b.account) return null;
    var acc = String(b.account_display || b.account).trim();
    if (acc.indexOf('-') < 0) acc = fmtAccount(acc);
    return { bank: b.bank, holder: b.holder || '', account: acc, raw: String(b.account).trim(), note: b.note || '' };
  }
  function fmtAccount(a) {
    var d = String(a || '').replace(/[^0-9]/g, '');
    if (d.length === 13) return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6);
    return d.replace(/(\d{4})(?=\d)/g, '$1-');
  }
  function bankHTML(amount, style, terms) {
    var b = bankInfo();
    var p = payInfo(amount, terms);
    var s = style || 'screen';
    var acctLine = b ? (esc(b.bank) + ' ' + esc(b.account) + (b.holder ? ' <span style="color:#5B4A55">· 예금주 ' + esc(b.holder) + '</span>' : '')) : '';
    if (s === 'print') {
      if (!b && p.mode !== 'split') return '';
      var rows = '';
      if (b) rows += '<tr><th style="width:30%">입금 계좌</th><td>' + esc(b.bank) + ' ' + esc(b.account) + (b.holder ? ' · 예금주 ' + esc(b.holder) : '') + '</td></tr>';
      if (p.mode === 'split') {
        rows += '<tr><th>계약금 ' + p.pct + '% — 지금 입금하실 금액</th><td><b>' + won(p.deposit) + '원</b> <span style="font-size:9pt;color:#5B4A55">(부가세 포함 · 계약 체결 시)</span></td></tr>' +
          '<tr><th>잔금 ' + (100 - p.pct) + '% — 납부 기일 ' + esc(p.due || '별도 협의') + '</th><td><b>' + won(p.balance) + '원</b> <span style="font-size:9pt;color:#5B4A55">(부가세 포함 · ' + esc(p.due || '별도 협의') + '까지)</span></td></tr>' +
          '<tr><th>합계 (부가세 포함)</th><td><b>' + won(p.total) + '원</b></td></tr>';
      } else {
        rows += '<tr><th>입금액 (부가세 포함)</th><td><b>' + won(p.total) + '원</b></td></tr>';
      }
      if (b && b.note) rows += '<tr><th>안내</th><td style="font-size:9pt;color:#444">' + esc(b.note) + '</td></tr>';
      return '<table class="doc-tb" style="margin-top:8px">' + rows + '</table>';
    }
    if (!b && p.mode !== 'split') return '';
    var html = '<div class="bank">';
    if (b) {
      html += '<div class="bk-h">입금 계좌</div>' +
        '<div class="bk-row"><span class="bk-name">' + esc(b.bank) + (b.holder ? ' · ' + esc(b.holder) : '') + '</span>' +
        '<button type="button" class="bk-copy" data-acct="' + esc(b.raw) + '">복사</button></div>' +
        '<div class="bk-no">' + esc(b.account) + '</div>';
    }
    if (p.mode === 'split') {
      html += '<div class="bk-amt">지금 입금하실 금액 <b>' + won(p.deposit) + '원</b><span class="bk-pct">계약금 ' + p.pct + '% · 부가세 포함 · 계약 체결 시</span></div>' +
        '<div class="bk-next">잔금 ' + (100 - p.pct) + '% <b>' + won(p.balance) + '원</b> · ' + esc(p.due || '별도 협의') + '까지</div>' +
        '<div class="bk-tot">합계 ' + won(p.total) + '원</div>';
    } else {
      html += '<div class="bk-amt">입금 금액 <b>' + won(p.total) + '원</b><span class="bk-pct">부가세 포함' + (p.mode === 'full' ? ' · 일시불' : '') + '</span></div>';
    }
    if (b && b.note) html += '<p class="bk-note">' + esc(b.note) + '</p>';
    return html + '</div>';
  }

  /* ---------- 입금 방법(계약금·잔금) — 화면·인쇄·PDF·열람이 같은 규칙을 쓴다 ---------- */
  /* total: 실 납부액(부가세 포함). terms: {pay_mode:'split'|'full', deposit_pct, balance_due}.
     저장값이 없는 옛 문서는 mode '' → 총액 한 줄. */
  function payInfo(total, terms) {
    var t = Math.max(0, Math.round(Number(total) || 0));
    var th = terms || {};
    var raw = String(th.pay_mode || '');
    var mode = (raw === 'full' || raw === 'split') ? raw
      : ((th.deposit_pct !== undefined && th.deposit_pct !== null && th.deposit_pct !== '') ? 'split' : '');
    if (!mode) return { mode: '', total: t, pct: 0, deposit: t, balance: 0, due: '' };
    if (mode === 'full') return { mode: 'full', total: t, pct: 100, deposit: t, balance: 0, due: '' };
    var p = Math.round(Number(th.deposit_pct));
    if (!(p >= 1 && p <= 99)) p = 50;
    var dep = Math.round(t * p / 100);
    return { mode: 'split', total: t, pct: p, deposit: dep, balance: t - dep, due: String(th.balance_due || '') };
  }
  function payLabel(p) {
    if (p.mode === 'split') return '계약금 ' + p.pct + '% · 잔금 ' + (100 - p.pct) + '%';
    if (p.mode === 'full') return '일시불';
    return '';
  }

  /* 저장된 문서의 품목 — 지금은 배열이지만, 예전에 문자열 하나로 저장한 문서도 1줄로 읽는다 */
  function itemsOf(data) {
    var raw = (data && data.items) || [];
    if (typeof raw === 'string') {
      var nm = raw.trim();
      return nm ? [{ name: nm, qty: 1, unit: 0, amount: Number((data.amounts || {}).gross) || 0 }] : [];
    }
    if (!Array.isArray(raw)) return [];
    return raw.map(function (it) {
      if (typeof it === 'string') return { name: it, qty: 1, unit: 0, amount: 0 };
      return it || {};
    }).filter(function (it) { return it.name; });
  }

  /* ---------- 문서 HTML (열람 화면·인쇄 공용) ---------- */
  function docHTML(data) {
    if (!data) return '';
    var kind = data.kind === 'quote' ? 'quote' : 'contract';
    var a = data.amounts || {}, t = data.terms || {}, d = data.docs || {}, c = data.customer || {};
    var disc = Number(a.discount) || 0;
    var td = 'border:1px solid #E6D8DE;padding:6px 8px';
    var items = itemsOf(data).map(function (it) {
      return '<tr><td style="' + td + '">' + esc(it.name) + '</td><td style="' + td + ';text-align:right">' + (it.qty || 1) + '</td>' +
        '<td style="' + td + ';text-align:right">' + won(it.unit) + '</td><td style="' + td + ';text-align:right">' + won(it.amount) + '</td></tr>';
    }).join('');
    var totals = '<tr><td style="' + td + '">공급가액</td><td style="' + td + ';text-align:right">' + won(a.supply) + '원</td></tr>' +
      '<tr><td style="' + td + '">부가세 (' + Math.round((a.vat_rate || 0.1) * 100) + '%)</td><td style="' + td + ';text-align:right">' + won(a.vat) + '원</td></tr>' +
      '<tr><td style="' + td + '">합계 (부가세 포함)</td><td style="' + td + ';text-align:right"><b>' + won(a.gross || a.total) + '원</b></td></tr>' +
      (disc ? '<tr><td style="' + td + '">할인</td><td style="' + td + ';text-align:right">-' + won(disc) + '원</td></tr>' +
        '<tr><td style="' + td + '">실 납부액</td><td style="' + td + ';text-align:right"><b>' + won(a.total) + '원</b></td></tr>' : '');
    var pay = payInfo(a.total, t);
    var payBox = '<div style="margin:10px 0 12px;padding:12px 14px;border:1px solid #E4CBD5;border-radius:14px;background:#FDF7FA">' +
      '<div style="font-size:12px;font-weight:700;color:#7A6470">' + (pay.mode === 'split' ? '지금 입금하실 금액 (계약금 ' + pay.pct + '%)' : '입금 금액 (부가세 포함)') + '</div>' +
      '<div style="font-size:26px;font-weight:800;color:#8F4162;line-height:1.25">' + won(pay.deposit) + '원</div>' +
      (pay.mode === 'split' ? '<div style="font-size:12.5px;color:#5B4A55;margin-top:2px">잔금 ' + (100 - pay.pct) + '% <b>' + won(pay.balance) + '원</b> · ' + esc(pay.due || '별도 협의') + '까지</div>' : '') +
      '</div>';
    var terms = '<tr><th>기간</th><td>' + esc(t.start || '—') + ' ~ ' + esc(t.end || '—') + '</td></tr>' +
      '<tr><th>약정</th><td>' + esc(t.plan || '무약정') + (t.pay || payLabel(pay) ? ' · ' + esc(payLabel(pay) || t.pay) : '') + '</td></tr>';
    return '<div class="doc-hd">' + (kind === 'quote' ? '견 적 서' : '계 약 서') + '</div>' +
      '<p class="doc-meta">문서번호 ' + esc(data.docNo || '') + ' · 발행일 ' + esc(d.issued_on || '') +
      (kind === 'quote' ? ' · 유효기간 ' + esc(d.valid_until || '') : '') + (d.partner && d.partner.name ? ' · 담당 ' + esc(d.partner.name) : '') + '</p>' +
      payBox +
      '<table class="doc-tb"><tr><th>고객</th><td>' + esc(c.company || '') + ' / ' + esc(c.rep || '') + '</td></tr>' +
      '<tr><th>연락처</th><td>' + esc(c.contact || '') + (c.email ? ' · ' + esc(c.email) : '') + '</td></tr>' +
      (c.biz_no ? '<tr><th>사업자등록번호</th><td>' + esc(c.biz_no) + '</td></tr>' : '') +
      (c.address ? '<tr><th>주소</th><td>' + esc(c.address) + '</td></tr>' : '') +
      terms + '</table>' +
      '<table class="doc-tb"><tr><th>품목</th><th>수량</th><th>단가</th><th>금액</th></tr>' + items + totals + '</table>' +
      (data.signature && kind === 'contract' ? '<div class="doc-sig"><img src="' + esc(data.signature) + '" alt="서명"><span>서명자 ' + esc(c.signer || c.rep || '') + ' (전자서명)</span></div>' : '') +
      bankHTML(a.total, 'screen', t) +
      '<p class="doc-note">이 문서는 작성 시점의 내용을 그대로 보관한 사본입니다.</p>';
  }

  window.ParisContracts = {
    init: init, get store() { return STORE; },
    ROOT: ROOT,
    auth: { sendLink: sendLink, completeLink: completeLink, logout: logout, user: user, refresh: refresh, maskEmail: maskEmail },
    save: save, get: get, mine: mine, claim: claim, claimHash: claimHash, bump: bump, checkPin: checkPin, setPin: setPin, lockState: lockState,
    isOwner: isOwner, isOperator: isOperator,
    pinHashOf: pinHashOf, pinProblem: pinProblem, randomToken: randomToken,
    pdf: pdf, encryptPdf: encryptPdf, payloadFromDoc: payloadFromDoc, download: download, docHTML: docHTML,
    viewURL: viewURL, signURL: signURL, sign: sign, won: won, esc: esc, maskEmail: maskEmail, ts: ts, digits: digits, nameNorm: nameNorm, phoneNorm: phoneNorm,
    bankInfo: bankInfo, bankHTML: bankHTML, payInfo: payInfo, payLabel: payLabel
  };
})();
