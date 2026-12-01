/* PARIS STUDIO — 카드(사원증·명함)에 찍히는 연락처. 고치는 곳은 이 파일 하나다.
   (2026-12-01 사장님 지시: 영업사원이 나갈 때 쓰는 카드 이미지에 사이트 주소는 넣지 않는다.
    주소가 확정되면 url 에 그 주소를 넣는 것만으로 카드·QR·공유 그림에 다시 찍힌다.)

   url  — 카드에 찍을 사이트 주소. 지금은 빈 값('') → 카드 화면·QR·공유 그림 어디에도 주소를 그리지 않는다.
   mail — 카드에 찍는 메일. 모든 사번 카드가 같은 대표 메일 하나를 쓴다(사번별 개인 메일을 만들지 않는다).
          값의 출처: data/site.config.json 의 email 과 같은 주소.
   home — 사이트 홈 주소. 새 홈으로 정한 짧은 주소는 parishome.is-a.dev(is-a.dev 무료 주소, 2026-12-01 확인 결과 아직 비어 있음).
          is-a.dev 등록은 GitHub에서 PR 1회가 필요해 아직 끝나지 않았다. 도메인이 열리기 전에는 지금 주소를 그대로 쓴다
          (방문자가 404를 보면 안 되므로). 열리면 이 한 줄만 'https://parishome.is-a.dev/' 로 바꾸면 카드·공유 링크가 함께 넘어간다. */
window.PARIS_CARD_ID = {
  url: '',
  mail: 'pariscafelive@gmail.com',
  home: 'https://whp3569.github.io/jiyu-keycap-studio/'
};
