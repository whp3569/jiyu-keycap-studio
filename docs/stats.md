# 페이지 조회·공유 집계와 게임 순위 (`docs/stats.md`)

2026-11-29 · 현욱 님 요청("페이지별 조회수·공유 횟수, 게임 순위·오늘의 게임·이달의 게임")으로 만든 집계입니다.
외부 분석 도구·쿠키 없이, 사이트가 직접 센 숫자만 Firestore(Spark 무료)에 쌓습니다.

---

## 1. 무엇을 어디에 저장하나

Firestore 프로젝트 `paris-studio-points` (기존 포인트 계정과 같은 프로젝트, 같은 무료 Spark 요금제).

| 컬렉션 | 문서 ID | 필드 |
|---|---|---|
| `statsPages` | `p-<경로>` (예: `p-home`, `p-cafe`, `p-omok`, `p-keycap-...`) | `v:1`, `views`, `shares`, `days`, `updatedAt` |
| `statsGames` | 게임 키 (`piano`, `omok`, `yut`, `ladder`, `karaoke`, `keycap`, `clover`, `candy`) | `v:1`, `plays`, `likes`, `shares`, `days`, `updatedAt` |

`days` 는 날짜별 칸입니다 — 키는 `dYYYYMMDD` (예: `d20261129`).

```
statsPages/p-cafe
  v: 1
  views: 37            ← 누적 페이지 조회
  shares: 4            ← 누적 공유
  days.d20261129: { v: 12, s: 2 }
  updatedAt: <서버 시각>

statsGames/piano
  v: 1
  plays: 21            ← 세션당 1회, 게임을 처음 조작했을 때
  likes: 5             ← 기기당 1회(좋아요 단추를 누른 순간)
  shares: 3
  days.d20261129: { p: 9, l: 2, s: 1 }
```

- **개인정보는 저장하지 않습니다**: IP·이메일·전화·정확한 위치·기기 지문·세션 ID 모두 서버로 보내지 않습니다.
  중복 방지는 이 기기의 `sessionStorage`/`localStorage` 안에서만 하고, 서버에는 숫자만 도착합니다.
- 게임 이름·이모지·링크는 서버에 넣지 않고 `data/stats.config.json` 에서 읽습니다(이름을 바꿔도 과거 숫자가 그대로 이어짐).

## 2. 쓰기 방식 (로그인 없이)

- `assets/paris-stats.js` 가 REST `documents:commit` 에 **increment 변환**만 보냅니다.
  `views` +1, `days.d20261129.v` +1 처럼 **1씩 더하는 요청만** 가능하고, 값을 직접 덮어쓰는 요청은 규칙이 거부합니다.
- 0.7초 안에 생긴 요청은 한 번의 commit 으로 묶습니다(조회 + 플레이 → 요청 1회).
- 탭을 닫거나 가려질 때(`pagehide`/`visibilitychange`) 남은 숫자를 바로 보냅니다 (`keepalive`).
- 실패·오프라인·광고 차단기는 **조용히 버립니다**. 재시도 큐를 두지 않아 화면·발열·배터리에 영향이 없습니다(그 대신 그 한 번은 안 세어짐).
- 한 세션에서 보내는 쓰기는 최대 30건(`max_events`), 공유 집계는 최대 12건(`max_shares`)입니다.

### 보안 규칙 (2026-11-29 배포, Firebase 콘솔 → Firestore → 규칙)

기존 `accounts`·`deviceMerges` 규칙은 그대로 두고 아래 두 블록만 추가했습니다.

```
match /statsPages/{key} {
  allow read: if true;
  allow create, update: if counterOk(request.resource.data);
  allow delete: if false;
}
match /statsGames/{key} { 같은 규칙 }

function counterOk(d) {
  return d.keys().hasOnly(['v','views','plays','likes','shares','days','updatedAt'])
    && d.v == 1
    && (!('views' in d) || (d.views is int && d.views >= 0 && d.views < 100000000))
    && …(plays·likes·shares 같은 상한)…
    && (!('days' in d) || d.days is map)
    && (!('updatedAt' in d) || (d.updatedAt is int || d.updatedAt is timestamp));
}
```

- 읽기: 누구나(집계 숫자는 공개해도 되는 값). 쓰기: 누구나 **숫자만**, 삭제: 불가, 필드: 위 7개만, 값: 1억 미만.
- **주의**: 공개 쓰기라 마음먹고 숫자를 부풀릴 수는 있습니다(값 상한 1억). 실제 피해는 "순위가 이상해진다" 정도이고
  결제·개인정보와는 무관합니다. 문제가 생기면 위 두 블록을 `allow create, update: if request.auth != null;` 로 바꾸면
  로그인한 사람만 쌓이게 됩니다(그 순간부터 비회원 조회는 안 세어짐).

