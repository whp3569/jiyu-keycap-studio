# 알고리즘 최적화 — 모듈 단위와 적용 전후 측정 (2026-12-01)

현황판 `/pos/` 은 1분마다 스스로 시세·자리·우위 점수를 다시 계산해 화면에 그린다. 그 한 바퀴(tick)에서
**같은 일을 여러 번 하던 곳**을 찾아 없애고, 그 과정에서 드러난 책임들을 모듈로 나눴다.
이 문서는 ① 어떤 단위로 나눴고 각 모듈이 무엇을 책임지는지 ② 무엇을 근거로 그 단위를 골랐는지
③ 적용 전후 숫자 ④ 남은 이관 목록을 담는다.

배포: `gh-pages` · 커밋 `5cd7c1c`(모듈·최적화) · `5375d4b`(modulepreload) · 라이브 `?v=20261201125500`

---

## 1. 무엇이 느렸나 (적용 전 실측)

라이브 페이지는 내부 함수를 밖에서 볼 수 없어, 저장소를 그대로 복사한 사본에 계수기만 심어
크로미움(아이폰 390)에서 쟀다 — `tools/pos_bench.py`. 라이브 로딩은 `tools/pos_perf.py`.

| 증상 | 실측 (적용 전) |
|---|---|
| 갱신 한 번에 문서를 종목마다 따로 받음 | 요청 **6회/갱신** (종목 5 + 조회수/실행 수) |
| 문서 하나가 올 때마다 화면 전체를 다시 그림 | 다시그리기 **8회/갱신**, `paint` 24회/3갱신 (30.2ms) |
| 탭 정렬·탭 글자·현재 종목이 같은 호가로 점수를 각각 계산 | 점수 계산 **464회/3갱신** (116회/갱신) |
| 갱신마다 종목 전체 기록 줄을 3번 씀 | `logRow` **60회/3갱신** (15회/갱신) |
| 설정 파일을 `?v=시각` 으로 매번 통째로 받음 | 캐시 재검증(304) 없음 |
| 부팅 첫 조회수 요청 주소가 `pospub/undefined` | 403 실패 1회/방문 |

---

## 2. 모듈 단위 — 왜 이렇게 나눴나

카카오 **JavaScript SDK** 의 구조를 기준으로 삼았다. 카카오 SDK 는 하나의 전역 `Kakao`(공통 모듈:
`init`·`isInitialized`·`VERSION`)와, 기능별 **서비스 모듈**(`Kakao.Auth`·`Kakao.Share`·`Kakao.API`·`Kakao.Channel` …)로
나뉜다. 특히 `Kakao.Share` 안에는 두 종류가 같이 있다.

- `Kakao.Share.createDefaultButton({ container, … })` — **container 를 주면 버튼을 만들어 화면에 끼운다**
- `Kakao.Share.sendDefault({ … })` — 만들지 않고 **보내기만** 한다

즉 카카오의 단위는 "기능 하나 = 모듈 하나"이고, 화면에 붙이는 일까지 서비스 모듈이 책임진다.
이 사이트도 같은 세 층을 쓴다.

| 층 | 모듈 | 책임 | 경계(하지 않는 일) | 공개 API |
|---|---|---|---|---|
| 공통 | `assets/ps/core.js` | 초기화, 숫자·시각 서식, JSON 받기(같은 주소 중복 요청 합치기·캐시 정책), 저장소 안전 접근, **값이 같으면 쓰지 않는 DOM 쓰기**, 프레임당 한 번 그리기 | 화면에 무엇을 보여 줄지 모른다 | `init` `config` `num` `dec4` `sgn` `isoMs` `kstHHMM` `agoText` `todayKst` `loadJSON` `setText` `setHTML` `createFrameQueue` `store` |
| 서비스(계산) | `assets/pos/levels.js` | 기준가·자리(뚫을/지킬) 목록을 숫자로 만든다. 서버 목록이 없으면 시세·`avg.json` 으로 만든다 | 네트워크·저장소·DOM 을 모른다 | `createLevels({T,pubs,quotes,avg})` → `refOf` `synthLevels` `pick` |
| 서비스(계산) | `assets/pos/signal.js` | 호가·기준가 → 매수·매도 우위 점수(0~100) | 임계값을 저장하지 않는다(설정에서 받는다) | `createSignal({threshold,edge,defaultT,staleMin})` → `score` |
| 서비스(통신) | `assets/pos/pubdocs.js` | Firestore 공개 문서 여러 개를 **한 번의 요청**(`:batchGet`)으로 | 문서 필드를 해석하지 않는다 · 토큰 필요한 문서는 받지 않는다 | `createPubDocs({project})` → `batch(paths)` |
| 화면 부품 | `assets/ps/share.js` | 공유 **버튼을 만들어 화면에 끼우고**, 카카오 템플릿 → 공유 시트 → 복사 → 안내 상자 순서로 보낸다 | 무엇을 보낼지는 모른다(페이지가 data 로 넘긴다) | `mount(target,data,opts)` `send` `load` `ready` `payload` |

