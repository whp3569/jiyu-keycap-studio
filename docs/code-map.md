# 코드 지도 — 어디에 무엇이 있고, 무엇을 고치면 어디를 봐야 하나 (2026-11-30)

이 사이트는 정적 페이지 83쪽 + 공용 스크립트로 되어 있다. 기능이 많이 쌓여
"하나를 고치면 다른 데서 터지는" 일이 생겼고, 그 원인은 대부분 **같은 코드가 여러 벌로
복사돼 따로 자라고 있는 것**이다. 이 문서는 그 지도다.

배포 전에는 항상 `sh tools/predeploy.sh` 를 돌린다(없는 id·중복 id·깨진 링크 검사).

---

## 1. 공용 스크립트 (`assets/*.js`) — 한 곳만 고치면 여러 쪽이 함께 바뀐다

| 파일 | 하는 일 | 쓰는 쪽 |
|---|---|---|
| `assets/ads.js` | 광고 배너 — 손님 화면 슬롯 + 관리자 패널 (localStorage `paris-ads-v1`) | board · shop · cafe |
| `assets/kb-board.js` | 게시판 동작 — 손님 후기·사장님 답글·정렬·PIN (localStorage `cafe-keycap-board-demo-v2`), `window.KB_BOARD` 제공 | board · cafe |
| `assets/piano-songs.js` | 피아노 32곡 데이터 (`window.V6_SONGS`) | piano · cafe/game.html |
| `assets/page-guard.js` | 모든 화면에서 카페 홈으로 돌아가는 길 | 70쪽(거의 전부) |
| `assets/site-footer.js` · `site-info.js` · `site-nav.js` | 법적 정보 블록 · 판 번호 · 전체 메뉴. 값은 `data/site.config.json`·`data/nav.json` | 45~54쪽 |
| `assets/points.js` · `account.js` · `rewards.js` | 지갑(localStorage `paris-points`) · 로그인 계정 · 레벨·티켓 | 15~20쪽 |
| `assets/paris-stats.js` · `paris-track.js` · `counter.js` · `like.js` | 자체 집계(조회·공유·플레이·좋아요). 외부 분석 도구 없음 | 11~17쪽 |
| `assets/share.js` · `game-share.js` · `install.js` | 공유(카카오 1순위) · 게임 공유·초대 · 홈 화면 추가 | 9~15쪽 |
| `assets/contract-store.js` | 계약서 저장(Firestore) | contract · contract/{admin,sign,view,my} · careers · sales |
| `assets/admin-gate.js` | /admin/ · /sales/ 잠금 | 3쪽 |
| `assets/paris-core.js` | `data/*.json` 설정 읽기 + 포인트·레벨 폴백 | 2쪽(feedback·status)만 — 나머지는 각자 구현 |
| `assets/ps/core.js` · `assets/ps/share.js` | **새 표준(2026-12-01)** — 공통(서식·JSON 받기·DOM 쓰기·프레임 합치기) · 공유 버튼을 만들어 화면에 끼우는 `mount` | pos (다른 페이지로 옮겨 가는 중) |
| `assets/pos/levels.js` · `signal.js` · `pubdocs.js` | 현황판 계산 — 자리(뚫을·지킬) · 매수/매도 우위 점수 · Firestore 공개 문서 묶어 읽기(`:batchGet`) | pos |
| `assets/pos/statecolor.js` | 현황판 색 상태 — 1분봉만으로 상승 우위·중립·약화·하락 우위 판정(화면 밖 계산·DOM 모름, 2026-12-03) | pos |
| `assets/sfx.js` · `piano-voice.js` · `audio-unlock.js` | 소리(WebAudio 합성, 음원 파일 없음) | 2~4쪽 |
| `viewswitch.js` | PC↔모바일 전환 스위치, `window.ViewSwitch` | 15쪽 |

> 공용 파일은 **페이지에 없는 요소를 부르는 것이 정상**이다(그 화면에만 있는 패널 등).
> 그래서 `tools/check-ids.py` 는 `.html` 안의 인라인 코드만 검사한다.

---

## 2. 큰 페이지 — 인라인 코드가 어디에 얼마나 있는가

| 페이지 | 인라인 모듈 | 비고 |
|---|---|---|
| `/cafe/index.html` | 마켓 코어 80KB · 홈 제어 42KB · 매뉴얼 · 피아노 카드 · PWA · 보기모드 | **사실상 합본** (아래 3번) |
| `/shop/index.html` | 마켓 코어 80KB(갈라진 사본) · 보기모드 | 위와 거의 같지만 다른 곳이 있다 |
| `/board/index.html` | 게시판 마크업·스타일만. 동작은 `assets/kb-board.js` | |
| `/pos/index.html` | 현황판 42KB — 인증 게이트 + 시세 표시. 계산·통신·공유는 `assets/ps`·`assets/pos` 모듈(2026-12-01) | 시세 출처는 파일 안 상수 |
| `/contract/index.html` | 계약서 작성 96KB | admin/my/sign/view 는 각자 인라인 |
| `/piano/index.html` · `/cafe/game.html` | 피아노 엔진 117KB / 106KB (곡은 공용 파일) | 두 벌이 따로 자람 |
| `/admin/index.html` | 관리자 41KB | 잠금은 `assets/admin-gate.js` |
| `/studio.html` | 옛 버전 보관(288KB, 캐릭터 데이터) | 고치지 않는다 |

