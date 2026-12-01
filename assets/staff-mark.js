/* ==========================================================================
   PARIS STUDIO — 사번별 마크(로고) 한 곳
   ──────────────────────────────────────────────────────────────────────────
   명함·사원증·견적서가 모두 이 파일 하나만 본다. 사람이 늘면 여기 한 줄만
   더하거나, Firestore staff/{code} 문서에 emblem 필드(파일 경로)를 넣으면
   그 사람의 명함·사원증·견적서에 같은 자리·같은 크기로 자동 적용된다.

   · 값은 사이트 뿌리 기준 절대 주소로 돌려준다(어느 깊이의 페이지에서도 OK).
   · emblem 이 있으면 그것을 가장 먼저 쓴다(사람별 예외).
   · 없으면 아래 REG(사번 → 파일)를 본다. 없으면 '' → 워드마크만 나간다.
   · .svg 는 이미 테두리·여백이 든 완성 로고, .jpg/.png 는 초상 엠블럼으로
     보고 캔버스에서 원형으로 잘라 그린다(isLogo 로 구분).
   ========================================================================== */
(function (root) {
  'use strict';
  var SELF = (document.currentScript && document.currentScript.src) || '';
  var BASE = SELF.replace(/assets\/staff-mark\.js.*$/, '') ||
             (location.origin + location.pathname.replace(/[^/]*$/, ''));

  /* 사번 → 마크 파일. 새 사람은 emblem 필드로 넣는 것이 기본, 자주 쓰는 사람만 여기 등록 */
  var REG = {
    SMHEE: 'assets/brand/mark-sh.svg',   /* 손문희 이사 — SH 세리프 모노그램(정식 로고) */
    HP: 'assets/mark-hp-200.jpg',        /* 박현욱 대표 — HP 초상 엠블럼 */
    P3375: 'assets/mark-hp-200.jpg'      /* 대표 영업 코드 */
  };

  function norm(code) {
    return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  function full(p) {
    p = String(p || '');
    if (!p) return '';
    if (/^(https?:|data:|blob:)/.test(p)) return p;
    if (p.charAt(0) === '/') return p;
    return BASE + p.replace(/^\.?\//, '');
  }
  function file(staff) {
    var s = typeof staff === 'string' ? { code: staff } : (staff || {});
    var own = s.emblem || s.mark || '';
    if (own) return full(own);
    var c = norm(s.code);
    return REG[c] ? full(REG[c]) : '';
  }
  function isLogo(path) { return /\.svg(\?|#|$)/i.test(String(path || '')); }

  root.ParisMark = { base: BASE, file: file, url: full, isLogo: isLogo, reg: REG };
})(typeof window !== 'undefined' ? window : this);
