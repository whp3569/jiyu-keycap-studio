/* PARIS STUDIO — 계약 요약 마스킹 (한 곳에서만 정의)
   담당 영업자에게 보내는 요약본에 쓰는 규칙:
   상호 첫 글자 + ○ / 이름 가운데 ○ / 연락처 끝 4자리 / 주소 시·구까지 / 사업자번호 미표시 */
(function () {
  'use strict';
  function maskCompany(s) {
    var t = String(s || '').trim();
    if (!t) return '';
    return t.slice(0, 1) + '○' + (t.length > 3 ? '○' : '');
  }
  function maskName(s) {
    var t = String(s || '').trim();
    if (!t) return '';
    if (t.length <= 1) return t;
    if (t.length === 2) return t[0] + '○';
    return t[0] + '○'.repeat(t.length - 2) + t[t.length - 1];
  }
  function maskPhone(s) {
    var d = String(s || '').replace(/[^0-9]/g, '');
    if (d.length < 7) return d ? '****' : '';
    var head = d.length === 11 ? d.slice(0, 3) : d.slice(0, 3);
    return head + '-****-' + d.slice(-4);
  }
  function maskAddress(s) {
    var t = String(s || '').trim();
    if (!t) return '';
    var parts = t.split(/\s+/);
    return parts.slice(0, 2).join(' ');
  }
  window.ParisMask = {
    company: maskCompany, name: maskName, phone: maskPhone, address: maskAddress,
    biz: function () { return '미표시'; },
    summary: function (c) {
      return {
        company: maskCompany(c.company), rep: maskName(c.rep), contact: maskName(c.contact),
        phone: maskPhone(c.phone), address: maskAddress(c.address),
        item: c.item || '', amount: c.amount || '', period: c.period || '', status: c.status || '접수'
      };
    }
  };
})();
