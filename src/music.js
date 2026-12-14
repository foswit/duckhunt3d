// Original procedural chiptune music (Web Audio, no assets).
const Music = (function () {
  'use strict';
  const G = (typeof globalThis !== 'undefined') ? globalThis : window;
  const MASTER = 0.26, AHEAD = 0.15, MAXV = 60;
  let ctx = null, master = null, comp = null, duckG = null, muteG = null, dSend = null;
  let noiseBuf = null, wLead = null, wArp = null;
  let cur = null, nextT = 0, timer = null, tempo = 1, muted = false, paused = false, voices = 0;
  const cache = {};

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function degMidi(root, sc, d) { const o = Math.floor(d / 7), i = ((d % 7) + 7) % 7; return root + sc[i] + 12 * o; }

  function pulseWave(duty) {
    const N = 32, re = new Float32Array(N), im = new Float32Array(N);
    for (let n = 1; n < N; n++) { re[n] = Math.sin(2 * Math.PI * n * duty) / (Math.PI * n); im[n] = (1 - Math.cos(2 * Math.PI * n * duty)) / (Math.PI * n); }
    return ctx.createPeriodicWave(re, im);
  }

  function init() {
    try {
      if (ctx) { if (ctx.state === 'suspended' && !paused) ctx.resume(); return !!ctx; }
      const AC = G.AudioContext || G.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = MASTER;
      comp = ctx.createDynamicsCompressor();
      try { comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.005; comp.release.value = 0.2; } catch (e) {}
      muteG = ctx.createGain(); muteG.gain.value = muted ? 0 : 1;
      duckG = ctx.createGain(); duckG.gain.value = 1;
      duckG.connect(muteG); muteG.connect(comp); comp.connect(master); master.connect(ctx.destination);
      // small feedback delay
      dSend = ctx.createGain(); dSend.gain.value = 0.16;
      const dl = ctx.createDelay(1.0); dl.delayTime.value = 0.23;
      const fb = ctx.createGain(); fb.gain.value = 0.3;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2800;
      dSend.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(duckG);
      const len = ctx.sampleRate | 0, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      noiseBuf = b;
      wLead = pulseWave(0.25); wArp = pulseWave(0.125);
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    } catch (e) { ctx = null; return false; }
  }

  function tone(dest, t, dur, f, vol, wave, o) {
    if (voices >= MAXV || muted) return;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    if (wave) osc.setPeriodicWave(wave); else osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, t);
    if (o && o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t + dur);
    if (o && o.vib) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 6; lg.gain.value = f * 0.012; lfo.connect(lg); lg.connect(osc.frequency);
      lfo.start(t); lfo.stop(t + dur + 0.06);
      lfo.onended = function () { try { lfo.disconnect(); lg.disconnect(); } catch (e) {} };
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.linearRampToValueAtTime(vol * 0.65, t + Math.max(0.01, dur * 0.8));
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.02);
    osc.connect(g); g.connect(dest);
    osc.start(t); osc.stop(t + dur + 0.05);
    voices++;
    osc.onended = function () { voices = Math.max(0, voices - 1); try { osc.disconnect(); g.disconnect(); } catch (e) {} };
  }

  function noise(dest, t, dur, vol, type, freq, q) {
    if (voices >= MAXV || muted) return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t); s.stop(t + dur + 0.02);
    voices++;
    s.onended = function () { voices = Math.max(0, voices - 1); try { s.disconnect(); f.disconnect(); g.disconnect(); } catch (e) {} };
  }
  function kick(dest, t, v) {
    if (voices >= MAXV || muted) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.22);
    voices++;
    o.onended = function () { voices = Math.max(0, voices - 1); try { o.disconnect(); g.disconnect(); } catch (e) {} };
  }
  function snare(dest, t, v) { noise(dest, t, 0.13, v, 'bandpass', 1900, 0.8); tone(dest, t, 0.07, 190, v * 0.5, null); }
  function hat(dest, t, v, open) { noise(dest, t, open ? 0.12 : 0.04, v, 'highpass', 7500); }

  // ---------- song building ----------
  const RH = [
    [[0, 3], [3, 3], [6, 2], [8, 4], [12, 4]],
    [[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4]],
    [[0, 4], [4, 2], [6, 2], [8, 3], [11, 1], [12, 4]],
    [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 4]],
    [[2, 2], [4, 4], [8, 2], [10, 2], [12, 2], [14, 2]],
    [[0, 6], [6, 2], [8, 8]],
    [[0, 1], [2, 2], [4, 2], [6, 2], [8, 4], [12, 2], [14, 2]]
  ];
  function snap(x, d) { let best = d, bd = 99; for (const c of [0, 2, 4]) for (let k = -1; k <= 2; k++) { const v = d + c + 7 * k; if (Math.abs(v - x) < bd) { bd = Math.abs(v - x); best = v; } } return best; }
  function genMelody(prog, bars, seed, lo, hi) {
    const ev = [];
    for (let b = 0; b < bars; b++) {
      const r = rng(seed + (b < 6 ? b % 4 : 100 + b) * 7919);
      const d = prog[b % prog.length];
      const pat = RH[Math.floor(r() * RH.length)];
      let c = snap(8 + Math.floor(r() * 3) - 1, d);
      for (let i = 0; i < pat.length; i++) {
        const st = pat[i][0], len = pat[i][1];
        const mv = [-2, -1, -1, 0, 1, 1, 2][Math.floor(r() * 7)];
        c = Math.max(lo, Math.min(hi, c + mv));
        if (st % 4 === 0 || i === pat.length - 1) c = snap(c, d);
        c = Math.max(lo, Math.min(hi + 2, c));
        if (r() < 0.1 && st % 4 !== 0 && i !== pat.length - 1) continue;
        ev.push({ step: b * 16 + st, deg: c, len: len });
      }
    }
    return ev;
  }

  const SC = {
    maj: [0, 2, 4, 5, 7, 9, 11], lyd: [0, 2, 4, 6, 7, 9, 11], mix: [0, 2, 4, 5, 7, 9, 10],
    min: [0, 2, 3, 5, 7, 8, 10], dor: [0, 2, 3, 5, 7, 9, 10]
  };
  const BASS = ['0.2.0.2.0.2.0.2.', '0..0..1.0..0..1.', '0.0.1.0.2.0.1.0.', '0...0...2...1...', '0.0.2.0.0.0.2.1.'];
  // theme definitions: root, scale, bpm, swing, progA, progB, bass pattern, drums, arp density, seeds
  const THEMES = [
    { root: 60, sc: SC.maj, bpm: 128, swing: 0, pa: [0, 4, 5, 3, 0, 4, 3, 4], pb: [5, 3, 0, 4, 5, 3, 1, 4], bass: 0, k: 'x...x...x...x..x', s: '....x.......x...', h: 'x.x.x.x.x.x.x.xx', arp: 1, seed: 11 },
    { root: 62, sc: SC.lyd, bpm: 132, swing: 0, pa: [0, 1, 4, 0, 0, 1, 5, 4], pb: [3, 4, 0, 5, 3, 4, 1, 4], bass: 2, k: 'x...x..xx...x...', s: '....x.......x..x', h: 'x.x.x.x.x.x.x.x.', arp: 1, seed: 23 },
    { root: 57, sc: SC.mix, bpm: 120, swing: 0.22, pa: [0, 6, 3, 0, 0, 6, 3, 4], pb: [5, 3, 6, 0, 5, 3, 6, 4], bass: 1, k: 'x.....x.x.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', arp: 2, seed: 37 },
    { root: 57, sc: SC.min, bpm: 126, swing: 0, pa: [0, 5, 2, 6, 0, 5, 3, 4], pb: [0, 3, 5, 4, 0, 3, 6, 4], bass: 3, k: 'x.......x.x.....', s: '........x.......', h: '..x...x...x...x.', arp: 2, seed: 41 },
    { root: 55, sc: SC.dor, bpm: 136, swing: 0, pa: [0, 3, 0, 6, 0, 3, 4, 6], pb: [5, 6, 0, 3, 5, 6, 4, 0], bass: 4, k: 'x..xx..xx..xx.x.', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', arp: 1, seed: 59 }
  ];

  function build(name, theme) {
    const key = name + ':' + theme;
    if (cache[key]) return cache[key];
    let S;
    if (name === 'title') {
      S = { root: 60, sc: SC.maj, bpm: 130, swing: 0, bars: 8, prog: [0, 4, 5, 2, 3, 0, 3, 4], bass: 2, k: 'x...x...x..xx...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', arp: 1, seed: 7 };
      S.lead = genMelody(S.prog, 8, 7, 3, 10);
    } else {
      const T = THEMES[Math.max(0, Math.min(4, theme | 0))];
      S = { root: T.root, sc: T.sc, bpm: T.bpm, swing: T.swing, bars: 16, prog: T.pa.concat(T.pb), bass: T.bass, k: T.k, s: T.s, h: T.h, arp: T.arp, seed: T.seed };
      S.lead = genMelody(T.pa, 8, T.seed, 3, 10).concat(genMelody(T.pb, 8, T.seed + 1000, 4, 11).map(e => ({ step: e.step + 128, deg: e.deg, len: e.len })));
    }
    S.len = S.bars * 16;
    S.leadAt = {}; S.lead.forEach(e => { S.leadAt[e.step] = e; });
    cache[key] = S; return S;
  }

  function stepOnce() {
    const S = cur.song, s = cur.step, tc = tempo;
    const sd = 60 / S.bpm / 4 / tc;
    const t = nextT + ((s % 2) ? S.swing * sd : 0);
    const bar = (s / 16) | 0, st = s % 16, d = S.prog[bar];
    const tg = cur.gain;
    // lead
    const L = S.leadAt[s];
    if (L) tone(tg, t, L.len * sd * 0.92, mtof(degMidi(S.root, S.sc, L.deg)), 0.15, wLead, L.len >= 4 ? { vib: true } : null);
    // arp
    if (S.arp === 1 || st % 2 === 0) {
      const sh = [0, 2, 4, 7, 4, 2][(st >> (S.arp === 2 ? 1 : 0)) % 6];
      tone(tg, t, sd * 0.8, mtof(degMidi(S.root, S.sc, d + sh)), 0.045, wArp, null);
    }
    // bass
    const bp = BASS[S.bass], ch = bp.charAt(st);
    if (ch !== '.') {
      let gap = 1; while (gap < 8 && bp.charAt((st + gap) % 16) === '.') gap++;
      const off = ch === '0' ? 0 : ch === '1' ? 4 : 7;
      const m = degMidi(S.root, S.sc, d + (ch === '2' ? 0 : off === 4 ? 4 : 0)) - 24 + (ch === '2' ? 12 : 0);
      tone(tg, t, Math.min(gap, 4) * sd * 0.9, mtof(m), 0.32, null, null);
    }
    // drums
    const fill = (bar % 8 === 7 && st >= 12);
    if (S.k.charAt(st) === 'x' && !fill) kick(tg, t, 0.5);
    if (S.s.charAt(st) === 'x' || fill) snare(tg, t, fill ? 0.14 : 0.2);
    if (S.h.charAt(st) === 'x') hat(tg, t, st % 4 === 2 ? 0.07 : 0.045, st === 14 && S.bpm < 130);
    cur.step = (s + 1) % S.len;
    nextT += sd;
  }

  function tick() {
    if (!ctx || !cur || paused || !cur.song) return;
    try {
      const now = ctx.currentTime;
      if (nextT < now - 0.5) nextT = now + 0.05;
      let guard = 0;
      while (nextT < now + AHEAD && guard++ < 32) stepOnce();
    } catch (e) {}
  }
  function startTimer() { if (timer) clearInterval(timer); timer = setInterval(tick, 25); }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function fadeOut(tr, sec) {
    if (!tr) return;
    try {
      const n = ctx.currentTime;
      tr.gain.gain.cancelScheduledValues(n);
      tr.gain.gain.setValueAtTime(tr.gain.gain.value, n);
      tr.gain.gain.linearRampToValueAtTime(0.0001, n + sec);
    } catch (e) {}
    setTimeout(function () { try { tr.gain.disconnect(); } catch (e) {} }, (sec + 0.25) * 1000 + 150);
  }

  function newTrack(name, theme) {
    const g = ctx.createGain(); g.gain.value = 0.0001;
    g.connect(duckG); g.connect(dSend);
    const n = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(1, n + 0.25);
    return { name: name, theme: theme, gain: g, step: 0, song: null };
  }

  function gameover(tr) {
    const t0 = ctx.currentTime + 0.08, g = tr.gain;
    const seq = [[67, 0.42], [66, 0.42], [65, 0.42]];
    let t = t0;
    seq.forEach(function (n) {
      tone(g, t, n[1] * 0.9, mtof(n[0]), 0.17, wLead, { slideTo: mtof(n[0]) * 0.93 });
      tone(g, t, n[1] * 0.9, mtof(n[0] - 24), 0.28, null, null);
      t += n[1] + 0.06;
    });
    tone(g, t, 1.9, mtof(64), 0.17, wLead, { slideTo: mtof(64) * 0.5, vib: true });
    tone(g, t, 1.9, mtof(40), 0.3, null, { slideTo: mtof(40) * 0.6 });
    kick(g, t + 1.95, 0.5);
    tone(g, t + 2.05, 0.5, mtof(52), 0.2, wArp, { slideTo: mtof(52) * 0.5 });
    tr.endTimer = setTimeout(function () { if (cur === tr) cur = null; }, 6200);
  }

  const api = {
    init: function () { try { return init(); } catch (e) { return false; } },
    play: function (name, opts) {
      try {
        if (!init()) return;
        opts = opts || {};
        const theme = (name === 'game') ? Math.max(0, Math.min(4, (opts.theme | 0))) : 0;
        if (cur && cur.name === name && cur.theme === theme && name !== 'gameover') return;
        if (name !== 'title' && name !== 'game' && name !== 'gameover') return;
        if (cur) { fadeOut(cur, 0.25); if (cur.endTimer) clearTimeout(cur.endTimer); }
        const tr = newTrack(name, theme);
        cur = tr;
        if (paused) { paused = false; try { ctx.resume(); } catch (e) {} }
        if (name === 'gameover') { stopTimer(); gameover(tr); return; }
        tr.song = build(name, theme);
        nextT = ctx.currentTime + 0.1;
        startTimer();
      } catch (e) {}
    },
    stop: function (fadeSec) {
      try {
        if (fadeSec === undefined) fadeSec = 0.3;
        stopTimer();
        if (cur && ctx) { fadeOut(cur, fadeSec); if (cur.endTimer) clearTimeout(cur.endTimer); }
        cur = null;
      } catch (e) {}
    },
    setTempoScale: function (s) { tempo = Math.max(0.85, Math.min(1.35, +s || 1)); },
    duck: function (seconds, level) {
      try {
        if (!ctx) return;
        level = (level === undefined) ? 0.25 : level; seconds = seconds || 0.5;
        const n = ctx.currentTime, p = duckG.gain;
        p.cancelScheduledValues(n); p.setValueAtTime(p.value, n);
        p.setTargetAtTime(level, n, 0.03);
        p.setTargetAtTime(1, n + seconds, 0.25);
      } catch (e) {}
    },
    setMuted: function (m) {
      muted = !!m;
      try { if (muteG) { const n = ctx.currentTime; muteG.gain.cancelScheduledValues(n); muteG.gain.setTargetAtTime(muted ? 0 : 1, n, 0.03); } } catch (e) {}
    },
    isMuted: function () { return muted; },
    pause: function () { try { if (!ctx || paused) return; paused = true; stopTimer(); ctx.suspend(); } catch (e) {} },
    resume: function () {
      try {
        if (!ctx || !paused) return; paused = false; ctx.resume();
        if (cur && cur.song) { nextT = ctx.currentTime + 0.05; startTimer(); }
      } catch (e) {}
    },
    current: function () { return cur ? cur.name : null; },
    _voices: function () { return voices; }
  };
  return api;
})();
