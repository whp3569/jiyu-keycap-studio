/* cam-ui.js - one camera/navigation view for every web surface (2026-12-04).
 *
 * The dashboard (/pos/) and any web console use the same elements and the same
 * endpoints the viewer already serves:
 *     GET <base>/cam/status    {state, age, seq, bytes, ts}
 *     GET <base>/cam/live.jpg  latest JPEG (no-store)
 *     GET <base>/nav/last      {ok, lat, lon, speed, ts, ...}
 *
 * Usage:
 *     <jv-cam data-base=""></jv-cam>            // empty base = same origin
 *     <jv-nav data-base=""></jv-nav>
 *
 * No credential, token or URL of its own lives here: the elements only read the
 * two public endpoints above and never write anything.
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
  customElements.define('jv-nav', JvNav);
})();
