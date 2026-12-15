// Original procedural chiptune music (Web Audio, no assets).
const Music = (function () {
  'use strict';
  const G = (typeof globalThis !== 'undefined') ? globalThis : window;
  const MASTER = 0.26, AHEAD = 0.15, MAXV = 60;
  let ctx = null, master = null, comp = null, duckG = null, muteG = null, dSend = null;
  let noiseBuf = null, wLead = null, wArp = null;
  let cur = null, nextT = 0, timer = null, tempo = 1, muted = false, paused = false;
  const activeNodes = new Set();
  const cache = {};

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function degMidi(root, sc, d) { const o = Math.floor(d / 7), i = ((d % 7) + 7) % 7; return root + sc[i] + 12 * o; }

  function safeCtx(fn) {
    try {
      if (ctx && ctx[fn]) {
        const p = ctx[fn]();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
  }

  function holdParam(p, now) {
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(now);
    else { p.cancelScheduledValues(now); p.setValueAtTime(p.value, now); }
  }

  // Audio-clocked callback immune to wall-clock vs suspended-AudioContext desync.
  function afterAudio(sec, fn) {
    if (!ctx) return function () {};
    const target = ctx.currentTime + Math.max(0, sec);
    let id = null, done = false;
    function check() {
      if (done) return;
      if (!ctx) { done = true; return; }
      const rem = target - ctx.currentTime;
      if (rem <= 0.02) { done = true; fn(); }
      else id = setTimeout(check, Math.max(40, Math.min(1000, rem * 1000 + 25)));
    }
    id = setTimeout(check, Math.max(40, sec * 1000 + 40));
    return function () { done = true; if (id) clearTimeout(id); };
  }

  function trackNode(tr, src, nodes) {
    activeNodes.add(src);
    if (tr && tr.nodes) tr.nodes.add(src);
    src.onended = function () {
      activeNodes.delete(src);
      if (tr && tr.nodes) tr.nodes.delete(src);
      for (let i = 0; i < nodes.length; i++) { try { nodes[i].disconnect(); } catch (e) {} }
    };
  }

  function pulseWave(duty) {
    const N = 32, re = new Float32Array(N), im = new Float32Array(N);
    for (let n = 1; n < N; n++) { re[n] = Math.sin(2 * Math.PI * n * duty) / (Math.PI * n); im[n] = (1 - Math.cos(2 * Math.PI * n * duty)) / (Math.PI * n); }
    return ctx.createPeriodicWave(re, im);
  }

  function init() {
    try {
      if (ctx) { if (ctx.state === 'suspended' && !paused) safeCtx('resume'); return !!ctx; }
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
      if (ctx.state === 'suspended' && !paused) safeCtx('resume');
      return true;
    } catch (e) { ctx = null; return false; }
  }

  function tone(tr, t, dur, f, vol, wave, o) {
    if (activeNodes.size >= MAXV || muted) return;
    dur = Math.max(0.01, dur);
    vol = Math.max(0.0002, vol);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    if (wave) osc.setPeriodicWave(wave); else osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, t);
    if (o && o.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.slideTo), t + dur);
    if (o && o.vib) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 6; lg.gain.value = f * 0.012; lfo.connect(lg); lg.connect(osc.frequency);
      trackNode(tr, lfo, [lfo, lg]);
      lfo.start(t); lfo.stop(t + dur + 0.06);
    }
    const att = Math.min(0.005, dur * 0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + att);
    g.gain.linearRampToValueAtTime(vol * 0.65, t + Math.max(att + 0.005, dur * 0.8));
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.02);
    osc.connect(g); g.connect(tr.gain);
    trackNode(tr, osc, [osc, g]);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  function noise(tr, t, dur, vol, type, freq, q) {
    if (activeNodes.size >= MAXV || muted) return;
    dur = Math.max(0.008, dur);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
    const att = Math.min(0.002, dur * 0.25);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(tr.gain);
    trackNode(tr, s, [s, f, g]);
    const bufDur = (noiseBuf && noiseBuf.duration) || 1;
    const off = Math.random() * Math.max(0, bufDur - dur - 0.04);
    s.start(t, off); s.stop(t + dur + 0.02);
  }
  function kick(tr, t, v) {
    if (activeNodes.size >= MAXV || muted) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, v), t + 0.0025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(tr.gain);
    trackNode(tr, o, [o, g]);
    o.start(t); o.stop(t + 0.22);
  }
  function snare(tr, t, v) { noise(tr, t, 0.13, v, 'bandpass', 1900, 0.8); tone(tr, t, 0.07, 190, v * 0.5, null); }
  function hat(tr, t, v, open) { noise(tr, t, open ? 0.12 : 0.04, v, 'highpass', 7500); }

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
  const BASS = [
    '0.2.0.2.0.2.0.2.', '0..0..1.0..0..1.', '0.0.1.0.2.0.1.0.',
    '0...0...2...1...', '0.0.2.0.0.0.2.1.', '0.002.0.0.001.2.'
  ];
  // theme definitions: root, scale, bpm, swing, progA, progB, bass pattern, drums, arp density, seeds
  const THEMES = [
    { root: 60, sc: SC.maj, bpm: 128, swing: 0, pa: [0, 4, 5, 3, 0, 4, 3, 4], pb: [5, 3, 0, 4, 5, 3, 1, 4], bass: 0, k: 'x...x...x...x..x', s: '....x.......x...', h: 'x.x.x.x.x.x.x.xx', arp: 1, seed: 11 },
    { root: 62, sc: SC.lyd, bpm: 132, swing: 0, pa: [0, 1, 4, 0, 0, 1, 5, 4], pb: [3, 4, 0, 5, 3, 4, 1, 4], bass: 2, k: 'x...x..xx...x...', s: '....x.......x..x', h: 'x.x.x.x.x.x.x.x.', arp: 1, seed: 23 },
    { root: 57, sc: SC.mix, bpm: 120, swing: 0.22, pa: [0, 6, 3, 0, 0, 6, 3, 4], pb: [5, 3, 6, 0, 5, 3, 6, 4], bass: 1, k: 'x.....x.x.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', arp: 2, seed: 37 },
    { root: 57, sc: SC.min, bpm: 126, swing: 0, pa: [0, 5, 2, 6, 0, 5, 3, 4], pb: [0, 3, 5, 4, 0, 3, 6, 4], bass: 3, k: 'x.......x.x.....', s: '........x.......', h: '..x...x...x...x.', arp: 2, seed: 41 },
    { root: 55, sc: SC.dor, bpm: 136, swing: 0, pa: [0, 3, 0, 6, 0, 3, 4, 6], pb: [5, 6, 0, 3, 5, 6, 4, 0], bass: 4, k: 'x..xx..xx..xx.x.', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', arp: 1, seed: 59 },
    // 5: Storm — driving dramatic minor pulse
    { root: 53, sc: SC.min, bpm: 138, swing: 0, pa: [0, 5, 3, 4, 0, 5, 6, 4], pb: [3, 5, 0, 6, 3, 4, 5, 4], bass: 5, k: 'x..xx...x..xx.x.', s: '....x.......x..x', h: 'x.xxx.xxx.xxx.xx', arp: 1, seed: 73 }
  ];

  function build(name, theme) {
    const key = name + ':' + theme;
    if (cache[key]) return cache[key];
    let S;
    if (name === 'title') {
      S = { root: 60, sc: SC.maj, bpm: 130, swing: 0, bars: 8, prog: [0, 4, 5, 2, 3, 0, 3, 4], bass: 2, k: 'x...x...x..xx...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', arp: 1, seed: 7 };
      S.lead = genMelody(S.prog, 8, 7, 3, 10);
    } else {
      const T = THEMES[Math.max(0, Math.min(THEMES.length - 1, theme | 0))];
      S = { root: T.root, sc: T.sc, bpm: T.bpm, swing: T.swing, bars: 16, prog: T.pa.concat(T.pb), bass: T.bass, k: T.k, s: T.s, h: T.h, arp: T.arp, seed: T.seed };
      S.lead = genMelody(T.pa, 8, T.seed, 3, 10).concat(genMelody(T.pb, 8, T.seed + 1000, 4, 11).map(e => ({ step: e.step + 128, deg: e.deg, len: e.len })));
    }
    S.len = S.bars * 16;
    S.leadAt = {}; S.lead.forEach(e => { S.leadAt[e.step] = e; });
    cache[key] = S; return S;
  }

  const ARP_SH = [0, 2, 4, 7, 4, 2];
  function stepOnce() {
    const tr = cur, S = tr.song, s = tr.step, tc = tempo;
    const sd = 60 / S.bpm / 4 / tc;
    const t = nextT + ((s % 2) ? S.swing * sd : 0);
    const bar = (s / 16) | 0, st = s % 16, d = S.prog[bar];
    // lead
    const L = S.leadAt[s];
    if (L) tone(tr, t, L.len * sd * 0.92, mtof(degMidi(S.root, S.sc, L.deg)), 0.15, wLead, L.len >= 4 ? { vib: true } : null);
    // arp
    if (S.arp === 1 || st % 2 === 0) {
      const sh = ARP_SH[(st >> (S.arp === 2 ? 1 : 0)) % 6];
      tone(tr, t, sd * 0.8, mtof(degMidi(S.root, S.sc, d + sh)), 0.045, wArp, null);
    }
    // bass
    const bp = BASS[S.bass], ch = bp.charAt(st);
    if (ch !== '.') {
      let gap = 1; while (gap < 8 && bp.charAt((st + gap) % 16) === '.') gap++;
      const m = degMidi(S.root, S.sc, d + (ch === '1' ? 4 : 0)) - (ch === '2' ? 12 : 24);
      tone(tr, t, Math.min(gap, 4) * sd * 0.9, mtof(m), 0.32, null, null);
    }
    // drums
    const fill = (bar % 8 === 7 && st >= 12);
    if (S.k.charAt(st) === 'x' && !fill) kick(tr, t, 0.5);
    if (S.s.charAt(st) === 'x' || fill) snare(tr, t, fill ? 0.14 : 0.2);
    if (S.h.charAt(st) === 'x') hat(tr, t, st % 4 === 2 ? 0.07 : 0.045, st === 14 && S.bpm < 130);
    tr.step = (s + 1) % S.len;
    nextT += sd;
  }

  function tick() {
    if (!ctx || ctx.state !== 'running' || !cur || paused || !cur.song) return;
    try {
      const now = ctx.currentTime;
      if (muted) { nextT = now + 0.05; return; }
      if (nextT < now - 0.5) nextT = now + 0.05;
      let guard = 0;
      while (nextT < now + AHEAD && guard++ < 32) stepOnce();
    } catch (e) {}
  }
  function startTimer() { if (timer) clearInterval(timer); timer = setInterval(tick, 25); }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function cleanupTrack(tr) {
    if (!tr) return;
    if (tr.cancelEnd) { tr.cancelEnd(); tr.cancelEnd = null; }
    if (tr.cancelFade) { tr.cancelFade(); tr.cancelFade = null; }
    if (tr.nodes) {
      tr.nodes.forEach(function (src) {
        activeNodes.delete(src);
        try { src.stop(); } catch (e) {}
      });
      tr.nodes.clear();
    }
    try { tr.gain.disconnect(); } catch (e) {}
  }

  function fadeOut(tr, sec) {
    if (!tr) return;
    if (tr.cancelEnd) { tr.cancelEnd(); tr.cancelEnd = null; }
    if (tr.cancelFade) { tr.cancelFade(); tr.cancelFade = null; }
    if (!ctx || ctx.state !== 'running') { cleanupTrack(tr); return; }
    sec = Math.max(0.02, sec || 0);
    try {
      const n = ctx.currentTime;
      holdParam(tr.gain.gain, n);
      tr.gain.gain.linearRampToValueAtTime(0.0001, n + sec);
    } catch (e) {}
    tr.cancelFade = afterAudio(sec + 0.05, function () { cleanupTrack(tr); });
  }

  function newTrack(name, theme, fadeIn) {
    const g = ctx.createGain(); g.gain.value = 0.0001;
    g.connect(duckG); g.connect(dSend);
    const n = ctx.currentTime, fi = Math.max(0.02, fadeIn === undefined ? 0.25 : fadeIn);
    g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(1, n + fi);
    return { name: name, theme: theme, gain: g, step: 0, song: null, nodes: new Set(), cancelEnd: null, cancelFade: null, pendingGameover: false };
  }

  function gameover(tr) {
    if (ctx.state === 'running') {
      const t0 = ctx.currentTime + 0.08;
      const seq = [[67, 0.42], [66, 0.42], [65, 0.42]];
      let t = t0;
      seq.forEach(function (n) {
        tone(tr, t, n[1] * 0.9, mtof(n[0]), 0.17, wLead, { slideTo: mtof(n[0]) * 0.93 });
        tone(tr, t, n[1] * 0.9, mtof(n[0] - 24), 0.28, null, null);
        t += n[1] + 0.06;
      });
      tone(tr, t, 1.9, mtof(64), 0.17, wLead, { slideTo: mtof(64) * 0.5, vib: true });
      tone(tr, t, 1.9, mtof(40), 0.3, null, { slideTo: mtof(40) * 0.6 });
      kick(tr, t + 1.95, 0.5);
      tone(tr, t + 2.05, 0.5, mtof(52), 0.2, wArp, { slideTo: mtof(52) * 0.5 });
    }
    tr.cancelEnd = afterAudio(4.4, function () { if (cur === tr) { cleanupTrack(tr); cur = null; } });
  }

  const api = {
    init: function () { try { return init(); } catch (e) { return false; } },
    play: function (name, opts) {
      try {
        if (!init()) return;
        opts = opts || {};
        const theme = (name === 'game') ? Math.max(0, Math.min(THEMES.length - 1, (opts.theme | 0))) : 0;
        if (cur && cur.name === name && cur.theme === theme && name !== 'gameover') return;
        if (name !== 'title' && name !== 'game' && name !== 'gameover') return;
        const isThemeSwitch = !!(cur && cur.name === 'game' && name === 'game');
        const xfade = (opts.fade !== undefined) ? Math.max(0.02, +opts.fade || 0.25) : (isThemeSwitch ? 0.6 : 0.25);
        if (cur) fadeOut(cur, xfade);
        const tr = newTrack(name, theme, name === 'gameover' ? 0.05 : xfade);
        cur = tr;
        if (name === 'gameover') {
          stopTimer();
          if (paused) tr.pendingGameover = true;
          else gameover(tr);
          return;
        }
        tr.song = build(name, theme);
        nextT = ctx.currentTime + (isThemeSwitch ? 0.06 : 0.1);
        if (!paused) startTimer();
      } catch (e) {}
    },
    stop: function (fadeSec) {
      try {
        if (fadeSec === undefined) fadeSec = 0.3;
        stopTimer();
        if (cur) fadeOut(cur, fadeSec);
        cur = null;
      } catch (e) {}
    },
    setTempoScale: function (s) {
      const v = (s === undefined || s === null) ? 1 : +s;
      tempo = isFinite(v) ? Math.max(0.85, Math.min(1.35, v)) : 1;
    },
    duck: function (seconds, level) {
      try {
        if (!ctx || !duckG) return;
        level = (level === undefined) ? 0.25 : level; seconds = seconds || 0.5;
        const n = ctx.currentTime, p = duckG.gain;
        holdParam(p, n);
        p.setTargetAtTime(level, n, 0.03);
        p.setTargetAtTime(1, n + seconds, 0.25);
      } catch (e) {}
    },
    setMuted: function (m) {
      muted = !!m;
      try {
        if (ctx && muteG) {
          const n = ctx.currentTime;
          if (!muted) nextT = n + 0.05;
          holdParam(muteG.gain, n);
          muteG.gain.setTargetAtTime(muted ? 0 : 1, n, 0.03);
        }
      } catch (e) {}
    },
    isMuted: function () { return muted; },
    pause: function () { try { if (!ctx || paused) return; paused = true; stopTimer(); safeCtx('suspend'); } catch (e) {} },
    resume: function () {
      try {
        if (!ctx || !paused) return;
        paused = false;
        safeCtx('resume');
        if (cur && cur.pendingGameover) { cur.pendingGameover = false; gameover(cur); }
        else if (cur && cur.song) { nextT = ctx.currentTime + 0.05; startTimer(); }
      } catch (e) {}
    },
    current: function () { return cur ? cur.name : null; },
    _voices: function () { return activeNodes.size; }
  };
  return api;
})();
