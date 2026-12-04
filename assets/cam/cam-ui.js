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

  var PCSS = ':host{display:block;position:relative;font:12px/1.35 -apple-system,system-ui,"Apple SDGothicNeo",sans-serif;color:#1a1a1a}'
    + ':host(.imm){position:fixed;inset:0;z-index:2147483000;background:#000;color:#eef1f6}'
    + '.hd{display:flex;align-items:center;gap:6px;margin:0 0 6px}'
    + '.hd .who{font-size:11px;font-weight:700;color:#6b7280}'
    + '.hd .fsb{margin-left:auto;border:1px solid #c9ced6;background:#fff;color:#1a1a1a;border-radius:999px;min-height:30px;padding:0 10px;font-size:11px;font-weight:700}'
    + '.view{position:relative}'
    + '.stage{position:relative;width:100%;aspect-ratio:16/9;background:#0f1115;border-radius:8px;overflow:hidden;display:flex;align-items:center;justify-content:center}'
    + '.stage img{width:100%;height:100%;object-fit:contain;display:none}'
    + '.stage img.cover{object-fit:cover}'
    + '.stage .ph{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#8b93a1;font-size:11px}'
    + '.stage .qbadge{position:absolute;left:7px;top:7px;font-size:10px;color:#e6e9ef;background:#0f1115b8;border-radius:999px;padding:2px 7px}'
    + '.padwrap{display:flex;flex-direction:column;align-items:center;gap:5px;margin-top:6px}'
    + '.pad{position:relative;width:min(60%,150px);aspect-ratio:1;border-radius:50%;background:radial-gradient(120% 120% at 50% 20%,#f7f8fa 0%,#e9edf2 70%);border:1px solid #dfe3e8;box-shadow:inset 0 1px 0 #fff,0 6px 16px #0002}'
    + '.pad:after{content:"";position:absolute;left:50%;top:50%;width:56%;height:56%;transform:translate(-50%,-50%);border-radius:50%;border:1px solid #d9dee5}'
    + '.pb{position:absolute;width:24%;aspect-ratio:1;border:0;border-radius:50%;padding:0;display:flex;align-items:center;justify-content:center;color:#33415a;background:linear-gradient(160deg,#fff 0%,#eef1f6 100%);box-shadow:0 2px 6px #0002;touch-action:none;font-size:15px;font-weight:800}'
    + '.pb:active{background:#e2e8f2}'
    + '.pb.up{left:38%;top:6%}.pb.down{left:38%;bottom:6%}.pb.left{left:6%;top:38%}.pb.right{right:6%;top:38%}'
    + '.pb.home{left:38%;top:38%;background:#3b6fd4;color:#fff}'
    + '.line{display:flex;align-items:center;gap:5px;flex-wrap:wrap;justify-content:center;font-size:10.5px;color:#6b7280}'
    + '.line button{border:1px solid #c9ced6;background:#fff;border-radius:999px;min-height:28px;padding:0 9px;font-size:10.5px;font-weight:700;color:#1a1a1a}'
    + '.note{min-height:14px;font-size:10.5px;color:#6b7280;text-align:center}'
    + '.lock{display:none;gap:5px;margin:6px 0 0;align-items:center;justify-content:center}'
    + '.lock.on{display:flex}'
    + '.lock input{width:92px;min-height:30px;border:1px solid #c9ced6;border-radius:8px;padding:0 8px;font-size:12px}'
    + '.lock button{min-height:30px;border:0;border-radius:8px;background:#1b1f27;color:#fff;font-size:11px;font-weight:700;padding:0 10px}'
    + '.ib{display:none}'
    + ':host(.imm) .ib{display:flex;position:fixed;top:calc(8px + env(safe-area-inset-top));right:calc(8px + env(safe-area-inset-right));gap:6px;z-index:2147483001}'
    + ':host(.imm) .ib button{border:1px solid #ffffff33;background:#000000a6;color:#fff;border-radius:999px;min-height:38px;padding:0 13px;font-size:12px;font-weight:700;backdrop-filter:blur(6px)}'
    + ':host(.imm) .hd{display:none}'
    + ':host(.imm) .view{position:fixed;inset:0}'
    + ':host(.imm) .stage{position:fixed;inset:0;aspect-ratio:auto;border-radius:0}'
    + ':host(.imm) .stage .qbadge{top:calc(8px + env(safe-area-inset-top));left:calc(8px + env(safe-area-inset-left))}'
    + ':host(.imm) .padwrap{position:fixed;right:calc(8px + env(safe-area-inset-right));bottom:calc(8px + env(safe-area-inset-bottom));margin:0;z-index:2147483001;opacity:0;pointer-events:none;transition:opacity .18s}'
    + ':host(.imm.ctl) .padwrap{opacity:1;pointer-events:auto}'
    + ':host(.imm) .pad{width:min(48vh,40vw,240px);background:radial-gradient(120% 120% at 50% 20%,#171c24e0 0%,#0f131ae0 70%);border-color:#ffffff26;backdrop-filter:blur(3px)}'
    + ':host(.imm) .pb{color:#dfe6f2;background:linear-gradient(160deg,#232a36d9 0%,#161b23d9 100%)}'
    + ':host(.imm) .pb.home{background:#3b6fd4;color:#fff}'
    + ':host(.imm) .line{position:fixed;left:calc(8px + env(safe-area-inset-left));bottom:calc(8px + env(safe-area-inset-bottom));z-index:2147483001;background:#0f1115cc;border:1px solid #ffffff1f;border-radius:999px;padding:4px 7px;color:#cfd5df}'
    + ':host(.imm) .line button{background:#1b2029;color:#fff;border-color:#ffffff26}'
    + ':host(.imm) .note{display:none}'
    + ':host(.land) .stage{aspect-ratio:auto;height:min(52vh,320px)}'
    + ':host(.land) .padwrap{position:absolute;right:6px;bottom:6px;margin:0;z-index:3}'
    + ':host(.land) .pad{width:min(46vh,34vw,150px);background:radial-gradient(120% 120% at 50% 20%,#0f131ae6 0%,#0b0d11e6 70%);border-color:#ffffff26}'
    + ':host(.land) .pb{color:#dfe6f2;background:linear-gradient(160deg,#232a36d9 0%,#161b23d9 100%)}'
    + ':host(.land) .line{position:absolute;left:6px;bottom:6px;background:#0f1115c9;border-radius:999px;padding:4px 7px;color:#cfd5df}'
    + ':host(.land) .line button{background:#1b2029;color:#fff;border-color:#ffffff26}';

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
        + '<div class="hd"><span class="who">카메라 조작</span>'
        + '<button type="button" class="fsb">전체 화면</button></div>'
        + '<div class="view"><div class="stage"><img alt="차 안 카메라">'
        + '<div class="ph">연결 대기</div><div class="qbadge">VGA · 69MB/h</div></div>'
        + '<div class="padwrap"><div class="pad">'
        + '<button type="button" class="pb up" data-ptz="up" aria-label="위">↑</button>'
        + '<button type="button" class="pb left" data-ptz="left" aria-label="왼쪽">←</button>'
        + '<button type="button" class="pb home" data-ptz="home" aria-label="가운데">●</button>'
        + '<button type="button" class="pb right" data-ptz="right" aria-label="오른쪽">→</button>'
        + '<button type="button" class="pb down" data-ptz="down" aria-label="아래">↓</button>'
        + '</div>'
        + '<div class="line"><span class="qq">VGA · 약 69MB/h</span>'
        + '<button type="button" class="qbtn" hidden>고화질</button></div>'
        + '<div class="note"></div>'
        + '<div class="lock"><input type="password" inputmode="numeric" autocomplete="current-password" placeholder="비밀번호">'
        + '<button type="button" class="lok">열기</button></div>'
        + '</div></div>'
        + '<div class="ib"><button type="button" class="fit">채우기</button>'
        + '<button type="button" class="exit">나가기</button></div>';
      this._img = root.querySelector('.stage img');
      this._ph = root.querySelector('.ph');
      this._qbadge = root.querySelector('.qbadge');
      this._qq = root.querySelector('.qq');
      this._qbtn = root.querySelector('.qbtn');
      this._note = root.querySelector('.note');
      this._padwrap = root.querySelector('.padwrap');
      this._pad = root.querySelector('.pad');
      this._lock = root.querySelector('.lock');
      this._lockpw = root.querySelector('.lock input');
      this._stage = root.querySelector('.stage');
      this._fsb = root.querySelector('.fsb');
      this._fit = root.querySelector('.fit');
      var self = this;

      this._img.addEventListener('load', function () {
        self._img.style.display = 'block';
        self._ph.style.display = 'none';
      });

      /* direction buttons: tap = one step, press and hold = repeat (same as /ptz) */
      this._hold = null;
      root.querySelectorAll('.pb').forEach(function (b) {
        b.addEventListener('pointerdown', function (ev) {
          if (self._hold) return;
          ev.preventDefault();
          self.move(b.getAttribute('data-ptz'));
          self.showCtl();
          self._hold = setInterval(function () { self.move(b.getAttribute('data-ptz'), true); }, 1200);
        });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) {
          b.addEventListener(n, function () { clearInterval(self._hold); self._hold = null; });
        });
        b.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
      });

      this._fsb.onclick = function () { self.isImm() ? self.exitImm() : self.enterImm(); };
      root.querySelector('.exit').onclick = function () { self.exitImm(); };
      this._fit.onclick = function () {
        self._fitOn = !self._fitOn;
        self._img.classList.toggle('cover', self._fitOn);
        self._fit.textContent = self._fitOn ? '맞춤' : '채우기';
      };
      this._qbtn.onclick = function () { self.setQ(self._qbadge.textContent.indexOf('HD') === 0 ? 'VGA' : 'HD'); };
      root.querySelector('.lok').onclick = function () { self.unlock(); };

      /* a short tap on the video shows the controls for a few seconds */
      this._stage.addEventListener('pointerdown', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.pb,button')) return;
        self.showCtl();
      });

      this._fsc = function () { if (!document.fullscreenElement && !document.webkitFullscreenElement) self.exitImm(true); };
      document.addEventListener('fullscreenchange', this._fsc);
      document.addEventListener('webkitfullscreenchange', this._fsc);
      this._mq = window.matchMedia ? window.matchMedia('(orientation:landscape)') : null;
      this._orient = function () { self.classList.toggle('land', !!(self._mq && self._mq.matches)); };
      if (this._mq) {
        try { this._mq.addEventListener('change', this._orient); }
        catch (e) { try { this._mq.addListener(this._orient); } catch (er) {} }
      }
      this._orient();
      this._owner = false;
      this.refresh(true);
      this._timer = setInterval(function () { self.refresh(false); }, 5000);
      this._pt = setInterval(function () { self.loadPtz(); }, 15000);
    }
    disconnectedCallback() {
      clearInterval(this._timer);
      clearInterval(this._pt);
      clearInterval(this._hold);
      document.removeEventListener('fullscreenchange', this._fsc);
      document.removeEventListener('webkitfullscreenchange', this._fsc);
      if (this._mq) {
        try { this._mq.removeEventListener('change', this._orient); }
        catch (e) { try { this._mq.removeListener(this._orient); } catch (er) {} }
      }
      this._on = false;
    }

    /* ---- immersion / fullscreen ---- */
    isImm() { return this.classList.contains('imm'); }
    showCtl() {
      if (!this.isImm()) return;
      var self = this;
      this.classList.add('ctl');
      clearTimeout(this._ctlT);
      this._ctlT = setTimeout(function () { self.classList.remove('ctl'); }, 6000);
    }
    enterImm() {
      var self = this;
      this.classList.add('imm');
      this.showCtl();
      this.pull();
      var rf = this.requestFullscreen || this.webkitRequestFullscreen;
      if (rf) {
        try {
          var p = rf.call(this);
          if (p && p.catch) p.catch(function () {});
        } catch (e) {}
      }
    }
    exitImm(quiet) {
      this.classList.remove('imm');
      this.classList.remove('ctl');
      if (!quiet) {
        try {
          if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
          else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
        } catch (e) {}
      }
    }

    /* ---- live frame + status ---- */
    headers() {
      return fbToken().then(function (t) {
        var h = {};
        if (t) h['X-JV-Firebase'] = t;
        var k = '';
        try { k = sessionStorage.getItem('jv_ptz_lock') || ''; } catch (e) {}
        if (k) h['X-JV-Lock'] = k;
        return h;
      });
    }
    pull() {
      if (!this._on) return;
      this._img.src = baseOf(this) + '/cam/live.jpg?t=' + Date.now();
    }
    refresh(full) {
      var base = baseOf(this);
      var self = this;
      fetch(base + '/cam/status', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d) { self._ph.style.display = 'flex'; self._ph.textContent = '연결 대기'; return; }
          if (d.state === 'live' || d.state === 'stale') {
            if (self._owner) { self._ph.style.display = 'none'; self.pull(); }
            else { self._ph.style.display = 'flex'; self._ph.textContent = '본인 확인 후 영상이 나옵니다'; }
          } else {
            self._ph.style.display = 'flex';
            self._ph.textContent = '연결 대기';
          }
        })
        .catch(function () {});
      if (full) this.loadPtz();
    }
    loadPtz() {
      var base = baseOf(this);
      var self = this;
      this.headers().then(function (h) {
        return fetch(base + '/cam/ptz', { cache: 'no-store', headers: h });
      }).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d) { self._note.textContent = '조회할 수 없습니다'; return; }
          self.who = d.who || '';
          self._owner = !!self.who;
          if (self._owner) { self.refresh(false); }
          if (!self.who) {
            self._note.textContent = '로그인하면 조작할 수 있습니다 (owner·guest)';
          } else {
            var lim = d.limits || {};
            self._note.textContent = self.who === 'guest'
              ? '한 번에 한 칸 · 분당 ' + lim.guest_per_min + '회'
              : '';
          }
          var k = '';
          try { k = sessionStorage.getItem('jv_ptz_lock') || ''; } catch (e) {}
          self._lock.classList.toggle('on', !!(d.lock && !k));
          return self.headers();
        })
        .then(function (h) { return fetch(base + '/cam/quality', { cache: 'no-store', headers: h || {} }); })
        .then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (q) {
          if (!q) return;
          self._canQ = !!q.can_set;
          self._qbtn.hidden = !q.can_set;
          self.paintQ(q.q, q.mb_h);
        })
        .catch(function () { self._note.textContent = '카메라 서버에 닿지 않습니다'; });
    }
    unlock() {
      var base = baseOf(this);
      var self = this;
      var pw = (this._lockpw && this._lockpw.value) || '';
      this.headers().then(function (h) {
        h['Content-Type'] = 'application/json';
        return fetch(base + '/cam/ptz/unlock', { method: 'POST', headers: h, body: JSON.stringify({ pw: pw }) });
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.ok && d.ok) {
          try { sessionStorage.setItem('jv_ptz_lock', d.key || ''); } catch (e) {}
          self._lock.classList.remove('on');
          self.loadPtz();
        } else {
          self._note.textContent = d.why || '비밀번호가 맞지 않습니다';
        }
      }); }).catch(function () { self._note.textContent = '서버에 닿지 않았습니다'; });
    }
    paintQ(q, mb) {
      q = q || 'VGA';
      this._qbadge.textContent = q + ' · 약 ' + (mb || (q === 'HD' ? 407 : 69)) + 'MB/h';
      this._qq.textContent = q + ' · 약 ' + (mb || (q === 'HD' ? 407 : 69)) + 'MB/h';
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
    move(dir, quiet) {
      var base = baseOf(this);
      var self = this;
      this.headers().then(function (h) {
        h['Content-Type'] = 'application/json';
        return fetch(base + '/cam/ptz', {
          method: 'POST', headers: h,
          body: JSON.stringify({ dir: dir, step: 10 })
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (r.ok) { if (!quiet) self._note.textContent = dir === 'home' ? '가운데로' : '조금 움직였습니다'; }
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
