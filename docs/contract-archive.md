# 계약서 보관·열람 구조 (2026-11-29)

## Firestore
- `contracts/{token}` — 토큰은 32자 무작위(16바이트 hex). 한 계약이 계약서·견적서 두 문서를 만들고
  서로 `pairToken` 으로 이어진다.
  - 값: `ownerEmail`, `customer{company,rep,biz_no,address,contact,email,signer}`, `items[{name,qty,unit,amount}]`,
    `amounts{gross,discount,supply,vat,total,vat_rate,currency}`, `terms{start,end,plan,pay,...}`, `docs{contract_no,quote_no,issued_on,valid_until,partner}`,
    `signature`(dataURL), `consents`, `pinHash`, `pinFormat`, `pinFailCount`, `pinLockUntil`,
    `status`(`pending`|`signed`), `signedAt`, `signedBy`, `createdAt`, `expiresAt`(1년)
  - 카운터: `savedCount`, `printedCount`, `sharedCount`, `openedCount`, `lastSavedAt/By`, `lastPrintedAt/By`, `firstOpenedAt`
- `contracts/{token}/events/{autoId}` — `{type:'save'|'print'|'share'|'open', by: email|'guest', at, ua}`
- `owners/{email}/items/{token}` — 마이페이지 목록용 요약(토큰·종류·문서번호·상호·금액·발행일).

## 페이지
- `/contract/` — 작성·발송. 주 단추에서 계약서를 만들고 보관한 뒤 고객에게 메일/초안을 보낸다.
  `더 보기 → 고객에게 서명 링크 보내기` 는 서명 전(`pending`) 문서를 만들고 `/contract/sign/?c=` 링크를 복사한다.
- `/contract/sign/?c=<token>` — 고객 폰에서 확인 → 6자리 정하기 → 서명 → 제출. 이미 서명된 문서는 잠긴다.
- `/contract/view/?c=<token>` — 잠금(6자리) → 문서 · 저장(PDF)·출력·카톡·문자 · 카운터 표시.
- `/contract/my/` — 이메일 매직링크 로그인 → 내 계약 목록(계약서·견적서 각각 저장·출력·공유).

## 한계
- 카운터·이벤트는 **클라이언트 기록**이라 조작될 수 있다(화면에 '기록은 참고용'으로 적음).
  정확한 감사가 필요하면 Cloud Functions(Blaze)나 발송 창구(서버) 기록으로 옮긴다.
- 문서 `create` 는 발송 창구가 붙기 전까지 비로그인에서도 열려 있다(스팸 방지 규칙은 다음 단계).
- 규칙 배포는 아직 하지 않았다: `firebase/firestore.rules` + `firebase/firebase.json` 참고.
  `npm i -g firebase-tools && firebase login && firebase deploy --only firestore:rules --project paris-studio-points`
