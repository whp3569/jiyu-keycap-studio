# 네이버·카카오 로그인 — 동작 방식·운영 (2026-11-29)

마이페이지(`/contract/my/`)의 로그인 게이트에 **네이버**(#03C75A)·**카카오**(#FEE500) 단추가 붙어 있다.
화면 코드는 `assets/social-login.js`, 공개 설정은 `data/social-login.config.json`,
토큰 창구는 기존 **계약·견적 메일 창구(Apps Script 웹앱)** 안에 `action:"socialLogin"` 하나로 들어가 있다
(코드 원본 `work/contract-mailer/Code.template.gs` 의 `SOCIAL`·`socialState_`·`socialLogin_`).

## 1. 왜 커스텀 토큰인가

Firebase Auth 에는 네이버·카카오 provider 가 없다. 표준 경로는 각 서비스가 확인해 준
**고유 회원번호·이메일**로 서버가 **커스텀 토큰**을 서명해 주고, 브라우저가
`signInWithCustomToken` 으로 그 토큰을 Firebase 세션으로 바꾸는 것이다.

| 방식 | 판정 | 근거 |
|---|---|---|
| **A. 커스텀 토큰**(채택) | ✅ | 사용자는 누르기만 하면 된다. 세션 하나(Firebase)로 통일돼 마이페이지·포인트·관리자 잠금이 그대로 동작. 서버 비밀은 서비스 계정 키·Client Secret 두 개뿐이고 둘 다 스크립트 속성에만 있다 |
| B. '본인 확인'만 하고 이메일·비밀번호 계정에 연결 | ❌ | 비밀번호를 하나 더 만들게 된다 — 네이버 사전 검수 가이드가 '별도 비밀번호 요구'를 반려 사유로 명시 |
| C. 이메일 매직링크 대체 | ❌ | 한도 소진 이력으로 이 사이트에서 금지 |

### 흐름 (실제 배포본 기준)

```
① 단추 → POST {action:"loginState", provider, bucket}
      창구가 서명된 state 발급 (HMAC-SHA256, 10분, 1회용, 브라우저 bucket 에 결속)
② location = 각 사 인가 화면 (?state=그 값)
③ 돌아옴: /contract/my/?code=…&state=…
      social-login.js 가 sessionStorage 의 provider:state 와 대조 (다르면 중단)
④ POST {action:"socialLogin", provider, code, state, redirectUri, bucket}
      · state 서명·만료·재사용·bucket 검증 (실패 403)
      · redirectUri 허용목록 (실패 403)
      · 한도: 창구 전체 시간당 120, 브라우저당 15, 소셜 계정당 시간 20/하루 60 (실패 429)
      · Client Secret 으로 code→access_token 교환 → 프로필 조회 (실패 400 provider_reject)
      · 이메일 없으면 거절 (403 email_required)
      · 신원 규칙(아래 3)으로 uid 결정 → 서비스 계정 키(RS256)로 커스텀 토큰 서명
⑤ social-login.js → ParisContracts.auth.signInSocial(token, {email, name, via})
      Firebase 세션 + 사이트 세션(kind:'google', via:'naver'|'kakao') + accounts/{uid} 이름
```

**창구는 클라이언트가 보낸 uid·이메일을 절대 믿지 않는다.** 사람을 정하는 값은 오직
각 서비스 토큰 교환 응답의 고유 회원번호(네이버 `id`, 카카오 `id`)와 그 응답의 이메일이다.

## 2. 2026-11-29 에 실제로 확인한 것

| 확인 | 결과 |
|---|---|
| 네이버·카카오 인가 화면 → 콜백 `?code&state` 복귀 | 정상 (개발자센터 설정·Redirect URI·동의항목 문제 없음) |
| 네이버 Client ID/Secret 유효 | 더미 코드로 토큰 교환 → `invalid_request`(코드 문제) 응답. `invalid_client` 아님 |
| 카카오 REST 키/Client Secret 유효 | 더미 코드 → `KOE320 authorization code not found`. 클라이언트 인증은 통과 |
| 서비스 계정 키 | Firebase 콘솔에서 `firebase-adminsdk-fbsvc@paris-studio-points.iam.gserviceaccount.com` 키 생성. 파일은 `/workspace/secrets/firebase-sa.json`(600)에만 |
| 서비스 계정으로 직접 발급한 OAuth 토큰·Firestore 읽기 | 정상 (Identity Toolkit `accounts:lookup` 도 같은 키로 호출) |
| 위조·무토큰·타 서비스 코드 거절 | 실측값은 `docs/social-login-tests.md` |

## 3. 계정 식별 규칙 — **이메일 우선(단, 서비스가 확인한 이메일만)**

사용자 방침: **휴대폰 번호를 신원 키로 쓰지 않는다**(카카오 계정이 전화번호에 묶여 있어 번호를 바꾸는 사람이 많다).
번호는 연락용 필드로만 저장한다.

이메일도 '서비스가 확인해 준 값'일 때만 신원 키로 쓴다. 사이트의 Firestore 규칙이
`request.auth.token.email` 로 본인을 판정하기 때문에(계약 목록 `owners/{email}`), 확인되지 않은 주소를
토큰에 넣으면 남의 계약을 여는 열쇠가 된다.

| 서비스 | 이메일 신뢰 | uid 규칙 | 토큰에 email claim | 결과 |
|---|---|---|---|---|
| 카카오 | **신뢰**(카카오계정 이메일은 카카오가 확인) | ① 그 이메일의 Firebase 계정이 있으면 **그 uid**(구글·이메일 비밀번호 계정과 같은 계정) ② 없으면 `m_`+SHA-256(이메일) ③ 조회 장애면 `s_`+SHA-256(provider:id) | 넣음 | 포인트·계약 목록이 그대로 이어진다 |
| 네이버 | **신뢰 안 함** — 공식 명세: 프로필 email 은 '내정보 기본 이메일'이고 사용자가 외부 주소로 바꿀 수 있다(네이버가 확인하지 않는다) | `s_`+SHA-256(provider:id) | **넣지 않음** | 로그인은 되고 이름·연락 이메일은 보이지만, 계약 자동 연결(이메일 키)은 구글·카카오·이메일 로그인에서 |

- 왜: 네이버 사용자가 남의 이메일을 '기본 이메일'로 적어 두면, 그 주소를 토큰에 넣는 순간
  `isOperator()`(whp3569@gmail.com)나 `owners/{그 주소}` 읽기가 그 사람에게 열린다.
- 세션에서도 네이버 이메일은 `contactEmail`(연락처)로만 두고 `email`(신원)은 비운다.
- **회원 탈퇴와의 관계**: 탈퇴는 Firebase 계정 하나를 지운다. 카카오·구글·이메일 로그인은 같은 이메일이면
  같은 계정이라 한 번에 지워진다. 네이버는 별도 uid 라 네이버 계정도 따로 지워야 한다.
  또한 지금 탈퇴 화면의 본인 확인(`reauth`)은 **구글 팝업 전용**이라 소셜 계정은 '최근 로그인' 요구에서 막힌다 —
  소셜은 다시 로그인(네이버·카카오)으로 본인 확인하는 분기가 필요하다(별도 작업).

## 4. 보안 조건과 한도

| 항목 | 값 | 어디서 |
|---|---|---|
| state | HMAC-SHA256 서명 · 10분 · **1회용** · 브라우저 bucket 결속 | `SOCIAL.stateTtlSec`, `SOCIAL_STATE_KEY` |
| state 서명 열쇠 | `SOCIAL_STATE_KEY`(32자 이상 난수, 스크립트 속성) | 사이트 JSON 에 공개된 `send.key`(SIGN_KEY)는 **쓰지 않는다** — 공개값으로 서명하면 누구나 state 를 위조할 수 있다 |
| redirectUri | `https://whp3569.github.io/jiyu-keycap-studio/contract/my/`(+ 슬래시 없는 형태)만 | `SOCIAL.redirects` |
| 창구 전체 | state 240/시간, 로그인 120/시간 | `takeSlot_` |
| 브라우저 하나 | state 30/시간, 로그인 15/시간 | CacheService (`bucket`) |
| 소셜 계정 하나 | 20/시간, 60/하루 | Firestore `socialRate/{해시}` |
| 상태 코드 | 거절은 응답 본문의 `status`(400/403/429/503) — Apps Script 는 HTTP 상태를 못 바꾼다 | `json_` |

> **IP 기준 한도는 없다.** Apps Script 웹앱은 요청 헤더·접속 IP 를 받지 못한다(`e` 에 없다).
> 대신 브라우저가 만든 무작위 `bucket`(세션·로컬 저장)과 소셜 계정 기준으로 센다.
> bucket 은 위조될 수 있으므로 '정확한 차단'이 아니라 '폭주 완화'로 본다. 진짜 IP 차단이
> 필요하면 Cloudflare 같은 앞단이 있어야 한다.

## 5. 서비스 계정 키 — 범위·로테이션

- 계정: `firebase-adminsdk-fbsvc@paris-studio-points.iam.gserviceaccount.com` (Firebase 가 만든 Admin SDK 서비스 계정).
  프로젝트 전체 Editor 가 아니라 **Firebase Admin SDK 서비스 에이전트** 역할이다.
- 키: Firebase 콘솔 → 프로젝트 설정 → 서비스 계정 → 새 비공개 키(JSON). 이름 `…-914f054df3`.
- 보관: `/workspace/secrets/firebase-sa.json`(600), Apps Script **스크립트 속성**(`FIREBASE_PROJECT_ID`·`FIREBASE_CLIENT_EMAIL`·`FIREBASE_PRIVATE_KEY`)에만.
  저장소·`data/`·`/reports/`·`assets/`·깃 히스토리에 없다.
- 로테이션: 1년마다 또는 유출 의심 시 즉시 — 콘솔에서 새 키 생성 → 스크립트 속성 갱신 → 배포 →
  이전 키 삭제. 만료는 콘솔에서 직접 지정하지 않는 한 없음(무기한)이므로 **달력에 1년 뒤 점검**을 둔다.
- 했으면 하는 것: Firebase 콘솔 → Google Cloud IAM 에서 이 키가 쓰이지 않는 서비스(예: 결제)에
  권한이 없는지 분기별 확인.

## 6. 설정 값 (스크립트 속성)

| 이름 | 값 |
|---|---|
| `NAVER_CLIENT_ID` / `NAVER_CLIENT_SECRET` | 네이버 개발자센터 '파리 스튜디오' — 제공 정보는 **회원이름만**(이메일 해제, 2026-11-30) |
| `KAKAO_REST_KEY` / `KAKAO_CLIENT_SECRET` | 카카오 앱 1670934 REST API 키 + 클라이언트 시크릿 |
| `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` | 서비스 계정 JSON 값 |
| `SOCIAL_STATE_KEY` | state 서명 열쇠(32자 이상 난수) |

`GET /exec` 응답의 `social` 이 `{naver:true, kakao:true, stateKey:true, serviceAccount:true}` 이면 준비 완료다.

## 7. 남은 위험

- 서비스 계정 키는 **임의 uid 의 커스텀 토큰을 만들 수 있는 열쇠**다. 유출 시 즉시 폐기·재발급.
- 네이버 '연락처 이메일'은 계정마다 유일하지 않다. 이메일 우선 규칙은 '그 이메일을 실제로 소유한 사람'을
  신뢰한다는 전제다(각 서비스가 이메일 소유를 확인해 준다).
- 카카오 이메일은 비즈 앱 + 동의항목 설정이 있어야 온다. 없으면 `email_required` 로 막힌다.
- 탈퇴(`reauth`)는 아직 구글 팝업 전용 — 위 3절 참고.

## 8. 배포 기록 (2026-11-30)

| 항목 | 내용 |
|---|---|
| 창구 배포 | Apps Script `social_deploy_all.py` → v25 운영 코드(부트스트랩 제거). `GET /exec` = `{social:{naver:true,kakao:true,stateKey:true,serviceAccount:true}}`, 버전 5 |
| 속성 설치 | `scripts.run` 이 `NOT_FOUND(저장소 읽기 실패)`로 두 번 거절 → 일회용 부트스트랩 빌드에 웹앱 훅(`doPost adminbootstrap`·`doGet bootkeys`, boot-pass 필요)을 넣어 8개 속성 설치 후 훅 없는 코드로 재배포(`bootstrap_build.py`) |
| 거절 시험 | `social_test.py` 12종 통과(코드·state·provider·bucket·redirect 위조, 지어낸 코드 → 네이버 invalid_request / 카카오 KOE320), state 발급 한도 429 |
| 라이브 | 사이트 v8.16~v8.23 — endpoint 연결, 캐시 버전 8.16~8.21, 소셜 세션 기억(네이버 미확인 주소는 contact 로만), 로그아웃·실패 뒤 단추 유지, 로그인 거절 뒤 잠김 해제, 기기 state 가 빈 경우 창구 검증으로 대체 |
| 실로그인 | 네이버(이름 '박현욱', 이메일 미보관) · 카카오(이름 + 확인된 이메일 wh9855@gmail.com → 기존 계정 연결) 성공 |
| 네이버 검수 | 2026-11-30 검수 요청 제출 완료(검수 상태: 검수요청). 제출물 `reports/naver-login-review-2026-11-30/` — ① 마이페이지 단추·동의·완료 3단계 PDF ② 회원이름 활용 화면(마이페이지) |
| 네이버 제공 정보 | '이메일 주소' 해제 → `회원이름`만. 창구는 네이버에서 이메일을 요구하지 않는다(카카오만 `email_required`) |
