/* ==========================================================================
   파리(PARIS) — 사이트 콘텐츠 프리셋 (나중에 비즈니스 모델로 통째로 갈아 끼우기)
   · 화면에 박혀 있던 이름·문구·파트너·상품을 한 곳에서 관리
   · 지금 보이는 값은 'jiyu' 프리셋 그대로, 'store' 프리셋은 최소 자리표시
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'paris-content-preset-v1';

  var SITE_CONTENT = {
    jiyu: {
      id: 'jiyu',
      label: '지유 놀이',
      desc: '키캡 놀이 중심의 지금 화면 그대로예요.',
      brand: '파리(PARIS) 목동점',
      kicker: 'PARIS × KEYCAP',
      h1: '톡톡, 소리가 되는 카페',
      sub: '키캡을 눌러 놀고, 후기를 읽고, 굿즈를 골라 보세요.',
      badges: ['🎹 놀이 3가지', '🎵 클래식 7곡', '🪙 포인트 적립'],
      boardTitle: '커뮤니티',
      boardSub: '손님이 남긴 한 줄 후기, 사장님 답글까지',
      shopTitle: 'MD 추천',
      shopSub: '오늘 13시 전 주문 · 매장 픽업 15분',
      partnersTitle: '추천 파트너',
      partnersSub: '등재비를 받지 않습니다. 직접 방문·검수한 곳만',
      partners: [
        { cat: 'cafe', name: 'OO커피 목동점', line: '직접 로스팅하는 30평 카페', region: '서울 양천구 목동', em: '커', bg: 'linear-gradient(150deg,#FFD9E8,#FFE9D6)' },
        { cat: 'cafe', name: 'OO베이커리 신정점', line: '매일 아침 구운 스콘과 소금빵', region: '서울 양천구 신정동', em: '빵', bg: 'linear-gradient(150deg,#FFE6C7,#FFD1E3)' },
        { cat: 'hair', name: 'OO살롱 신정점', line: '예약제로 조용한 1:1 시술', region: '서울 양천구 신정동', em: '미', bg: 'linear-gradient(150deg,#E4DCFF,#FFD9E8)' },
        { cat: 'hair', name: 'OO헤어 목동', line: '손상모 상담 30분 포함', region: '서울 양천구 목동', em: '컷', bg: 'linear-gradient(150deg,#D9E4FF,#E7DDFF)' },
        { cat: 'sports', name: 'OO수영센터 양천', line: '새벽반·직장인반 소규모 수업', region: '서울 양천구 목동', em: '수', bg: 'linear-gradient(150deg,#CFEFF6,#D9E4FF)' },
        { cat: 'sports', name: 'OO클라이밍 마포', line: '초보 강습 주 3회', region: '서울 마포구 성산동', em: '암', bg: 'linear-gradient(150deg,#DDF3E4,#DCEEFF)' },
        { cat: 'academy', name: 'OO국어학원 목동', line: '소수 정원·매주 서술 첨삭', region: '서울 양천구 목동', em: '국', bg: 'linear-gradient(150deg,#FFF0D6,#FFE0EE)' },
        { cat: 'academy', name: 'OO코딩랩 양천', line: '초등 스크래치·파이썬 반', region: '서울 양천구 목동', em: '코', bg: 'linear-gradient(150deg,#DCEEFF,#E6DCFF)' },
        { cat: 'community', name: 'OO동네모임 목동', line: '주말 산책·러닝 크루', region: '서울 양천구 목동', em: '모', bg: 'linear-gradient(150deg,#DCF3E6,#D9F0FF)' },
        { cat: 'community', name: 'OO북클럽 신월', line: '월 2회 독서 토론', region: '서울 양천구 신월동', em: '책', bg: 'linear-gradient(150deg,#F3E4FF,#FFE4EF)' },
        { cat: 'brand', name: 'OO브랜드랩', line: '소상공인 로고·메뉴판 제작', region: '서울 마포구 연남동', em: '로', bg: 'linear-gradient(150deg,#FFE9F2,#E8E1FF)' },
        { cat: 'brand', name: 'OO스튜디오 성수', line: '매장 사진·영상 촬영', region: '서울 성동구 성수동', em: '촬', bg: 'linear-gradient(150deg,#E1EDFF,#F0E4FF)' }
      ],
      products: null
    },
    store: {
      id: 'store',
      label: '매장용',
      desc: '비즈니스 모델용 자리표시 프리셋이에요. 문구와 상품만 바뀌고 기능은 같아요.',
      brand: '우리 매장',
      kicker: 'OUR STORE',
      h1: '우리 매장 홈페이지',
      sub: '매장 소식과 손님 후기, 대표 상품을 한 페이지에 담았습니다.',
      badges: ['🛍️ 상품 판매', '💬 손님 후기', '🎁 멤버십'],
      boardTitle: '매장 소식',
      boardSub: '공지와 손님 후기를 함께 모아 둡니다',
      shopTitle: '대표 상품',
      shopSub: '오늘 주문 · 매장 픽업',
      partnersTitle: '함께하는 곳',
      partnersSub: '직접 검수한 동네 가게만 소개합니다',
      partners: [
        { cat: 'cafe', name: '협력 업체 A', line: '자리표시 · 소개 문구', region: '서울', em: 'A', bg: 'linear-gradient(150deg,#FFD9E8,#FFE9D6)' },
        { cat: 'cafe', name: '협력 업체 B', line: '자리표시 · 소개 문구', region: '서울', em: 'B', bg: 'linear-gradient(150deg,#FFE6C7,#FFD1E3)' },
        { cat: 'hair', name: '협력 업체 C', line: '자리표시 · 소개 문구', region: '서울', em: 'C', bg: 'linear-gradient(150deg,#E4DCFF,#FFD9E8)' },
        { cat: 'sports', name: '협력 업체 D', line: '자리표시 · 소개 문구', region: '서울', em: 'D', bg: 'linear-gradient(150deg,#CFEFF6,#D9E4FF)' }
      ],
      products: [
        { id: 'p1', name: '대표 상품 1', price: 12000, img: 'images/beans.jpg', badge: 'NEW' },
        { id: 'p2', name: '대표 상품 2', price: 18000, img: 'images/cookies.jpg', badge: '' },
        { id: 'p3', name: '대표 상품 3', price: 25000, img: 'images/tumbler.jpg', badge: 'BEST' },
        { id: 'p4', name: '대표 상품 4', price: 30000, img: 'images/giftcard.jpg', badge: '' }
      ]
    }
  };

  function read() {
    try { var v = localStorage.getItem(KEY); return SITE_CONTENT[v] ? v : 'jiyu'; } catch (e) { return 'jiyu'; }
  }
  function current() { return SITE_CONTENT[read()] || SITE_CONTENT.jiyu; }

  function set(id) {
    if (!SITE_CONTENT[id]) return false;
    try { localStorage.setItem(KEY, id); } catch (e) {}
    apply();
    try { window.dispatchEvent(new CustomEvent('paris-content', { detail: { id: id } })); } catch (e2) {}
    return true;
  }

  function txt(sel, v) { var el = document.querySelector(sel); if (el) el.textContent = v; }

  function apply() {
    var c = current();
    if (c.brand) {
      txt('#cfStore', c.brand);
      var logo = document.querySelector('#cfLogo');
      if (logo) logo.textContent = c.brand.charAt(0);
    }
    txt('#cfHeroKicker', c.kicker);
    txt('#cfHeroH1', c.h1);
    txt('#cfHeroSub', c.sub);
    var badges = document.querySelector('#cfHeroBadges');
    if (badges) badges.innerHTML = (c.badges || []).map(function (b) { return '<span>' + b + '</span>'; }).join('');
    txt('#cfBoardTitle', c.boardTitle);
    txt('#cfBoardSub', c.boardSub);
    txt('#cfShopTitle', c.shopTitle);
    txt('#cfShopSub', c.shopSub);
    txt('#cfPtTitle', c.partnersTitle);
    txt('#cfPtSub', c.partnersSub);
    window.PARIS_PRODUCTS_OVERRIDE = c.products || null;
    renderAdmin();
  }

  /* ---------------- 관리자: 콘텐츠 탭 ---------------- */
  function buildAdmin() {
    var host = document.getElementById('cfViews');
    if (!host || document.getElementById('view-content')) return;
    var sec = document.createElement('section');
    sec.className = 'cf-view';
    sec.id = 'view-content';
    sec.setAttribute('aria-label', '콘텐츠 프리셋');
    sec.setAttribute('hidden', '');
    sec.innerHTML =
      '<div class="rwa">' +
        '<div class="rwa-tt">콘텐츠 프리셋<em id="ctPreset">지유 놀이</em>' +
          '<button class="back" id="ctBack" type="button">← 돌아가기</button></div>' +
        '<p class="rwa-note">지금은 <b>지유 놀이</b> 프리셋으로 운영 중이며, 매장용 프리셋으로 언제든 전환할 수 있습니다.</p>' +
        '<p class="rwa-note rwa-note2">이름·문구·상품·파트너 목록만 바뀝니다. 색·로고·레이아웃과 게임·게시판·결제 기능은 두 프리셋이 같습니다.</p>' +
        '<div class="rwa-sec" id="ctCards"></div>' +
        '<p class="rwa-hint" style="margin:0;font-size:10px;color:#93849F;line-height:1.5">바꾼 뒤에는 새로고침해도 그대로 유지돼요. 되돌리려면 다시 눌러 주세요.</p>' +
      '</div>';
    host.appendChild(sec);

    var cards = sec.querySelector('#ctCards');
    cards.innerHTML = ['jiyu', 'store'].map(function (id) {
      var c = SITE_CONTENT[id];
      return '<button class="ct-card" type="button" data-preset="' + id + '">' +
        '<b>' + c.label + '</b><i>' + c.desc + '</i>' +
        '<span class="ct-h">' + c.h1 + '</span></button>';
    }).join('');

    cards.addEventListener('click', function (e) {
      var b = e.target.closest('[data-preset]');
      if (!b) return;
      set(b.dataset.preset);
      var t = document.getElementById('cfToast');
      if (t) {
        t.textContent = '「' + SITE_CONTENT[b.dataset.preset].label + '」 프리셋으로 바꿨어요';
        t.classList.add('on');
        setTimeout(function () { t.classList.remove('on'); }, 2400);
      }
    });
    var back = sec.querySelector('#ctBack');
    if (back) back.addEventListener('click', function () {
      sec.setAttribute('hidden', '');
      var page = document.querySelector('.cf-page');
      if (page) page.removeAttribute('data-overlay');
    });
    renderAdmin();
  }

  function renderAdmin() {
    var cards = document.getElementById('ctCards');
    if (!cards) return;
    var cur = read();
    Array.prototype.forEach.call(cards.children, function (b) {
      b.classList.toggle('on', b.dataset.preset === cur);
    });
    var em = document.getElementById('ctPreset');
    if (em) em.textContent = SITE_CONTENT[cur].label;
  }

  window.SITE_CONTENT = SITE_CONTENT;
  window.PARIS_CONTENT = { current: current, set: set, apply: apply, id: read };

  function boot() {
    buildAdmin();
    apply();
    try { window.dispatchEvent(new CustomEvent('paris-content', { detail: { id: read(), boot: true } })); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
