/* assets/audio-unlock.js — 통화·앱 전환 뒤에도 소리가 다시 나게 하는 공용 헬퍼
   ─────────────────────────────────────────────────────────────
   아이폰(iOS Safari)은 전화가 오거나 다른 앱이 소리를 잡으면 Web Audio
   컨텍스트를 'interrupted'로 바꿔 두고, 통화가 끝나도 스스로 돌려놓지 않는 때가 있다.
   그런데 페이지들은 state==='suspended'일 때만 resume을 불러서, 한 번 끊기면
   영영 무음이 됐다. 여기서 두 가지를 해 준다.

     1) state가 'running'이 아니면 종류를 가리지 않고 resume을 시도한다(실패는 삼킴).
     2) 그래도 살아나지 않으면 그 컨텍스트는 버리고 새 컨텍스트로 갈아탄다.

   쓰는 법(페이지마다 한 번):
     <script src="../assets/audio-unlock.js"></script>
     ...
     ac = ParisAudio.wake(ac, function(){ return new AC(); });   // 재생 직전
     ParisAudio.bind(function(){ return ac; });                  // 복귀 신호에 미리 깨우기

   ParisAudio.wake(ac, make)  — 쓸 수 있는 컨텍스트를 돌려준다(새로 만들면 새것).
   ParisAudio.bind(getAc)     — 보임·복귀·첫 터치에서 getAc()를 깨운다.
   ParisAudio.isDead(ac)      — 더 못 쓰는 컨텍스트인지.
*/
(function (w) {
  'use strict';
  if (!w || w.ParisAudio) return;

  var Ctor = w.AudioContext || w.webkitAudioContext;
  var dead = [];       /* 버린 컨텍스트 목록(WeakSet 없이도 되게 배열) */
  var bound = false;

  function indexOfDead(ac) {
    for (var i = 0; i < dead.length; i++) if (dead[i] === ac) return i;
    return -1;
  }
  function isDead(ac) {
    return !ac || ac.state === 'closed' || indexOfDead(ac) >= 0;
  }
  function bury(ac) {
    if (!ac) return;
    if (indexOfDead(ac) < 0) dead.push(ac);
  }
  function closeQuiet(ac) {
    try {
      if (!ac || !ac.close || ac.state === 'closed') return;
      var p = ac.close();            /* close()는 Promise — 거절은 삼킨다 */
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  /* 아주 짧은 무음 버퍼 — iOS에서 오디오 하드웨어를 실제로 깨우는 데 도움이 된다 */
  function silent(ac) {
    try {
      var b = ac.createBuffer(1, 1, ac.sampleRate || 22050);
      var s = ac.createBufferSource();
      s.buffer = b; s.connect(ac.destination); s.start(0);
    } catch (e) {}
  }
  function kick(ac) {
    if (!ac || !ac.resume || ac.state === 'running' || ac.state === 'closed') return;
    var p = null;
    try { p = ac.resume(); } catch (e) { p = null; }
    if (p && p.then) p.then(null, function () {});
    silent(ac);          /* 제스처 안에서 부르면 이 한 방이 잠금을 확실히 푼다 */
    if (!ac.__paWatch) {
      ac.__paWatch = 1;
      setTimeout(function () {
        try {
          /* 'suspended'는 자동재생 잠금·일시정지로 일부러 둔 상태라 살려 둔다.
             'interrupted'·알 수 없는 상태로 굳어 있으면 죽은 것으로 본다. */
          if (ac.state !== 'running' && ac.state !== 'suspended' && ac.state !== 'closed') bury(ac);
        } catch (e) {}
      }, 700);
    }
  }
  function wake(ac, make) {
    var mk = (typeof make === 'function') ? make : function () { return new Ctor(); };
    try {
      if (isDead(ac)) {
        if (typeof make !== 'function' && !Ctor) return ac;
        var fresh = mk();
        if (!fresh) return ac;
        closeQuiet(ac);
        kick(fresh);
        return fresh;
      }
      if (ac.state === 'running') return ac;
      if (ac.state === 'suspended') { kick(ac); return ac; }
      /* 'interrupted' 등 — resume을 걸어 두고도 새 컨텍스트로 갈아탄다.
         통화가 막 끝난 직후 iOS는 이 상태에서 스스로 돌아오지 못하는 때가 있다. */
      kick(ac);
      var next = mk();
      bury(ac);
      closeQuiet(ac);
      kick(next);
      return next;
    } catch (e) {
      return ac;
    }
  }
  /* 재생 직전에 쓰는 최종 보루 — 깨운 뒤에도 running이 아니면 새 컨텍스트로 그 소리를 낸다.
     (아이폰은 resume()을 거절하고 state도 그대로 두는 경우가 있어, 이 한 번이 필요하다) */
  function ensureRunning(ac, make) {
    var c = wake(ac, make);
    if (c && c.state === 'running') return c;
    var fresh = wake(null, make);
    if (fresh && fresh.state === 'running') return fresh;
    return fresh || c;
  }
  function bind(getAc) {
    if (bound || typeof getAc !== 'function') return;
    bound = true;
    function wakeNow() {
      try { kick(getAc()); } catch (e) {}
    }
    try {
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) wakeNow();
      });
      w.addEventListener('pageshow', wakeNow);
      w.addEventListener('focus', wakeNow);
      /* 캡처 단계 — 페이지의 click 핸들러보다 먼저 깨어난다 */
      document.addEventListener('pointerdown', wakeNow, true);
      document.addEventListener('touchstart', wakeNow, true);
      document.addEventListener('touchend', wakeNow, true);
      document.addEventListener('mousedown', wakeNow, true);
      document.addEventListener('keydown', wakeNow, true);
    } catch (e) {}
  }

  w.ParisAudio = { wake: wake, ensureRunning: ensureRunning, kick: kick, bind: bind, isDead: isDead, canCreate: !!Ctor };
})(window);
