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

- Firestore 규칙 배포 완료 — `projects/paris-studio-points/releases/cloud.firestore` → `rulesets/fd994ff9-360e-42e0-be06-1f7aa9a1825f`
- 접수 시험(가짜 값 '버그사냥 점검') — 저장 성공, 접수 화면에 확인 주소 표시, 확인 화면에서 이름 `버○○○○○`·연락처 `010-****-0001`로 가려짐
- 틀린 토큰·토큰 없음 — 지원서 아무것도 보이지 않음
- 390·1440 — 콘솔 에러 0, 가로 넘침 0
- 운영자 화면 — 상태 바꾸기·면접 일정·메모·메일 문구·메일 기록·삭제 확인 상자 동작 확인(가짜 응답으로 확인, 실제 데이터는 건드리지 않음)

## 남은 일

- 합격·면접 안내의 **실제 자동 발송** — 지금은 메일 앱 초안까지. 자동 발송은 앱스크립트 창구에 '안내 메일' 동작을 더해 다시 배포해야 한다(사용자 구글 계정 승인 필요).
- 문자 발송 — 연결 전. 화면 두 곳에 그 사실을 적었다.
