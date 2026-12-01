/* PARIS STUDIO — 카드(사원증·명함)와 공유 그림에 찍히는 값. 고치는 곳은 이 파일 하나다.

   2026-12-01 사장님 지시:
   - 카드에 긴 사이트 주소는 글자로 찍지 않는다. 주소는 QR 안에만 넣는다.
   - QR에 드는 주소는 긴 주소가 아니라 짧은 주소(is.gd)다. 손님에게 보여 줄 주소라 짧아야 한다.
   - 홈은 '파리 홈' = is.gd/parishome 하나로 통일한다. (백업 par_home · parihome)
   - 사번별 카드는 is.gd/<사번 소문자> 규칙. 새 사번은 발급할 때 tools/make_partner_page.py 가
     별칭을 만들어 short 에 적는다(이미 잡힌 이름이면 사번 뒤에 숫자를 붙여 다시, 그래도 안 되면
     긴 주소로 둔다). Firestore staff/<코드> 에 short 필드가 있으면 그 값을 먼저 쓴다.

   url  — (옛 값) 카드에 찍던 긴 사이트 주소. 지금은 비워 둔다. 글자로 찍지 않는다.
   mail — 카드에 찍는 메일. 모든 사번 카드가 같은 대표 메일 하나를 쓴다(사번별 개인 메일을 만들지 않는다).
          값의 출처: data/site.config.json 의 email 과 같은 주소.
   home — 사이트 홈의 짧은 주소('파리 홈'). 지금은 is.gd/parishome 이 실제로 열린다(2026-12-01 확인).
          새 홈으로 정한 parishome.is-a.dev 는 is-a.dev 등록(GitHub PR 1회)이 아직 끝나지 않아
          아직 비어 있다 — 열리면 이 한 줄만 'https://parishome.is-a.dev/' 로 바꾸면 카드·공유 링크가
          함께 넘어간다. */
window.PARIS_CARD_ID = {
  site: 'https://whp3569.github.io/jiyu-keycap-studio',
  home: 'https://is.gd/parishome',
  homeBackup: 'https://is.gd/par_home',
  aliasBase: 'https://is.gd/',
  mail: 'pariscafelive@gmail.com',
  url: '',

  /* 사번별 짧은 주소 — 발급할 때 tools/make_partner_page.py 가 이 표에 한 줄씩 적는다.
     키는 사번을 대문자·영숫자만 남긴 값. 값이 없거나 틀리면 resolve() 가 긴 주소로 넘어간다. */
  short: {
    /* AUTO:START — tools/make_partner_page.py 가 발급할 때 적는다. 손으로 고쳐도 된다. */
    '01081823375': 'https://is.gd/01081823375',
    'P3375': 'https://is.gd/smhee',
    'SMHEE': 'https://is.gd/smhee'
    /* AUTO:END */
  },

  norm: function (code) {
    return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  },
  /* 사번 → 규칙대로 만들 짧은 주소(is.gd/<사번 소문자>). 발급 스크립트도 같은 규칙을 쓴다. */
  alias: function (code) {
    var c = String(code || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
    return c ? this.aliasBase + c : '';
  },
  /* 카드 QR이 담을 주소.
     shortUrl(있으면 그대로) → 표에 적힌 사번별 짧은 주소 → 그 카드의 긴 주소 → 홈 짧은 주소 */
  resolve: function (shortUrl, code, long) {
    var s = String(shortUrl || '').trim();
    if (/^https?:\/\//i.test(s)) return s;
    var c = this.norm(code);
    if (c && this.short[c]) return this.short[c];
    var l = String(long || '').trim();
    if (/^https?:\/\//i.test(l)) return l;
    return this.home;
  },
  qr: function (code, long) {
    return this.resolve('', code, long);
  }
};
