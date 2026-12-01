/* ============================================================================
   PARIS STUDIO — 공유 화면 모듈 (assets/ps/share.js)
   ----------------------------------------------------------------------------
   '공유 버튼만 떼어 놓는' 것이 아니라, 버튼을 만들어 화면에 끼우는 데까지 한다.
   페이지는 무엇을 보낼지(data)만 넘긴다 — 마크업·아이콘·문구·실패 대체는 이 모듈 책임.

   근거(카카오 SDK 의 같은 구조):
     Kakao.Share.createDefaultButton({ container, ...템플릿 })
       = container 를 주면 버튼을 만들어 끼우고 누르면 카카오톡으로 보낸다
     Kakao.Share.sendDefault({ ...템플릿 })   = 만들지 않고 보내기만
   https://developers.kakao.com/sdk/reference/js/release/Kakao.Share.html

   보내는 순서(사장님 규칙 2026-12-01): 카카오 SDK → 휴대폰 공유 시트 → 링크 복사 → 안내 상자.
   휴대폰 공유 시트를 먼저 쓰지 않는 이유: 적은 글 밑에 주소가 한 줄 더 붙고 미리보기 카드가
   생겨 모양이 흐트러진다. 카카오 템플릿은 넘긴 글만 그대로 나간다.
   ========================================================================== */

const KAKAO_KEY = '44690e699bc89fb784b41b60d02aeb84';   /* 공개돼도 되는 JavaScript 키(앱 1670934) */
const KAKAO_SDK = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js';

/* 버튼 모양 — 페이지 CSS 가 없어도 같은 모양이 나오게 모듈이 한 번만 넣는다 */
const CSS = `
.ps-share{display:inline-flex;align-items:center;gap:5px;min-height:30px;padding:0 11px;margin:1px 0;
  border:1px solid #D5DCE6;border-radius:999px;background:#fff;color:#1F2937;
  font:800 11px/1 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;
  text-decoration:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
.ps-share::after{content:'\\203A';font-size:13px;line-height:1;color:#98A2B3;transform:translateY(-.5px)}
.ps-share svg{width:14px;height:14px;display:block;flex:0 0 14px}
.ps-share:active{background:#EEF1F6}
.ps-share.on{border-color:#C9B23A}
`;
function injectCSS() {
  try {
    if (document.getElementById('ps-share-css')) return;
    const s = document.createElement('style');
    s.id = 'ps-share-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  } catch (e) {}
}

const KAKAO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.2c-5.1 0-9.2 3.2-9.2 7.2 0 2.5 1.6 4.7 4.1 6.1l-1 3.6c-.1.4.3.7.6.5l4.2-2.5c.4.1.9.1 1.3.1 5.1 0 9.2-3.2 9.2-7.2S17.1 3.2 12 3.2z" fill="#FEE500" stroke="#E6CE3E" stroke-width=".8"/></svg>';

/* SDK 는 페이지가 뜬 뒤 미리 받아 둔다 — 누른 순간에 받으면 그 사이 제스처가 끊겨
   휴대폰에서 카카오톡이 열리지 않는다. */
let sdkP = null;
export function ready() {
  try { const K = window.Kakao; return !!(K && K.Share && K.isInitialized && K.isInitialized()); } catch (e) { return false; }
}
export function load(key) {
  if (ready()) return Promise.resolve(true);
  const appKey = key || KAKAO_KEY;
  if (!appKey) return Promise.resolve(false);
  if (sdkP) return sdkP;
  sdkP = new Promise((resolve) => {
    const done = (ok) => { sdkP = null; resolve(ok); };
    try {
      if (window.Kakao && window.Kakao.init) {
        if (!window.Kakao.isInitialized()) window.Kakao.init(appKey);
        return done(ready());
      }
      const s = document.createElement('script');
      s.src = KAKAO_SDK; s.async = true;
      s.onload = () => { try { if (window.Kakao && !window.Kakao.isInitialized()) window.Kakao.init(appKey); } catch (e) {} done(ready()); };
      s.onerror = () => done(false);
      document.head.appendChild(s);
      setTimeout(() => { if (sdkP) done(false); }, 8000);
    } catch (e) { done(false); }
  });
  return sdkP;
}

/* 넘긴 data → 카카오 템플릿. objectType: 'text' | 'feed' */
export function payload(data) {
  const d = data || {};
  const url = d.url || location.href;
  const link = { mobileWebUrl: url, webUrl: url };
  const type = d.objectType || 'text';
  if (type === 'feed') {
    return {
      objectType: 'feed',
      content: {
        title: String(d.title || document.title).slice(0, 100),
        description: String(d.description || d.text || '').slice(0, 200),
        imageUrl: d.image || '',
        imageWidth: d.imageWidth || 1200,
        imageHeight: d.imageHeight || 630,
        link: link
      },
      buttons: [{ title: d.button || '보러 가기', link: link }]
    };
  }
  /* 글 템플릿 — 링크는 버튼으로만 붙는다. 적은 글에 주소가 따라붙지 않는다. */
  return {
    objectType: 'text',
    text: String(d.text || d.title || document.title).slice(0, 200),
    link: link,
    buttonTitle: d.button || '열기'
  };
}

/* 만들지 않고 보내기만. 성공(카카오톡으로 넘김)하면 true */
export function send(data, key) {
  const finish = (ok) => {
    if (!ok) return false;
    try { window.Kakao.Share.sendDefault(payload(data)); return true; } catch (e) { return false; }
  };
  if (ready()) return finish(true);
  /* SDK 가 아직이면 백그라운드로 받아 두고 이번엔 다음 순서로 넘긴다 */
  load(key).then((ok) => { if (ok) finish(true); });
  return false;
}

function copy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}

