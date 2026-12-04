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
    + ':host(.imm) .line button{background:#1b2029;color:#fff;border-color:#ffffff26}'
    /* STATCHIP-CSS 2026-12-04 */
    + '.sibar{display:flex;align-items:center;gap:6px;font-size:10.5px;line-height:1.3;color:#6b7280;margin:0 0 4px}'
    + '.sibar .t{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.sibar button{margin-left:auto;flex:0 0 auto;border:1px solid #c9ced6;background:#fff;color:#1a1a1a;'
    + 'border-radius:999px;min-height:22px;padding:0 8px;font-size:10px;font-weight:700}'
    + '.simodes{display:flex;gap:4px;margin:0 0 3px;overflow-x:auto;flex-wrap:wrap}'
    + '.simodes button{flex:0 0 auto;border:1px solid #c9ced6;background:#fff;color:#1a1a1a;border-radius:999px;'
    + 'min-height:24px;padding:0 8px;font-size:10px;font-weight:700;white-space:nowrap}'
    + '.simodes button.on{background:#1b3f86;border-color:#2b4f96;color:#fff}'
    + '.simodes button .bdg{font-weight:800;opacity:.85}'
    + '.simodes button .bdg.rec{color:#1c7a45}'
    + '.simodes button.on .bdg.rec{color:#bfffd6}'
    + '.simodes button.off{opacity:.45;border-style:dashed;color:#6b7280}'
    + '.sirank{font-size:10px;color:#6b7280;margin:0 0 3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.sirank.warn{color:#b45309}'
    + '.sibox .rk{display:flex;gap:8px;align-items:baseline;border-top:1px solid #eef0f3;padding:6px 0}'
    + '.sibox .rk:first-of-type{border-top:0}'
    + '.sibox .rk .rn{flex:0 0 14px;font-size:10.5px;font-weight:800;color:#1c7a45}'
    + '.sibox .rk .rt{font-size:11.5px;font-weight:700;min-width:0}'
    + '.sibox .rk .rt em{font-style:normal;color:#1c7a45;font-weight:800}'
    + '.sibox .rk .rs{display:block;font-size:10px;color:#8b93a1;font-weight:400;line-height:1.4;margin-top:2px}'
    + '.siprobe{font-size:10px;color:#6b7280;margin:0 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.sis{display:none;position:fixed;inset:0;z-index:2147483002;background:#0b0d11b3}'
    + '.sis.on{display:block}'
    + '.sibox{position:fixed;left:0;right:0;bottom:0;max-height:78vh;overflow-y:auto;background:#fff;color:#1a1a1a;'
    + 'border-radius:16px 16px 0 0;padding:12px 14px calc(16px + env(safe-area-inset-bottom));z-index:2147483003}'
    + '.sibox h4{margin:0 0 8px;font-size:13px}'
    + '.sibox .x{float:right;border:1px solid #c9ced6;background:#fff;border-radius:999px;min-height:26px;padding:0 10px;font-size:10.5px;font-weight:700}'
    + '.sibox .sec{font-size:10.5px;font-weight:800;color:#8b93a1;margin:10px 0 2px}'
    + '.sibox .r{display:flex;gap:8px;align-items:baseline;border-top:1px solid #eef0f3;padding:5px 0}'
    + '.sibox .r:first-of-type{border-top:0}'
    + '.sibox .k{flex:0 0 82px;font-size:11px;color:#8b93a1}'
    + '.sibox .v{font-size:11.5px;font-weight:700;word-break:break-word}'
    + '.sibox .n{font-size:10px;color:#8b93a1;line-height:1.45;margin-top:6px}'
    + ':host(.imm) .sibar,:host(.imm) .simodes,:host(.imm) .siprobe,:host(.imm) .sirank{display:none}'
    + '.stage video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;display:none}'
    + '.stage video.on{display:block}';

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
        + '<div class="hd"><span class="who"></span>'
        + '<button type="button" class="fsb">전체 화면</button></div>'
        + '<div class="sibar"><span class="t">코덱·용량 확인 중…</span><button type="button" class="simore">ⓘ 상세</button></div>'
        + '<div class="simodes"><button type="button" data-codec="h264-orig" title="1080p 15fps · 회선 94MB/h(실측) · 재인코딩 없음">H.264 원본 <span class="bdg rec">(추천)</span></button>'
        + '<button type="button" data-codec="jpeg-vga" title="640×360 2fps · 받는 양 111~127MB/h(실측) · 어디서나 재생">JPEG VGA</button>'
        + '<button type="button" data-codec="jpeg-hd" title="1280×720 2fps · 받는 양 281~362MB/h(실측)">JPEG HD</button>'
        + '<button type="button" data-codec="h264-900" class="off" data-off="1" title="서버 재인코딩 기능이 아직 없습니다">H.264 900k <span class="bdg">(준비 중)</span></button></div>'
        + '<div class="sirank">1순위 · H.264 원본 (추천) · 1080p 15fps · 회선 94MB/h 실측</div>'
        + '<div class="siprobe">방식을 눌러 이 기기에서 잰 값을 보세요</div>'
        + '<div class="view"><div class="stage"><img alt="차 안 카메라"><video playsinline muted autoplay></video>'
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
        + '<button type="button" class="exit">나가기</button></div>'
        + '<div class="sis"><div class="sibox"><h4>스트림 · 용량 · 트래픽 <button type="button" class="six">닫기</button></h4>'
        + '<div class="sec">서버 저장 공간</div>'
        + '<div class="r"><span class="k">자비스 서버</span><span class="v sia">—</span></div>'
        + '<div class="r"><span class="k">베이비 서버</span><span class="v sib">—</span></div>'
        + '<div class="sec">화질 순위 (내 판단)</div>'
        + '<div class="rk"><span class="rn">1</span><span class="rt">H.264 원본 <em>(추천)</em><span class="rs">1080p 15fps · 회선 94MB/h(실측) · 지연 0.4초 · 재인코딩 없음 · 아이폰 사파리 재생 확인 필요</span></span></div>'
        + '<div class="rk"><span class="rn">2</span><span class="rt">JPEG VGA<span class="rs">640×360 2fps · 받는 양 111~127MB/h(실측) · 지연 약 0.9초 · 어디서나 재생</span></span></div>'
        + '<div class="rk"><span class="rn">3</span><span class="rt">JPEG HD<span class="rs">1280×720 2fps · 받는 양 281~362MB/h(실측, VGA의 3~4배) · 지연 약 2.6초</span></span></div>'
        + '<div class="rk"><span class="rn">4</span><span class="rt">H.264 900k (준비 중)<span class="rs">서버 재인코딩 기능이 아직 없음 · 지금은 켤 수 없음</span></span></div>'
        + '<div class="sec">지금 스트림</div>'
        + '<div class="r"><span class="k">코덱</span><span class="v sic">—</span></div>'
        + '<div class="r"><span class="k">해상도 · fps</span><span class="v sid">—</span></div>'
        + '<div class="r"><span class="k">비트레이트</span><span class="v sie">—</span></div>'
        + '<div class="sec">카메라 회선 사용량 (실측 수신 바이트)</div>'
        + '<div class="r"><span class="k">최근 1시간</span><span class="v sif">—</span></div>'
        + '<div class="r"><span class="k">오늘 누적</span><span class="v sig">—</span></div>'
        + '<div class="r"><span class="k">시간당 평균</span><span class="v sih">—</span></div>'
        + '<div class="r"><span class="k">하루 환산</span><span class="v sii">—</span></div>'
        + '<div class="sec">시청자 송출 (서버가 밖으로 보낸 바이트)</div>'
        + '<div class="r"><span class="k">최근 1시간</span><span class="v sij">—</span></div>'
        + '<div class="r"><span class="k">오늘 누적</span><span class="v sik">—</span></div>'
        + '<div class="r"><span class="k">시간당 평균</span><span class="v sil">—</span></div>'
        + '<div class="n siN">—</div>'
        + '<div class="n">회선 값은 카메라가 클라우드로 올린 스트림을 이 서버가 실제로 받은 바이트입니다(추정 아님). 10초마다 새로 읽습니다.</div>'
        + '</div></div>';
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
      this._vid = root.querySelector('.stage video');
      this._si = { bar: root.querySelector('.sibar .t'), more: root.querySelector('.simore'),
        sheet: root.querySelector('.sis'), close: root.querySelector('.six'),
        modes: root.querySelector('.simodes'), probe: root.querySelector('.siprobe'),
        rank: root.querySelector('.sirank'),
        a: root.querySelector('.sia'), b: root.querySelector('.sib'), c: root.querySelector('.sic'),
        d: root.querySelector('.sid'), e: root.querySelector('.sie'), f: root.querySelector('.sif'),
        g: root.querySelector('.sig'), h: root.querySelector('.sih'), i: root.querySelector('.sii'),
        j: root.querySelector('.sij'), k: root.querySelector('.sik'), l: root.querySelector('.sil'),
        n: root.querySelector('.siN') };
      var self = this;

      /* STATCHIP : the small line, the sheet and the codec row (measured values only) */
      this._siInfo = null; this._siFrames = []; this._siFirst = 0; this._siReady = 0;
      this._siHot = -1e9; this._siClick = (window.performance || Date).now();
      /* CODECRANK : ranking + ready state come from cam/codec-status.json via /cam/info;
         this list is only the first paint before that answer. */
      this._siModes = [
        { id: 'h264-orig', label: 'H.264 원본', badge: '추천', enabled: true, rank: 1, facts: '1080p 15fps · 회선 94MB/h · 사파리 확인 필요' },
        { id: 'jpeg-vga', label: 'JPEG VGA', enabled: true, rank: 2, facts: '640×360 2fps · 111~127MB/h' },
        { id: 'jpeg-hd', label: 'JPEG HD', enabled: true, rank: 3, facts: '1280×720 2fps · 281~362MB/h' },
        { id: 'h264-900', label: 'H.264 900k', badge: '준비 중', enabled: false, rank: 4,
          why: '아직 서버에 이 화질을 만드는 기능이 없습니다', facts: '서버 재인코딩 아직 없음' }
      ];
      this._siSig = ''; this._siNotice = '';
      this._siMode = null; this._siPrev = 'jpeg-vga';
      try {
        this._siMode = localStorage.getItem('jv_codec');
        if (this._siMode && localStorage.getItem('jv_codec_src') !== 'user') this._siMode = null;
      } catch (e) {}
      if (!this._siMode) this._siMode = this._siDefault();
      if (this._siMode.indexOf('jpeg') === 0) this._siPrev = this._siMode;
      this._siMark();
      this._si.more.onclick = function () { self._siShow(self._si.sheet.className.indexOf('on') < 0); };
      this._si.close.onclick = function () { self._siShow(false); };
      this._si.sheet.onclick = function (ev) { if (ev.target === self._si.sheet) self._siShow(false); };
      this._siBind();
      this._img.addEventListener('load', function () { if (self._siMode.indexOf('jpeg') === 0) self._siFrame(); });
      this._siTimer = setInterval(function () { self._siFetch(); }, 10000);
      this._siProbeTimer = setInterval(function () { self._siProbe(); }, 1000);
      this._siFetch();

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
    /* ---- STATCHIP : numbers, codec test row ---- */
    _siTxt(el, v) { if (el) el.textContent = v; }
    _siMb(n) { return (n === null || n === undefined) ? '—' : (n >= 1024 ? (n / 1024).toFixed(2) + ' GB' : n.toFixed(1) + ' MB'); }
    _siDisk(d) { return d ? (d.name + ' ' + Math.round(d.used_gb) + '/' + Math.round(d.total_gb) + 'GB · 여유 ' + Math.round(d.free_pct) + '%') : '—'; }
    /* CAMDEF 2026-12-04 : the iPhone kept opening on JPEG because the HLS playlist
       had no EXT-X-MAP and the automatic fallback was remembered forever.  A mode
       the viewer picked is kept; an automatic fallback lasts 10 minutes; a browser
       that cannot play HLS itself (desktop Chrome) opens on JPEG HD. */
    _siNative() {
      var v = this._vid;
      try { return !!(v && v.canPlayType && (v.canPlayType('application/vnd.apple.mpegurl') || v.canPlayType('application/x-mpegURL'))); } catch (e) { return false; }
    }
    _siFailAge() {
      try {
        var at = Number(localStorage.getItem('jv_h264_noplay_at') || 0);
        if (localStorage.getItem('jv_h264_noplay') !== '1' || !at) return Infinity;
        return Date.now() - at;
      } catch (e) { return Infinity; }
    }
    _siDefault() {
      if (this._siFailAge() < 600000) return 'jpeg-vga';
      return this._siNative() ? 'h264-orig' : 'jpeg-vga';   /* rank 2 on a browser that cannot play H.264 */
    }
    _siUser(k) { try { localStorage.setItem('jv_codec', k); localStorage.setItem('jv_codec_src', 'user'); } catch (e) {} }
    _siCfg(id) { for (var i = 0; i < this._siModes.length; i++) if (this._siModes[i].id === id) return this._siModes[i]; return null; }
    _siEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    _siBind() {
      var self = this;
      this._si.modes.querySelectorAll('button').forEach(function (b) {
        b.onclick = function () {
          self._siNotice = ''; self._siHot = (window.performance || Date).now();
          self._siApply(b.getAttribute('data-codec'), true);
        };
      });
    }
    /* order, labels and ready state all come from the served config */
    _siApplyModes(list) {
      if (!list || !list.length) return;
      var sig = JSON.stringify(list);
      if (sig === this._siSig) return;
      this._siSig = sig; this._siModes = list;
      var recId = this._siNative() ? 'h264-orig' : 'jpeg-vga';
      var h = '';
      for (var i = 0; i < list.length; i++) {
        var m = list[i], off = (m.enabled === false), badge = m.badge;
        if (m.id === recId) badge = '추천';
        else if (badge === '추천') badge = '';
        h += '<button type="button" data-codec="' + this._siEsc(m.id) + '"' + (off ? ' class="off" data-off="1"' : '')
          + '>' + this._siEsc(m.label) + (badge ? ' <span class="bdg' + (badge === '추천' ? ' rec' : '') + '">(' + this._siEsc(badge) + ')</span>' : '')
          + '</button>';
      }
      this._si.modes.innerHTML = h;
      this._siBind();
      this._siMark();
    }
    /* one line under the row: the selected mode's rank + reason, or a notice */
    _siRankPaint() {
      var el = this._si && this._si.rank; if (!el || !this._siMode) return;
      if (this._siNotice) { el.textContent = this._siNotice; el.className = 'sirank warn'; return; }
      el.className = 'sirank';
      var c = this._siCfg(this._siMode) || {};
      var facts = c.facts || '';
      /* once H.264 actually plays on this device, the '사파리 확인 필요' caveat no longer applies */
      if (this._siMode.indexOf('h264') === 0 && this._siFrames.length > 0) facts = facts.replace(/ ?·? ?사파리 재생 확인 필요/, '');
      el.textContent = (c.rank ? c.rank + '순위 · ' : '') + (c.label || this._siMode)
        + (c.badge ? ' (' + c.badge + ')' : '') + (facts ? ' · ' + facts : '');
    }
    /* H.264 would not play here: back to the JPEG stream, say so in one line,
       and leave the camera on VGA for the next viewer. */
    _siFallbackVga(kind) {
      try { this._vid.pause(); this._vid.removeAttribute('src'); this._vid.load(); } catch (e) {}
      this._vid.classList.remove('on');
      this._img.style.display = '';
      var back = (this._siPrev && this._siPrev.indexOf('jpeg') === 0) ? this._siPrev : 'jpeg-vga';
      this._siMode = back;
      try { localStorage.setItem('jv_h264_noplay', '1'); localStorage.setItem('jv_h264_noplay_at', String(Date.now())); } catch (e) {}
      var name = (back === 'jpeg-hd') ? 'JPEG HD' : 'JPEG VGA';
      this._siNotice = (kind === 'server')
        ? ('H.264 영상을 서버가 만들지 못하고 있습니다 · ' + name + '로 보는 중')
        : ('H.264 원본은 이 기기에서 재생되지 않았습니다 · ' + name + '로 되돌렸습니다');
      this._siHot = (window.performance || Date).now();
      this._siMark(); this._siRankPaint(); this._siDrive(); this.pull();
    }
    _siMark() {
      var self = this;
      if (!this._si || !this._si.modes) return;
      this._si.modes.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('on', b.getAttribute('data-codec') === self._siMode);
      });
      this._siRankPaint();
    }
    _siFrame() {
      var t = (window.performance || Date).now();
      this._siFrames.push(t);
      if (this._siFrames.length > 400) this._siFrames.shift();
      if (!this._siFirst) { this._siFirst = t; this._siReady = Math.max(1, Math.round(t - this._siClick)); }
    }
    _siPaint(d) {
      this._siInfo = d;
      if (d && d.modes) this._siApplyModes(d.modes);
      var c = d.codec || {}, del = d.deliver || {}, t = d.traffic || {}, b = d.baby || {};
      var codec = c.known ? c.label : '코덱 알 수 없음';
      var free = (d.disk && d.disk[0]) ? (' · 여유 ' + Math.round(d.disk[0].free_pct) + '%') : '';
      this._siTxt(this._si.bar, codec + ' · ' + (del.quality || 'VGA') + ' JPEG' + free);
      if (!this._siBooted) {                     /* first answer: saved choice, else rank 1 */
        this._siBooted = true;
        if (this._siMode.indexOf('h264') === 0) this._siApply(this._siMode);
        else if ((this._siMode === 'jpeg-hd' ? 'HD' : 'VGA') !== (del.quality || 'VGA')) this._siApply(this._siMode);
        else { this._siPrev = this._siMode; this._siMark(); }
      }
      this._siTxt(this._si.a, this._siDisk((d.disk || [])[0]));
      this._siTxt(this._si.b, (b.ok && b.disk && b.disk[0]) ? (this._siDisk(b.disk[0]) + (b.at ? ' · ' + b.at : '') + (b.stale ? ' (값 지연)' : '')) : ('연결 안 됨' + (b.why ? ' (' + b.why + ')' : '')));
      this._siTxt(this._si.c, c.known ? (c.label + (c.avc ? ' · ' + c.avc : '') + (c.width ? ' · ' + c.width + '×' + c.height + ' ' + c.fps + 'fps 원본' : '')) : '알 수 없음');
      this._siTxt(this._si.d, (del.wh ? del.wh[0] + '×' + del.wh[1] : '—') + ' · ' + (del.fps !== null && del.fps !== undefined ? del.fps + 'fps' : '—') + ' · ' + (del.quality || 'VGA') + ' JPEG');
      this._siTxt(this._si.e, (del.kbps !== null && del.kbps !== undefined ? del.kbps + ' kbps · ' + del.mb_h + ' MB/h' : '—'));
      this._siTxt(this._si.f, this._siMb(t.in_1h_mb));
      this._siTxt(this._si.g, this._siMb(t.in_day_mb));
      this._siTxt(this._si.h, (t.in_rate_mbh !== null && t.in_rate_mbh !== undefined) ? t.in_rate_mbh + ' MB/h' : '—');
      this._siTxt(this._si.i, (t.in_day_gb !== null && t.in_day_gb !== undefined) ? '약 ' + t.in_day_gb + ' GB (추정)' : '—');
      this._siTxt(this._si.j, this._siMb(t.out_1h_mb));
      this._siTxt(this._si.k, this._siMb(t.out_day_mb));
      this._siTxt(this._si.l, (t.out_rate_mbh !== null && t.out_rate_mbh !== undefined) ? t.out_rate_mbh + ' MB/h' : '—');
      var nowMb = (del.mb_h !== null && del.mb_h !== undefined) ? del.mb_h : null;
      var src = (t.in_rate_mbh !== null && t.in_rate_mbh !== undefined) ? t.in_rate_mbh + 'MB/h' : '—';
      this._siTxt(this._si.n, '비교 · 지금 받는 양 ' + (nowMb !== null ? nowMb + 'MB/h (JPEG ' + (del.quality || 'VGA') + ')' : '—')
        + ' · 카메라 회선(원본 H.264) ' + src
        + (nowMb !== null ? ((del.quality === 'HD') ? ' · VGA로 바꾸면 약 ' + (nowMb / 4).toFixed(0) + 'MB/h (1/4 추정)' : ' · HD로 바꾸면 약 ' + (nowMb * 4).toFixed(0) + 'MB/h (4배 추정)') : '')
        + ' · H.264 원본은 재인코딩 없이 회선 ' + src + ', 화면 15fps');
    }
    _siProbe() {
      if (!this._si || !this._si.probe) return;
      var now = (window.performance || Date).now();
      var win = this._siFrames.filter(function (x) { return now - x < 10000; });
      var fps = '—', mx = '—', st = '—';
      if (win.length > 1) {
        var span = (win[win.length - 1] - win[0]) / 1000;
        fps = ((win.length - 1) / Math.max(0.5, span)).toFixed(1);
        var m = 0, n = 0;
        for (var i = 1; i < win.length; i++) { var g = win[i] - win[i - 1]; if (g > m) m = g; if (g > 400) n++; }
        mx = Math.round(m) + 'ms'; st = String(n);
      }
      var LAB = { 'jpeg-vga': 'JPEG VGA', 'jpeg-hd': 'JPEG HD', 'h264-orig': 'H.264 원본', 'h264-900': 'H.264 900k' };
      var lat = '—';
      if (this._siMode.indexOf('h264') === 0) lat = (this._siAge !== undefined && this._siAge !== null) ? (this._siAge + 0.6).toFixed(1) + '초' : '측정 중';
      else if (this._siInfo && this._siInfo.deliver && this._siInfo.deliver.age !== null && this._siInfo.deliver.age !== undefined) lat = (this._siInfo.deliver.age + 0.4).toFixed(1) + '초';
      this._si.probe.textContent = LAB[this._siMode] + ' · ' + fps + 'fps · 첫 화면 '
        + (this._siReady ? (this._siReady / 1000).toFixed(1) + '초' : '—') + ' · 0.4초↑ 간격 ' + st + '회(최대 ' + mx + ') · 지연 ≈' + lat;
      this._siRankPaint();
    }
    _siDrive() {
      var self = this;
      if (this._siDrv) { clearInterval(this._siDrv); this._siDrv = null; }
      if (this._siMode.indexOf('jpeg') !== 0) return;
      this._siDrv = setInterval(function () {
        var now = (window.performance || Date).now();
        if (now - self._siHot >= 180000) return;    /* outside a test the 5 s poll runs */
        self.pull();
      }, 600);
    }
    _siShow(on) {
      if (!this._si) return;
      this._si.sheet.classList.toggle('on', on);
      this._si.more.textContent = on ? '닫기' : 'ⓘ 상세';
      if (on) this._siFetch();
    }
    _siFetch() {
      var self = this, base = baseOf(this);
      if (this._siBusy) return;
      this._siBusy = true;
      fetch(base + '/cam/info', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (d) { if (d && d.ok) self._siPaint(d); })
        .catch(function () { if (!self._siInfo) self._siTxt(self._si.bar, '정보 못 읽음'); })
        .then(function () { self._siBusy = false; });
      if (this._siMode.indexOf('h264') === 0 && this._siInfo && this._siInfo.h264 && this._siInfo.h264.stats) {
        fetch(this._siInfo.h264.stats, { cache: 'no-store' }).then(function (r) { return r.json(); })
          .then(function (d) { if (d && d.hls_age !== null && d.hls_age !== undefined) self._siAge = Number(d.hls_age); })
          .catch(function () {});
      }
    }
    _siApply(m, byUser) {
      var self = this, base = baseOf(this);
      var LAB = { 'jpeg-vga': 'JPEG VGA', 'jpeg-hd': 'JPEG HD', 'h264-orig': 'H.264 원본', 'h264-900': 'H.264 900k' };
      var cf = this._siCfg(m);
      if (cf && cf.enabled === false) {        /* not built on the server yet: say why, change nothing */
        this._siNotice = cf.why || '아직 서버에 이 화질을 만드는 기능이 없습니다';
        this._siMark(); return;
      }
      var reset = function () { self._siFrames = []; self._siFirst = 0; self._siReady = 0; self._siClick = (window.performance || Date).now(); };
      if (m === 'h264-orig' || m === 'h264-900') {
        if (!this._siNative()) {
          this._siNotice = '이 브라우저는 H.264를 직접 재생하지 못합니다 · 아이폰 사파리에서 열면 15fps로 나옵니다';
          this._siMark(); return;
        }
        var h = (this._siInfo && this._siInfo.h264) || {};
        var key = (m === 'h264-900') ? 'hls900' : 'hls';
        if (!h.ok) {            /* server down: stay on the JPEG view and say so */
          this._siNotice = 'H.264 서버가 지금 꺼져 있습니다 · JPEG로 보는 중';
          this._siMode = this._siPrev || 'jpeg-vga';
          this._siMark(); this._siDrive(); this.pull(); return;
        }
        if (!h[key]) {
          this._si.probe.textContent = LAB[m] + ' · 연결 안 됨 · ' + (h.why900 && m === 'h264-900' ? h.why900 : (h.why || '주소가 아직 없습니다'));
          this._siMark(); return;
        }
        this._siMode = m; if (byUser) this._siUser(m);
        this._img.style.display = 'none';
        this._vid.classList.add('on');
        this._vid.playsInline = true;
        this._vid.setAttribute('playsinline', '');
        try { this._vid.disableRemotePlayback = true; } catch (e) {}
        this._vid.src = h[key] + (h[key].indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now();
        var p = this._vid.play(); if (p && p.catch) p.catch(function () {});
        reset(); this._siMark();
        /* first frame: a decode error is the device's answer at once; no frame while
           the server is producing = this device cannot play it; no frame and the
           server has nothing = say that, not the phone's fault (up to 30 s). */
        /* step over the 120 s relay reconnect seam when a player stops on it */
        (function () {
          var lastT = -1, stuck = 0, reloads = 0, v = self._vid;
          var seam = setInterval(function () {
            if (self._siMode !== m0) { clearInterval(seam); return; }
            var t = v.currentTime;
            if (Math.abs(t - lastT) < 0.01) stuck++; else { stuck = 0; lastT = t; }
            if (stuck < 4) return;
            stuck = 0; lastT = -1;
            if (reloads >= 3) return;
            reloads++;
            try {
              var u = h[key];
              v.src = u + (u.indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now();
              var q = v.play(); if (q && q.catch) q.catch(function () {});
            } catch (e) {}
          }, 1000);
        })();
        var m0 = m, t0 = (window.performance || Date).now(), done = false, iv = 0;
        var stop = function () { if (done) return true; done = true; clearInterval(iv); try { self._vid.removeEventListener('error', onErr); } catch (e) {} return false; };
        var onErr = function () { if (self._siMode === m0 && !stop()) self._siFallbackVga('device'); };
        try { this._vid.addEventListener('error', onErr); } catch (e) {}
        iv = setInterval(function () {
          if (self._siMode !== m0) { stop(); return; }
          if (self._siFrames.length > 0) {
            try { localStorage.setItem('jv_h264_noplay', '0'); localStorage.setItem('jv_h264_noplay_at', '0'); } catch (e) {}
            stop(); return;
          }
          var el = ((window.performance || Date).now() - t0) / 1000;
          if (el > 3) self._siFetch();
          var lv = (self._siInfo && self._siInfo.h264 && self._siInfo.h264.live) || {};
          var age = (typeof lv.age === 'number') ? lv.age : null;
          if (el > 8 && age !== null && age < 5) { if (!stop()) self._siFallbackVga('device'); }
          else if (el > 30) { if (!stop()) self._siFallbackVga('server'); }
        }, 1000);
        return;
      }
      this.headers().then(function (hd) {
        hd['Content-Type'] = 'application/json';
        return fetch(base + '/cam/codec', { method: 'POST', headers: hd, body: JSON.stringify({ mode: m }) });
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { r: r, d: d }; }); })
        .then(function (o) {
          if (!o.r.ok) { self._si.probe.textContent = LAB[m] + ' · ' + (o.d.why || '바꿀 수 없습니다'); self._siMark(); return; }
          self._siMode = m; self._siPrev = m;
          if (byUser) self._siUser(m);
          try { self._vid.pause(); self._vid.removeAttribute('src'); self._vid.load(); } catch (e) {}
          self._vid.classList.remove('on');
          self._img.style.display = '';
          self.paintQ(o.d.q || (m === 'jpeg-hd' ? 'HD' : 'VGA'), o.d.mb_h || (m === 'jpeg-hd' ? 407 : 69));
          self._siHot = (window.performance || Date).now();
          reset(); self._siMark(); self._siDrive(); self.pull(); self._siFetch();
        })
        .catch(function () { self._si.probe.textContent = LAB[m] + ' · 서버에 닿지 않았습니다'; });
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
