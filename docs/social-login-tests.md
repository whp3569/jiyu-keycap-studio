# 토큰 창구 거절 시험 — 실측 기록

창구: `https://script.google.com/macros/s/<deploy id>/exec` (계약·견적 메일 창구와 같은 웹앱, action 만 다름)
시험 시각: 2026-11-29 (KST) · 창구 버전: 아래 표의 `version`

## A. 준비 상태

| 요청 | 응답 |
|---|---|
| `GET /exec` | `{"ok":true,"service":"paris-contract-mailer","version":"5","social":{...}}` |

## B. 거절 시험 (요청 → 응답 `status`/`error`)

| # | 요청 | 기대 | 실측 |
|---|---|---|---|
| 1 | socialLogin, code 없음 | 400 `no_code` | |
| 2 | socialLogin, state 없음 | 403 `bad_state` | |
| 3 | socialLogin, state 임의 문자열 | 403 `bad_state` | |
| 4 | socialLogin, state 서명 1글자 변조 | 403 `bad_state` | |
| 5 | socialLogin, 만료 state(11분 전 발급) | 403 `state_expired` | |
| 6 | socialLogin, 같은 state 두 번 | 403 `state_used` | |
| 7 | socialLogin, 다른 브라우저 bucket | 403 `state_bucket` | |
| 8 | socialLogin, redirectUri `https://evil.example.com/` | 403 `bad_redirect` | |
| 9 | socialLogin, provider=kakao 인데 네이버 인가 코드 | 400 `provider_reject` | |
| 10 | socialLogin, provider=naver 인데 카카오 인가 코드 | 400 `provider_reject` | |
| 11 | socialLogin, 지어낸 코드 | 400 `provider_reject` | |
| 12 | 같은 인가 코드 두 번 (정상 로그인 직후 재전송) | 400 `provider_reject`(코드 1회용) | |
| 13 | loginState, provider 없음 | 400 `provider` | |
| 14 | loginState, bucket 형식 오류 | 400 `bad_bucket` | |
| 15 | 한도(같은 브라우저 31번째 state) | 429 `too_many` | |
| 16 | 정상: loginState → 인가 → socialLogin | 200 `ok:true, customToken` | |

## C. 정상 흐름 (브라우저 실측)

| 항목 | 네이버 | 카카오 |
|---|---|---|
| 마이페이지에 단추 노출 | | |
| 인가 화면 → 동의 → 콜백 | | |
| 창구 응답 mode(linked/email) | | |
| Firebase 로그인 후 마이페이지 열림 | | |
| 로그인 계정 표시(이름·이메일·via) | | |
| 콘솔 오류 | | |

캡처: `reports/social-login/` (2026-11-29)
