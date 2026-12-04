/* cam-ui.js - one camera/navigation view for every web surface (2026-12-04).
 *
 * The dashboard (/pos/) and any web console use the same elements and the same
 * endpoints the viewer already serves:
 *     GET <base>/cam/status    {state, age, seq, bytes, ts}
 *     GET <base>/cam/live.jpg  latest JPEG (no-store)
 *     GET <base>/nav/last      {ok, lat, lon, speed, ts, ...}
 *     GET/POST <base>/cam/ptz  {dir}                 (owner/guest only)
 *     GET/POST <base>/cam/quality {q: HD|VGA}        (owner only)
 *
 * Usage:
 *     <jv-cam data-base=""></jv-cam>            // empty base = same origin
 *     <jv-ptz data-base=""></jv-ptz>            // direction pad
 *     <jv-nav data-base=""></jv-nav>
 *
 * No credential, token or URL of its own lives here. The panel proves the
 * owner with a Firebase ID token: the page sets
 *     window.__jvFbTokenFn = async () => <idToken>
 * and the element sends it as X-JV-Firebase. Without it the server answers 403
 * and this element only shows the reason.
 */
(function () {
  if (window.customElements && customElements.get('jv-cam')) return;

  var CSS = ':host{display:block;font:12px/1.35 -apple-system,system-ui,"Apple SDGothicNeo",sans-serif;color:#1a1a1a}'
    + '.row{display:flex;gap:8px;align-items:center}'
    + '.thumb{position:relative;width:132px;height:74px;flex:0 0 auto;background:#0f1115;border-radius:6px;overflow:hidden}'
    + '.thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:none}'
    + '.ph{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#8b93a1;font-size:11px}'
    + '.meta{min-width:0;flex:1 1 auto}'
    + '.st{font-weight:700}'
    + '.dim{color:#6b7280;font-size:11px}'
    + '.ok{color:#1f7a4c}.wait{color:#8b93a1}.old{color:#9a6a00}'
    + 'a{color:inherit;text-decoration:none;border-bottom:1px solid #c9ced6}';

  var PCSS = ':host{display:block;font:12px/1.35 -apple-system,system-ui,"Apple SDGothicNeo",sans-serif;color:#1a1a1a}'
    + '.q{display:flex;align-items:center;gap:6px;color:#6b7280;font-size:11px;margin-bottom:8px}'
    + '.q b{color:#1a1a1a;font-size:12px}'
    + '.q button{min-height:30px;padding:0 10px;border:1px solid #c9ced6;border-radius:8px;background:#fff;font-size:11px;font-weight:700}'
    + '.pad{display:flex;flex-direction:column;align-items:center;gap:6px}'
    + '.mid{display:flex;gap:6px}'
    + 'button[data-ptz]{width:56px;height:48px;border:1px solid #c9ced6;border-radius:12px;background:#fff;'
    + 'color:#1a1a1a;font-size:19px;font-weight:700;line-height:1}'
    + 'button[data-ptz]:active{background:#e8eefc}'
    + '.note{margin-top:6px;color:#6b7280;font-size:11px;min-height:15px}';

  function baseOf(el) {
    var b = el.getAttribute('data-base') || '';
    return b.replace(/\/+$/, '');
  }

  function ago(sec) {
    if (sec === null || sec === undefined || isNaN(sec)) return '';
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return sec + '초 전';
    if (sec < 3600) return Math.round(sec / 60) + '분 전';
    return Math.round(sec / 3600) + '시간 전';
  }

  function fbToken() {
    try {
      if (typeof window.__jvFbTokenFn === 'function') return Promise.resolve(window.__jvFbTokenFn()).catch(function () { return ''; });
      return Promise.resolve(window.__jvFbToken || '');
    } catch (e) { return Promise.resolve(''); }
  }

  class JvCam extends HTMLElement {
    connectedCallback() {
      if (this._on) return;
      this._on = true;
      var root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>' + CSS + '</style>'
        + '<div class="row"><div class="thumb"><img alt=""><div class="ph">연결 대기</div></div>'
        + '<div class="meta"><div class="st wait">연결 대기</div><div class="dim"></div></div></div>';
      this._img = root.querySelector('img');
      this._ph = root.querySelector('.ph');
      this._st = root.querySelector('.st');
      this._dim = root.querySelector('.dim');
      this._img.addEventListener('load', function () {
        this._img.style.display = 'block';
        this._ph.style.display = 'none';
      }.bind(this));
      this._img.addEventListener('error', function () {
        this._img.style.display = 'none';
        this._ph.style.display = 'flex';
      }.bind(this));
      this._tick = this.refresh.bind(this);
      this.refresh();
      this._timer = setInterval(this._tick, 5000);
    }
    disconnectedCallback() {
      clearInterval(this._timer);
      this._on = false;
    }
    refresh() {
      var base = baseOf(this);
      var self = this;
      fetch(base + '/cam/status', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d) { self.show('wait', '연결 대기', ''); return; }
          if (d.state === 'live') {
            self.show('ok', '연결됨', (d.age ? ago(d.age) : '방금') + (d.seq ? ' · ' + d.seq + '장' : ''));
            self._img.src = base + '/cam/live.jpg?t=' + Date.now();
          } else if (d.state === 'stale') {
            self.show('old', '끊김', '마지막 ' + ago(d.age));
            self._img.src = base + '/cam/live.jpg?t=' + Date.now();
          } else {
            self.show('wait', '연결 대기', '');
            self._img.style.display = 'none';
            self._ph.style.display = 'flex';
          }
        })
        .catch(function () { self.show('wait', '연결 대기', ''); });
    }
    show(cls, text, dim) {
      this._st.className = 'st ' + cls;
      this._st.textContent = text;
      this._dim.textContent = dim || '';
    }
  }

  class JvPtz extends HTMLElement {
    connectedCallback() {
      if (this._on) return;
      this._on = true;
      var root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>' + PCSS + '</style>'
        + '<div class="q"><b>VGA</b><span>약 69MB/h</span><button type="button" data-q hidden>고화질</button></div>'
        + '<div class="pad"><button type="button" data-ptz="up" aria-label="위">↑</button>'
        + '<div class="mid"><button type="button" data-ptz="left" aria-label="왼쪽">←</button>'
        + '<button type="button" data-ptz="home" aria-label="가운데">●</button>'
        + '<button type="button" data-ptz="right" aria-label="오른쪽">→</button></div>'
        + '<button type="button" data-ptz="down" aria-label="아래">↓</button></div>'
        + '<div class="note"></div>';
      this._note = root.querySelector('.note');
      this._q = root.querySelector('.q');
      this._qb = this._q.querySelector('b');
      this._qm = this._q.querySelector('span');
      this._qbtn = this._q.querySelector('button[data-q]');
      this._pad = root.querySelector('.pad');
      var self = this;
      root.querySelectorAll('button[data-ptz]').forEach(function (b) {
        b.onclick = function () { self.move(b.dataset.ptz); };
      });
      this._qbtn.onclick = function () { self.setQ(self._qb.textContent === 'HD' ? 'VGA' : 'HD'); };
      this.who = '';
      this.refresh(true);
      /* the panel sets data-base after it reads base.json; re-read it now and then */
      var self2 = this;
      this._timer = setInterval(function () { self2.refresh(false); }, 10000);
    }
    disconnectedCallback() { clearInterval(this._timer); this._on = false; }

    headers() {
      return fbToken().then(function (t) {
        return t ? { 'X-JV-Firebase': t } : {};
      });
    }

    refresh(full) {
      var base = baseOf(this);
      var self = this;
      this.headers().then(function (h) {
        return fetch(base + '/cam/ptz', { cache: 'no-store', headers: h });
      }).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d) { self._note.textContent = '조회할 수 없습니다'; return; }
          self.who = d.who || '';
          if (!self.who) {
            self._pad.style.display = 'none';
            self._note.textContent = '로그인하면 조작할 수 있습니다 (owner·guest)';
          } else {
            self._pad.style.display = '';
            var lim = d.limits || {};
            self._note.textContent = self.who === 'guest'
              ? '한 번에 한 칸 · 분당 ' + lim.guest_per_min + '회'
              : '';
          }
          if (full) self.paintQ(d.quality || 'VGA');
          return self.headers();
        })
        .then(function (h) {
          return fetch(base + '/cam/quality', { cache: 'no-store', headers: h || {} });
        })
        .then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (q) {
          if (!q) return;
          self._canQ = !!q.can_set;
          self._qbtn.hidden = !q.can_set;
          self.paintQ(q.q, q.mb_h);
        })
        .catch(function () { self._note.textContent = '카메라 서버에 닿지 않습니다'; });
    }

    paintQ(q, mb) {
      this._qb.textContent = q;
      this._qm.textContent = '약 ' + (mb || (q === 'HD' ? 407 : 69)) + 'MB/h';
      this._qbtn.textContent = q === 'HD' ? '저화질' : '고화질';
    }

    setQ(q) {
      var base = baseOf(this);
      var self = this;
      this.headers().then(function (h) {
        h['Content-Type'] = 'application/json';
        return fetch(base + '/cam/quality', { method: 'POST', headers: h, body: JSON.stringify({ q: q }) });
      }).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d && d.ok) { self.paintQ(d.q, d.mb_h); self._note.textContent = '화질 전환 중… 몇 초 걸립니다'; } })
        .catch(function () {});
    }

    move(dir) {
      var base = baseOf(this);
      var self = this;
      this.headers().then(function (h) {
        h['Content-Type'] = 'application/json';
        return fetch(base + '/cam/ptz', {
          method: 'POST', headers: h,
          body: JSON.stringify({ dir: dir, step: 10 })
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (r.ok) { self._note.textContent = dir === 'home' ? '가운데로' : '조금 움직였습니다'; }
            else { self._note.textContent = d.why || ('조작할 수 없습니다 (' + r.status + ')'); }
          });
        });
      }).catch(function () { self._note.textContent = '서버에 닿지 않았습니다'; });
    }
  }

  class JvNav extends HTMLElement {
    connectedCallback() {
      if (this._on) return;
      this._on = true;
      var root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>' + CSS + '</style>'
        + '<div class="st wait">위치 대기</div><div class="dim"></div>'
        + '<div style="margin-top:4px"><a href="#" target="_blank" rel="noopener" hidden>지도 크게 보기</a></div>';
      this._st = root.querySelector('.st');
      this._dim = root.querySelector('.dim');
      this._a = root.querySelector('a');
      this.refresh();
      this._timer = setInterval(this.refresh.bind(this), 10000);
    }
    disconnectedCallback() { clearInterval(this._timer); this._on = false; }
    refresh() {
      var base = baseOf(this);
      var self = this;
      fetch(base + '/nav/last', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d || d.ok === false || (d.lat === undefined && d.lat === null && !d.ts)) {
            self._st.className = 'st wait';
            self._st.textContent = '위치 대기';
            self._dim.textContent = '';
            return;
          }
          var age = d.age !== undefined ? d.age : (d.ts ? (Date.now() / 1000 - d.ts) : null);
          var old = age !== null && age > 120;
          self._st.className = 'st ' + (old ? 'old' : 'ok');
          self._st.textContent = (d.speed_kmh !== undefined && d.speed_kmh !== null)
            ? (Math.round(d.speed_kmh) + ' km/h') : '위치 수신';
          var bits = [];
          if (d.lat !== undefined && d.lon !== undefined) bits.push(Number(d.lat).toFixed(5) + ', ' + Number(d.lon).toFixed(5));
          if (age !== null && age !== undefined) bits.push(ago(age) + (old ? ' · 이전 값' : ''));
          self._dim.textContent = bits.join(' · ');
          var map = d.map_url || (base + '/nav');
          self._a.href = map;
          self._a.hidden = false;
        })
        .catch(function () {
          self._st.className = 'st wait';
          self._st.textContent = '위치 대기';
        });
    }
  }

  customElements.define('jv-cam', JvCam);
  customElements.define('jv-ptz', JvPtz);
  customElements.define('jv-nav', JvNav);
})();