규칙 하나: **서비스·화면 모듈은 전역을 읽지 않는다.** 필요한 값은 `create({...})` 로 받는다.
전역을 읽으면 페이지마다 다른 값이 섞여 "같은 오류"가 다시 난다(이 사이트가 반복해서 겪은 일).

### 페이지가 하는 일
`pos/index.html` 은 이제 ① 값 보관(`S`) ② 모듈 연결 ③ 화면에 무엇을 쓸지 순서 정하기만 한다.
`refOf`·`synthLevels`·`sigOf`·`paint`·`readDoc` 는 모듈을 부르는 얇은 함수로 남겼다(계측 도구가 그 이름을 본다).

---

## 3. 적용한 최적화 (그리고 밟은 함정)

1. **공개 문서 묶어 읽기** — 종목 자리 5개 + 조회수 + 실행 수 = 7개 문서를 `POST …/documents:batchGet` 한 번으로.
   - 함정 ①: `documents` 값은 전체 URL 이 아니라 `projects/…/documents/pospub/brai` 모양의 리소스 이름이라야 한다(URL 이면 400).
   - 함정 ②: **응답 순서가 요청 순서와 같지 않다.** 실측에서 `credit/est` 가 맨 앞에 왔다. 순서로 짝지으면
     남의 문서 값이 화면에 들어간다 → 응답의 `found.name` 끝(`pospub/brai`)으로 짝을 맞춘다.
   - 실패하면 `null` 을 돌려주고 기존 개별 GET 으로 물러난다(값을 지어내지 않는다).
2. **프레임당 한 번 그리기** — 문서·시세·조회수가 각각 `paint()` 를 부르던 것을 `requestAnimationFrame` 으로 합침.
3. **같은 값은 다시 쓰지 않기** — `setText`/`setHTML` 이 지금 DOM 과 비교해 같으면 쓰지 않는다
   (innerHTML 재파싱·레이아웃 감소). '마지막으로 쓴 값'을 따로 기억하지 않고 DOM 과만 비교해,
   다른 코드가 같은 노드에 쓴 뒤에도 판단이 어긋나지 않게 했다.
4. **점수 계산 한 번만** — 한 번 그릴 때 탭 정렬·탭 글자·현재 종목이 같은 입력으로 각각 계산하던 것을
   입력이 같으면 짧게 기억(1분 단위)해 한 번으로.
5. **설정·`avg.json` 은 재검증(304)** — `?v=시각` 으로 매번 통째로 받던 것을 `cache: 'no-cache'` 로.
   GitHub Pages 는 `ETag` 를 주므로 안 바뀌었으면 본문 0바이트.
6. **부팅 첫 조회수 403 제거** — `var HIT_DOC` 가 대입되기 전에 첫 읽기가 나가 `pospub/undefined` 를 부르던 것.
7. **모듈 미리 받기** — `<link rel="modulepreload">` 로 HTML 을 읽는 동안 모듈을 받아 둔다(모르는 브라우저는 무시).

---

## 4. 적용 전후 측정

### 4-1. 갱신 한 번의 비용 — 로컬 계측(`tools/pos_bench.py`, 아이폰 390, 갱신 3회)

같은 저장소 사본·같은 데이터로 잰 값이라 전후를 그대로 비교할 수 있다.

| 항목 | 적용 전 | 적용 후 | 변화 |
|---|---:|---:|---|
| 갱신 1회 요청 수 | 6 | **1** | −83% |
| 갱신 1회 다시그리기 | 8 | **2** | −75% |
| `paint` 호출(3갱신) | 24 | **9** | −63% |
| `paint` 총 시간 | 30.2ms | **13.7ms** | −55% |
| 점수 계산 `sigOf` | 464 | **201** | −57% |
| 탭 정렬 `sortTabs` | 42 | **18** | −57% |
| 기록 줄 `logRow` | 60 | **40** | −33% |
| Firestore 요청 수 | 31 | **11** | −65% |
| 레이아웃 횟수 | 32 | **27** | −16% |
| 스타일 재계산 | 74 | **63** | −15% |
| 페이지 오류 | 0 | 0 | — |

### 4-2. 첫 로딩 — 같은 조건 통제 비교(로컬 서버, LTE 상당 + CPU 4배, 각 2회 교대)

