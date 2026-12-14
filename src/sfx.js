// Synthesized retro/chiptune sound module (Web Audio only, no assets).
const Sfx = (function () {
  'use strict';
  var VOL = 0.55;          // master level when unmuted
  var MAX_ACTIVE = 90;     // voice cap so spammed sounds can't pile up
  var ctx = null, master = null, comp = null, noiseBuf = null;
  var failed = false, muted = false;
  var active = new Set();  // currently scheduled source nodes

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function init() {
    if (failed) return;
    try {
      if (!ctx) {
        var g = (typeof window !== 'undefined') ? window : globalThis;
        var AC = g.AudioContext || g.webkitAudioContext;
        if (!AC) { failed = true; return; }
        ctx = new AC();
        comp = ctx.createDynamicsCompressor();
        try {
          comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 6;
          comp.attack.value = 0.003; comp.release.value = 0.15;
        } catch (e) {}
        master = ctx.createGain();
        master.gain.value = muted ? 0 : VOL;
        master.connect(comp);
        comp.connect(ctx.destination);
        var sr = ctx.sampleRate || 44100;
        noiseBuf = ctx.createBuffer(1, Math.max(1, Math.floor(sr)), sr);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended' && ctx.resume) {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) { failed = true; ctx = null; master = null; }
  }

  function ready() {
    if (failed) return false;
    if (!ctx) init();
    return !!(ctx && master);
  }

  // Wire a source -> [filter] -> gain -> master; clean everything up on end.
  function finish(src, nodes) {
    active.add(src);
    src.onended = function () {
      active.delete(src);
      for (var i = 0; i < nodes.length; i++) { try { nodes[i].disconnect(); } catch (e) {} }
    };
  }

  function envelope(gn, t, dur, vol, att) {
    att = att === undefined ? 0.004 : att;
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.linearRampToValueAtTime(vol, t + att);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  // Oscillator note with optional pitch sweep f0 -> f1 and optional filter.
  function tone(type, f0, f1, t, dur, vol, o) {
    if (active.size > MAX_ACTIVE) return;
    o = o || {};
    var osc = ctx.createOscillator(), gn = ctx.createGain(), nodes = [osc, gn], last = osc;
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) {
      if (o.mid) osc.frequency.exponentialRampToValueAtTime(o.mid[1], t + dur * o.mid[0]);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    }
    if (o.detune) osc.detune.setValueAtTime(o.detune, t);
    if (o.filter) {
      var f = ctx.createBiquadFilter();
      f.type = o.filter[0]; f.frequency.setValueAtTime(o.filter[1], t); f.Q.value = o.filter[2] || 1;
      last.connect(f); last = f; nodes.push(f);
    }
    envelope(gn, t, dur, vol, o.att);
    last.connect(gn); gn.connect(master);
    finish(osc, nodes);
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  // Filtered noise burst with optional filter sweep fa -> fb.
  function noise(t, dur, vol, ftype, fa, fb, q, att) {
    if (active.size > MAX_ACTIVE) return;
    var src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), gn = ctx.createGain();
    src.buffer = noiseBuf;
    f.type = ftype; f.Q.value = q || 1;
    f.frequency.setValueAtTime(fa, t);
    if (fb && fb !== fa) f.frequency.exponentialRampToValueAtTime(fb, t + dur);
    envelope(gn, t, dur, vol, att);
    src.connect(f); f.connect(gn); gn.connect(master);
    finish(src, [src, f, gn]);
    var off = Math.random() * Math.max(0, 1 - dur - 0.05);
    src.start(t, off); src.stop(t + dur + 0.03);
  }

  // Play a melody: list of [midi|null, beats]; returns total length in seconds.
  function seq(notes, t, step, type, vol, o, gate) {
    var at = t;
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i], len = n[1] * step;
      if (n[0] !== null) tone(type, mtof(n[0]), mtof(n[0]), at, Math.max(0.03, len * (gate || 0.9)), vol, o);
      at += len;
    }
    return at - t;
  }

  var S = {
    shot: function (t) {
      noise(t, 0.22, 0.9, 'lowpass', 5000, 250, 0.7, 0.002);
      tone('sine', 190, 38, t, 0.2, 0.85, { att: 0.002 });
      tone('square', 520, 60, t, 0.07, 0.22, { att: 0.002 });
    },
    empty: function (t) {
      tone('square', 1900, 1100, t, 0.025, 0.25, { att: 0.001 });
      noise(t, 0.02, 0.25, 'highpass', 3000, 3000, 1, 0.001);
      tone('square', 1300, 800, t + 0.045, 0.02, 0.15, { att: 0.001 });
    },
    quack: function (t) {
      tone('sawtooth', 330, 240, t, 0.15, 0.5, { mid: [0.35, 520], filter: ['bandpass', 1000, 3.5], att: 0.01 });
      tone('square', 165, 120, t, 0.15, 0.18, { mid: [0.35, 260], filter: ['bandpass', 900, 3], att: 0.01 });
    },
    flap: function (t) {
      noise(t, 0.06, 0.07, 'bandpass', 700, 300, 0.8, 0.012);
    },
    hit: function (t) {
      tone('square', 1100, 320, t, 0.12, 0.3, { att: 0.002 });
      tone('triangle', 1650, 480, t, 0.1, 0.18, { att: 0.002 });
    },
    fall: function (t) {
      tone('triangle', 1500, 180, t, 0.7, 0.34, { mid: [0.15, 1650], att: 0.02 });
      tone('sine', 1510, 185, t, 0.7, 0.16, { mid: [0.15, 1660], att: 0.02, detune: 18 });
    },
    land: function (t) {
      tone('sine', 150, 38, t, 0.13, 0.8, { att: 0.002 });
      noise(t, 0.06, 0.3, 'lowpass', 700, 150, 0.7, 0.002);
    },
    bark: function (t) {
      var offs = [0, 0.19];
      for (var i = 0; i < offs.length; i++) {
        var s = t + offs[i];
        tone('sawtooth', 260, 140, s, 0.11, 0.5, { filter: ['bandpass', 650, 2], att: 0.006 });
        noise(s, 0.1, 0.45, 'bandpass', 1100, 500, 1.4, 0.004);
      }
    },
    laugh: function (t) {
      // cheeky staccato: 10 notes, alternating high/low, ~1.2s
      var m = [79, 74, 79, 74, 81, 76, 81, 76, 83, 78];
      for (var i = 0; i < m.length; i++) {
        var s = t + i * 0.12, f = mtof(m[i]);
        tone('square', f, f * 0.96, s, 0.085, 0.24, { att: 0.003 });
      }
      tone('triangle', mtof(55), mtof(50), t, 1.2, 0.12, { att: 0.05 });
    },
    sniff: function (t) {
      noise(t, 0.04, 0.12, 'highpass', 2500, 4500, 1, 0.01);
    },
    roundStart: function (t) {
      var st = 0.1;
      seq([[67, 1], [72, 1], [76, 1], [79, 1], [76, 1], [79, 1], [84, 2], [null, 0.5], [83, 0.5], [79, 1], [72, 4]], t, st, 'square', 0.2, { att: 0.004 }, 0.85);
      seq([[48, 2], [55, 2], [48, 2], [55, 2], [53, 2], [55, 2]], t, st, 'triangle', 0.3, { att: 0.005 }, 0.9);
    },
    roundClear: function (t) {
      var st = 0.1;
      seq([[72, 1], [76, 1], [79, 2], [81, 1], [79, 1], [84, 3], [null, 1], [83, 1], [86, 5]], t, st, 'square', 0.2, { att: 0.004 }, 0.85);
      seq([[48, 4], [53, 4], [55, 4]], t, st, 'triangle', 0.3, { att: 0.005 }, 0.9);
    },
    perfect: function (t) {
      var arp = [60, 64, 67, 72, 76, 79, 84], i, s;
      for (i = 0; i < arp.length; i++) {
        s = t + i * 0.085;
        tone('square', mtof(arp[i]), mtof(arp[i]), s, 0.1, 0.2, { att: 0.003 });
      }
      for (i = 0; i < 4; i++) { // little trill
        s = t + 0.6 + i * 0.07;
        tone('square', mtof(i % 2 ? 84 : 86), mtof(i % 2 ? 84 : 86), s, 0.07, 0.2, { att: 0.003 });
      }
      var h = t + 0.9;  // held final chord
      tone('square', mtof(84), mtof(84), h, 0.6, 0.18, { att: 0.01 });
      tone('square', mtof(79), mtof(79), h, 0.6, 0.13, { att: 0.01 });
      tone('triangle', mtof(60), mtof(60), h, 0.6, 0.3, { att: 0.01 });
      tone('triangle', mtof(48), mtof(48), t, 1.5, 0.22, { att: 0.02 });
    },
    gameOver: function (t) {
      seq([[69, 3], [66, 3], [63, 3], [60, 3], [null, 0.5], [58, 1.5]], t, 0.1, 'square', 0.2, { att: 0.01 }, 0.9);
      seq([[45, 6], [43, 6], [41, 4]], t, 0.1, 'triangle', 0.3, { att: 0.01 }, 0.95);
      tone('square', mtof(58), mtof(40), t + 1.1, 0.5, 0.18, { att: 0.01 });
    },
    flyaway: function (t) {
      var m = [79, 78, 76, 75, 72, 71, 67, 66], i, s;
      for (i = 0; i < m.length; i++) {
        s = t + i * 0.075;
        tone('square', mtof(m[i]), mtof(m[i] - 0.6), s, 0.07, 0.2, { att: 0.003 });
      }
      tone('square', mtof(64), mtof(40), t + 0.6, 0.2, 0.18, { att: 0.005 });
      tone('triangle', mtof(52), mtof(36), t, 0.8, 0.22, { att: 0.01 });
    },
    point: function (t) {
      tone('square', 1319, 1319, t, 0.04, 0.16, { att: 0.002 });
      tone('square', 1760, 1760, t + 0.04, 0.07, 0.16, { att: 0.002 });
    },
    call: function (t) {
      for (var i = 0; i < 3; i++) { tone('sawtooth', 640 - i * 50, 360 - i * 20, t + i * 0.17, 0.13, 0.15, { att: 0.005 }); tone('square', 960, 540, t + i * 0.17, 0.1, 0.05, { att: 0.005 }); }
    },
    gold: function (t) {
      [1047, 1319, 1568, 2093, 2637].forEach(function (f, i) { tone('sine', f, f, t + i * 0.09, 0.3, 0.2, { att: 0.005 }); tone('triangle', f * 2, f * 2, t + i * 0.09, 0.2, 0.06, { att: 0.005 }); });
    },
    coin: function (t) {
      tone('square', 1319, 1319, t, 0.05, 0.1, { att: 0.002 }); tone('square', 1976, 1976, t + 0.05, 0.14, 0.1, { att: 0.002 });
    },
    buy: function (t) {
      [523, 659, 784, 1047].forEach(function (f, i) { tone('triangle', f, f, t + i * 0.08, 0.16, 0.2, { att: 0.004 }); });
    },
    sniff: function (t) {
      noise(t, 0.55, 0.3, 'bandpass', 400, 2600, 1.2, 0.06); tone('sine', 300, 900, t, 0.5, 0.08, { att: 0.05 });
    },
    step: function (t) {
      noise(t, 0.07, 0.16, 'lowpass', 520 + Math.random() * 260, 160, 0.8, 0.004);
    },
    splash: function (t) {
      noise(t, 0.28, 0.3, 'bandpass', 1800, 500, 0.9, 0.01);
    },
    reload: function (t) {
      tone('square', 340, 240, t, 0.05, 0.14, { att: 0.002 });
      tone('square', 520, 380, t + 0.32, 0.05, 0.16, { att: 0.002 });
      noise(t + 0.34, 0.05, 0.14, 'highpass', 2500, 2500, 0.7, 0.002);
    },
    thunder: function (t) {
      noise(t, 2.6, 0.95, 'lowpass', 520, 60, 0.7, 0.06);
      noise(t + 0.2, 1.8, 0.55, 'lowpass', 260, 45, 0.7, 0.12);
      tone('sine', 62, 26, t, 2.0, 0.55, { att: 0.06 });
    },
    click: function (t) {
      tone('square', 900, 500, t, 0.03, 0.18, { att: 0.001 });
    }
  };

  function play(name) {
    try {
      if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(S, name)) return;
      if (!ready()) return;
      if (ctx.state === 'suspended' && ctx.resume) { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
      S[name](ctx.currentTime + 0.005);
    } catch (e) {}
  }

  function setGain(v, ramp) {
    try {
      if (!master) return;
      var now = ctx.currentTime, g = master.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(v, now + ramp);
    } catch (e) {}
  }

  function setMuted(m) {
    muted = !!m;
    setGain(muted ? 0 : VOL, 0.02);
  }

  function isMuted() { return muted; }

  function stopAll() {
    try {
      if (!ctx || !master) return;
      var now = ctx.currentTime, g = master.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + 0.015);
      var srcs = Array.from(active);
      for (var i = 0; i < srcs.length; i++) { try { srcs[i].stop(now + 0.02); } catch (e) {} }
      g.setValueAtTime(0, now + 0.05);
      g.linearRampToValueAtTime(muted ? 0 : VOL, now + 0.07); // restore (respects mute)
    } catch (e) {}
  }

  return { init: init, play: play, setMuted: setMuted, isMuted: isMuted, stopAll: stopAll };
})();
