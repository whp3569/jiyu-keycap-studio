/* ============================================================
   v6.1 곡 데이터 — 공공영역 원곡을 계이름으로 직접 채보한 선율
   토큰: '음[:길이]'  (길이 = 박, 생략하면 1박, r = 쉼표)
   음: C4 ~ C6 (C4 = 가운데 도)
   ============================================================ */
window.V6_SONGS = [
  /* ---------------- 🧸 동요 ---------------- */
  { id:'twinkle', path:'kid', stage:1, name:'작은별', em:'⭐', tier:'쉬움', bpm:96,
    learn:'도~라 5음 · 규칙 반복', src:'프랑스 민요 (모차르트 변주 주제)',
    mel:'C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2 ' +
        'G4 G4 F4 F4 E4 E4 D4:2 G4 G4 F4 F4 E4 E4 D4:2 ' +
        'C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2' },

  { id:'school', path:'kid', stage:1, name:'학교종', em:'🔔', tier:'쉬움', bpm:108,
    learn:'5음 · 같은 리듬 반복', src:'한국 전래동요',
    mel:'G4 G4 A4 A4 G4 G4 E4:2 G4 G4 E4 E4 D4 D4 C4:2 ' +
        'G4 G4 A4 A4 G4 G4 E4:2 G4 G4 E4 E4 D4 D4 C4:2 ' +
        'G4 G4 A4 A4 G4 G4 E4:2 G4 G4 E4 E4 D4 D4 C4:2' },

  { id:'butterfly', path:'kid', stage:2, name:'나비야', em:'🦋', tier:'쉬움', bpm:112,
    learn:'3도 도약 · 두 마디 반복', src:'독일 민요 (헨젤과 그레텔)',
    mel:'G4 E4 E4:2 F4 D4 D4:2 C4 D4 E4 F4 G4 G4 G4:2 ' +
        'G4 E4 E4:2 F4 D4 D4:2 C4 E4 G4 E4 C4:2 r:2 ' +
        'G4 E4 E4:2 F4 D4 D4:2 C4 D4 E4 F4 G4 G4 G4:2 ' +
        'G4 E4 E4:2 F4 D4 D4:2 C4 E4 G4 E4 C4:4' },

  { id:'bear', path:'kid', stage:2, name:'곰 세 마리', em:'🐻', tier:'쉬움', bpm:104,
    learn:'손가락 순차 진행', src:'한국 전래동요',
    mel:'C4 C4 C4:2 E4 E4 E4:2 G4 G4 E4 E4 C4:4 ' +
        'C4 C4 C4:2 E4 E4 E4:2 G4 G4 E4 E4 C4:4 ' +
        'E4 E4 E4:2 G4 G4 G4:2 C5 C5 B4 B4 A4:2 G4:2' },

  { id:'birthday', path:'kid', stage:3, name:'생일 축하', em:'🎂', tier:'쉬움', bpm:100,
    learn:'도약 · 같은 가락 두 번', src:'Hill 자매 (미국, 퍼블릭 도메인)',
    mel:'G4 G4 A4 G4 C5 B4:2 G4 G4 A4 G4 D5 C5:2 ' +
        'G4 G4 G5 E5 C5 B4 A4 F5 F5 E5 C5 D5 C5:2 ' +
        'G4 G4 A4 G4 C5 B4:2 G4 G4 A4 G4 D5 C5:2 ' +
        'G4 G4 G5 E5 C5 B4 A4 F5 F5 E5 C5 D5 C5:2' },

  { id:'mary', path:'kid', stage:3, name:'메리의 어린 양', em:'🐑', tier:'쉬움', bpm:100,
    learn:'하행 음계 · 같은 음 반복', src:'미국 전래동요',
    mel:'E4 D4 C4 D4 E4 E4 E4:2 D4 D4 D4:2 E4 G4 G4:2 ' +
        'E4 D4 C4 D4 E4 E4 E4 E4 D4 D4 E4 D4 C4:4 ' +
        'E4 D4 C4 D4 E4 E4 E4:2 D4 D4 D4:2 E4 G4 G4:2 ' +
        'E4 D4 C4 D4 E4 E4 E4 E4 D4 D4 E4 D4 C4:4' },

  { id:'london', path:'kid', stage:4, name:'런던 다리', em:'🌉', tier:'쉬움', bpm:104,
    learn:'4분음표 중심 · 걸어가듯', src:'영국 전래동요',
    mel:'G4 A4 G4 F4 E4 F4 G4:2 D4 E4 F4:2 E4 F4 G4:2 ' +
        'G4 A4 G4 F4 E4 F4 G4:2 D4 G4 E4 C4 r:4 ' +
        'G4 A4 G4 F4 E4 F4 G4:2 D4 E4 F4:2 E4 F4 G4:2 ' +
        'G4 A4 G4 F4 E4 F4 G4:2 D4 G4 E4 C4 r:4' },

  { id:'row', path:'kid', stage:4, name:'노를 저어라', em:'🛶', tier:'쉬움', bpm:96,
    learn:'3음 반복 · 4분음표', src:'미국 전래동요',
    mel:'C4 C4 C4 D4 E4:2 r:2 E4 D4 E4 F4 G4:4 ' +
        'C5 C5 C5 G4 G4 G4 E4 E4 E4 C4 C4 C4 D4 E4:4 ' +
        'G4 G4 F4 E4 D4:2 r:2 C4:4 r:4' },

  { id:'jingle', path:'kid', stage:5, name:'징글 벨', em:'🛷', tier:'보통', bpm:120,
    learn:'8분음표 · 같은 리듬 두 번', src:'J. L. Pierpont (d.1893)',
    mel:'E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4 D4 E4:4 ' +
        'F4 F4 F4 F4 F4 E4 E4 E4 E4 D4 D4 E4 D4 G4:2 r:2 ' +
        'E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4 D4 E4:4 ' +
        'F4 F4 F4 F4 F4 E4 E4 E4 G4 G4 F4 D4 C4:4' },

  { id:'susanna', path:'kid', stage:5, name:'오 수잔나', em:'🤠', tier:'보통', bpm:120,
    learn:'붙임줄 느낌 · 긴 음', src:'Stephen Foster (d.1864)',
    mel:'C4 C4 C4 D4 E4:2 D4:.5 C4:.5 A4:1 G4:2 r:2 ' +
        'C4 C4 C4 D4 E4:2 E4:2 G4 G4 F4 E4 D4:2 r:2 ' +
        'C4 C4 D4 E4 G4:2 E4:2 C4:2 D4:.5 E4:.5 G4:1 ' +
        'A4:2 G4:.5 E4:.5 C4:1 D4:2 r:2 ' +
        'C4 C4 C4 D4 E4:2 D4:.5 C4:.5 A4:1 G4:2 r:2 C4:4' },

  /* ---------------- 🧸 동요 · 6~8단계 (v6.1 추가) ---------------- */
  { id:'oldmac', path:'kid', stage:6, name:'맥도널드 할아버지 농장', em:'🐮', tier:'쉬움', bpm:104,
    learn:'같은 가락 · 두 마디 반복', src:'미국 전래동요 (퍼블릭 도메인)',
    mel:'G4 G4 G4 D4 E4 E4 D4:2 B4 B4 A4 A4 G4:2 ' +
        'D4 G4 G4 G4 D4 E4 E4 D4:2 B4 B4 A4 A4 G4:2 ' +
        'D4 D4 G4 G4 G4:2 D4 D4 G4 G4 G4:2 ' +
        'D4 G4 G4 G4 D4 E4 E4 D4:2 B4 B4 A4 A4 G4:4' },

  { id:'itsy', path:'kid', stage:6, name:'거미가 줄을 타고', em:'🕷️', tier:'쉬움', bpm:108,
    learn:'순차 진행 · 짧은 음', src:'미국 전래동요 (퍼블릭 도메인)',
    mel:'C4 C4 C4 D4 E4 E4 E4:2 D4 C4 D4 E4:2 C4:1 ' +
        'E4 E4 F4 G4:2 G4 F4 E4 F4 G4:2 E4:1 ' +
        'C4 C4 C4 D4 E4 E4 E4:2 D4 C4 D4 E4:4' },

  { id:'silent', path:'kid', stage:7, name:'고요한 밤', em:'🌌', tier:'보통', bpm:84,
    learn:'3박자 · 긴 음', src:'Franz Gruber (d.1863)',
    mel:'G4 A4 G4 E4:3 G4 A4 G4 E4:3 D5:2 D5:2 B4:3 ' +
        'C5:2 C5:2 G4:3 A4:2 A4:2 C5:1 B4:1 A4:1 G4:1 ' +
        'A4:2 B4:2 C5:3 D5:2 D5:2 F5:2 D5:1 B4:1 C5:1 ' +
        'E5:3 C5:2 G4:2 G4:2 E4:2 G4:1 F4:1 D4:1 C4:4' },

  { id:'wewish', path:'kid', stage:7, name:'즐거운 성탄', em:'🎄', tier:'보통', bpm:112,
    learn:'도약 · 같은 리듬 반복', src:'영국 전래 캐럴 (퍼블릭 도메인)',
    mel:'D4 G4 G4 A4 G4 F#4 E4:2 E4 A4 A4 B4 A4 G4 F#4:2 ' +
        'D4 G4 G4 A4 G4 F#4 E4:2 E4 A4 A4 B4 A4 G4 F#4:2 ' +
        'D4 G4 G4 A4 G4 F#4 E4:2 E4 G4 F#4 E4 D4:2 ' +
        'C5 C5 G4 G4 F#4 E4 D4:2 C5 C5 G4 G4 F#4 E4 D4:2' },

  { id:'auld', path:'kid', stage:8, name:'석별의 정', em:'🥂', tier:'보통', bpm:92,
    learn:'넓은 도약 · 긴 호흡', src:'스코틀랜드 민요 (퍼블릭 도메인)',
    mel:'C4 F4 F4 F4 A4 G4 F4 G4:2 A4 F4 F4 A4 C5 B4 A4:2 ' +
        'A4 C5 C5 C5 D5 C5 A4:2 F4 A4 G4 F4 D4:2 ' +
        'C4 F4 F4 F4 A4 G4 F4 G4:2 A4 F4 F4 A4 C5 B4 A4:4' },

  { id:'mice', path:'kid', stage:8, name:'눈 먼 생쥐 셋', em:'🐭', tier:'보통', bpm:112,
    learn:'짧은 음 반복 · 도약', src:'영국 전래동요 (퍼블릭 도메인)',
    mel:'E5 D5 C5:2 E5 D5 C5:2 G4 F4 F4 E4:3 ' +
        'G4 F4 F4 E4:3 G4 F4 F4 E4:3 ' +
        'E5 D5 C5:2 E5 D5 C5:2 G4 G4 G4:3 G4 F4 F4 E4:4' },

  /* ---------------- 🎼 클래식 ---------------- */
  { id:'elise', path:'classic', stage:1, name:'엘리제를 위하여', em:'🌹', tier:'보통', bpm:112,
    learn:'반음 · 검은건반', src:'베토벤 (d.1827)',
    mel:'E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 ' +
        'A4:1.5 r:.5 C4:.5 E4:.5 A4:1 B4:1.5 r:.5 E4:.5 G#4:.5 B4:1 ' +
        'C5:1.5 r:.5 E4:.5 E5:.5 D#5:.5 ' +
        'E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 ' +
        'A4:1.5 r:.5 C4:.5 E4:.5 A4:1 B4:1.5 r:.5 E4:.5 C5:.5 B4:.5 ' +
        'A4:2 r:2 ' +
        'E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 ' +
        'A4:1.5 r:.5 C4:.5 E4:.5 A4:1 B4:1.5 r:.5 E4:.5 G#4:.5 B4:1 ' +
        'C5:1.5 r:.5 E4:.5 E5:.5 D#5:.5 ' +
        'E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 ' +
        'A4:1.5 r:.5 C4:.5 E4:.5 A4:1 B4:1.5 r:.5 E4:.5 C5:.5 B4:.5 ' +
        'A4:4' },

  { id:'ode', path:'classic', stage:1, name:'환희의 송가', em:'🎺', tier:'보통', bpm:116,
    learn:'상행 음계 · 또박또박', src:'베토벤 (d.1827)',
    mel:'E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4:1.5 D4:.5 D4:2 ' +
        'E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 D4:1.5 C4:.5 C4:2 ' +
        'D4 D4 E4 C4 D4 E4:.5 F4:.5 E4 C4 D4 E4:.5 F4:.5 E4 D4 ' +
        'C4 D4 G4:2 E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 D4:1.5 C4:.5 C4:2' },

  { id:'lullaby', path:'classic', stage:2, name:'자장가', em:'🌙', tier:'보통', bpm:92,
    learn:'3박자 · 흔들리는 리듬', src:'브람스 (d.1897)',
    mel:'E4:.5 E4:.5 G4:2 E4:.5 E4:.5 G4:2 E4:.5 G4:.5 C5:1 B4:1 A4:1 A4:1 G4:1 ' +
        'D4:.5 E4:.5 F4:2 D4:.5 E4:.5 F4:2 D4:.5 F4:.5 B4:1 A4:1 G4:1 G4:1 C4:1 ' +
        'E4:.5 E4:.5 G4:2 E4:.5 E4:.5 G4:2 E4:.5 G4:.5 C5:1 B4:1 A4:1 A4:1 G4:1 ' +
        'D4:.5 E4:.5 F4:2 D4:.5 E4:.5 F4:2 D4:.5 F4:.5 B4:1 A4:1 G4:1 B4:1 C5:1' },

  { id:'william', path:'classic', stage:2, name:'윌리엄 텔', em:'🐎', tier:'보통', bpm:132,
    learn:'검은건반 없이 · 빠른 반복', src:'로시니 (d.1868) 서곡 갤럽 — 원곡 고양이 춤 자리',
    mel:'E4 E4 E4 E4 E4 E4 E4 E4 E4 E4 E4 E4 E4 E4 E4 E4 ' +
        'G4 G4 G4 G4 G4 G4 G4 G4 E4 E4 E4 E4 E4 E4 E4 E4 ' +
        'D4 D4 D4 D4 D4 D4 D4 D4 E4 E4 E4 E4 E4 E4 E4 E4 ' +
        'G4 G4 G4 G4 E4:2 r:2 E4 E4 E4 E4 C4:4' },

  { id:'danube', path:'classic', stage:3, name:'아름답고 푸른 도나우', em:'🌊', tier:'보통', bpm:126,
    learn:'3박자 왈츠', src:'요한 슈트라우스 2세 (d.1899)',
    mel:'C4:2 E4:1 G4:2 E4:1 C4:2 E4:1 G4:2 F4:1 D4:2 F4:1 A4:2 F4:1 B4:2 G4:1 C5:3 ' +
        'C4:2 E4:1 G4:2 E4:1 C4:2 E4:1 G4:2 F4:1 D4:2 F4:1 B4:2 G4:1 C5:2 G4:1 E4:3 ' +
        'G4:2 E4:1 C5:2 G4:1 E4:2 C4:1 C4:3' },

  { id:'fate', path:'classic', stage:3, name:'운명', em:'⚡', tier:'어려움', bpm:132,
    learn:'짧고 강한 리듬 · 검은건반', src:'베토벤 (d.1827) 교향곡 5번',
    mel:'G4:.5 G4:.5 G4:.5 D#4:2.5 F4:.5 F4:.5 F4:.5 D4:2.5 ' +
        'G4:.5 G4:.5 G4:.5 D#4:2.5 r:4 ' +
        'G5:1 F5:1 D#5:1 D5:1 C5:2 r:2 ' +
        'G4:.5 G4:.5 G4:.5 D#4:2.5 F4:.5 F4:.5 F4:.5 D4:2.5 ' +
        'G4:.5 G4:.5 G4:.5 D#4:2.5 G4:1 G4:1 D#4:2' },

  { id:'spring', path:'classic', stage:4, name:'사계 봄', em:'🌷', tier:'어려움', bpm:138,
    learn:'빠른 8분음표', src:'비발디 (d.1741)',
    mel:'E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 ' +
        'E5:.5 F5:.5 E5:.5 D#5:.5 E5:.5 E5:.5 E5:1 ' +
        'E5:.5 G5:.5 E5:.5 D5:.5 C5:1 r:1 A4:.5 C5:.5 E5:.5 A5:.5 G5:1 r:1 ' +
        'E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 ' +
        'E5:.5 F5:.5 E5:.5 D#5:.5 E5:2 C5:.5 D5:.5 E5:.5 F5:.5 G5:2 ' +
        'E5:.5 D5:.5 C5:.5 B4:.5 C5:2 r:2 ' +
        'E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 E5:.5 ' +
        'E5:.5 F5:.5 E5:.5 D#5:.5 E5:.5 E5:.5 E5:1 ' +
        'E5:.5 G5:.5 E5:.5 D5:.5 C5:1 r:1 A4:.5 C5:.5 E5:.5 A5:.5 G5:1 r:1 ' +
        'E5:.5 D5:.5 C5:.5 B4:.5 C5:4' },

  { id:'canon', path:'classic', stage:4, name:'캐논', em:'🎻', tier:'어려움', bpm:120,
    learn:'반복 진행 · 같은 가락', src:'파헬벨 (d.1706)',
    mel:'D4 A4 B4 F#4 G4 D4 G4 A4 D4 A4 B4 F#4 G4 D4 G4 A4 ' +
        'D5 C5 B4 A4 G4 F#4 E4 D4 C5 B4 A4 G4 F#4 E4 D4 C4 ' +
        'D4:2 A4:2 B4:2 F#4:2 G4:2 D4:2 G4:2 A4:2 ' +
        'D4:2 A4:2 B4:2 F#4:2 G4:2 D4:2 G4:2 A4:2' },

  { id:'minuet', path:'classic', stage:5, name:'미뉴에트', em:'🎩', tier:'어려움', bpm:132,
    learn:'3박자 · 도약', src:'페촐트 (바흐 소곡집)',
    mel:'D5 G4 A4 B4 C5 D5 G5:2 E5 C5 D5 E5 F#5 G5 G5:2 ' +
        'D5 G4 A4 B4 C5 D5 G5:2 E5 C5 D5 E5 F#5 G5 G5:2 ' +
        'D5:2 B4:2 G4:2 r:2 D5 G4 A4 B4 C5 D5 G5:2 ' +
        'E5 C5 D5 E5 F#5 G5 G5:2 D5:2 B4:2 G4:4' },

  { id:'turkish', path:'classic', stage:5, name:'터키 행진곡', em:'🥁', tier:'어려움', bpm:144,
    learn:'16분음표 · 빠른 손놀림', src:'모차르트 (d.1791)',
    mel:'B4:.5 A4:.5 G#4:.5 A4:.5 C5:2 D5:.5 C5:.5 B4:.5 C5:.5 E5:2 ' +
        'F5:.5 E5:.5 D#5:.5 E5:.5 B5:2 A5:.5 G5:.5 F5:.5 E5:.5 D5:2 ' +
        'C5:.5 E5:.5 A5:.5 G5:.5 F5:.5 E5:.5 D5:.5 C5:.5 ' +
        'B4:.5 C5:.5 D5:.5 E5:.5 F5:2 E5:.5 D5:.5 C5:.5 B4:.5 A4:2 ' +
        'G#4:.5 A4:.5 B4:.5 C5:.5 D5:2 ' +
        'B4:.5 A4:.5 G#4:.5 A4:.5 C5:2 D5:.5 C5:.5 B4:.5 C5:.5 E5:2 ' +
        'F5:.5 E5:.5 D#5:.5 E5:.5 B5:2 A5:.5 G5:.5 F5:.5 E5:.5 D5:2 ' +
        'C5:.5 B4:.5 A4:.5 G#4:.5 A4:4' },

  /* ---------------- 🎼 클래식 · 6~8단계 (v6.1 추가) ---------------- */
  { id:'wedding', path:'classic', stage:6, name:'결혼 행진곡', em:'💐', tier:'보통', bpm:100,
    learn:'같은 음 세 번 · 도약', src:'바그너 (d.1883) 「로엔그린」',
    mel:'C4 F4 F4 F4:2 C4 G4 G4 G4:2 C4 F4 F4 F4 A4 C5 A4 F4 F4 G4 F4:2 ' +
        'C4 F4 F4 F4:2 C4 G4 G4 G4:2 C4 F4 F4 F4 A4 C5 A4 F4 F4 G4 F4:4' },

  { id:'prelude', path:'classic', stage:6, name:'바흐 프렐류드', em:'🎼', tier:'보통', bpm:96,
    learn:'아르페지오 · 손가락 순환', src:'바흐 (d.1750) 평균율 1권 1번',
    mel:'C4 E4 G4 C5 E5 G4 C5 E5 C4 D4 A4 D5 F5 A4 D5 F5 ' +
        'B4 D5 G4 D5 F5 G4 D5 F5 C4 E4 G4 C5 E5 G4 C5 E5 ' +
        'C4 E4 A4 E4 A4 C5 E5 A5 C4 E4 A4 E4 A4 C5 E5 A5 ' +
        'G4 C5 E5 G5 C5 E5 G5 C6 F4 A4 C5 F5 A4 C5 F5 A5 ' +
        'G4 B4 D5 G5 B4 D5 G5 B5 G4 C5 E5 G5 C5 E5 G5 C6' },

  { id:'mountain', path:'classic', stage:7, name:'산왕의 궁전', em:'🗻', tier:'어려움', bpm:120,
    learn:'단조 · 점점 빨라지는 리듬', src:'그리그 (d.1907) 「페르귄트」',
    mel:'B4 D5 E5 F#5 F#5 E5 D5 B4 B4 D5 E5 F#5 F#5 E5 D5 B4 ' +
        'D5 E5 F#5 G5 G5 F#5 E5 D5 D5 E5 F#5 G5 G5 F#5 E5 D5 ' +
        'B4 D5 E5 F#5 F#5 E5 D5 B4 D5 E5 F#5 G5 F#5 E5 D5 B4 ' +
        'B4:2 D5:2 E5:2 F#5:2 G5:2 F#5:2 E5:2 D5:2' },

  { id:'moonlight', path:'classic', stage:7, name:'월광 소나타', em:'🌕', tier:'보통', bpm:72,
    learn:'느린 아르페지오 · 검은건반', src:'베토벤 (d.1827) 1악장',
    mel:'G#4 C#5 E5 G#5 E5 C#5 G#4 C#5 E5 G#5 E5 C#5 ' +
        'A4 C#5 E5 A5 E5 C#5 A4 C#5 E5 A5 E5 C#5 ' +
        'A4 D5 F#5 A5 F#5 D5 A4 D5 F#5 A5 F#5 D5 ' +
        'G#4 B#4? ' },

  { id:'doll', path:'classic', stage:8, name:'인형의 꿈', em:'🎎', tier:'어려움', bpm:112,
    learn:'왈츠 · 도약과 반복', src:'오스텐 (d.1870)',
    mel:'A4 C5 F5 F5 E5 D5 C5:2 A4 C5 F5 F5 E5 D5 C5:2 ' +
        'A4 C5 F5 F5 G5 F5 E5 D5 C5:3 ' +
        'A4 C5 F5 F5 E5 D5 C5:2 A4 C5 F5 F5 E5 D5 C5:2 ' +
        'D5 F5 A5 G5 F5 E5 D5 C5 F5:3' },

  { id:'swanee', path:'classic', stage:8, name:'스와니 강', em:'🌾', tier:'보통', bpm:92,
    learn:'긴 호흡 · 넓은 도약', src:'Stephen Foster (d.1864)',
    mel:'C4 E4 G4 G4 A4 G4 E4:2 C4 E4 G4 G4 A4 G4 E4:2 ' +
        'D4 F4 A4 A4 B4 A4 F4:2 D4 F4 A4 A4 G4 F4 D4:2 ' +
        'C4 E4 G4 G4 A4 G4 E4:2 C4 E4 G4 A4 G4 E4 C4:4' }
];

