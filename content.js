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
      h1: '만지고, 놀고, 한 잔 하는 목동의 작은 카페',
      sub: '말랑 키캡으로 놀고, 가게에 쓸 화면과 게임을 직접 눌러 볼 수 있어요.',
      badges: ['🎹 놀이 3가지', '🎵 클래식 7곡', '🪙 포인트 적립'],
      boardTitle: '파리 보드',
      boardSub: '손님이 남긴 한 줄 후기, 사장님 답글까지',
      shopTitle: '메뉴 · 판매',
      shopSub: '오늘 13시 전 주문 · 매장 픽업 15분',
      partnersTitle: '추천 파트너',
      partnersSub: '예시 파트너 12곳 · 검수 등록 전 샘플',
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
      partnersSub: '검수해 등재한 동네 가게만 소개합니다',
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

  /* '파리(PARIS) 목동점' → '목동점' : 워드마크 옆에는 지점명만 */
  function branchOf(name) {
    var n = String(name || '').replace(/^[^(]*\([^)]*\)\s*/, '').replace(/^파리\s*/, '').trim();
    return n || name;
  }

  function txt(sel, v) { var el = document.querySelector(sel); if (el) el.textContent = v; }

  function apply() {
    var c = current();
    if (c.brand) {
      var storeEl = document.querySelector('#cfStore');
      if (storeEl) storeEl.textContent = branchOf(c.brand);
      var logo = document.querySelector('#cfLogo');
      if (logo && !logo.querySelector('svg')) logo.textContent = c.brand.charAt(0);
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