/* 어떤 브라우저든 뜨는 마지막 안내 상자 — 길게 눌러 복사 */
function fallbackBox(text) {
  try {
    const old = document.getElementById('shfb'); if (old) old.remove();
    const d = document.createElement('div');
    d.id = 'shfb';
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;z-index:99;background:#fff;border:1px solid #D5DCE6;border-radius:14px;box-shadow:0 10px 30px rgba(16,24,40,.18);padding:12px 13px;font-size:13px;color:#1F2937';
    d.innerHTML = '<div style="font-weight:800;margin-bottom:6px">공유할 내용 <span style="font-weight:600;color:#98A2B3">길게 눌러 복사</span></div>'
      + '<div id="shfbx" style="font-size:13px;line-height:1.45;word-break:break-all;user-select:all;-webkit-user-select:all;background:#F6F8FB;border-radius:9px;padding:9px 10px"></div>'
      + '<button type="button" id="shfbc" style="margin-top:8px;width:100%;min-height:38px;border:0;border-radius:10px;background:#1F2937;color:#fff;font-weight:800;font-size:13px">복사</button>'
      + '<button type="button" id="shfbq" style="margin-top:6px;width:100%;min-height:32px;border:0;background:none;color:#98A2B3;font-weight:700;font-size:12px">닫기</button>';
    document.body.appendChild(d);
    d.querySelector('#shfbx').textContent = text;
    d.querySelector('#shfbx').onclick = function () {
      try {
        const r = document.createRange(); r.selectNodeContents(this);
        const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
        document.execCommand('copy');
      } catch (e) {}
    };
    d.querySelector('#shfbc').onclick = function () {
      const el = this;
      navigator.clipboard.writeText(text).then(() => { el.textContent = '복사됨'; })
        .catch(() => { el.textContent = '위 글을 길게 눌러 주세요'; });
    };
    d.querySelector('#shfbq').onclick = () => d.remove();
  } catch (e) {}
}

/* ── 만들어서 화면에 끼운다 ──
   target: 요소 또는 선택자. 기존 요소를 주면 그 요소를 버튼으로 바꿔 끼운다(자리 유지).
   data  : { title, text, description, url, image, imageWidth, imageHeight, button, objectType, label }
   opts  : { key, className, icon:false, onDone(labelText) } */
export function mount(target, data, opts) {
  const o = opts || {};
  const node = typeof target === 'string' ? document.querySelector(target) : target;
  if (!node) return null;
  injectCSS();
  const d = data || {};
  const label = d.label || '공유';
  node.classList.add('ps-share');
  if (o.className) o.className.split(/\s+/).forEach((c) => c && node.classList.add(c));
  node.setAttribute('role', 'button');
  node.setAttribute('tabindex', '0');
  node.innerHTML = (o.icon === false ? '' : KAKAO_ICON) + '<span class="ps-share-lb"></span>';
  const lb = node.querySelector('.ps-share-lb');
  const setLabel = (t) => { if (lb) lb.textContent = t; };
  setLabel(label);
  const flash = (t) => {
    setLabel(t);
    if (o.onDone) { try { o.onDone(t); } catch (e) {} }
    setTimeout(() => setLabel(label), 2000);
  };

  const line = [d.text || d.title || document.title, d.url || location.href].filter(Boolean).join('\n');

  function viaShareSheet() {
    if (!navigator.share) return false;
    let p = null;
    try { p = navigator.share({ title: d.title || document.title, text: d.text || '', url: d.url || location.href }); } catch (e) { p = null; }
    if (!p || !p.then) return false;
    p.then(() => flash('공유했어요')).catch((e) => { if (!(e && e.name === 'AbortError')) viaCopy(); });
    return true;
  }
  function viaCopy() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(line).then(() => flash('링크 복사됨')).catch(() => fallbackBox(line));
      return;
    }
    if (copy(line)) { flash('링크 복사됨'); return; }
    fallbackBox(line);
  }

  const go = (e) => {
    if (e) e.preventDefault();
    if (send(d, o.key)) { flash('카톡으로 보냈어요'); return; }
    if (viaShareSheet()) return;
    viaCopy();
  };
  node.addEventListener('click', go);
  node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });

  /* 페이지가 뜬 뒤 미리 받아 둔다 */
  setTimeout(() => { load(o.key); }, 600);
  return { el: node, setLabel, destroy() { node.replaceWith(node.cloneNode(true)); } };
}
