/* ============================================================================
   현황판 — 공개 문서 묶어 읽기 (assets/pos/pubdocs.js)
   ----------------------------------------------------------------------------
   책임: Firestore 의 '누구나 읽는' 문서 여러 개를 한 번의 요청으로 가져온다.
   경계: 문서 안의 필드를 해석하지 않는다(해석은 페이지의 parsePub·creditFromFields 가 한다).
        로그인 토큰이 필요한 문서(pos/{ticker})는 여기로 오지 않는다 — 그건 개별 GET.

   왜: 현황판은 1분마다 종목 수만큼(pospub/brai …) 문서를 따로 받았다. 폰 LTE 에서
      요청 5개는 왕복 5번이다. Firestore REST 의 documents:batchGet 은 여러 문서를
      한 번에 돌려주고, 공개 읽기 문서에는 토큰이 필요 없다.
      https://firebase.google.com/docs/firestore/reference/rest/v1/projects.databases.documents/batchGet
      (응답 순서는 요청한 documents 순서와 같다)

   주의: documents 값은 전체 URL 이 아니라 'projects/…/documents/pospub/brai' 모양의
        리소스 이름이라야 한다. URL 을 넣으면 400 INVALID_ARGUMENT 가 온다.
   실패하면 null 을 돌려준다 — 부르는 쪽이 기존 개별 GET 으로 물러난다.
   ========================================================================== */

export function createPubDocs(ctx) {
  const C = ctx || {};
  const project = String(C.project || '');
  const docRoot = project ? 'projects/' + project + '/databases/(default)/documents' : '';
  const timeoutMs = Number(C.timeoutMs) > 0 ? Number(C.timeoutMs) : 9000;

  /* paths: ['pospub/brai', 'pospub/sls', 'pospub/hits', 'credit/est'] → { path: fields|null } */
  async function batch(paths) {
    if (!docRoot || !paths || !paths.length) return null;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      /* 주의: '…/documents:batchGet' — '/' 를 붙이면 404 다 */
      const r = await fetch('https://firestore.googleapis.com/v1/' + docRoot + ':batchGet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: ctl.signal,
        body: JSON.stringify({ documents: paths.map((p) => docRoot + '/' + p) })
      });
      if (!r.ok) return null;
      const arr = await r.json();
      if (!Array.isArray(arr)) return null;
      /* 응답 순서가 요청 순서와 다를 수 있다(실측: credit/est 가 맨 앞에 옴).
         문서 이름의 끝(예: 'pospub/brai')으로 짝을 맞춘다 — 순서를 믿고 짝지으면 값이 뒤바뀐다. */
      const out = {};
      for (const it of arr) {
        const found = it && it.found;
        const name = found && found.name ? String(found.name) : '';
        const i = name.indexOf('/documents/');
        if (i < 0) continue;
        const tail = name.slice(i + '/documents/'.length);
        if (tail) out[tail] = found.fields || null;
      }
      /* 못 찾은(지운) 문서는 null — 화면은 직전 값을 지킨다. */
      paths.forEach((p) => { if (!(p in out)) out[p] = null; });
      return out;
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return { batch };
}
