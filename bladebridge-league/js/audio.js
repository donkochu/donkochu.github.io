// 효과음: 파일 없이 WebAudio로 합성. 설정의 sound(켜기)·vol(0~1)을 따름
(function (G) {
  let ctx = null, master = null, noiseBuf = null;
  const last = {};
  const S = () => G.SETTINGS || {};
  function init() {
    if (ctx) return ctx.state === 'suspended' ? ctx.resume().then(() => ctx) : ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = new AC(); master = ctx.createGain(); master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function tone(type, f0, f1, dur, vol, t0 = 0) {
    const t = ctx.currentTime + t0, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, freq = 1200, q = 0.8, t0 = 0, type = 'lowpass') {
    const t = ctx.currentTime + t0, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
  }
  const SOUNDS = {
    hit: () => noise(0.05, 0.12, 2400 + Math.random() * 1500, 1, 0, 'bandpass'),
    crit: () => { noise(0.08, 0.2, 1800, 1, 0, 'bandpass'); tone('square', 520, 260, 0.07, 0.05); },
    skill: () => tone('triangle', 380 + Math.random() * 120, 900, 0.12, 0.08),
    kill: () => { tone('square', 880, 440, 0.09, 0.08); tone('square', 660, 220, 0.16, 0.07, 0.07); noise(0.12, 0.12, 900); },
    multi: () => { [660, 880, 1100].forEach((f, i) => tone('square', f, f, 0.07, 0.06, i * 0.06)); },
    tower: () => { noise(0.5, 0.45, 500); tone('sine', 120, 40, 0.5, 0.35); },
    core: () => { noise(1.1, 0.6, 380); tone('sine', 90, 28, 1.1, 0.5); noise(0.6, 0.3, 1600, 0.6, 0.15); },
    click: () => tone('square', 1200, 900, 0.03, 0.035),
    open: () => { tone('triangle', 520, 780, 0.08, 0.06); },
    win: () => { [523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, i === 3 ? 0.4 : 0.12, 0.06, i * 0.11)); },
    lose: () => { [392, 330, 262].forEach((f, i) => tone('triangle', f, f * 0.97, i === 2 ? 0.45 : 0.16, 0.08, i * 0.16)); },
    coin: () => { tone('square', 988, 988, 0.06, 0.05); tone('square', 1319, 1319, 0.18, 0.05, 0.06); },
  };
  const GAP = { hit: 70, crit: 90, skill: 80, kill: 60, click: 30 };
  G.SFX = {
    unlock: init,
    play(name) {
      const s = S(); if (s.sound === false || !SOUNDS[name]) return;
      if (!ctx) { if (!init()) return; } if (ctx.state !== 'running') return;
      const now = performance.now(); if (now - (last[name] || 0) < (GAP[name] || 0)) return; last[name] = now;
      master.gain.value = (s.vol ?? 0.6) * 0.9;
      try { SOUNDS[name](); } catch (e) { /* 소리 실패는 무시 */ }
    },
  };
  // 브라우저는 사용자가 한 번 누른 뒤에야 소리를 허락함
  const first = () => { init(); removeEventListener('pointerdown', first); removeEventListener('keydown', first); };
  addEventListener('pointerdown', first); addEventListener('keydown', first);
})(window.G = window.G || {});
