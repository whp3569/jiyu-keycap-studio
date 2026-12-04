/* 매매 게시판 v3 (2026-12-04) — 현황판 로그인 하나로 연다. 따로 코드를 묻지 않는다.
 *
 *   왜 바꿨나: 현황판에 이미 4자리 비밀번호(또는 구글 로그인) 문이 있는데 게시판이 6자리 코드를
 *   또 물어서 같은 문을 두 번 지나야 했다(사장님 2026-12-04 22:19). 이제 게시판은 그 문 하나만 쓴다.
 *
 *   들어가는 길(사람이 넣는 값 없음):
 *     1) 현황판이 이미 받아 둔 인증 표를 /board/api/session 에 한 번 보낸다
 *        — 비밀번호로 들어왔으면 세션(x-jv-sess), 구글 로그인이면 파이어베이스 토큰(x-jv-fbid).
 *     2) 서버(jv_board.py)가 현황판 창구(?pq=auth)나 파이어베이스에 직접 물어 확인하고,
 *        맞을 때만 게시판 토큰(30일)을 준다.
 *     3) 읽기는 그 토큰으로. 쓰기(저장·삭제)는 토큰 + 현황판 인증 표를 함께 보내 서버가 한 번 더 확인한다.
 *
 *   서버 주소는 assets/cam/base.json 한 곳(터널 주소가 바뀌면 그 파일만 고친다).
 */
const TOK_KEY = 'jvbd_tok';
const AID_KEY = 'jvbd_aid';
const NAME_KEY = 'jvbd_name';