---

## 3. 겹쳐 있는 곳 — 고칠 때 반드시 같이 볼 것

1. **`/cafe/` 는 `/shop/`·`/board/` 를 품은 합본이다.**
   shop 4,278줄 중 3,480줄, board 2,984줄 중 1,113줄이 cafe 안에 똑같이 들어 있다.
   쇼핑 기능을 고치면 shop만 고쳐서는 cafe에서 안 바뀐다(반대도 같다).
2. **마켓 코어가 두 벌로 갈라졌다.** (cafe 80,273자 / shop 80,398자 — 2026-11-30 확인)
   이미 서로 다르다. shop 쪽에만 있는 것: 상품 배지 `cat`, `imgNote`(‘이미지 예시’),
   `-brand.jpg` 되돌리기, 배송비 0원, `DEMO_ADMIN` PIN 잠금.
   → 통합하면 화면이 달라지므로 **일부러 두 벌로 둔다.** 고칠 때는 양쪽을 같은 내용으로.
3. **광고 관리자 패널의 HTML(`adSheet`·`adList`·`cfToast` …)은 `/cafe/` 에만 있다.**
   board·shop도 `assets/ads.js` 를 불러 배너는 보여 주지만 관리자 화면은 없다(오류 없이 비활성).
4. **‘보기 모드 결정’ 스니펫이 12쪽에 4가지 변형으로 흩어져 있다** (head에서 가장 먼저 실행).
   변형 차이는 `viewport-fit=cover` 유무와 `window.__VIEW_MODE` 유무뿐이다. 작아서 합치지 않았다.
5. **`/quote/` 에 13MB짜리 임시파일 2개가 저장소에 들어와 있다** (`.nfs*`, 원래 편집기 임시 파일).
   어느 페이지도 부르지 않는다. 정리 대상이지만 지우는 커밋은 따로 둔다.
6. **`/careers/` 의 `#fOpen` 과 `/contract/` 의 `#pgExit`** 는 이 화면에 없는 요소를 부르는
   방어 코드다. 지우면 동작이 바뀌므로 `tools/check-ids.ignore` 에 이유와 함께 남겼다.
7. **`board/`·`shop/`·`cafe/` 는 원래 `work/keycap/build_site.py` 가 만든 페이지다.**
   그 뒤로 직접 고친 것이 훨씬 많다. **빌드 스크립트를 다시 돌리면 고친 것이 사라진다.**

---

## 4. 이걸 고치면 여기도 본다

| 고치는 것 | 같이 확인할 화면 |
|---|---|
| `assets/ads.js` | /cafe/ (관리자 패널 포함) · /board/ · /shop/ |
| `assets/kb-board.js` | /board/ · /cafe/(커뮤니티 최근 후기) |
| `assets/piano-songs.js` | /piano/ · /cafe/game.html · /cafe/(피아노 카드 곡 이름) |
| 마켓 코어(상품·장바구니) | /shop/ **그리고** /cafe/ (같은 코드 두 벌) |
| 게시판 마크업 | /board/ **그리고** /cafe/ |
| `assets/points.js` | 지갑을 보여 주는 놀이·쇼핑·명함 전부 |
| `data/site.config.json` | 전 페이지 푸터·판 번호 |
| `viewswitch.js` | PC/모바일 전환이 있는 15쪽 |
| `/pos/` 게이트·시세 | 현황판 (인증 필요) |

---

## 4-1. `/pos/` 현재가 출처 (2026-11-30 바뀜)

- 현재가는 **야후**(`query1.finance.yahoo.com/v8/finance/chart/{심볼}?includePrePost=true`) 값을 쓴다.
  `regularMarketPrice` = 정규장 종가, `fulldayPrice` = 오버나이트 포함 최신가. 화면에는 두 값을 나눠 적고,
  시각은 **'갱신'(조회 시각)** 으로만 쓴다 — 야후는 체결 시각을 주지 않는다.
- 야후는 CORS 헤더가 없어 브라우저가 직접 못 부른다 → 앱스크립트 웹앱 **`paris-yahoo-proxy`**
  (`whp3569@gmail.com`, 액세스 '모든 사용자')를 거친다. 소스는 `tools/yahoo-proxy.gs`.
  부르는 법: `<웹앱 /exec>?pq=price&syms=SLS,BRAI,AIXI,CRMN` (종목별 50초 캐시).
- 프록시 주소는 `data/pos.config.json` 의 `price.proxy` 한 곳에만 있다. 비우면 예전처럼 CNBC.
- 실패(403·429·시간 초과)하면 직전 값을 그대로 두고 '지연'만 붙인다. CNBC로 갈아타지 않는다.

## 5. 배포 절차 (짧게)

```
sh tools/predeploy.sh           # id·링크 검사. 실패하면 고친다
git add -p && git commit        # 한 가지 변경 = 한 커밋
git push origin gh-pages        # Pages 빌드 1분 안팎
# https://whp3569.github.io/jiyu-keycap-studio/<경로>/?v=아무값 으로 열어 핵심 버튼 확인
git revert <해시>               # 문제가 생기면 그 커밋만 되돌려 다시 푸시
```

이 문서에 없는 것을 발견했을 때는 여기에 한 줄 적어 두는 것이 다음 사람(다음 나)에게 가장 큰 도움이 된다.
