# 명함 승인 → 배포 (자비스용 3단계)

정적 사이트(GitHub Pages)에는 서버가 없습니다. 그래서 `/admin/`의 승인 버튼은 **승인 신호**만 남기고, 실제 발급은 자비스가 아래 3단계로 배포합니다.
사용자에게는 "승인하면 보통 1~5분 안에 명함이 열립니다"로 안내합니다.

## 신청·승인 신호를 읽는 곳

| 신호 | 어디서 읽나 |
| --- | --- |
| 신청 접수 | 영업 파트너 지원 폼 — `PARIS STUDIO 영업 파트너 지원`, 폼 ID `1EkWwu61ui6FNkRjRtKuUFTz-H7UlJJJguyXjcLparHo`, 응답자 링크 `https://docs.google.com/forms/d/e/1FAIpQLSf4Rlb2HUXxME7BCYMdoWuSA2ZwWP5NWq6hyGcYVak_CiPn3w/viewform` |
| 응답 읽기 | `gog forms responses list 1EkWwu61ui6FNkRjRtKuUFTz-H7UlJJJguyXjcLparHo --account whp3569@gmail.com` |
| 승인 | `/admin/`의 ‘승인 메일’ → `pariscafelive@gmail.com` 으로 오는 메일(제목 `[명함 승인] 이름`) 또는 사용자가 채팅으로 “승인”이라고 말한 것 |

`data/admin.config.json`의 `approve_url`(폼 응답 주소)이 채워지면 그 폼을 새 창으로 열어 1탭 제출하고, 비어 있으면 위 `approve_mail`로 메일 초안을 엽니다. 지금은 `approve_url`이 비어 있어 **메일 경로**만 동작합니다.

## 1단계 — 대기 목록에 올리기 (선택)

`data/pending.json`의 `pending` 배열에 신청 1건을 넣으면 `/admin/` ①탭에 뜨고, 승인 버튼이 보입니다.

```json
{ "name": "홍길동", "phone": "010-0000-0000", "email": "a@b.com", "area": "목동", "intro": "한 줄 소개", "at": "2026-11-29" }
```

## 2단계 — partners.json에 항목 추가

`data/partners.json`의 `partners` 배열에 넣습니다. `slug`는 **연락처 숫자만**(예: `010-8182-3375` → `01081823375`). 번호가 없으면 생성기가 이름 기반 slug로 자동 대체합니다.

```json
{
  "slug": "01000000000",
  "name": "홍길동",
  "en": "Hong Gildong",
  "title": "영업 파트너",
  "intro": "한 줄 소개",
  "area": "목동·양천",
  "phone": "010-0000-0000",
  "email": "a@b.com",
  "photo": "assets/people/홍길동.jpg",
  "registered": "2026-11-29",
  "consent": true,
  "active": true,
  "phone_public": true,
  "company_links": true
}
```

- `phone_public`: 신청 때 ‘명함·사원증 페이지에 연락처 공개’에 동의했으면 `true`(번호가 그대로 보임), 아니면 `false`(010-****-0000 가림 → 1탭 공개).
- `active:false`로 바꾸면 그 사람 `/s/` 페이지가 ‘활동 중이 아닌 담당 영업자’로 바뀌고 `/badge/<slug>/` 폴더가 지워집니다.
- 같은 slug가 이미 있으면 **덮어씁니다**(새 폴더를 만들지 않음).

## 3단계 — 생성 + 배포

```bash
cd work/keycap/v61
python3 tools/make_partner_page.py       # s/<slug>/ + badge/<slug>/ + photo.jpg 생성
git add -A && git commit -m "feat(partner): <이름> 명함 발급" && git push origin gh-pages
```

배포 후 확인:

- `https://whp3569.github.io/jiyu-keycap-studio/s/<slug>/` → 200, 사원증·전화(tel:)·회사 링크
- `https://whp3569.github.io/jiyu-keycap-studio/badge/<slug>/` → 200, 사원증+명함, QR 값 = `/s/<slug>/`
- `/partners/` 목록에 이름이 나오는지(검색 포함)

## 승인 화면의 1~4단계

| 단계 | 실제 상태 |
| --- | --- |
| 1 승인 접수 | 관리자가 승인 버튼을 누르면 ‘접수됨’ |
| 2 명함 생성 | 자비스가 `partners.json` 반영 + 생성기 실행하면 완료 |
| 3 주소 확인 | `/s/…`·`/badge/…` 200 확인 |
| 4 영업 시작 | 사용자에게 주소 전달 |

2~4단계는 자동으로 채워지지 않습니다(서버 없음). 관리자 화면은 실제로 일어난 것만 표시하고, 나머지는 ‘대기’로 남깁니다.
