# 현황판 새로고침 제한 (서버가 센다) — 2026-12-01

사장님 지시: *"새로 고침을 너무 자주 누른다라고 판단되는 알고리즘을 하나 짜서, 그 알고리즘을 구글 서버에 넣은 다음에,
그 알고리즘에 해당할 때는 잠가 버리면 되잖아."* → 기준은 **1분에 6번 넘으면 잠금, 남은 시간을 버튼에 표시**로 확정.

## 한눈에

| 항목 | 값 |
| --- | --- |
| 세는 곳 | PS 시세 프록시 (Apps Script 웹앱, 프로젝트 `1Tz9-uB_BCbgro6zVoX374XgmPssbPLWB8vcvSmUPHpk2xPLsBVLfsZCk`) |
| 주소(그대로) | `https://script.google.com/macros/s/AKfycbyEItMAVKBbZF92yDHe_1MvWZr2z4m00Uo2JO0lJnyGDYMI5kT_kIfmEUGNuAn-MiKDIw/exec` |
| 배포 | 배포 ID `AKfycbyEItMAVKBbZF92yDHe_1MvWZr2z4m00Uo2JO0lJnyGDYMI5kT_kIfmEUGNuAn-MiKDIw` · **버전 9** (2026-12-01 13:01 KST) |
| 새 모드 | `?pq=rlimit&d=<기기 표식>` |
| 저장 | **CacheService(스크립트 캐시)에만.** Firestore·스크립트 속성·시트에 아무것도 남기지 않는다 |
| 소스 조각 | `tools/yahoo-proxy-rlimit.gs` (배포본 Code.gs 에 그대로 들어 있는 블록) |

## 서버 규칙

- 기기 표식 `d`(클라이언트가 만든 16자 난수) 별로 **최근 60초** 안에 누른 시각만 모아 센다.
- 6번까지 통과, **7번째부터 잠금**. 잠금 중 호출은 **세지 않는다**(무한 연장 방지).
- 풀리는 때: **가장 오래된 1건이 60초를 지나는 순간**. 남은 초 `remain` 은 그때까지의 초.
- 캐시 키 TTL 은 90초 — 60초 창을 지난 값은 읽을 때 걸러지고, 키 자체도 1분 남짓이면 저절로 사라진다.
- 캐시가 비었거나 깨졌거나 잠금(LockService)을 못 잡으면 **에러 없이 통과**(`ok:true, locked:false`).
- `d` 가 없으면 `{ok:true, locked:false, n:0, note:"no device"}` — 세지 않는다.

응답 예:

```json
{"ok":true,"locked":false,"n":5}
{"ok":true,"locked":true,"remain":47,"n":6}
```

## 화면 쪽 (`pos/index.html`)

- 새로고침을 누르면(이미 있는 0.7초 중복 방지 통과분만) 위 주소로 **비동기 1회**, 타임아웃 **2.5초**.
  사용자는 기다리지 않는다 — 누르면 지금처럼 바로 갱신이 돈다.
- 응답이 `locked:true` 이면 그때만 버튼을 `disabled` 로 잠그고, 버튼 아래 라벨에 **"잠김 27초"** 를 1초씩 줄여 적는다.
  0이 되면 스스로 풀린다.
- 잠금 중에 누르면 `#mnote` 에 **"너무 자주 눌렀어요 · 24초 뒤에"** 한 줄.
- 기기 표식은 `localStorage['ps_dev_v1']` 에 한 번만 만드는 16자 난수. 개인정보 아님.
- 서버가 늦거나 죽으면(타임아웃·오류) **그냥 통과** — 서버 때문에 새로고침이 막히지 않는다.

## 실측 (2026-12-01)

| 시험 | 결과 |
| --- | --- |
| 같은 기기 표식으로 1초 간격 8회 | `n` 1→6 통과, **7번째 `locked:true, remain:47`**, 8번째 `remain:46` (연장 안 됨) |
| 계속 누르기 | `remain` 이 47→32→15→12→11 처럼 줄기만 함 |
| 창이 지난 뒤 | 잠금 풀림(`locked:false`) — 그때 남아 있던 횟수만 `n` 으로 남음 |
| 표식 없이 호출 | `{ok:true, locked:false, n:0, note:"no device"}` |

## 손대지 않은 것

- 시세 응답(`pq=price`)·조회수(`pq=hit`)·1분 트리거 함수는 한 줄도 바꾸지 않았다.
- `tools/yahoo-proxy.gs` 는 2026-11-30 v1 초기본 그대로다. **지금 배포본과 다르다** — 배포본은 프로젝트 편집기 안에 있고,
  그중 새로 더한 부분만 `tools/yahoo-proxy-rlimit.gs` 로 떠 두었다.
- 기존 배포(deployment)를 새 버전으로 갱신했으므로 **URL 은 그대로**다.
