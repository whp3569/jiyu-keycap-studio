# 계약 접수 메일 자동화 (설치 1회)

정적 사이트(GitHub Pages)에는 서버가 없습니다. 그래서 계약 접수 메일은 **두 겹**으로 만듭니다.

1. **바로 되는 것(설치 없음)** — 제출 화면의 `메일 사본 보내기` 버튼이 **본사 + 고객** 주소로 메일 초안을 열고, `담당 영업자에게 요약 보내기`가 **가림 처리된 요약** 초안을 엽니다. 사용자가 한 번 누르면 끝.
2. **자동 발송(설치 1회)** — 구글 폼 접수 → 응답 시트 → Apps Script 트리거로 본사·고객·담당 영업자에게 자동 메일. 아래 코드를 시트에 붙이고 트리거를 한 번 설치합니다.

> 폼 설정만으로는 **임의 주소(고객 이메일·영업자 이메일)로 자동 발송이 되지 않습니다.** 폼은 응답 알림을 폼 소유자에게만 보낼 수 있습니다. 그래서 시트 + Apps Script가 필요합니다.

## 준비

- 계약 접수 폼: `PARIS STUDIO 계약 접수`
  - 폼 ID `1M_u2rS9qGZJrD31IOBPxMQTvuDu3M6Hl-KjzY31I46c`
  - 응답자 링크 `https://docs.google.com/forms/d/e/1FAIpQLSckjMzrOlHjIkz4zy_TaeW2mlK89wjhpcAtAs5f5DwoSKwi2A/viewform`
- 시트 연결: 폼 편집 → 응답 → 스프레드시트에 연결(새 시트 `PARIS STUDIO 계약 접수 (응답)`).
- 열 순서(폼 질문 순서): `타임스탬프 | 고객 상호 | 대표자 | 사업자등록번호 | 주소 | 담당자 연락처 | 이메일 | 품목 | 금액(원) | 계약 기간 | 결제 조건 | 담당 영업자 | 서명자 이름 | 전자서명 동의`

## 설치 (3분)

1. 시트 → 확장 프로그램 → Apps Script.
2. 아래 코드를 `Code.gs`에 붙여 넣고 저장.
3. `setup()`을 한 번 실행(권한 승인) → 트리거가 설치됩니다.
4. 시트에 테스트 행을 하나 넣어 메일이 오는지 확인하고, **테스트 행은 지웁니다.**

```javascript
/** PARIS STUDIO — 계약 접수 자동 메일 (설치 1회) */
const CONFIG = {
  SHEET_NAME: 'PARIS STUDIO 계약 접수 (응답)',
  COMPANY_MAIL: 'pariscafelive@gmail.com',
  // 담당 영업자 메일은 partners.json과 같은 값을 여기에 둡니다(번호 → 메일).
  PARTNER_MAIL: {
    '01081823375': 'pariscafelive@gmail.com'
  }
};

function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onFormSubmit').forSpreadsheet(SpreadsheetApp.getActive()).onFormSubmit().create();
}

function onFormSubmit(e) {
  const v = e.namedValues || {};
  const get = (k) => (v[k] && v[k][0] ? String(v[k][0]).trim() : '');
  const company = get('고객 상호'), rep = get('대표자'), biz = get('사업자등록번호');
  const addr = get('주소'), phone = get('담당자 연락처'), email = get('이메일');
  const item = get('품목'), amount = get('금액(원)'), term = get('계약 기간');
  const pay = get('결제 조건'), partner = get('담당 영업자'), signer = get('서명자 이름');

  const full = [
    '고객: ' + company + ' / ' + rep,
    '사업자등록번호: ' + (biz || '—'),
    '주소: ' + (addr || '—'),
    '연락처: ' + phone + ' · ' + email,
    '품목: ' + item,
    '금액: ' + Number(String(amount).replace(/[^0-9]/g, '') || 0).toLocaleString('ko-KR') + '원 (부가세 별도)',
    '기간: ' + term,
    '결제: ' + (pay || '별도 협의'),
    '서명자: ' + signer,
    '※ 계약서 원문·서명 이미지는 고객이 저장한 PDF를 첨부해 주세요.'
  ].join('\n');

  // 1) 본사 — 전체
  MailApp.sendEmail({ to: CONFIG.COMPANY_MAIL, subject: '[계약 접수] ' + company + ' · ' + item, body: full });

  // 2) 고객 — 전체 사본
  if (email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    MailApp.sendEmail({ to: email, subject: '[PARIS STUDIO] 계약 접수 확인 — ' + item,
      body: '계약이 접수되었습니다. 아래 내용으로 접수되었고, 계약서 PDF 사본은 담당자가 보내 드립니다.\n\n' + full });
  }

  // 3) 담당 영업자 — 가림 요약만
  const slug = String(phone).replace(/[^0-9]/g, '');
  const pMail = CONFIG.PARTNER_MAIL[slug];
  if (pMail && email !== pMail) {
    const masked = [
      '고객 상호: ' + maskCompany(company),
      '담당자: ' + maskName(signer || rep),
      '연락처: ' + maskPhone(phone),
      '주소: ' + maskAddress(addr),
      '사업자등록번호: 미표시',
      '품목: ' + item,
      '금액: ' + Number(String(amount).replace(/[^0-9]/g, '') || 0).toLocaleString('ko-KR') + '원',
      '기간: ' + term,
      '진행 상태: 접수',
      '',
      '※ 진행 확인에 필요한 정보만 전달됩니다. 계약서 원문·서명은 포함되지 않습니다.'
    ].join('\n');
    MailApp.sendEmail({ to: pMail, subject: '[계약 요약] ' + item, body: masked });
  }
}

/* ---- 사이트(assets/mask.js)와 같은 규칙 ---- */
function maskCompany(s) { s = String(s || ''); return s ? s[0] + '○' + (s.length > 3 ? '○' : '') : ''; }
function maskName(s) {
  s = String(s || '');
  if (s.length <= 1) return s;
  if (s.length === 2) return s[0] + '○';
  return s[0] + '○'.repeat(s.length - 2) + s[s.length - 1];
}
function maskPhone(s) { const d = String(s || '').replace(/[^0-9]/g, ''); return d.length < 7 ? '****' : d.slice(0, 3) + '-****-' + d.slice(-4); }
function maskAddress(s) { return String(s || '').trim().split(/\s+/).slice(0, 2).join(' '); }
```

## 자비스가 배포 후 할 일

1. 폼 응답 시트에서 새 응답을 확인합니다: `gog forms responses list 1M_u2rS9qGZJrD31IOBPxMQTvuDu3M6Hl-KjzY31I46c`.
2. `data/contracts.json`의 `contracts` 배열에 요약 1건을 추가합니다(상태: 접수/발송/서명완료/보관).
3. 커밋·푸시 → `/admin/` ④탭과 `/s/<번호>/#status`에 반영됩니다.

## 하지 말 것

- 고객 이메일을 **영업자에게 그대로** 보내지 않습니다(마스킹 규칙 유지).
- 계약서 원문 PDF·서명 이미지를 영업자 사본에 넣지 않습니다.
- 서명본 사진은 보조 기록입니다. 「국세기본법」 제85조의3제2항·시행령 제65조의7제3항에 따라 서명한 종이 원본은 본사에서 5년 보관합니다.