## 3. 읽기와 화면

- 이 기기에 **10분 캐시**(`localStorage paris-stats-cache-v1`). 캐시로 먼저 그리고, 뒤에서 목록을 한 번 받아 갱신합니다.
- `[data-hits]` — 놀이 화면 머리말의 조회·공유 줄(`👀 조회 N · 🔗 공유 M`). 값이 0이면 자리를 비웁니다(0을 크게 쓰지 않음).
  기존 `assets/counter.js`(abacus) 는 이 자리를 그리지 않습니다 — 두 숫자가 겹치지 않게 `ParisStats` 가 켜져 있으면 건너뜁니다.
  (abacus 쪽 누적은 푸터의 '오늘/누적' 칩에 그대로 남아 있습니다.)
- `/cafe/` "오늘의 게임 · 이달의 게임" 띠 + 순위 5위 (`[data-stats-rank]`).
  순위 점수 = 조회×1 + 플레이×3 + 좋아요×4 + 공유×5 (`data/stats.config.json` 의 `rank`).
  이달 기록 → 전체 기록 순으로 정렬합니다.
- `/insight/` "사이트 전체 집계(서버)" 칸 — 오늘 조회·플레이·공유·좋아요, 게임 순위 표, 인기 페이지 표.
  이 화면 자신의 방문은 집계에서 뺍니다(`p-insight`).

## 4. 무료 한도(Spark)에서 어디까지 버티나

Spark 무료 한도: 하루 **읽기 5만 / 쓰기 2만 / 삭제 2만**, 저장 1GiB.

방문 1회당 쓰기 수:

| 하는 일 | 쓰기 |
|---|---|
| 페이지 한 번 열기 | 1 (해당 페이지 문서) |
| 놀이 화면에서 처음 조작 | +1 (게임 문서) — 페이지 조회와 같은 commit 에 묶여 요청은 1회 |
| 좋아요 1회 | +1 |
| 공유 1회 | +2 (게임 문서 + 페이지 문서) |

→ 방문자가 하루 1,000명이 와서 각자 페이지 3개를 보고 게임을 1번 하면 대략 **4,000~5,000 쓰기/일**. 한도의 20~25%.
→ 순위 화면(통합 홈·인사이트)은 한 번 볼 때 게임·페이지 목록을 2회 요청(문서 8~40개 읽기)이고 10분 캐시라,
   하루 1,000명이 봐도 읽기 1만 건 안쪽입니다. **5만/일 한도에 여유가 큽니다.**

한도에 가까워지면(콘솔 → 사용량에서 확인):

1. `data/stats.config.json` 의 `cache_min` 을 30~60으로 올린다(읽기 감소).
2. `max_events` 를 15로 낮춘다(쓰기 감소).
3. 일별 칸(`days`)이 필요 없으면 `assets/paris-stats.js` 의 `add()` 에서 `days.` 증가 줄을 빼면 쓰기 1건당 필드 수가 줄어듭니다.
4. 순위를 하루 1번만 갱신하려면 서버 대신 `data/rank.json` 같은 스냅샷 파일로 바꾸는 방법도 있습니다(그때는 이 문서도 함께 고칩니다).

## 5. 숫자를 손봐야 할 때

- 게임을 새로 추가: `data/stats.config.json` 의 `games` 에 `{key, name, short, em, href}` 한 줄 추가.
  그 페이지에 `assets/paris-stats.js` 한 줄을 넣으면 조회·플레이가 자동으로 잡힙니다.
- 순위 가중치·문구: `data/stats.config.json` (`rank`, `copy`).
- 집계 끄기: `on: false` — 전송도 표시도 멈춥니다(이미 쌓인 값은 남음).
- 잘못 쌓인 값 지우기: 콘솔에서 해당 문서를 직접 삭제(규칙상 클라이언트 삭제는 막혀 있음).
- 날짜 칸은 자동으로 지우지 않습니다. 하루 1칸이니 1년이 지나도 365칸이고, 문서 크기 한도(1MiB)에 한참 못 미칩니다.

## 6. 검증 기록

`reports/stats-2026-11-29/README.md` 참고 — 실제 방문·플레이·공유로 숫자가 오르는 것을 라이브에서 확인한 캡처와 전후 값이 있습니다.