모듈이 5개 늘어 첫 로딩이 느려지지 않았는지 확인하려고, 같은 날 같은 조건에서 전후를 번갈아 쟀다.

| 항목 | 적용 전 | 적용 후 |
|---|---:|---:|
| 첫 화면 준비(ready) | 7,254 / 7,212ms | 7,230 / 7,293ms |
| 스크립트 실행 | 458 / 480ms | 461 / 450ms |
| 작업(task) 시간 | 1,980 / 2,046ms | 1,899 / 1,945ms |
| 스타일 재계산 | 33 / 36 | 31 / 32 |
| 요청 수 | 34 | 34 |

→ 첫 로딩은 사실상 같다(모듈 5개 = 27KB, gzip 후 약 8KB). 라이브 단발 측정에서 보이던
±0.5초 차이는 인증(Firebase) 응답 시간 흔들림이었다.

### 4-3. 라이브 3폭 확인 (`tools/pos_perf.py`, 로그인 후 실데이터)

| 폭 | 첫 화면 준비 | 요청 | 첫 화면 전송 | 스크립트 | 페이지 오류 |
|---|---:|---:|---:|---:|---|
| 아이폰 390 (LTE 상당) | 5.8~6.2s | 35~37 | 300.5KB | 407~523ms | 0 |
| 갤럭시 412 (LTE 상당) | 5.8~6.4s | 35 | 302.3KB | 418~470ms | 0 |
| PC 1440 | 0.59~0.77s | 32 | 135.7KB | 16~61ms | 0 |

세 폭 모두 시세·기준가·뚫을/지킬·우위·탭 6개·조회수·실행 수·기록 표가 그대로 뜨고,
가로 넘침(`scrollWidth - clientWidth`) 0, 콘솔 오류 0. (라이브 준비 시간은 인증 응답에 따라 흔들린다 —
통제 비교는 4-2.)

---

## 5. 함께 고친 것 / 그대로 둔 것

**고침**: 부팅 첫 조회수 403(위 6번). **그대로**: 데이마켓=야후 / 그 외=나스닥 시세 소스 규칙, `synthLevels` 자리 생성 정의,
`avg.json` 5분 갱신, 기록 표 날짜순 정렬, 카톡 공유 문구·카드(피드 템플릿)·비밀번호, 게이트/비밀번호 입장.
`quote/index.html`·`data/careers.config.json` 은 다른 작업이 잡고 있어 **손대지 않았다**.

---

## 6. 다음 (같은 방식으로 사이트 전체에)

1. `/pos/` 의 남은 덩어리 — 시세 소스 결정(`quotesYahoo`/`quotesNasdaq`), 세션 판정, 기록 표 그리기를
   `assets/pos/*.js` 서비스 모듈로. 지금은 페이지 안에 있고, 소스만 갈아 끼우는 구조는 그대로 유지한다.
2. 공유 버튼 — `assets/share.js`(전역 `window.PS_SHARE`)와 페이지별 인라인 사본이 아직 여러 벌이다.
   `assets/ps/share.js` 의 `mount` 로 하나씩 옮긴다(견적서·명함은 다른 작업이 끝난 뒤).
3. 공통 자원 — `data/*.config.json` 을 여러 번 받는 페이지들을 `core.loadJSON` 으로(중복 요청 합치기·304).
4. 카드·이미지 생성 파이프라인(폰트 대기·매번 재생성)은 이번 범위 밖 — 다음 측정 대상.

---

## 7. 인용 자료

- 카카오 JavaScript SDK — `Kakao`(공통) · `Kakao.Share`(서비스 모듈, `createDefaultButton` 은 버튼을 만들어 끼우고 `sendDefault` 는 보내기만):
  <https://developers.kakao.com/sdk/reference/js/release/Kakao.html> ·
  <https://developers.kakao.com/sdk/reference/js/release/Kakao.Share.html> ·
  <https://developers.kakao.com/docs/en/kakaotalk-share/js-link>
- Firestore REST `projects.databases.documents.batchGet` — 여러 문서를 한 번에, 응답의 `found.name` 으로 문서를 식별:
  <https://firebase.google.com/docs/firestore/reference/rest/v1/projects.databases.documents/batchGet>
- `requestAnimationFrame` 으로 프레임당 한 번 그리기: <https://developer.mozilla.org/docs/Web/API/Window/requestAnimationFrame>
- `modulepreload`(모듈 미리 받기): <https://developer.mozilla.org/docs/Web/HTML/Attributes/rel/modulepreload>
- HTTP 캐시 재검증(`Cache-Control: no-cache` + `ETag` → 304): <https://developer.mozilla.org/docs/Web/HTTP/Caching>
