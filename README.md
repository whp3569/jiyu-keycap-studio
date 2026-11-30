# 파리(PARIS) · 카페 데모 모음

카페 사장님께 보여 드리는 **영업용 데모**입니다. 실제 결제·주문·메일 발송·영상 송출은 없습니다.
모든 화면은 브라우저 안에서만 동작하고, 입력한 내용은 그 브라우저의 저장소(localStorage)에만 남습니다.

| 주소 | 화면 | 내용 |
|---|---|---|
| [`/`](https://whp3569.github.io/jiyu-keycap-studio/) | 지유의 피아노 강습 (v6.0) | 큰 건반 4개 · 세로 낙하 · 4단 판정 · 동요/클래식 20곡 |
| [`/board/`](https://whp3569.github.io/jiyu-keycap-studio/board/) | 카페 키캡 보드 | 손님 한 줄 후기 · 사장님 답글 · CSV 내보내기 · 관리자 예시 화면(잠금 없음) |
| [`/shop/`](https://whp3569.github.io/jiyu-keycap-studio/shop/) | 카페 셀렉트숍 | 상품·장바구니·주문 · 회원가입(이메일 인증) · 관리자 예시 화면(잠금 없음) |
| [`/cafe/`](https://whp3569.github.io/jiyu-keycap-studio/cafe/) | 통합 홈페이지 | 키캡 플레이 + 커뮤니티 + 굿즈·메뉴 + 추천 파트너 (웹앱 설치 시작 화면) |
| [`/academy/`](https://whp3569.github.io/jiyu-keycap-studio/academy/) | 파리 아카데미 | 라이브·다시보기 클래스 샘플 화면 |
| [`/brand/`](https://whp3569.github.io/jiyu-keycap-studio/brand/) | 브랜드 페이퍼 | 로고·캐릭터·컬러·타이포 기준 + 브랜드 킷 의뢰 |
| [`/changelog/`](https://whp3569.github.io/jiyu-keycap-studio/changelog/) | 변경 내역 | 버전별로 무엇이 바뀌었는지. `data/changelog.json`만 고치면 화면이 따라온다 |
| [`/notes/`](https://whp3569.github.io/jiyu-keycap-studio/notes/) | 협업 노트 | 요청과 만든 것을 시각까지 남긴 타임라인. `data/notes.json`이 원본 |
| [`/status/`](https://whp3569.github.io/jiyu-keycap-studio/status/) | 사이트 상태 | 마지막 업데이트·오늘 바뀐 것·점검 결과 |
| [`/wait/`](https://whp3569.github.io/jiyu-keycap-studio/wait/) | 대기 명단 (매장 도구) | 팀 등록 · 번호표 인쇄(A4) · 호출(소리) · 착석 · 손님용 현황판. 저장은 그 기기에만 |

페이지가 더 있다(놀이·아카데미·영업 도구 등). 주소 전체는 [`sitemap.xml`](https://whp3569.github.io/jiyu-keycap-studio/sitemap.xml)에 있다.
버전 표기는 `data/site.config.json` 한 곳에서 온다(각 페이지 푸터 `site-info.js`). `CHANGELOG.md`는 `python3 tools/changelog_md.py`로 `data/changelog.json`에서 생성한다.

## 웹앱(PWA) — 홈 화면에 추가

아이폰 사파리에서 `/cafe/`를 연 뒤 **공유 → 홈 화면에 추가**를 누르면 앱처럼(주소창 없이) 열립니다.
안드로이드 크롬은 설치 안내가 자동으로 뜹니다.

| 파일 | 역할 |
|---|---|
| `manifest.webmanifest` | 이름 PARIS STUDIO · 짧은 이름 PARIS · 시작 `/cafe/` · standalone · 크림/로즈 |
| `sw.js` | 앱 껍데기 캐시 + 오프라인 시 마지막 화면. 캐시 버전(`CACHE`)은 사이트 판 번호와 따로 관리 |
| `icons/icon-192.png` `icon-512.png` `maskable-512.png` | 앱 아이콘 (키캡 P 심볼) |
| `apple-touch-icon.png` | iOS 홈 화면 아이콘 180px |

- 오프라인: 한 번 열어 둔 화면(`/cafe/`, `/`)은 인터넷이 끊겨도 열립니다. 캐시에 없는 화면은 마지막에 본 카페 화면으로 대신 열립니다.
- 사이드 안내 카드: 아이폰 사파리에서 처음 열 때 한 번만 뜨고, 닫으면 30일 동안 다시 뜨지 않습니다.
- 캐시 규칙 자체를 바꿀 때만 `sw.js`의 `CACHE` 이름을 올립니다. 글·이미지만 고쳤다면 그대로 두어도 다음 방문에 새로 받습니다.

## 모바일 / 웹 버전

- 기본은 기기 폭으로 자동 선택됩니다. **820px 이하 = 모바일, 그보다 넓으면 웹**.
- 상단 오른쪽 버튼으로 직접 바꿀 수 있습니다. 폰에서는 **🖥️ 웹 버전 보기**, 데스크톱에서는 **📱 모바일 버전 보기**.
- 고른 값은 `localStorage`(`paris-view-mode`)에 저장돼 새로고침·페이지 이동에도 유지됩니다.
- 주소로도 지정할 수 있습니다: `?view=mobile`, `?view=web`(= `?view=pc`).
- 폰에서 웹 버전을 열면 뷰포트를 1280으로 잡아 데스크톱 레이아웃이 가로 스크롤 없이 들어옵니다.

## 통합 홈(`/cafe/`) 안내

- **계정**은 쇼핑몰의 인증 모듈 하나를 함께 씁니다. 로그인하면 게시판 닉네임이 자동으로 채워지고, 주문도 같은 계정으로 남습니다.
- **관리자 입장**: 데모 화면은 상단 🔑 → 아무 4자리(예시 화면, 잠금 아님). 실제 관리는 `/admin/`에서 PIN 또는 관리자 QR(조회 전용)로 들어갑니다. PIN은 서버(Google Apps Script)에만 있고 페이지·저장소에는 없습니다.
- **매장 브랜드**: 키캡 플레이 하단 `설정`에서 매장명·포인트 컬러·테마·소리 콘셉트를 바꾸면 홈페이지 전체에 바로 반영됩니다.
- **추천 파트너**: 푸터의 `추천 파트너`(또는 `#partner`)에서 엽니다. 등재비를 받지 않고 직접 방문·검수한 곳만 올린다는 기준을 화면에 명시했고, 업체명은 모두 `OO…` 가상 이름입니다.

## 데모인 부분

- PG 결제, 실제 청구, 서버·DB, 메일/SMS 발송, 다중 기기 동기화 없음
- 관리자 화면(`/admin/`)의 잠금은 **서버 측 PIN 인증**으로 처리합니다. PIN·해시·비교 로직은 저장소에 두지 않습니다.
- 상품 이미지·파트너 이미지는 샘플(생성 이미지/색 타일)
- **아카데미 페이지**: 실제 영상 스트리밍·실시간 송출·수강 결제가 없는 **화면 샘플**입니다. 플레이어는 재생바·목차·진도율만 흉내 내고, 라이브 시각은 매일 20:00 기준으로 화면에서 계산해 보여 줍니다.
- 통신판매업 신고번호는 `제2026-서울양천-0000호 (임시)`

## 사업자 정보

상호 파리(PARIS) · 대표 박현욱 · 사업자등록번호 339-67-00629
서울특별시 양천구 목동중앙북로 33-20, 1층 2호(목동) · 음식점업·기타 간이 음식점업
주류판매신고번호 117-5-32603 · 통신판매업 신고번호 제2026-서울양천-0000호(임시)
개인정보 보호책임자 박현욱 · 010-8182-3375 · whp3569@gmail.com


## v7.3 — 두 갈래 첫 화면 (말랑 키캡 · 파리 피아노)

- `/` 는 **두 버튼 허브**입니다. `말랑 키캡` → `/keycap/`, `파리 피아노` → `/piano/`.
  기존 주소(`/`, `/cafe/`, `/piano/` 등)는 그대로 살아 있습니다. 게임은 `/piano/` 로 옮겼고 `/cafe/game.html` 도 같은 엔진입니다.
- **오늘의 미션·레벨**은 `assets/missions.js` 한 곳에서 계산하고, `/` · `/keycap/` · `/piano/` 가 같은 요소(`[data-missions]`)로 표시합니다.
  저장은 `localStorage`(`paris_mission_v1`) 하나뿐입니다 — 계정·서버 저장은 없습니다.
  · 하루 미션 3개: 출석 +5 / 한 판 +10(완주만) / 구경 +5(말랑 키캡 카드 3개) = 하루 20점
  · 50점마다 1레벨(최대 10) — 말랑이 표정·색만 바뀝니다. 상점·재화 구매 없음
- **게임 공모전** `/contest/` — 출품 폼 `data/contest.config.json`, 갤러리 `data/contest-entries.json`.
  항목 하나를 `entries` 에 추가하면 카드가 생깁니다(제목·설명·부문·만든 사람·링크·썸네일).
- **지유의 작품** `/jiyu/` — `data/jiyu-works.json` 의 `entries` 에 객체를 추가하면 카드가 생깁니다
  (`title` · `desc` · `date` · `link` · `thumb`). 지금은 0건이라 **noindex + 허브·내비 비노출**입니다.
  첫 작품이 들어오면 `/contest/` 갤러리 맨 앞과 허브에 노출합니다. 얼굴 사진·학교·나이·연락처는 넣지 않습니다.
- **QR 세트** `/qr/` — 테이블·카운터용 QR 6장, `전체 인쇄`/`이 장만 인쇄`. 영업자 번호를 넣으면 그 자리에서 QR이 바뀝니다. (관리자 → QR 세트)
- **키오스크 연습** `/kiosk/` — 큰 글씨 4단계, 실제 주문 없음.
- **배경화면** `/wallpaper/` — `data/wallpapers.json` 에 항목을 추가하고 `assets/wallpaper/` 에 PNG(파일명에 해상도)를 넣으면 카드가 생깁니다.
- **설치 안내** `/install/` — 기기별 3단계. iOS는 버튼 한 번 설치 API가 없어 안내가 유일한 방법입니다(카톡 등 인앱이면 `사파리로 열기`).

## UI 기준 (새 페이지는 이 값만 씁니다)

`assets/paris-ui.css` 의 변수 한 벌을 씁니다 — 색(`--ps-ink`·`--ps-deep`…), 글자(`--ps-fs-h1`·`--ps-fs-body`…),
여백(`--ps-gap-section`·`--ps-pad-wrap`), 모서리·버튼(`--ps-radius-card`·`--ps-btn-h`=44px·`--ps-btn-h-lg`=52px).
페이지마다 새 여백·새 색을 만들지 않습니다.

- 내비 구조: 상단은 각 페이지의 `.top`, 공통 하단 탭은 `assets/site-nav.js` 가 그립니다 — `홈 · 말랑 키캡 · 파리 피아노 · 공모전 · 문의`.
  앱형 화면(`/piano/`·`/cafe/`·`/clover/`·`/board/`·`/shop/`·`/multicam/`·`/badge/`·`/s/`·`/feedback/`·`/qr/`)은 `<html data-notabs>` 또는 경로 규칙으로 하단 탭을 뺍니다.
  새 페이지가 앱처럼 화면을 다 쓰면 `<html data-notabs>` 를 붙입니다.
- 둘러보기 순서·문구·개수는 `data/nav.json` 한 곳에서만 고칩니다. 접힌 상태 카드 12장 + `매장 도구` 그룹은 항상 노출.

## 검사 도구

| 명령 | 보는 것 |
|---|---|
| `sh tools/predeploy.sh` | **배포 전 필수.** 아래 id 검사 + 내부 링크를 한 번에. 문제가 있으면 1로 끝난다 |
| `python3 tools/check-ids.py` | 페이지가 부르는 id가 HTML에 실제로 있는지 · 한 페이지 안 중복 id. 없는 id를 부르면 그 자리에서 null 오류가 나 같은 스크립트 뒤쪽 핸들러가 통째로 죽는다(2026-11-30 `/pos/` 새로고침 버튼 사고) |
| `python3 tools/crawl_links.py` | 내부 링크 404·500 |
| `python3 tools/check_images.py` | 이미지 비율 틀어짐 |
| `python3 tools/check_overlap.py` | 360/390/414 하단 고정 바 겹침 · 가로 넘침 · 설정 시트 넘침 (`tools/overlap-result.json`) |

## 배포 절차 (지켜 주세요)

1. 고치기 전에 `python3 tools/check-ids.py` 로 현재 상태를 본다. (기준선)
2. 고친 뒤 `sh tools/predeploy.sh` 가 통과하는지 본다. 실패하면 고치고 다시. 하나의 변경만 한 커밋으로 올린다.
3. `git push origin gh-pages` → GitHub Pages 빌드에 1분 안팎 걸린다.
4. 실제 주소를 캐시 우회로 열어 확인한다: `https://whp3569.github.io/jiyu-keycap-studio/<경로>/?v=<아무값>`
   - 핵심 버튼을 직접 눌러 본다(예: `/pos/` 새로고침, `/board/` 후기 남기기, `/shop/` 장바구니).
   - 문제가 보이면 그 커밋만 `git revert <해시>` 로 되돌려 다시 푸시한다.
5. 공용 스크립트(`assets/*.js`)를 고쳤으면 그 파일을 쓰는 페이지를 모두 열어 본다 — `docs/code-map.md` 에 목록이 있다.

## v7.4 과제 (다음 판)

- 30페이지 모바일 배치 감사표 전면 재작성(이번엔 넘침·겹침·이미지·버튼 크기 위주 자동 검사만)
- 말랑이 키캡 콘텐츠 섹션 확장(리서치 P2 컬러웨이·P3 타건음)
- 키캡 미니게임 신규 제작
- 지유 작품 실제 내용 입력(자료 오면)
- 페이지별 하드코딩 여백·색을 `--ps-*` 변수로 옮기는 마무리(현재 새 페이지·수정 페이지 위주)

## 이 저장소의 구조

```
index.html            지유의 키캡 놀이 v5 (수정하지 않음)
studio.html           이전 버전 보관
board/index.html      게시판 단독
shop/index.html       쇼핑몰 단독 (+ images/)
cafe/index.html       통합 홈페이지 (+ game.html, images/)
academy/index.html    아카데미 샘플
assets/*.js           여러 페이지가 함께 쓰는 스크립트 (한 곳만 고치면 모두 반영)
tools/                점검이·배포 전 검사
docs/code-map.md      페이지 ↔ 스크립트 지도 (무엇이 어디에 있는지)
```

`board/` · `shop/` · `cafe/` 는 처음에 `work/keycap/build_site.py` 로 만들어졌지만,
지금은 **저장소의 HTML을 직접 고쳐 관리**한다. 빌드 스크립트를 다시 돌리면 그 뒤에 고친 것이 사라지니 돌리지 않는다.

빌드 원본은 `work/keycap/`(데모 소스) → `work/keycap/build_site.py` 로 생성됩니다.
