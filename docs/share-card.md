# 공유 카드 모듈 (ParisShareCard) — 이 사이트의 공유 표준

한 줄: **`<script src="../assets/share/paris-share-card.js"></script>` + `ParisShareCard.mount(자리, 데이터)`**
그 페이지의 견적서·계약서·명함 같은 종이가 카톡에서 잘리지 않고 크게, 기기별로 알맞게 나간다.

---

## 1. 왜 이렇게 나눴나 (근거)

| 참고 | 나누는 방식 | 우리가 가져온 것 |
| --- | --- | --- |
| Kakao SDK for Android v2 | `v2-common`(초기화) · `v2-share`(`ShareClient`) · `v2-template`(메시지 템플릿) · `v2-user` … 제품 단위 모듈, 각 모듈은 자기 `Client` 하나 | "공유 실행"과 "메시지 모양"과 "SDK 초기화"를 섞지 않는다 |
| Kakao SDK for JavaScript (`kakao.min.js`) | `Kakao`(공통: init/isInitialized) 아래 `API`·`Auth`·`Channel`·`Navi`·`Picker`·`Share`. Share 안에 `uploadImage`(이미지)와 `sendDefault`(발송)가 따로 | 그림을 올리는 일과 메시지를 보내는 일을 분리, `objectType` 별 payload 빌더 분리 |
| html2canvas | `src/dom`(복제) · `src/css`(스타일 해석) · `src/render`(그리기) · `src/core`(컨텍스트) | "데이터 → 그림"을 한 파이프라인으로 두고, 그림 그리는 층은 DOM·네트워크를 모르게 |
| share-api-polyfill | 기기/플랫폼 판별 + 실패 시 대체 대상(fallback)을 한 파일에 | 시도 순서(공유 시트 → 카톡 카드 → 글+링크 → 그림 화면)를 한 곳에서만 정한다 |

빌드가 없는 정적 사이트라 파일을 잘게 쪼개면 `<script>` 태그만 늘고 로딩 순서가 흔들린다.
카카오도 `kakao.min.js` 한 파일 안에 모듈을 나눠 넣는다. 그래서 **한 파일·네 단위**로 둔다.

## 2. 단위와 책임

| 단위 | 공개 이름 | 책임 (한 줄) |
| --- | --- | --- |
| ① 기기 판별 | `ParisShareCard.device()`, `.icons` | iPhone·iPad·Galaxy·Android태블릿·Mac·PC 와 인앱 여부를 가른다. 기기 아이콘 SVG 5종. |
| ② 그림 | `ParisShareCard.image.card() / .a4() / .badge()` | 데이터 → 캔버스 그림. 카톡용 3:4 카드, A4 문서, 명함. **CDN·DOM 복제 없이 캔버스로만.** |
| ③ 카카오 | `ParisShareCard.kakao.ready/load/upload/sendFeed/sendText` | 카카오 SDK 하나만 안다. SDK 로딩·초기화·이미지 업로드·템플릿 발송. |
| ④ 붙이기 | `ParisShareCard.mount(el, data)` | 버튼을 만들어 꽂고, 누르면 ①②③을 순서대로 시도하고, 막히면 다음 길로 넘긴다. |

`mount()` 가 돌려주는 것: `update(data)`, `share()`, `shareBadge()`, `image('card'|'a4'|'badge')`,
`openImage()`, `copyLink()`, `refresh()`, `clearCache()`, `device()`, `destroy()`.

## 3. 붙이는 법

```html
<script src="../assets/share/paris-share-card.js"></script>
<script>
ParisShareCard.mount(document.getElementById('sharebar'), {
  docTitle: '계약서',
  to: '손문희 이사',
  rows: [{ name: '홈페이지 제작', desc: '1년 유지·관리 포함', amount: '1,890,000원' }],
  total: '1,890,000원',
  link: location.href,
  message: '요청하신 계약서입니다.',
  badge: { name: '손문희', title: '마케팅 기획이사', emp_no: 'PS-0002', code: 'SMHEE', phone: '010-5595-1463' }
});
</script>
```

값이 계속 바뀌는 페이지(입력 폼)라면 `data` 대신 **함수**를 넘긴다. 누를 때마다 최신 값을 다시 읽는다.

```js
var ctrl = ParisShareCard.mount(el, {
  data: function () { return { /* 지금 화면 값 */ }; },
  status: '#copied',
  buttons: [
    { id: 'kakao', label: '카톡 공유', kind: 'kakao' },
    { id: 'badge', label: '명함 보내기', kind: 'badge', ghost: true, needBadge: true },
    { id: 'back', label: '이전 화면', kind: 'back', ghost: true }
  ]
});
// 입력이 바뀌면
ctrl.clearCache(); ctrl.refresh();
```

