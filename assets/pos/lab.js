/* 베이비 랩 (2026-12-04) — 우리가 만든 것 중 **지금 실제로 열리는 것만** 카드로 건다.
 *
 *   사장님 지시(2026-12-04 22:19): "베이비 랩이라고 합시다. 베이비도 좀 넣어줍시다."
 *   부제: 만든 것 직접 눌러 보기.
 *
 *   원칙
 *     - 주소가 확인된 것만 링크를 건다. 없는 주소를 만들지 않는다.
 *     - 아직 배포 안 된 것은 '준비 중' 배지만, 링크 없음.
 *     - 카메라 주소는 assets/cam/base.json(터널 한 곳)에서 받아 붙인다 —
 *       터널이 바뀌면 그 파일만 고치면 이 카드도 따라온다.
 */

const CAM_KEY = 'vedp68mi7j';                 /* 카메라 본인 링크의 짧은 주소 (owner 전용) */
const CAM_FALLBACK = 'https://lotus-fares-bath-freedom.trycloudflare.com';

const CARDS = [
  {
    k: 'cam', name: '카메라 라이브', en: 'Camera Live',
    desc: '차 안 카메라의 실시간 영상과 방향 버튼.',
    href: CAM_FALLBACK + '/ptz/' + CAM_KEY, cam: true,
  },
  {
    k: 'pos', name: '현황판', en: 'Dashboard',
    desc: '지금 보고 있는 이 화면 — 순위·종목·기록.',
    href: './', self: true,
  },
  {
    k: 'board', name: '매매 게시판', en: 'Trading Board',
    desc: '현황판 로그인 그대로 열립니다. 글 남기고 보기.',
    go: 'board',
  },
  {
    k: 'call', name: '웹 링크 1:1 통화 데모', en: 'Link Call',
    desc: '브라우저에서 둘이 바로 통화하는 화면.',
    soon: true,
  },
  {
    k: 'voice', name: 'JB AI S 보이스 탭', en: 'JB AI S Voice',
    desc: '말로 묻고 소리로 듣는 탭.',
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