export function createBoard(o) {
  o = o || {};
  const $ = (id) => document.getElementById(id);
  const els = {
    lock: $('bdlk'), list: $('bdlist'), read: $('bdread'), write: $('bdwrite'),
    msg: $('bdmsg'), retry: $('bdretry'),
    rows: $('bdrows'), empty: $('bdempty'), count: $('bdcount'),
    reload: $('bdreload'), newbtn: $('bdnew'),
    back: $('bdback'), rt: $('bdrt'), rm: $('bdrm'), rb: $('bdrb'),
    edit: $('bdedit'), del: $('bddel'),
    wback: $('bdwback'), wname: $('bdwname'), wtitle: $('bdwtitle'),
    wbody: $('bdwbody'), wsave: $('bdwsave'), wcancel: $('bdwcancel'), wmsg: $('bdwmsg'),
  };
  if (!els.list) return null;

  let tok = '';
  try { tok = localStorage.getItem(TOK_KEY) || ''; } catch (e) {}
  let started = false;
  let curPost = null;      /* 읽는 중인 글 */
  let editing = '';        /* 수정 중인 글 id (없으면 새 글) */
  let busy = false;

  let baseP = null;
  function base() {
    if (o.base) return Promise.resolve(String(o.base).replace(/\/+$/, ''));
    if (!baseP) {
      baseP = (async function () {
        try {
          const q = new URLSearchParams(location.search).get('bbase');
          if (q) return String(q).replace(/\/+$/, '');
        } catch (e) {}
        try {
          const r = await fetch('../assets/cam/base.json?x=' + Date.now(), { cache: 'no-store' });
          const j = await r.json();
          if (j && j.base) return String(j.base).replace(/\/+$/, '');
        } catch (e) {}
        return '';
      })();
    }
    return baseP;
  }

  function aid() {
    try {
      let a = localStorage.getItem(AID_KEY) || '';
      if (!/^a_[0-9a-f]{6,22}$/.test(a)) {
        const b = new Uint8Array(8);
        (crypto.getRandomValues ? crypto.getRandomValues(b) : b.fill(Math.random() * 255));
        a = 'a_' + [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(AID_KEY, a);
      }
      return a;
    } catch (e) { return ''; }
  }

  /* ── 현황판이 남긴 인증 표 ──
     비밀번호로 들어왔으면 세션 토큰(짧다), 구글 로그인이면 파이어베이스 토큰(새로 받는다). */
  function sessTok() {
    try { return String((o.sess && o.sess()) || ''); } catch (e) { return ''; }
  }
  async function proof() {
    const s = sessTok();
    if (s) return { 'x-jv-sess': s };
    let t = '';
    try { t = String((o.fbid && (await o.fbid())) || ''); } catch (e) {}
    return t ? { 'x-jv-fbid': t } : {};
  }

  async function api(path, opt) {
    opt = opt || {};
    const b = await base();
    if (!b) return { status: 0, j: { ok: false, why: 'nobase' } };
    const h = Object.assign({}, opt.proof ? await proof() : {});
    if (opt.body) h['Content-Type'] = 'application/json';
    if (tok) h.Authorization = 'Bearer ' + tok;
    let ac = null, timer = 0;
    if (typeof AbortController !== 'undefined') {
      ac = new AbortController();
      timer = setTimeout(() => { try { ac.abort(); } catch (e) {} }, 12000);
    }
    try {
      const r = await fetch(b + path, {
        method: opt.method || 'GET', headers: h, cache: 'no-store',
        body: opt.body ? JSON.stringify(opt.body) : undefined,
        signal: ac ? ac.signal : undefined,
      });
      let j = null;
      try { j = await r.json(); } catch (e) {}
      return { status: r.status, j: j || { ok: false, why: 'http' + r.status } };
    } catch (e) {
      return { status: 0, j: { ok: false, why: 'net' } };
    } finally { if (timer) clearTimeout(timer); }
  }

  function into(t, s) { if (t) t.textContent = s; }
  function show(which) {
    ['lock', 'list', 'read', 'write'].forEach((k) => { if (els[k]) els[k].classList.toggle('hide', k !== which); });
  }
  function say(msg, bad) {
    if (!els.msg) return;
    els.msg.textContent = msg || '';
    els.msg.classList.toggle('bad', !!bad);
  }
  function sayW(msg, bad) {
    if (!els.wmsg) return;
    els.wmsg.textContent = msg || '';
    els.wmsg.classList.toggle('bad', !!bad);
  }
  function when(s) {
    if (!s) return '';
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    return m ? m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5] : String(s);
  }
  function resetTok() {
    tok = '';
    try { localStorage.removeItem(TOK_KEY); } catch (e) {}
  }

  /* 현황판 인증 표 → 게시판 토큰. 사람이 넣는 값은 없다. */
  async function openSession() {
    const p = await proof();
    if (!Object.keys(p).length) return { ok: false, why: 'dashboard' };
    const r = await api('/board/api/session', { method: 'POST', body: { aid: aid() }, proof: true });
    if (r.status === 200 && r.j.ok && r.j.token) {
      tok = r.j.token;
      try { localStorage.setItem(TOK_KEY, tok); } catch (e) {}
      if (r.j.aid) { try { localStorage.setItem(AID_KEY, r.j.aid); } catch (e) {} }
      return { ok: true };
    }
    return { ok: false, why: (r.j && r.j.why) || 'fail' };
  }

  function lockNote(why) {
    show('lock');
    if (why === 'nobase') say('서버 주소를 못 찾았습니다. 잠시 뒤 다시 열어 주세요.', true);
    else if (why === 'net') say('서버에 닿지 않습니다. 잠시 뒤 다시 눌러 주세요.', true);
    else say('현황판 로그인으로 열립니다. 위에서 로그인한 뒤 다시 눌러 주세요.', true);
  }

  async function loadList() {
    if (!tok) { const r = await openSession(); if (!r.ok) { lockNote(r.why); return; } }
    into(els.count, '불러오는 중…');
    const r = await api('/board/api/list');
    if (r.status === 403) { resetTok(); show('lock'); say('현황판 로그인으로 다시 열어 주세요.', true); return; }
    if (!r.j.ok) { into(els.count, ''); say(r.j.why === 'net' ? '서버에 닿지 않습니다.' : '목록을 못 받았어요.', true); show('list'); return; }
    say('');
    const posts = r.j.posts || [];
    into(els.count, posts.length ? posts.length + '개' : '');
    els.rows.innerHTML = '';
    posts.forEach((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bd-row' + (p.mine ? ' mine' : '');
      const t = document.createElement('span');
      t.className = 'bd-rt';
      t.textContent = p.title || '(제목 없음)';
      const m = document.createElement('span');
      m.className = 'bd-rm';
      m.textContent = (p.author || '') + ' · ' + when(p.updated || p.created) + (p.mine ? ' · 내 글' : '');
      b.appendChild(t);
      b.appendChild(m);
      b.addEventListener('click', () => openPost(p.id));
      els.rows.appendChild(b);
    });
    if (els.empty) els.empty.classList.toggle('hide', posts.length > 0);
    show('list');
  }

  async function openPost(id) {
    const r = await api('/board/api/post?id=' + encodeURIComponent(id));
    if (r.status === 403) { resetTok(); show('lock'); say('현황판 로그인으로 다시 열어 주세요.', true); return; }
    if (!r.j.ok) { say('글을 못 불러왔어요.', true); show('list'); return; }
    curPost = r.j.post;
    into(els.rt, curPost.title || '(제목 없음)');
    into(els.rm, (curPost.author || '') + ' · ' + when(curPost.updated || curPost.created) +
      (curPost.updated && curPost.updated !== curPost.created ? ' (고침)' : ''));
    into(els.rb, curPost.body || '');
    if (els.edit) els.edit.classList.toggle('hide', !curPost.mine);
    if (els.del) els.del.classList.toggle('hide', !curPost.mine);
    show('read');
  }

  function openWrite(isEdit) {
    editing = isEdit && curPost ? curPost.id : '';
    sayW('');
    try { els.wname.value = localStorage.getItem(NAME_KEY) || els.wname.value || ''; } catch (e) {}
    els.wtitle.value = isEdit && curPost ? curPost.title : '';
    els.wbody.value = isEdit && curPost ? curPost.body : '';
    if (els.wsave) els.wsave.textContent = isEdit ? '고쳐 저장' : '저장';
    show('write');
    setTimeout(() => { try { (isEdit ? els.wtitle : els.wname).focus(); } catch (e) {} }, 60);
  }

  async function save() {
    if (busy) return;
    const name = (els.wname.value || '').trim();
    const title = (els.wtitle.value || '').trim();
    const body = (els.wbody.value || '').trim();
    if (!name) { sayW('이름을 적어 주세요.', true); return; }
    if (!title) { sayW('제목을 적어 주세요.', true); return; }
    if (!body) { sayW('내용을 적어 주세요.', true); return; }
    busy = true;
    if (els.wsave) els.wsave.disabled = true;
    sayW('저장 중…');
    try { localStorage.setItem(NAME_KEY, name); } catch (e) {}
    const r = await api('/board/api/save', { method: 'POST', write: true, proof: true,
      body: { id: editing, title: title, body: body, author: name } });
    busy = false;
    if (els.wsave) els.wsave.disabled = false;
    if (r.status === 403 && r.j.why === 'auth') { resetTok(); show('lock'); say('현황판 로그인으로 다시 열어 주세요.', true); return; }
    if (r.status === 403 && r.j.why === 'proof') { sayW('현황판 로그인이 풀렸습니다. 화면을 새로 열어 주세요.', true); return; }
    if (r.status === 403) { sayW('이 글은 쓴 기기에서만 고칠 수 있어요.', true); return; }
    if (r.status === 429) { sayW('잠깐 뒤에 다시 눌러 주세요.', true); return; }
    if (!r.j.ok) { sayW(r.j.why === 'net' ? '서버에 닿지 않습니다.' : '저장이 안 됐어요.', true); return; }
    const id = r.j.id || editing;
    if (id) { await openPost(id); } else { await loadList(); }
  }

  async function del() {
    if (!curPost) return;
    if (!confirm('이 글을 삭제할까요? 목록에서 사라집니다.')) return;
    const r = await api('/board/api/delete', { method: 'POST', write: true, proof: true, body: { id: curPost.id } });
    if (r.status === 403 && r.j.why === 'proof') { say('현황판 로그인이 풀렸습니다. 화면을 새로 열어 주세요.', true); return; }
    if (r.status === 403) { say('이 글은 쓴 기기에서만 지울 수 있어요.', true); return; }
    if (!r.j.ok) { say('지우지 못했어요.', true); return; }
    curPost = null;
    await loadList();
  }

  async function start(force) {
    if (started && !force) return;
    started = true;
    if (tok) {
      const r = await api('/board/api/state');
      if (r.status === 200 && r.j.authed) { await loadList(); return; }
      if (r.status === 200 || r.status === 403) resetTok();
      /* 서버 응답이 없으면 토큰이 있어도 목록을 시도한다 — 다음 요청에서 판정된다 */
    }
    const o2 = await openSession();
    if (!o2.ok) { lockNote(o2.why); return; }
    await loadList();
  }

  if (els.retry) els.retry.addEventListener('click', () => { say('확인 중…'); start(true); });
  if (els.reload) els.reload.addEventListener('click', () => { start(true); });
  if (els.newbtn) els.newbtn.addEventListener('click', () => openWrite(false));
  if (els.back) els.back.addEventListener('click', () => { curPost = null; loadList(); });
  if (els.edit) els.edit.addEventListener('click', () => openWrite(true));
  if (els.del) els.del.addEventListener('click', del);
  if (els.wback) els.wback.addEventListener('click', () => { if (editing && curPost) openPost(curPost.id); else loadList(); });
  if (els.wcancel) els.wcancel.addEventListener('click', () => { if (editing && curPost) openPost(curPost.id); else loadList(); });
  if (els.wsave) els.wsave.addEventListener('click', save);
  if (els.rows) els.rows.addEventListener('keydown', (e) => { if (e.key === 'Escape') { curPost = null; loadList(); } });

  return { show: start, refresh: () => start(true), hasToken: () => !!tok, base: base };
}