## 4. 나가는 순서 (자동)

1. **카톡 그림 카드** — `uploadImage` → `sendDefault(feed)` 로 3:4 견적서 카드를 보낸다.
   카드에는 **그림만** 싣는다(제목·본문·버튼 없음, 2026-12-01 사장님 지시).
   명함은 `명함 보내기` 버튼으로 **따로 한 장** 보낸다(역시 그림만).
2. **휴대폰 공유 시트** — SDK 가 없거나 막혔을 때만. 아이폰·안드로이드 브라우저는
   `navigator.share({ files: [견적서, 명함] })` 로 사진 두 장을 그대로 보낸다.
   (공유 시트를 먼저 거치면 글 밑에 주소와 미리보기 카드가 따로 붙는다 — 그래서 폴백으로만.)
3. **글 + 링크** — 그림 업로드가 막히면 `objectType:'text'` + 링크 버튼.
4. **그림 화면** — 그것도 안 되면 그림을 띄워 길게 눌러 저장(카톡 인앱은 파일 저장이 막혀 있다).

### 카톡 카드에 남는 것 (카카오가 붙이는 틀 — 앱에서 지울 수 없음)

`sendDefault` 기본 템플릿은 `content.link` 가 **필수**라, 제목·본문·버튼을 비워 보내도
카카오가 **'자세히 보기' 버튼 한 줄**과 맨 아래 **출처(채널) 줄**을 붙인다.
- 서버 검증 API(`GET /v2/api/kakaolink/talk/template/default`)에 `buttons` 없이/빈 배열로 넣어 확인:
  결과 카드에 `BUL:[{"BU":{"T":"자세히 보기"}}]` 가 늘 들어온다.
- 카카오 공식 답변도 같다: sendDefault 로는 버튼을 뺄 수 없다(devtalk 113133, 112489, 52434),
  출처 영역도 제거 불가(devtalk 128659).
- **버튼까지 없애는 유일한 길**: 카카오디벨로퍼스 [도구 > 메시지 템플릿]에 커스텀 템플릿을
  만들고(버튼 탭 '사용 안 함') `Kakao.Share.sendCustom({ templateId, templateArgs })` 로 보낸다.
  템플릿 등록·검수가 필요해 계정 작업이다(사장님 확인 뒤에). 그림은 `${IMAGE_URL}` 사용자 인자로 넘긴다.
- 또는 사진 파일 그대로 보내기(공유 시트) — 버튼도 출처 줄도 없는 진짜 사진 한 장.

커스텀 템플릿을 등록한 뒤에는 이 한 줄이면 된다(모듈 `kakao` 층에 추가):

```js
function sendCustom(id, args) {
  root.Kakao.Share.sendCustom({ templateId: id, templateArgs: args });
}
// 템플릿: 피드 A형 · 이미지 = ${IMAGE_URL} · 제목/본문 삭제 · 버튼 '사용 안 함'
// 보낼 때: sendCustom(12345, { '${IMAGE_URL}': o.url })
```


## 5. 다른 페이지로 옮기는 순서 (다음 작업용)

1. **견적서 `/quote/`** — 완료(이 모듈의 기준 사례).
2. **계약서 `/contract/`, `/contract/view/`** — 공유 버튼을 `mount` 로 교체. 계약서는 A4 본문이 길어 `image.a4` 를 그대로 쓰고, 카톡에는 3:4 카드(핵심 조항 요약)로.
3. **사원 명함 `/s/<code>/`, `/badge/`** — `image.badge()` 로 저장·공유 이미지를 통일(지금은 `assets/badge.js` 가 자체 캔버스를 그린다).
4. **현황판 `/pos/`** — 시세 화면 공유는 그림 카드보다 글+링크가 맞다. `shareText` 경로만 쓰고 `mount` 로 버튼만 통일.
5. **이벤트·공모전** — OG 이미지가 이미 있으므로 `feed` 템플릿만 모듈로.

교체할 때 지울 것: 페이지 안의 `kakao.min.js` 로딩, `uploadImage`/`sendDefault` 호출, 기기 판별, 공유 실패 폴백, 카드 캔버스.
남길 것: 페이지 고유의 **데이터**(무엇을 어떤 값으로 보여 줄지)와 **PDF 생성**(문서 저장은 공유와 별개).
