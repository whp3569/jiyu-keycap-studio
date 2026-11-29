/* assets/piano-voice.js — PARIS PIANO SCHOOL 악기 소리 (v1, 2026-11-29)
   ─────────────────────────────────────────────────────────────
   · Web Audio로 그때그때 합성한다 — 오디오 파일을 하나도 받아 오지 않는다
     (저작권·용량 문제 없음, 처음 열 때 내려받는 것 0바이트).
   · 악기는 네 가지. 소리 성질만 다르고 음높이는 같은 주파수를 쓴다.
       piano  피아노  — 지금 교습소가 내던 소리(삼각파 + 2배음 사인, 짧은 어택, 긴 감쇠)
       organ  오르간  — 배음 여러 개(1·2·3·4배)를 붙여 계속 울리는 관 소리
       guitar 기타    — 어택이 아주 짧고 배음이 많은 톱날파, 줄을 튕긴 뒤 빠르게 잦아듦
       flute  플루트  — 사인 계열, 어택이 부드럽고 살짝 떨림(비브라토)
   · 쓰는 법(교습소 화면):
       <script src="../assets/piano-voice.js"></script>
       PianoVoice.list();                       // [{id,name,icon}...]
       PianoVoice.set('organ');                 // 악기 고르기 (모르는 id는 무시)
       PianoVoice.get();                        // 지금 악기 id
       var h = PianoVoice.note(ac, freq, 0.9);  // ac: AudioContext, freq: Hz, dur: 초
       h.stop();                                // 울리는 소리를 바로 끊기
   · AudioContext를 깨우는 일은 부르는 쪽 몫이다(교습소는 assets/audio-unlock.js의
     ParisAudio.wake를 지나온 컨텍스트를 넘긴다). 여기서는 새로 만들지 않는다.
*/
(function (w) {
  'use strict';
  if (!w || w.PianoVoice) return;

  var LIST = [
    { id: 'piano', name: '피아노', icon: '🎹' },
    { id: 'organ', name: '오르간', icon: '🎺' },
    { id: 'guitar', name: '기타', icon: '🎸' },
    { id: 'flute', name: '플루트', icon: '🎶' }
  ];
  var cur = 'piano';

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* 한 음의 공통 뼈대 — gain 하나에 소리를 모으고, 그 gain을 끊으면 그 음만 사라진다 */
  function make(a, when) {
    var g = a.createGain();
    g.gain.value = 0.0001;
    g.connect(a.destination);
    var oscs = [];
    return {
      g: g, t0: when, oscs: oscs,
      stop: function () {
        var now = a.currentTime;
        try {
          g.gain.cancelScheduledValues(now);
          g.gain.setTargetAtTime(0.0001, now, 0.012);
        } catch (e) {}
        oscs.forEach(function (o) { try { o.stop(now + 0.09); } catch (e) {} });
      }
    };
  }
  function osc(a, h, type, f, detune) {
    var o = a.createOscillator();
    o.type = type;
    o.frequency.value = f;
    if (detune) o.detune.value = detune;
    h.oscs.push(o);
    return o;
  }
  function start(h, dur) {
    h.oscs.forEach(function (o) {
      try { o.start(h.t0); o.stop(h.t0 + dur + 0.12); } catch (e) {}
    });
  }

  var VOICE = {
    /* 피아노 — 교습소가 원래 내던 소리 그대로 */
    piano: function (a, f, dur, when) {
      var h = make(a, when), t = when, d = clamp(dur, 0.25, 1.6);
      h.g.gain.setValueAtTime(0.0001, t);
      h.g.gain.exponentialRampToValueAtTime(0.22, t + 0.012);
      h.g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      var o1 = osc(a, h, 'triangle', f), o2 = osc(a, h, 'sine', f * 2);
      var g2 = a.createGain(); g2.gain.value = 0.16;
      var o3 = osc(a, h, 'sine', f * 3);
      var g3 = a.createGain(); g3.gain.value = 0.05;
      o1.connect(h.g); o2.connect(g2); g2.connect(h.g); o3.connect(g3); g3.connect(h.g);
      start(h, d);
      return h;
    },

    /* 오르간 — 배음 1·2·3·4를 겹쳐 관처럼 계속 울린다 */
    organ: function (a, f, dur, when) {
      var h = make(a, when), t = when, d = clamp(dur, 0.3, 2.2);
      var sus = Math.max(0.08, d - 0.16);
      h.g.gain.setValueAtTime(0.0001, t);
      h.g.gain.exponentialRampToValueAtTime(0.155, t + 0.045);
      h.g.gain.setValueAtTime(0.155, t + sus);
      h.g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      [[1, 1, 0], [2, 0.5, 4], [3, 0.26, -5], [4, 0.13, 3]].forEach(function (p) {
        var gm = a.createGain(); gm.gain.value = p[1];
        osc(a, h, 'sine', f * p[0], p[2]).connect(gm); gm.connect(h.g);
      });
      /* 아주 옅은 떨림 — 오르간 특유의 흔들림 */
      var lfo = a.createOscillator(), lg = a.createGain();
      lfo.frequency.value = 5.2; lg.gain.value = 0.012;
      lfo.connect(lg); lg.connect(h.g.gain);
      h.oscs.push(lfo);
      start(h, d);
      return h;
    },

    /* 기타 — 짧은 어택, 배음 많은 톱날파, 튕긴 뒤 빠르게 잦아든다 */
    guitar: function (a, f, dur, when) {
      var h = make(a, when), t = when, d = clamp(dur * 0.92, 0.28, 1.5);
      h.g.gain.setValueAtTime(0.0001, t);
      h.g.gain.exponentialRampToValueAtTime(0.2, t + 0.006);
      h.g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      var lp = a.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.min(9000, f * 7), t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(320, f * 1.6), t + Math.min(d, 0.5));
      lp.Q.value = 1.1;
      lp.connect(h.g);
      var o1 = osc(a, h, 'sawtooth', f, -5);
      var o2 = osc(a, h, 'sawtooth', f, 7);
      var g2 = a.createGain(); g2.gain.value = 0.55;
      o1.connect(lp); o2.connect(g2); g2.connect(lp);
      start(h, d);
      return h;
    },

    /* 플루트 — 사인 계열, 부드러운 어택과 살짝 떨리는 소리 */
    flute: function (a, f, dur, when) {
      var h = make(a, when), t = when, d = clamp(dur, 0.3, 2.0);
      var sus = Math.max(0.1, d - 0.22);
      h.g.gain.setValueAtTime(0.0001, t);
      h.g.gain.exponentialRampToValueAtTime(0.2, t + 0.11);
      h.g.gain.setValueAtTime(0.2, t + sus);
      h.g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.1);
      var o1 = osc(a, h, 'sine', f);
      var o2 = osc(a, h, 'triangle', f * 2);
      var g2 = a.createGain(); g2.gain.value = 0.09;
      o1.connect(h.g); o2.connect(g2); g2.connect(h.g);
      var lfo = a.createOscillator(), lg = a.createGain();
      lfo.frequency.value = 5.0; lg.gain.value = 4.5;   /* 센트 단위 떨림 */
      lfo.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune);
      h.oscs.push(lfo);
      start(h, d + 0.1);
      return h;
    }
  };

  function note(a, f, dur, when) {
    if (!a || !(f > 0)) return null;
    var fn = VOICE[cur] || VOICE.piano;
    var t0 = (typeof when === 'number' && when > a.currentTime) ? when : a.currentTime;
    try {
      return fn(a, f, dur || 0.9, t0);
    } catch (e) {
      return null;
    }
  }

  w.PianoVoice = {
    list: function () { return LIST.map(function (x) { return { id: x.id, name: x.name, icon: x.icon }; }); },
    has: function (id) { return !!VOICE[id]; },
    set: function (id) { if (VOICE[id]) cur = id; return cur; },
    get: function () { return cur; },
    name: function (id) {
      var out = '';
      LIST.forEach(function (x) { if (x.id === (id || cur)) out = x.name; });
      return out;
    },
    note: note
  };
})(window);
