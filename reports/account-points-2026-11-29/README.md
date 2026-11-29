# 포인트 계정(구글 로그인) — 2026-11-29 검증 기록

사이트 https://whp3569.github.io/jiyu-keycap-studio/ · 서버 Firebase 프로젝트 `paris-studio-points`(Spark, $0/month)

## 무엇을 만들었나
- `assets/account.js` — 구글 로그인(Firebase Auth) + 계정 잔액(Firestore) + 바텀시트.
- `assets/points.js` — 비회원 지갑은 그대로 두고, 로그인해 있으면 계정 잔액을 쓴다(기존 함수·이벤트 이름 유지).
- `data/account.config.json` — 서버 설정 + 화면 문구 + 노출 세기(하루 1회). 문구는 여기만 고치면 된다.
- `/cafe/` 상단 포인트 칩, `/event/` 신청 버튼 아래 '가입하면 이어져요' 한 줄, `/privacy/` 수집 항목 추가.

## 서버 구조
- `accounts/{uid}` : `balance`, `day`, `earned`(오늘 모은 양, 하루 100 상한), `appliedIds`(중복 반영 방지), 이름·이메일·프로필 사진.
- `deviceMerges/{기기ID}` : `at`, `firstUid`, `total`, `byUid{uid:{at,total}}` — 기기당 옮긴 총액을 남겨 이중 합산을 막는다(기기+계정 합계 5,000P까지).
- 보안 규칙: 계정 문서는 본인만, 기기 문서는 만든 사람만·총액은 줄지 않게·삭제 불가.

## 실제 확인한 것
| 확인 | 결과 |
|---|---|
| 비회원 적립·화면 이동 후 유지 | 20P 그대로(하루 상한 100 유지) |
| 가입(구글) 순간 이전 | "비회원으로 모은 20P를 계정으로 옮겼어요" · 기기 지갑 0 · 계정 20 |
| 서버 기록 | `accounts/JEPb…` balance 20 → 적립 10 후 30/earned 10 · `deviceMerges/dmx1bm1awkl4ukwde` total 20 |
| 이중 합산 방지 | 지갑 0 + 기기 문서 total 기록 → 같은 잔액이 두 번 합쳐질 수 없음 |
| 계정으로 적립 | +10 → 30P, 새로 고침 후에도 30(서버에서 읽음) |
| 로그아웃 | 그 기기는 비회원 지갑(0P)으로 복귀, '가입하면 이어져요' 안내 다시 보임 |
| 하루 상한 | 계정 기준 `earned`로 계산(이전된 잔액은 earned에 포함하지 않음) |

## 캡처
- `guest-wallet.png` — 비회원 20P 상태의 /event/ (계정 없음)
- `signup-prompt.png` / `signup-prompt-390.png` — 포인트를 눌렀을 때 열리는 시트(제목·옮길 포인트·회원가입 버튼). **같은 파일**이다: 원격 브라우저가 1920px 고정 뷰포트라 390px 별도 캡처를 만들 수 없었다(시트는 `width:100%; max-width:440px`).
- `after-login-merged.png` — 로그인 뒤 같은 시트가 '계정에 보관하고 있어요 · 지금 20P'로 바뀐 모습
- `other-device.png` — 서버(Firestore)의 계정 문서. 다른 기기에서 로그인하면 이 값(30P)을 그대로 읽는다.
- `server-device-merge-record.png` — 기기별 이전 기록(total 20)
- `cafe-chip.png` — /cafe/ 상단 포인트 칩

## 남은 것
- 이 원격 브라우저에서는 로그인 팝업이 결과를 놓치거나 리디렉션이 완료되지 않는 경우가 있어, '재로그인' 자체를 화면으로 재현하지는 못했다(서버 기록으로 대신 확인). 일반 브라우저에서는 팝업 → (막히면) 리디렉션 순서로 동작한다.
- 구글 2단계 인증의 '인증 앱(TOTP)' 등록은 하지 않았다 — 설정 키를 사장님 화면으로만 보여 줘야 하는데 화면 넘기기(handover)가 이 실행에서는 불가능했다.
