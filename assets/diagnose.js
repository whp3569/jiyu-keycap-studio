/* PARIS STUDIO — 홈페이지 무료 진단 엔진 (v1, 2026-11-29)
   ─────────────────────────────────────────────────────────────
   · 입력한 주소 하나로 4개 축을 잰다. 축·문구·제안은 data/diagnose.config.json 한 곳에서 온다.
   · 점수의 출처는 Google PageSpeed Insights(모바일) 하나뿐이다. 잴 수 없는 항목은 null 로 두고
     화면에서 '-' 로 보여 준다. 추정치를 채우지 않는다.
   · 입력한 주소는 어디에도 저장하지 않는다. PSI 호출 외에 다른 곳으로 보내지 않는다.
     (진단이 끝나면 익명 카운터만 남긴다: 점수 4개·총점·시각. 주소·IP·브라우저 정보 없음.)
   · PSI 가 429(할당량)·차단·접속불가로 답하면 점수를 만들지 않고 실패 상태를 돌려준다.
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.ParisDiagnose) return;

  var SCRIPT = document.currentScript;
  var ROOT = (SCRIPT && SCRIPT.src) ? new URL(SCRIPT.src, location.href).pathname.replace(/assets\/diagnose\.js.*$/, '') : '../';
  var D = { cfg: null, ready: null, fb: null, sales: null };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
    });
  }
  function num(v) { return (typeof v === 'number' && isFinite(v)) ? v : null; }
  function pct(score) { return score == null ? null : Math.round(score * 100); }

  /* ---------- 설정 ---------- */
  function init() {
    if (D.ready) return D.ready;
    D.ready = Promise.all([
      fetch(ROOT + 'data/diagnose.config.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch(ROOT + 'data/account.config.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch(ROOT + 'data/site.config.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch(ROOT + 'data/sales.config.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (r) {
      D.cfg = r[0] || {};
      var acc = r[1] || {};
      D.fb = (acc.on !== false && acc.firebase && acc.firebase.projectId && acc.firebase.apiKey) ? acc.firebase : null;
      D.site = r[2] || {};
      D.sales = r[3] || null;
      return D;
    });
    return D.ready;
  }

  /* ---------- 주소 ---------- */
  function normalizeUrl(raw) {
    var s = String(raw || '').trim().replace(/\s+/g, '');
    if (!s) return { error: 'empty' };
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    var u;
    try { u = new URL(s); } catch (e) { return { error: 'bad' }; }
    if (!u.hostname || u.hostname.indexOf('.') < 0) return { error: 'bad' };
    if (/(^|\.)localhost$|^127\.|^0\./.test(u.hostname)) return { error: 'bad' };
    u.hash = '';
    return { url: u.href, guessed: !/^https?:\/\//i.test(String(raw || '').trim()) };
  }

  /* ---------- PSI ----------
     v8.13 — 키를 사이트 JSON 에 두지 않는다. 부르는 길은 둘이다.
     ① 창구(q.proxy) — Apps Script 가 키를 쥐고 대신 부른다. 키는 창구 쪽 스크립트 속성에만 있다.
     ② 직접 — 키 없이 부른다. Google 무료 한도가 남아 있을 때만 성공하고, 아니면 429 → '못 잼'.
     어느 길로도 점수를 지어내지 않는다. */
  function psi(url, cfg) {
    var q = cfg.psi || {};
    var strategy = q.strategy || 'mobile';
    var cats = q.categories || ['performance'];
    var ms = q.timeout_ms || 75000;
    function parse(r) {
      return r.text().then(function (t) {
        var j = null; try { j = JSON.parse(t); } catch (e) {}
        if (r.ok && j && j.lighthouseResult) return { ok: true, json: j };
        /* 창구가 돌려준 실패 상태 — 이유를 그대로 쓴다 */
        if (j && j.ok === false && j.reason) return { ok: false, reason: String(j.reason), status: j.status || r.status, msg: String(j.error || '') };
        var msg = (j && j.error && j.error.message) || (j && j.error) || ('HTTP ' + r.status);
        var reason = r.status === 429 ? 'quota' : (r.status === 403 ? 'blocked' : (r.status >= 500 ? 'server' : 'error'));
        if (r.status === 400 || r.status === 500) {
          if (/FAILED_DOCUMENT_REQUEST|ERRORED_DOCUMENT_REQUEST|DNS_FAILURE|NO_FCP/i.test(String(msg))) reason = 'unreachable';
        }
        return { ok: false, reason: reason, status: r.status, msg: String(msg) };
      });
    }
    function attempt(fetchURL, opt) {
      var ctrl = ('AbortController' in window) ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms);
      var o = opt || {};
      if (ctrl) o.signal = ctrl.signal;
      return fetch(fetchURL, o)
        .then(function (r) { clearTimeout(timer); return parse(r); })
        .catch(function (e) {
          clearTimeout(timer);
          return { ok: false, reason: (e && e.name === 'AbortError') ? 'timeout' : 'network', msg: (e && e.message) || '' };
        });
    }
    var directURL = (q.endpoint || 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed') +
      '?url=' + encodeURIComponent(url) + '&strategy=' + encodeURIComponent(strategy);
    cats.forEach(function (c) { directURL += '&category=' + encodeURIComponent(c); });
    if (!q.proxy) return attempt(directURL, {});
    /* 창구는 '단순 요청'(Content-Type 없이 text/plain)으로 받는다 — 사전 확인(preflight) 없이 통과한다. */
    var body = JSON.stringify({ action: 'psi', url: url, strategy: strategy, categories: cats });
    return attempt(q.proxy, { method: 'POST', body: body }).then(function (r) {
      /* 창구가 아직 이 동작을 모르는 배포면(옛 창구·오류) 키 없는 직접 호출로 한 번 더 */
      if (r.ok || r.reason === 'quota') return r;
      return attempt(directURL, {});
    });
  }

  /* ---------- 응답에서 근거 모으기 ----------
     PSI 는 렌더된 화면(full-page-screenshot)의 요소 목록과 감사(audit) 결과를 준다.
     요소 목록이 없으면 '본문 근거 없음'으로 두고, 문의·굿즈 축은 null(못 잼)로 둔다. */
  function gather(lr) {
    var A = (lr && lr.audits) || {};
    var ev = { labels: [], snippets: [], urls: [], nodes: [], nodeCount: 0, hasDom: false };
    var fps = A['full-page-screenshot'];
    var nodes = fps && fps.details && fps.details.nodes;
    if (nodes && typeof nodes === 'object') {
      Object.keys(nodes).forEach(function (k) {
        var n = nodes[k] || {};
        ev.nodeCount++;
        if (n.nodeLabel) ev.labels.push(String(n.nodeLabel));
        if (n.snippet) ev.snippets.push(String(n.snippet));
        var r = n.boundingRect || {};
        ev.nodes.push({
          label: String(n.nodeLabel || ''),
          snippet: String(n.snippet || ''),
          x: num(r.x) || 0, y: num(r.y) || 0, w: num(r.width) || 0, h: num(r.height) || 0,
          clickable: !!n.isClickable
        });
      });
    }
    /* 감사 결과의 요소 스니펫도 근거로 쓴다(전부는 아니고, 문제로 잡힌 요소들) */
    Object.keys(A).forEach(function (k) {
      var d = A[k] && A[k].details;
      if (!d || !Array.isArray(d.items)) return;
      d.items.forEach(function (it) {
        if (!it) return;
        var n = it.node || it;
        if (n && n.snippet) ev.snippets.push(String(n.snippet));
        if (n && n.nodeLabel) ev.labels.push(String(n.nodeLabel));
        if (n && n.explanation) ev.snippets.push(String(n.explanation));
      });
    });
    var nr = A['network-requests'];
    if (nr && nr.details && nr.details.items) {
      nr.details.items.forEach(function (it) { if (it && it.url) ev.urls.push({ url: String(it.url), status: num(it.statusCode), type: String(it.resourceType || '') }); });
    }
    ev.hasDom = ev.nodeCount > 0 || ev.snippets.length > 0;
    ev.text = ev.labels.join(' ') + ' ' + ev.snippets.join(' ');
    ev.lower = ev.text.toLowerCase();
    return ev;
  }
  function hasAny(text, words) {
    var t = String(text || '').toLowerCase();
    for (var i = 0; i < words.length; i++) { if (t.indexOf(String(words[i]).toLowerCase()) >= 0) return words[i]; }
    return null;
  }
  function countWords(text, words) {
    var n = 0;
    words.forEach(function (w) { if (String(text).toLowerCase().indexOf(String(w).toLowerCase()) >= 0) n++; });
    return n;
  }
  function idScore(lr, id) {
    var a = lr && lr.audits && lr.audits[id];
    if (!a) return null;
    return (typeof a.score === 'number') ? a.score : null;
  }
  function idAny(lr, ids) {
    for (var i = 0; i < ids.length; i++) { var s = idScore(lr, ids[i]); if (s !== null) return { id: ids[i], score: s }; }
    return null;
  }

  /* ---------- 4개 축 ---------- */
  function build(lr, cfg) {
    var C = cfg.checks || {};
    var LV = C.levels || { good: 80, mid: 55 };
    var A = (lr && lr.audits) || {};
    var ev = gather(lr);
    var axes = [];
    function state(score) {
      if (score == null) return 'unknown';
      return score >= (LV.good || 80) ? 'good' : (score >= (LV.mid || 55) ? 'mid' : 'bad');
    }

    /* 1) 모바일 */
    (function () {
      var items = [];
      var parts = [];
      var vp = idScore(lr, 'viewport');
      if (vp != null) {
        parts.push(vp);
        items.push({ label: '휴대폰 화면 폭 설정(viewport)', value: vp >= 1 ? '있음' : '없음', ok: vp >= 1 });
      } else items.push({ label: '휴대폰 화면 폭 설정(viewport)', value: null });

      var tap = idAny(lr, ['target-size', 'tap-targets']);
      if (tap) {
        parts.push(tap.score);
        var tapN = (A[tap.id] && A[tap.id].details && A[tap.id].details.items) ? A[tap.id].details.items.length : 0;
        items.push({ label: (C.tapTargetPx || 44) + 'px보다 작은 누를 곳', value: tap.score >= 1 ? '없음' : (tapN ? tapN + '곳' : '있음'), ok: tap.score >= 1 });
      } else items.push({ label: (C.tapTargetPx || 44) + 'px보다 작은 누를 곳', value: null });

      var font = idScore(lr, 'font-size');
      if (font != null) {
        parts.push(font);
        items.push({ label: '너무 작은 글씨', value: font >= 1 ? '없음' : '있음(Google 기준 12px 미만)', ok: font >= 1 });
      } else items.push({ label: '너무 작은 글씨', value: null });

      var cc = idScore(lr, 'color-contrast');
      if (cc != null) {
        parts.push(cc);
        items.push({ label: '글자·배경 대비', value: cc >= 1 ? '충분' : '부족한 곳 있음', ok: cc >= 1 });
      } else items.push({ label: '글자·배경 대비', value: null });

      items.push({ label: '가로로 넘치는 내용', value: null, note: '자동으로 못 쟀어요' });
      /* 색 대비 하나만 잰 경우는 점수로 삼지 않는다 — 누를 곳·글자 크기·화면 폭을 못 쟀는데
         '좋아요'라고 말하면 거짓말이 된다. 핵심 세 가지 중 하나라도 있어야 점수를 낸다. */
      var coreCount = items.filter(function (it, i) { return i < 3 && it.value != null; }).length;
      var sc = (parts.length && coreCount > 0) ? Math.round((parts.reduce(function (a, b) { return a + b; }, 0) / parts.length) * 100) : null;
      axes.push({ key: 'mobile', score: sc, state: state(sc), items: items });
    })();

    /* 2) 문의·계약 동선 */
    (function () {
      var items = [];
      var W = (C.words && C.words.contact) || [];
      if (!ev.hasDom) {
        axes.push({ key: 'contact', score: null, state: 'unknown', items: [
          { label: '전화 걸기(tel:) 링크', value: null }, { label: '문의 폼', value: null },
          { label: '첫 화면 안 상담 버튼', value: null }, { label: '연락 관련 링크', value: null }
        ] });
        return;
      }
      var tel = /href=["']?tel:|tel:\+?[0-9]/.test(ev.lower) || /0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/.test(ev.text);
      var mail = /mailto:|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(ev.text);
      var form = /<form|type=["']?(email|tel)|문의\s*하기|상담\s*신청/.test(ev.lower);
      var w = hasAny(ev.text, W);
      var firstH = 900;
      var inFirst = ev.nodes.some(function (n) {
        if (!n.clickable && !w) return false;
        var t = (n.label + ' ' + n.snippet).toLowerCase();
        var isContact = /tel:|mailto:|상담|문의|연락|예약|카톡|카카오|contact|booking/.test(t) || !!hasAny(t, W);
        return isContact && n.y >= 0 && n.y < firstH && n.w > 0;
      });
      var pathHit = ev.urls.some(function (u) { return /(contact|inquiry|reserve|booking|문의|상담)/i.test(u.url); });

      var sc = 0;
      if (tel) sc += 35;
      if (form) sc += 25; else if (mail) sc += 15;
      if (inFirst) sc += 20;
      if (pathHit || w) sc += 20;
      sc = Math.min(100, sc);

      items.push({ label: '전화 걸기(tel:) 링크', value: tel ? '있음' : '없음', ok: tel });
      items.push({ label: '문의 폼·메일', value: form ? '폼 있음' : (mail ? '메일만 있음' : '없음'), ok: !!(form || mail) });
      items.push({ label: '첫 화면 안 상담·연락 버튼', value: inFirst ? '있음' : '없음', ok: inFirst });
      items.push({ label: '연락 관련 링크·페이지', value: (pathHit || w) ? '있음' : '없음', ok: !!(pathHit || w) });
      axes.push({ key: 'contact', score: sc, state: state(sc), items: items, facts: { tel: tel, mail: mail, form: form, first: inFirst } });
    })();

    /* 3) 굿즈·키캡 접점 */
    (function () {
      var items = [];
      var W = (C.words && C.words.goods) || [], O = (C.words && C.words.order) || [], P = (C.words && C.words.price) || [];
      if (!ev.hasDom) {
        axes.push({ key: 'goods', score: null, state: 'unknown', items: [
          { label: '상품·굿즈 언급', value: null }, { label: '가격 표시', value: null }, { label: '주문·장바구니', value: null }
        ] });
        return;
      }
      var gw = countWords(ev.text, W);
      var ow = countWords(ev.text, O);
      var price = new RegExp('(₩|￦)\\s?[0-9]|[0-9]{1,3}(,[0-9]{3})+\\s?원|[0-9]+\\s?원').test(ev.text);
      var pathHit = ev.urls.some(function (u) { return /(shop|store|product|goods|keycap|cart|order)/i.test(u.url); });
      var sc = 0;
      if (gw) sc += 40;
      if (price) sc += 30;
      if (ow || pathHit) sc += 30;
      sc = Math.min(100, sc);
      items.push({ label: '상품·굿즈 언급', value: gw ? '있음(' + gw + '가지)' : '없음', ok: !!gw });
      items.push({ label: '가격 표시', value: price ? '있음' : '없음', ok: !!price });
      items.push({ label: '주문·장바구니', value: (ow || pathHit) ? '있음' : '없음', ok: !!(ow || pathHit) });
      axes.push({ key: 'goods', score: sc, state: state(sc), items: items });
    })();

    /* 4) 속도·기본기 */
    (function () {
      var items = [];
      var perf = (lr && lr.categories && lr.categories.performance && typeof lr.categories.performance.score === 'number')
        ? Math.round(lr.categories.performance.score * 100) : null;
      var lcp = A['largest-contentful-paint'] || {}, cls = A['cumulative-layout-shift'] || {}, tbt = A['total-blocking-time'] || {};
      var https = idScore(lr, 'is-on-https');
      var seo = (lr && lr.categories && lr.categories.seo && typeof lr.categories.seo.score === 'number')
        ? Math.round(lr.categories.seo.score * 100) : null;
      var bad = ev.urls.filter(function (u) { return u.status >= 400 && u.status < 500; });
      if (perf != null) items.push({ label: '휴대폰 성능 점수(Google)', value: perf + '점', ok: perf >= 80 });
      if (lcp.displayValue) items.push({ label: '첫 화면이 뜨는 시간(LCP)', value: lcp.displayValue, ok: lcp.score != null ? lcp.score >= 0.9 : null });
      if (cls.displayValue) items.push({ label: '화면 흔들림(CLS)', value: cls.displayValue, ok: cls.score != null ? cls.score >= 0.9 : null });
      if (tbt.displayValue) items.push({ label: '멈칫하는 시간(TBT)', value: tbt.displayValue, ok: tbt.score != null ? tbt.score >= 0.9 : null });
      if (https != null) items.push({ label: '보안 자물쇠(HTTPS)', value: https >= 1 ? '있음' : '없음·섞여 있음', ok: https >= 1 });
      else items.push({ label: '보안 자물쇠(HTTPS)', value: null });
      items.push({ label: '404(못 찾는 파일)', value: bad.length ? bad.length + '개' : '없음', ok: bad.length === 0, note: bad.length ? '이미지·스크립트가 빠져 화면이 깨질 수 있어요' : null });
      axes.push({ key: 'speed', score: perf, state: state(perf), items: items, extra: { seo: seo, https: https } });
    })();

    /* 총점 — 잰 축만 평균, 못 잰 축은 빼고 개수 표시 */
    var got = axes.filter(function (a) { return a.score != null; });
    var total = got.length ? Math.round(got.reduce(function (s, a) { return s + a.score; }, 0) / got.length) : null;
    var out = { axes: axes, total: total, measured: got.length, of: axes.length, screenshot: pickShot(lr) };
    return out;
  }

  function pickShot(lr) {
    var a = lr && lr.audits && (lr.audits['final-screenshot'] || lr.audits['full-page-screenshot']);
    var d = a && a.details;
    if (d && d.screenshot && /^data:image\//.test(d.screenshot.data || '')) return d.screenshot.data;
    if (d && d.data && /^data:image\//.test(d.data)) return d.data;
    return null;
  }

  /* ---------- 등급 (100점 만점) ----------
     경계는 설정(grades.tiers)에서만 온다. 잰 축이 없어 총점이 없으면 등급도 없다. */
  function gradeOf(total) {
    if (total == null || !isFinite(total)) return null;
    var tiers = (D.cfg && D.cfg.grades && D.cfg.grades.tiers) || [];
    for (var i = 0; i < tiers.length; i++) {
      if (total >= Number(tiers[i].min || 0)) return tiers[i];
    }
    return tiers.length ? tiers[tiers.length - 1] : null;
  }
  function axisCfgBy(key) {
    var list = (D.cfg && D.cfg.axes) || [];
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }
  /* 잰 축 중 점수가 낮은 순서로 n개. 못 잰 축은 넣지 않는다. */
  function weakest(res, n) {
    return (res.axes || []).filter(function (a) { return a.score != null; })
      .slice().sort(function (a, b) { return a.score - b.score; })
      .slice(0, n || 2)
      .map(function (a) {
        var cf = axisCfgBy(a.key);
        return { key: a.key, name: (cf && (cf.short || cf.name)) || a.key, score: a.score };
      });
  }

  /* ---------- 공유 ----------
     링크에 담는 것: 총점·등급·약한 축 2개(키)·진단 날짜·(있으면) 담당자 코드.
     담지 않는 것: 진단한 홈페이지 주소·도메인·연락처 등 개인정보. */
  function refCode(search) {
    var m = /[?&](?:ref|code)=([A-Za-z0-9-]{2,20})/.exec(String(search == null ? location.search : search));
    return m ? m[1] : '';
  }
  /* sales.config.json 의 reps 에서 코드로 담당자 이름을 찾는다(중지된 코드는 붙이지 않는다). */
  function repName(code) {
    code = String(code || '').trim().toUpperCase();
    if (!code || !D.sales) return '';
    var reps = D.sales.reps || [];
    for (var i = 0; i < reps.length; i++) {
      var r = reps[i];
      if (String(r.code || '').trim().toUpperCase() === code && r.active !== false) return String(r.name || '').trim();
    }
    return '';
  }
  function dateKey(d) {
    d = d || new Date();
    return '' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
  }
  function shareUrl(res, code) {
    var g = gradeOf(res.total);
    var w = weakest(res, 2).map(function (x) { return x.key; });
    var q = '?s=' + encodeURIComponent(res.total) + (g ? '&g=' + encodeURIComponent(g.key) : '') +
      (w.length ? '&w=' + encodeURIComponent(w.join('.')) : '') + '&t=' + dateKey();
    if (repName(code)) q += '&ref=' + encodeURIComponent(String(code).toUpperCase());
    return location.origin + ROOT + 'diagnose/' + q;
  }
  /* 역할을 가르지 않는 문구 — 고객이 지인에게, 영업자가 고객에게 보내도 같은 문장이 읽힌다. */
  function shareMessage(res, code) {
    var c = (D.cfg && D.cfg.copy) || {};
    var g = gradeOf(res.total);
    var wk = weakest(res, 2).map(function (x) { return x.name; });
    var tpl = wk.length ? (c.shareText || '') : (c.shareTextNoWeak || c.shareText || '');
    var text = String(tpl)
      .replace(/\{score\}/g, String(res.total == null ? '-' : res.total))
      .replace(/\{grade\}/g, g ? g.label : '')
      .replace(/\{weak\}/g, wk.join(', '))
      .replace(/\(\s*\)/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    var rep = repName(code);
    if (rep) text += '\n' + String(c.shareRepLine || '담당 {name}').replace(/\{name\}/g, rep);
    return { title: c.shareTitle || '홈페이지 무료 진단 · PARIS STUDIO', text: text, url: shareUrl(res, code) };
  }
  /* 공유 링크로 들어온 화면 — 링크에 담긴 값만 읽는다. 없거나 이상하면 null. */
  function parseShared(search) {
    var q = null;
    try { q = new URLSearchParams(String(search == null ? location.search : search)); } catch (e) { return null; }
    var raw = q.get('s');
    if (raw == null || !/^\d{1,3}$/.test(String(raw))) return null;
    var s = Number(raw);
    if (!isFinite(s) || s < 0 || s > 100) return null;
    s = Math.round(s);
    var keys = ((D.cfg && D.cfg.axes) || []).map(function (a) { return a.key; });
    var w = String(q.get('w') || '').split('.').filter(function (k) { return keys.indexOf(k) >= 0; }).slice(0, 2);
    var t = String(q.get('t') || '');
    return {
      score: s,
      grade: gradeOf(s),
      weak: w.map(function (k) { var cf = axisCfgBy(k); return { key: k, name: (cf && (cf.short || cf.name)) || k }; }),
      date: /^\d{8}$/.test(t) ? t : '',
      ref: q.get('ref') || ''
    };
  }

  /* ---------- 실행 ---------- */
  function run(raw, onStep) {
    return init().then(function () {
      var n = normalizeUrl(raw);
      if (n.error) return { ok: false, reason: n.error };
      var step = onStep || null;
      function go(url, tried) {
        if (step) step(tried);
        return psi(url, D.cfg).then(function (r) {
          if (r.ok) {
            var lr = r.json.lighthouseResult;
            var res = build(lr, D.cfg);
            res.ok = true;
            res.input = n.url;
            res.finalUrl = lr.finalDisplayedUrl || lr.finalUrl || url;
            res.requested = lr.requestedUrl || url;
            res.version = (r.json.id || '') ;
            return res;
          }
          /* https 로 넣어 봤는데 문서를 못 열었으면 http 로 한 번 더 (주소에 http(s)를 안 적은 경우만) */
          if (r.reason === 'unreachable' && !tried && n.guessed && /^https:\/\//.test(url)) {
            return go(url.replace(/^https:\/\//, 'http://'), true);
          }
          return { ok: false, reason: r.reason, status: r.status, msg: r.msg, url: url };
        });
      }
      return go(n.url, false);
    });
  }

  /* ---------- 익명 카운터 (fire-and-forget) ----------
     저장하는 것: 시각(ms·일·시), 축 점수 4개(-1=못 잼), 총점, 잰 축 개수.
     저장하지 않는 것: 주소·IP·브라우저 정보·연락처. URL 은 해시도 남기지 않는다.
     실패해도 화면에는 아무 것도 띄우지 않는다. */
  function fire(doc) {
    if (!D.fb) return Promise.resolve(false);
    var base = 'https://firestore.googleapis.com/v1/projects/' + D.fb.projectId + '/databases/(default)/documents/';
    var url = base + 'diagnoses?key=' + encodeURIComponent(D.fb.apiKey);
    function enc(v) {
      if (v == null) return { nullValue: null };
      if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
      if (typeof v === 'boolean') return { booleanValue: v };
      if (typeof v === 'string') return { stringValue: v };
      var f = {}; Object.keys(v).forEach(function (k) { f[k] = enc(v[k]); }); return { mapValue: { fields: f } };
    }
    var fields = {}; Object.keys(doc).forEach(function (k) { fields[k] = enc(doc[k]); });
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: fields }), keepalive: true })
      .then(function (r) { return r.ok; }).catch(function () { return false; });
  }
  function countResult(res) {
    var now = new Date();
    var s = { mobile: -1, contact: -1, goods: -1, speed: -1 };
    (res.axes || []).forEach(function (a) { if (s[a.key] != null) s[a.key] = (a.score == null ? -1 : a.score); });
    return fire({
      schema: 1, kind: 'diag',
      atMs: now.getTime(),
      day: now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2),
      hour: now.getHours(),
      scores: s,
      total: (res.total == null ? -1 : res.total),
      measuredAxes: res.measured || 0
    });
  }
  function countCta(to) {
    var now = new Date();
    return fire({
      schema: 1, kind: 'cta', to: String(to || ''),
      atMs: now.getTime(),
      day: now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2),
      hour: now.getHours(),
      scores: { mobile: -1, contact: -1, goods: -1, speed: -1 },
      total: -1, measuredAxes: 0
    });
  }

  window.ParisDiagnose = {
    init: init, run: run, normalizeUrl: normalizeUrl, build: build,
    countResult: countResult, countCta: countCta,
    gradeOf: gradeOf, weakest: weakest, shareUrl: shareUrl, shareMessage: shareMessage,
    parseShared: parseShared, refCode: refCode, repName: repName,
    cfg: function () { return D.cfg || {}; }, site: function () { return D.site || {}; },
    esc: esc, ROOT: ROOT
  };
})();
