/* 파리 스튜디오 게임 소리·진동 (v1, 2026-11-29)
   ─ 있는 그대로 — 게임 손맛을 만드는 공용 모듈.
   · 소리: WebAudio로 그때그때 합성한다(오디오 파일 없음 → 로딩 0, 오프라인 OK).
   · 진동: navigator.vibrate가 되는 기기(안드로이드 크롬)에서만. iOS 사파리는 진동 API가 없어
     소리·움직임으로 대신한다(불가능을 가능처럼 말하지 않는다).
   · 쓰는 법:
       <script src="../assets/sfx.js"></script>
       PS.play('clack');              // 소리 한 번
       PS.vibe('tap');                // 진동 한 번
       PS.hit('clack','tap');         // 둘 다
       PS.attachMute(buttonEl);       // 소리 켜기/끄기 단추 달기
   · 소리 이름: toss, whoosh, clack, clackSoft, hop, catch, gather, finish, win, lose,
     stone, stoneSoft, undo, denied, pop, swish, tick
*/
(function () {
  if (typeof window === 'undefined') return;
  var PS = window.PS = window.PS || {};
  var KEY = 'paris_sfx_muted';
  var muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch (e) {}

  var ctx = null, master = null, noiseBuf = null;

  function ensure() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      /* 짧은 화이트노이즈 버퍼 — '딱' 소리·휙 소리의 재료 */
      var n = Math.floor(ctx.sampleRate * 0.5);
      noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
    return ctx;
  }

  /* 첫 손가락 접촉에서 오디오를 깨운다(모바일 자동재생 정책) */
  function unlock() {
    var c = ensure();
    if (!c) return;
    if (c.state === 'suspended') { try { c.resume(); } catch (e) {} }
  }
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
    window.addEventListener(ev, unlock, { once: true, passive: true });
  });

  function now() { return ctx ? ctx.currentTime : 0; }
  function gain(v, to) {
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now());
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), now() + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now() + to);
    g.connect(master);
    return g;
  }
  function tone(freq, dur, type, vol, slideTo, delay) {
    var t = now() + (delay || 0);
    var o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.2), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, filterType, freq, q, delay) {
    if (!noiseBuf) return;
    var t = now() + (delay || 0);
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    var f = ctx.createBiquadFilter();
    f.type = filterType || 'bandpass';
    f.frequency.value = freq || 1800;
    if (q) f.Q.value = q;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.2), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.02);
  }

  var SOUND = {
    /* 윷가락이 손에서 떠날 때 — 공기를 가르는 소리 */
    toss: function () {
      noise(0.26, 0.13, 'highpass', 1600, 0.7);
      tone(420, 0.18, 'sine', 0.06, 180);
    },
    whoosh: function () { noise(0.3, 0.14, 'bandpass', 900, 0.6); },
    /* 윷가락이 판에 떨어지는 '딱' — 나무라 조금 단단하게 */
    clack: function (delay) {
      noise(0.05, 0.34, 'bandpass', 2600, 1.2, delay);
      tone(1180, 0.045, 'triangle', 0.16, 760, delay);
      noise(0.09, 0.1, 'lowpass', 640, 0.8, (delay || 0) + 0.01);
    },
    clackSoft: function (delay) {
      noise(0.04, 0.16, 'bandpass', 2000, 1, delay);
      tone(900, 0.04, 'triangle', 0.09, 640, delay);
    },
    /* 말이 한 칸 뛸 때 — 통통 */
    hop: function (step) {
      var base = 520 + Math.min(4, step || 0) * 60;
      tone(base, 0.085, 'sine', 0.13, base * 1.5);
      noise(0.03, 0.06, 'lowpass', 900, 0.7);
    },
    /* 상대 말을 잡았을 때 — 짧고 세게, 그리고 울림 */
    catch: function () {
      noise(0.14, 0.4, 'lowpass', 1500, 0.9);
      tone(150, 0.22, 'sawtooth', 0.22, 62);
      tone(420, 0.12, 'square', 0.1, 260, 0.02);
      tone(880, 0.3, 'sine', 0.07, 1320, 0.05);
    },
    /* 말을 업었을 때 */
    gather: function () {
      tone(660, 0.09, 'triangle', 0.1, 880);
      tone(990, 0.12, 'triangle', 0.08, 1320, 0.07);
    },
    /* 완주 */
    finish: function () {
      [784, 988, 1175].forEach(function (f, i) { tone(f, 0.16, 'triangle', 0.13, 0, i * 0.07); });
    },
    win: function () {
      [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.26, 'triangle', 0.16, 0, i * 0.11); });
      tone(1568, 0.5, 'sine', 0.08, 0, 0.44);
      noise(0.4, 0.06, 'highpass', 3000, 0.6, 0.44);
    },
    lose: function () {
      [420, 330, 262].forEach(function (f, i) { tone(f, 0.3, 'sine', 0.12, 0, i * 0.13); });
    },
    /* 오목 — 돌을 놓는 '딱', 판이 울린다 */
    stone: function () {
      noise(0.045, 0.3, 'bandpass', 2400, 1.4);
      tone(1500, 0.05, 'sine', 0.12, 1050);
      noise(0.12, 0.07, 'lowpass', 700, 0.7, 0.02);
    },
    stoneSoft: function () { noise(0.035, 0.14, 'bandpass', 1900, 1.1); },
    undo: function () { tone(600, 0.1, 'sine', 0.09, 380); noise(0.06, 0.06, 'highpass', 2200, 0.7); },
    denied: function () { tone(180, 0.12, 'square', 0.08, 140); },
    pop: function () { tone(900, 0.06, 'sine', 0.1, 1300); },
    swish: function () { noise(0.22, 0.1, 'bandpass', 1400, 0.5); },
    tick: function () { noise(0.02, 0.1, 'highpass', 3500, 0.8); }
  };

  function play(name, arg) {
    if (muted) return;
    var c = ensure();
    if (!c) return;
    if (c.state === 'suspended') { try { c.resume(); } catch (e) {} }
    var fn = SOUND[name];
    if (!fn) return;
    try { fn(arg); } catch (e) {}
  }

  var VIBE = {
    tap: 8,
    soft: 4,
    clack: [10, 24, 12],
    toss: [6, 18, 6],
    hop: 7,
    catch: [26, 40, 16, 40, 26],
    finish: [12, 30, 12, 30, 24],
    win: [18, 40, 18, 40, 18, 60, 40],
    stone: 12,
    deny: [18, 30, 18]
  };
  function vibe(kind) {
    if (muted) return;
    var v = VIBE[kind === undefined ? 'tap' : kind] || VIBE.tap;
    if (!navigator.vibrate) return;
    try { navigator.vibrate(v); } catch (e) {}
  }

  function hit(name, kind) { play(name); vibe(kind || 'tap'); }

  /* ── 화면 흔들기 — 진동이 없는 아이폰에서 '세게'를 눈으로 대신한다 ── */
  function shake(el, power) {
    if (!el || !el.animate) return;
    var p = power || 1;
    try {
      el.animate([
        { transform: 'translate(0,0) rotate(0deg)' },
        { transform: 'translate(' + (-3 * p) + 'px,' + (2 * p) + 'px) rotate(' + (-0.5 * p) + 'deg)' },
        { transform: 'translate(' + (3 * p) + 'px,' + (-2 * p) + 'px) rotate(' + (0.5 * p) + 'deg)' },
        { transform: 'translate(' + (-2 * p) + 'px,' + (1 * p) + 'px) rotate(' + (-0.3 * p) + 'deg)' },
        { transform: 'translate(0,0) rotate(0deg)' }
      ], { duration: 300, easing: 'ease-out' });
    } catch (e) {}
  }

  /* ── 소리 켜기/끄기 단추 ── */
  function applyMute() {
    if (master) master.gain.value = muted ? 0 : 0.5;
    document.documentElement.setAttribute('data-sfx', muted ? 'off' : 'on');
    document.querySelectorAll('[data-ps-sfx-toggle]').forEach(function (b) {
      b.setAttribute('aria-pressed', muted ? 'false' : 'true');
      b.textContent = muted ? '🔇' : '🔊';
      b.title = muted ? '소리 켜기' : '소리 끄기';
    });
  }
  function attachMute(btn) {
    if (!btn) return;
    btn.setAttribute('data-ps-sfx-toggle', '1');
    btn.type = 'button';
    btn.style.cssText += ';min-width:34px;min-height:34px;display:inline-flex;align-items:center;justify-content:center;' +
      'border-radius:10px;border:1px solid var(--ps-line,#E4D9CC);background:#fff;font-size:15px;cursor:pointer;line-height:1';
    btn.addEventListener('click', function () { toggleMute(); });
    applyMute();
  }
  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) {}
    applyMute();
    if (!muted) { play('pop'); vibe('tap'); }
  }

  PS.play = play;
  PS.vibe = vibe;
  PS.hit = hit;
  PS.shake = shake;
  PS.attachMute = attachMute;
  PS.toggleMute = toggleMute;
  PS.isMuted = function () { return muted; };
})();
