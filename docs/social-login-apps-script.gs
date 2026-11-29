/**
 * PARIS STUDIO — 네이버·카카오 로그인 토큰 창구 (Apps Script 웹앱)
 * ─────────────────────────────────────────────────────────────
 * 하는 일: 브라우저가 보낸 인가 코드를 각 서비스의 Client Secret 으로 토큰과 바꾸고,
 *          프로필을 확인한 뒤 **Firebase 커스텀 토큰**을 만들어 돌려준다.
 *          Client Secret·서비스 계정 키는 **스크립트 속성에만** 있고 브라우저로 나가지 않는다.
 *
 * 준비 (프로젝트 설정 > 스크립트 속성)
 *   FIREBASE_PROJECT_ID     paris-studio-points
 *   FIREBASE_CLIENT_EMAIL   서비스 계정 JSON 의 client_email
 *   FIREBASE_PRIVATE_KEY    서비스 계정 JSON 의 private_key (줄바꿈 그대로)
 *   NAVER_CLIENT_ID / NAVER_CLIENT_SECRET
 *   KAKAO_REST_KEY  / KAKAO_CLIENT_SECRET
 *   ALLOW_ORIGIN (선택)     기본 https://whp3569.github.io
 *
 * 배포: 배포 > 새 배포 > 웹앱 / 실행 계정 '나' / 액세스 '모든 사용자' → 나온 /exec 주소를
 *       data/social-login.config.json 의 endpoint 에 넣는다.
 */

var PROP = PropertiesService.getScriptProperties();

function props_(k) { return String(PROP.getProperty(k) || '').trim(); }

function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'socialLogin') out = socialLogin_(body);
    else out = { ok: false, error: 'unknown_action' };
  } catch (err) {
    out = { ok: false, error: 'bad_request' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, ready: !!props_('FIREBASE_PRIVATE_KEY') }))
    .setMimeType(ContentService.MimeType.JSON);
}

function socialLogin_(body) {
  var provider = String(body.provider || '');
  var code = String(body.code || '');
  var redirectUri = String(body.redirectUri || '');
  if (!code || !redirectUri) return { ok: false, error: 'bad_request' };
  if (!props_('FIREBASE_PRIVATE_KEY')) return { ok: false, error: 'not_configured' };
  if (!/^https:\/\/whp3569\.github\.io\//.test(redirectUri)) return { ok: false, error: 'bad_redirect' };

  var p;
  try {
    p = provider === 'naver' ? naverProfile_(code, redirectUri)
      : provider === 'kakao' ? kakaoProfile_(code, redirectUri)
      : null;
  } catch (err) {
    return { ok: false, error: 'provider_error', detail: String(err) };
  }
  if (!p || !p.id) return { ok: false, error: 'no_profile' };
  if (!p.email) return { ok: false, error: 'email_required' };

  var token = customToken_(provider + ':' + p.id, { provider: provider, email: p.email, name: p.name || '' });
  return { ok: true, customToken: token, email: p.email, name: p.name || '' };
}

/* ── 네이버 ───────────────────────────────────────────── */
function naverProfile_(code, redirectUri) {
  var tok = postForm_('https://nid.naver.com/oauth2.0/token', {
    grant_type: 'authorization_code',
    client_id: props_('NAVER_CLIENT_ID'),
    client_secret: props_('NAVER_CLIENT_SECRET'),
    code: code,
    state: 'paris'
  });
  if (!tok || !tok.access_token) throw new Error('naver token ' + JSON.stringify(tok).slice(0, 200));
  var res = UrlFetchApp.fetch('https://openapi.naver.com/v1/nid/me', {
    headers: { Authorization: 'Bearer ' + tok.access_token },
    muteHttpExceptions: true
  });
  var j = JSON.parse(res.getContentText() || '{}');
  var r = (j && j.response) || {};
  return { id: r.id || '', email: r.email || '', name: r.name || r.nickname || '' };
}

/* ── 카카오 ───────────────────────────────────────────── */
function kakaoProfile_(code, redirectUri) {
  var tok = postForm_('https://kauth.kakao.com/oauth/token', {
    grant_type: 'authorization_code',
    client_id: props_('KAKAO_REST_KEY'),
    client_secret: props_('KAKAO_CLIENT_SECRET'),
    redirect_uri: redirectUri,
    code: code
  });
  if (!tok || !tok.access_token) throw new Error('kakao token ' + JSON.stringify(tok).slice(0, 200));
  var res = UrlFetchApp.fetch('https://kapi.kakao.com/v2/user/me', {
    headers: { Authorization: 'Bearer ' + tok.access_token },
    muteHttpExceptions: true
  });
  var j = JSON.parse(res.getContentText() || '{}');
  var acc = (j && j.kakao_account) || {};
  var prof = acc.profile || {};
  return { id: j && j.id ? String(j.id) : '', email: acc.email || '', name: prof.nickname || '' };
}

/* ── 도구 ─────────────────────────────────────────────── */
function postForm_(url, params) {
  var body = Object.keys(params).map(function (k) {
    return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
  }).join('&');
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/x-www-form-urlencoded',
    payload: body,
    muteHttpExceptions: true
  });
  try { return JSON.parse(res.getContentText() || '{}'); } catch (e) { return {}; }
}

function b64url_(s) {
  return Utilities.base64EncodeWebSafe(s).replace(/=+$/, '');
}

/* Firebase 커스텀 토큰 — 서비스 계정 키(RS256)로 직접 서명한다. OAuth 왕복이 필요 없다. */
function customToken_(uid, claims) {
  var email = props_('FIREBASE_CLIENT_EMAIL');
  var key = props_('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n');
  var now = Math.floor(Date.now() / 1000);
  var header = { alg: 'RS256', typ: 'JWT' };
  var payload = {
    iss: email,
    sub: email,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now,
    exp: now + 3600,
    uid: uid,
    claims: claims || {}
  };
  var unsigned = b64url_(JSON.stringify(header)) + '.' + b64url_(JSON.stringify(payload));
  var sig = Utilities.computeRsaSha256Signature(unsigned, key);
  return unsigned + '.' + Utilities.base64EncodeWebSafe(sig).replace(/=+$/, '');
}
