# 지원서 접수 시스템 (v7.87, 2026-11-29)

구글 폼 없이 사이트 안에서 영업 파트너 지원서를 받고, 지원자 확인 주소와 운영자 화면을 붙였다.

## 어디에 무엇이 있나

| 화면·파일 | 하는 일 |
| --- | --- |
| `/careers/` | 다섯 칸 + 동의 두 개 + '담당자 계정도 함께 만들기'(선택) → 접수 |
| `/careers/status/?t=토큰` | 지원자 확인 — 로그인 없이 그 지원서 하나, 이름·연락처는 가림 |
| `/careers/admin/` | 운영자 — 목록·검색·상태 탭·면접 일정·메모·CSV·삭제·메일 문구 |
| `/contract/my/` | 지원서에 적은 이메일로 로그인하면 '내 지원서' 카드 |
| `assets/apply-store.js` | Firestore REST 저장·읽기·상태 변경·삭제·메일 문구 |
| `firebase/firestore.rules` | `applications/{token}`(get 공개·list 운영자), `applicants/{email}/items/{token}` |

## 저장 구조

- `applications/{token}` — `schema:1, form:'careers', token, atMs, day, name, phone, email, area, intro, agree, wantAccount, status('new'|'review'|'interview'|'pass'|'hold'|'fail'), interviewAt, memo, mailLog[], createdAt`
- `applicants/{email}/items/{token}` — 본인 확인용 색인(본인만 읽기, 만들기는 접수 화면만, 지우기는 운영자)
- 브라우저·IP·기기 정보는 보내지도 저장하지 않는다.

## 시험 결과 (2026-11-29)

- Firestore 규칙 배포 완료 — `projects/paris-studio-points/releases/cloud.firestore` → `rulesets/fd994ff9-360e-42e0-be06-1f7aa9a1825f` (기존 포인트·계약·진단·영업색인 규칙 그대로 + applications·applicants)
- 접수 시험(가짜 값 '버그사냥 점검') — 저장 성공, 접수 화면에 확인 주소 표시, 확인 화면에서 이름 `버○○○○○`·연락처 `010-****-0001`로 가려짐
- 틀린 토큰·토큰 없음 — 지원서 아무것도 보이지 않음
- 390·1440 실제 열기 — 콘솔 에러 0, 가로 넘침 0 (로컬·라이브 모두)
- 운영자 화면(라이브 로그인) — 목록·상태 바꾸기·메모 저장·메일 문구·메일 기록·삭제 확인까지 실제 Firestore에 저장되는 것을 새로고침으로 확인. 시험 지원서 6건은 모두 지웠고 지금 `applications`는 비어 있다
- CSV — `지원서_2026-11-29.csv`, 헤더 10칸, 값 3줄 정상
- 지원자 색인(`applicants/{email}/items/{token}`) — 실제 접수 때 만들어지는 것을 확인

## 확인된 제한

- **본인 확인 메일(이메일 링크 로그인)은 하루 한도가 있다.** 2026-11-29 저녁에 `QUOTA_EXCEEDED : Exceeded daily quota for email sign-in.` 이 떴다. 그날 이미 보낸 로그인 메일이 한도에 닿아, 그 뒤로는 새 링크를 보낼 수 없다(운영자·지원자 모두). 화면에는 "오늘 보낼 수 있는 확인 메일 수를 다 썼어요. 내일 다시 시도해 주세요."로 안내한다. 한도는 다음 날 초기화된다.

## 남은 일

- 합격·면접 안내의 **실제 자동 발송** — 지금은 메일 앱 초안까지. 자동 발송은 앱스크립트 창구에 '안내 메일' 동작을 더해 다시 배포해야 한다(사용자 구글 계정 승인 필요).
- 문자 발송 — 연결 전. 화면 두 곳에 그 사실을 적었다.
- 로그인 수단 — 이메일 링크가 하루 한도에 걸리면 그날은 운영자도 들어올 수 없다. 구글 계정 로그인을 두 번째 길로 붙이면 이 문제를 피할 수 있다(다음 단계 제안).
