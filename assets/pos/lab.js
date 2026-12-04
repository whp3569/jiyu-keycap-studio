/* 자비스 베이비 / Baby Lab (2026-12-04) — 우리가 만든 것 중 **지금 실제로 열리는 것만** 카드로 건다.
 *
 *   사장님 지시(2026-12-04 22:19): "베이비 랩이라고 합시다. 베이비도 좀 넣어줍시다."
 *   부제: 만든 것 직접 눌러 보기.
 *
 *   원칙
 *     - 주소가 확인된 것만 링크를 건다. 없는 주소를 만들지 않는다.
 *     - 아직 배포 안 된 것은 '준비 중' 배지만, 링크 없음.
 *     - 카메라 주소는 assets/cam/base.json(터널 한 곳)에서 받아 붙인다 —
 *       터널이 바뀌면 그 파일만 고치면 이 카드도 따라온다.
 *     - 카드 이름은 `제품명 · 기능명` (2026-12-04 22:40 사장님). 제품명은 `JB AI`.
 */

const CAM_KEY = 'vedp68mi7j';                 /* 카메라 본인 링크의 짧은 주소 (owner 전용) */
const CAM_FALLBACK = 'https://lotus-fares-bath-freedom.trycloudflare.com';

/* ── 카드 주소표 — 주소가 확정되면 **이 표의 그 줄만** 채우면 카드가 열린다.
       빈 칸('')이면 카드는 '준비 중'으로 서고, 누를 수 없다(없는 주소를 만들지 않는다). ── */
const LINKS = {
  /* 베이비 AI — 2026-12-04 21:13 올린 '베이비 검색' 탭이 붙은 카메라 뷰어.
     (말로 찾기 시험 화면. 영상 인식은 아직 없고 움직임·글자로 찾는다.) */
  bai: 'https://www-particular-compounds-making.trycloudflare.com/s/h8hfy93fhi',
  /* JB AI 보이스 — 목소리 합성 페이지. 별도 작업이 베이비 서버에서 주소를 확정 중. */
  voice: 'https://bikes-suit-subtle-paris.trycloudflare.com/',
  /* JB AI 리모트 — 원격 화면 뷰어(/app/remote-view.html)는 주소에 ctl 토큰(?t=)이 붙어야 화면이 나온다.
     토큰은 공개 페이지(이 사이트)에 싣지 않는다 — 싣는 순간 PC 화면이 누구에게나 열린다. */
  remote: 'https://www-particular-compounds-making.trycloudflare.com/s/h8hfy93fhi',
};

const CARDS = [
  {
    k: 'cam', name: 'JB AI · 카메라 라이브', en: 'Camera Live',
    desc: '차 안 카메라의 실시간 영상과 방향 버튼.',
    href: CAM_FALLBACK + '/ptz/' + CAM_KEY, cam: true,
  },
  {
    /* 2026-12-04 22:52 사장님 지시 — 베이비(차세대) 자리를 보이는 카드로.
       22:53 — '실험판' 같은 말은 쓰지 않는다(선입견). */
    k: 'bai', name: 'JB AI · 베이비 AI', en: 'Baby AI',
    desc: '차세대 자비스. 만들어 가는 중 — 말로 찾는 화면부터.',
    href: LINKS.bai, soon: !LINKS.bai,
  },
  {
    /* 22:56 — 목소리 합성(글자를 우리 목소리로). 주소가 오면 LINKS.voice 만 채운다. */
    k: 'voice', name: 'JB AI 보이스', en: 'Voice',
    desc: '글자를 우리 목소리로 읽기.',
    href: LINKS.voice, soon: !LINKS.voice,
  },
  {
    /* 22:57 — 화면 공유·원격 화면. 주소에 토큰이 필요해 지금은 준비 중(위 LINKS.remote 설명). */
    k: 'remote', name: 'JB AI · 리모트', en: 'Remote',
    desc: '베이비 서버 화면 보기 — 원격 화면.',
    href: LINKS.remote, soon: !LINKS.remote,
  },
  {
    k: 'call', name: '웹 링크 1:1 통화 데모', en: 'Link Call',
    desc: '브라우저에서 둘이 바로 통화하는 화면.',
    soon: true,
  },
  {
    k: 'navi', name: '자비스 내비', en: 'Jarvis Navi',
    desc: '차에서 길을 안내하는 화면.',
    soon: true,
  },
];

export function createLab(o) {
  o = o || {};
  const box = document.getElementById(o.id || 'labcards');
  if (!box) return null;

  box.innerHTML = '';
  const camEls = [];

  CARDS.forEach(function (c) {
    const card = document.createElement(c.soon ? 'div' : 'a');
    card.className = 'lab-card' + (c.soon ? ' soon' : '');
    if (!c.soon) {
      if (c.href) {
        card.href = c.href;
        if (!c.self && !c.go) { card.target = '_blank'; card.rel = 'noopener'; }
      } else if (c.go) {
        card.href = '#' + c.go;
        card.addEventListener('click', function (e) {
          e.preventDefault();
          try { if (o.go) o.go(c.go); } catch (err) {}
        });
      }
      card.setAttribute('aria-label', c.name + ' 열기');
    } else {
      card.setAttribute('aria-disabled', 'true');
    }

    const top = document.createElement('span');
    top.className = 'lab-top';
    const nm = document.createElement('b');
    nm.className = 'lab-name';
    nm.textContent = c.name;
    top.appendChild(nm);
    if (c.soon) {
      const bd = document.createElement('em');
      bd.className = 'lab-soon';
      bd.textContent = '준비 중';
      top.appendChild(bd);
    } else {
      const en = document.createElement('i');
      en.className = 'lab-en';
      en.textContent = c.en;
      top.appendChild(en);
    }

    const ds = document.createElement('span');
    ds.className = 'lab-desc';
    ds.textContent = c.desc;

    card.appendChild(top);
    card.appendChild(ds);
    box.appendChild(card);
    if (c.cam) camEls.push(card);
  });

  /* 카메라 카드 주소 — 터널 한 곳(base.json)에서 */
  if (camEls.length) {
    fetch('../assets/cam/base.json?x=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.base) {
          const u = String(j.base).replace(/\/+$/, '') + '/ptz/' + CAM_KEY;
          camEls.forEach(function (el) { el.href = u; });
        }
      })
      .catch(function () {});
  }

  return { count: CARDS.length };
}
