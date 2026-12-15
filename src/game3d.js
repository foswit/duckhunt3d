// ===== game3d.js : actors, particles, HUD, game logic =====
(function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const damp = (k, dt) => 1 - Math.exp(-k * dt);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const $ = (id) => document.getElementById(id);

  // ---------- renderer ----------
  const TIERS = [
    { name: 'POTATO', pr: 0.6, cap: 1, post: 0, msaa: 0, bloom: 0, shafts: 0, grain: 0, grass: 1800, trees: 18, motes: 0, oct: 2, birds: 0, rain: 200 },
    { name: 'LOW', pr: 0.85, cap: 1, post: 0, msaa: 0, bloom: 0, shafts: 0, grain: 0, grass: 6200, trees: 38, motes: 50, oct: 3, birds: 0, rain: 600 },
    { name: 'MEDIUM', pr: 1, cap: 1, post: 1, msaa: 0, bloom: 1, shafts: 0, grain: 0, grass: 14000, trees: 58, motes: 110, oct: 4, birds: 5, rain: 1100 },
    { name: 'HIGH', pr: 1, cap: 1.5, post: 1, msaa: 4, bloom: 1, shafts: 1, grain: 1, grass: 22000, trees: 70, motes: 170, oct: 5, birds: 9, rain: 1800 },
    { name: 'ULTRA', pr: 1, cap: 2, post: 1, msaa: 4, bloom: 1, shafts: 1, grain: 1, grass: 28000, trees: 70, motes: 220, oct: 5, birds: 9, rain: 2400 }
  ];
  function estimateTier() {
    let gpu = '';
    try {
      const c = document.createElement('canvas'); const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (gl) { const e = gl.getExtension('WEBGL_debug_renderer_info'); if (e) gpu = String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)); const l = gl.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); }
    } catch (e) { }
    const ua = navigator.userAgent, mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
    const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
    let t = 3;
    if (/SwiftShader|llvmpipe|Software|softpipe|Basic Render Driver|Microsoft Basic|Mesa/i.test(gpu)) t = 0;
    else if (/Mali-4|Mali-T[0-6]|Adreno.{0,12}\b[2-4]\d\d\b|PowerVR|VideoCore|GMA|HD Graphics [2-5]\d\d\d?\b|UHD Graphics 6[0-1]\d/i.test(gpu)) t = 1;
    else if (mobile || /Intel/i.test(gpu)) t = 2;
    if (mem <= 2 || cores <= 2) t = Math.min(t, 1);
    return { tier: t, gpu };
  }
  const EST = estimateTier();
  let renderer;
  try {
    try { renderer = new T.WebGLRenderer({ antialias: EST.tier === 1, powerPreference: 'high-performance' }); }
    catch (e1) { renderer = new T.WebGLRenderer({ antialias: false }); }
  } catch (e) { document.getElementById('nogl').style.display = 'flex'; return; }
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); }, false);
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    if (typeof Land !== 'undefined' && Land.onContextRestored) Land.onContextRestored();
    Post.onContextRestored();
  }, false);
  let PR = 1;
  $('app').appendChild(renderer.domElement);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(55, 1, 0.3, 700);
  const CAM = new T.Vector3(0, 2.2, 8), TGT = new T.Vector3(0, 5.2, -14);
  camera.position.copy(CAM); camera.lookAt(TGT); camera.updateMatrixWorld();
  World.init(scene);
  Post.init(renderer, scene, camera);
  let props = null, pm = null;
  let walkActive = false;
  function resizeCore() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), a = w / h;
    renderer.setSize(w, h); camera.aspect = a;
    if (walkActive) {
      const base = a >= 1.3 ? 72 : Math.min(98, 72 * Math.pow(1.3 / a, 0.5));
      camera.fov = Math.max(10, base * (1 - W.zoom * zoomK()) - (G.slowFor > 0 ? 6 : 0));
    } else {
      camera.fov = a >= 1.3 ? 55 : Math.min(85, 55 * Math.pow(1.3 / a, 0.7));
    }
    camera.updateProjectionMatrix(); World.setViewport(renderer.domElement.height);
    if (pm) pm.uniforms.uScale.value = renderer.domElement.height * 0.9 / 38;
    if (props && props.glow) props.glow.material.uniforms.uScale.value = renderer.domElement.height * 0.65;
  }
  function resize() {
    const q = TIERS[tier]; PR = Math.max(0.4, Math.min(window.devicePixelRatio || 1, q.cap) * q.pr);
    renderer.setPixelRatio(PR); resizeCore(); Post.resize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight), PR);
  }
  // ---- adaptive quality ----
  const qchip = $('qchip');
  let tier = 3, autoQ = true, ceiling = 4, fpsShown = 60, qMode = 0;
  const QCYCLE = ['AUTO', 4, 3, 2, 1, 0];
  function updateQChip() { qchip.textContent = (autoQ ? 'AUTO \u00b7 ' : '') + TIERS[tier].name + ' \u00b7 ' + Math.round(fpsShown) + ' FPS'; }
  function applyTier(i) {
    tier = Math.max(0, Math.min(TIERS.length - 1, i)); const q = TIERS[tier];
    PR = Math.max(0.4, Math.min(window.devicePixelRatio || 1, q.cap) * q.pr);
    renderer.setPixelRatio(PR); World.setDetail(q);
    if (typeof Land !== 'undefined' && Land.active) Land.setTier(tier);
    document.body.classList.toggle('lowfx', tier <= 1);
    resizeCore(); Post.build(q); updateQChip();
  }
  function cycleQuality() {
    qMode = (qMode + 1) % QCYCLE.length; const v = QCYCLE[qMode];
    if (v === 'AUTO') { autoQ = true; ceiling = 4; tuneCool = 1; } else { autoQ = false; applyTier(v); }
    updateQChip();
  }
  qchip.addEventListener('click', (e) => { e.stopPropagation(); cycleQuality(); qchip.blur(); });
  let tAcc = 0, tN = 0, tuneCool = 1.0, goodWin = 0, lastUp = -1, slowRun = 0;
  function tune(raw) {
    if (document.hidden || raw <= 0 || raw > 2) return;
    if (raw > 0.14) {
      fpsShown = Math.min(fpsShown, Math.max(1, 1 / raw));
      if (++slowRun >= 2 && autoQ && !G.paused && tier > 0) {
        slowRun = 0;
        const drop = (raw > 0.32 && tier >= 2) ? 2 : 1;
        applyTier(tier - drop); ceiling = Math.min(ceiling, tier); tuneCool = 1.0; tAcc = 0; tN = 0; goodWin = 0;
      } else updateQChip();
      return;
    }
    slowRun = 0;
    tuneCool -= raw; if (tuneCool > 0) return;
    tAcc += raw; tN++;
    if (tAcc < 0.8) return;
    const instFps = tN / tAcc; fpsShown = fpsShown * 0.35 + instFps * 0.65; tAcc = 0; tN = 0; updateQChip();
    if (!autoQ || G.paused) return;
    if (fpsShown < 36 && tier > 0) {
      if (lastUp === tier) ceiling = tier - 1;
      const drop = (fpsShown < 18 && tier >= 2) ? 2 : 1;
      applyTier(tier - drop); tuneCool = 1.0; goodWin = 0;
    } else if (fpsShown >= 57) {
      if (++goodWin >= 4 && tier < ceiling) { lastUp = tier + 1; applyTier(tier + 1); tuneCool = 2.5; goodWin = 0; }
    } else goodWin = 0;
  }
  window.addEventListener('resize', resize);
  applyTier(EST.tier);

  // ---------- toon material for actors ----------
  const TV = `varying vec3 vN,vV; varying float vD;
void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=-mv.xyz;vD=length(mv.xyz);gl_Position=projectionMatrix*mv;}`;
  const TF = `varying vec3 vN,vV; varying float vD; uniform vec3 uColor,uSunV,uSunCol,uAmb,uRimCol,uFogCol; uniform float uFogDen,uFlash,uEmis;
void main(){
  vec3 N=normalize(vN),V=normalize(vV),L=normalize(uSunV);
  float ndl=dot(N,L); float lit=smoothstep(-0.08,0.08,ndl)*0.5+smoothstep(0.3,0.48,ndl)*0.5;
  vec3 col=uColor*(uAmb*1.05+uSunCol*lit*0.9);
  float fr=pow(max(1.-max(dot(N,V),0.),1e-4),3.); col+=uRimCol*fr*(0.4+0.6*lit)*0.6;
  col+=uColor*uEmis; col=mix(col,vec3(1.6,1.5,1.4),uFlash);
  col=mix(col,uFogCol,1.-exp(-uFogDen*vD));
  gl_FragColor=vec4(col,1.);
}`;
  function toon(hex, emis, flashU) {
    return finish(new T.ShaderMaterial({
      uniforms: { uColor: { value: lin(hex) }, uFlash: flashU || { value: 0 }, uEmis: { value: emis || 0 }, uSunV: U.uSunV, uSunCol: U.uSunCol, uAmb: U.uAmb, uRimCol: U.uRimCol, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
      vertexShader: TV, fragmentShader: TF
    }));
  }
  const SPH = new T.SphereGeometry(1, 20, 14), CYL = new T.CylinderGeometry(1, 1, 1, 10), CONE = new T.ConeGeometry(1, 1, 10), RING = new T.TorusGeometry(0.3, 0.055, 8, 18);
  function mesh(geo, mat, x, y, z, sx, sy, sz, parent) {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); if (parent) parent.add(m); return m;
  }

  // ---------- ducks ----------
  const DPAL = {
    black: { body: 0x2c313d, belly: 0x5b6475, head: 0x1f9a5c, bill: 0xffa21a, wing: 0x3a4154, tip: 0x1b1f2c, spec: 0x2d6cdf, ring: 0xffffff },
    blue: { body: 0x2f63d8, belly: 0x77a6ff, head: 0x14b8b0, bill: 0xffd22a, wing: 0x2550b8, tip: 0x16328a, spec: 0xffffff, ring: null },
    red: { body: 0xc9532a, belly: 0xf29a58, head: 0x4a1f1a, bill: 0xffb52a, wing: 0xa63a1c, tip: 0x5e1e10, spec: 0xffd98a, ring: null },
    gold: { body: 0xffc21a, belly: 0xfff0a0, head: 0xffe45a, bill: 0xff7a1a, wing: 0xe0a010, tip: 0xa86a00, spec: 0xffffff, ring: 0xffffff },
    mega: { body: 0x3a1f5c, belly: 0x7a4aa8, head: 0xb01e3a, bill: 0xffd22a, wing: 0x2a1544, tip: 0xff2a4a, spec: 0xff7a9a, ring: 0xffffff }
  };
  const DPAL_LIN = {};
  for (const k in DPAL) DPAL_LIN[k] = { body: lin(DPAL[k].body), belly: lin(DPAL[k].belly) };
  const WHITE_COL = new T.Color(1, 1, 1);
  function makeDuck(color) {
    const P = DPAL[color], g = new T.Group(), body = new T.Group(); g.add(body);
    const mats = [], matCache = {}, flashU = { value: 0 };
    const M = (hex, e, noGlow) => {
      const key = hex + ':' + (e || 0) + ':' + (noGlow ? 1 : 0);
      let m = matCache[key];
      if (!m) {
        m = toon(hex, e, flashU);
        if (noGlow) m.userData.noGlow = true;
        matCache[key] = m; mats.push(m);
      }
      return m;
    };
    mesh(SPH, M(P.body), 0, 0, 0, 1.15, 0.62, 0.62, body);
    mesh(SPH, M(P.belly), 0.05, -0.24, 0, 0.88, 0.38, 0.56, body);
    mesh(SPH, M(P.body), 0.7, 0.08, 0, 0.55, 0.5, 0.5, body);
    const head = new T.Group(); head.position.set(1.05, 0.42, 0); body.add(head);
    mesh(SPH, M(P.head), 0, 0, 0, 0.42, 0.4, 0.4, head);
    mesh(SPH, M(P.bill), 0.4, -0.04, 0, 0.34, 0.09, 0.21, head);
    mesh(SPH, M(P.bill), 0.38, -0.12, 0, 0.3, 0.05, 0.17, head);
    for (const s of [-1, 1]) {
      mesh(SPH, M(0xffffff, 0.6), 0.2, 0.1, s * 0.3, 0.1, 0.11, 0.07, head);
      mesh(SPH, M(0x050505, 0, true), 0.27, 0.1, s * 0.33, 0.05, 0.06, 0.04, head);
    }
    if (P.ring) { const r = mesh(RING, M(P.ring, 0.3), 0.85, 0.28, 0, 1, 1, 1, body); r.rotation.y = Math.PI / 2; r.rotation.z = 0.3; }
    mesh(CONE, M(P.tip), -1.25, 0.18, 0, 0.3, 0.7, 0.55, body).rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) mesh(SPH, M(0xff8a1a), 0.15, -0.58, s * 0.2, 0.18, 0.05, 0.12, body);
    const wings = [];
    for (const s of [-1, 1]) {
      const pivot = new T.Group(); pivot.position.set(0.1, 0.3, s * 0.4); body.add(pivot);
      mesh(SPH, M(P.wing), -0.1, 0, s * 0.8, 0.62, 0.06, 0.85, pivot);
      mesh(SPH, M(P.spec), 0.12, 0.075, s * 0.55, 0.14, 0.012, 0.3, pivot);
      const outer = new T.Group(); outer.position.set(0, 0, s * 1.6); pivot.add(outer);
      mesh(SPH, M(P.tip), -0.25, 0, s * 0.6, 0.5, 0.045, 0.75, outer);
      wings.push({ pivot, outer, s });
    }
    const d = {
      group: g, body, head, wings, mats, color, radius: 1.35, phase: Math.random() * 6, yaw: 0, roll: 0, spin: 0, t: 0, flash: 0,
      setFlash(v) { if (flashU.value !== v) flashU.value = v; },
      update(dt, state, vx, vy, vz) {
        this.t += dt;
        const sp = Math.hypot(vx, vy, vz);
        if (state === 'fly' || state === 'away') {
          this.phase += dt * (9 + sp * 0.55);
          const f = Math.sin(this.phase);
          for (let i = 0; i < wings.length; i++) { const w = wings[i]; w.pivot.rotation.x = -w.s * (0.75 * f + 0.1); w.outer.rotation.x = -w.s * (0.45 * Math.sin(this.phase - 1.0)); }
          body.position.y = f * 0.07; head.rotation.z = Math.sin(this.phase * 0.5) * 0.05;
          const ty = Math.atan2(-vz, vx); let dy = ty - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          this.yaw += dy * damp(7, dt); this.roll += (clamp(-dy * 1.4, -0.7, 0.7) - this.roll) * damp(6, dt);
          g.rotation.set(this.roll, this.yaw, clamp(Math.atan2(vy, Math.hypot(vx, vz)) * 0.8, -0.8, 0.8), 'YZX');
          this.spin = 0;
          if (g.scale.x !== 1 || g.scale.y !== 1 || g.scale.z !== 1) g.scale.setScalar(1);
          if (flashU.value !== 0) flashU.value = 0;
        } else if (state === 'hit') {
          for (let i = 0; i < wings.length; i++) { const w = wings[i]; w.pivot.rotation.x = -w.s * 0.5; w.outer.rotation.x = -w.s * 0.2; }
          const k = 1 + 0.25 * Math.max(0, 1 - this.t * 5);
          g.scale.set(k, 1 / k, k); this.setFlash(Math.max(0, 1 - this.t * 3.2));
          g.rotation.z += dt * 0.5;
        } else if (state === 'fall') {
          this.spin += dt * 9; if (flashU.value !== 0) flashU.value = 0;
          if (g.scale.x !== 1 || g.scale.y !== 1 || g.scale.z !== 1) g.scale.setScalar(1);
          const s14 = Math.sin(this.t * 14);
          for (let i = 0; i < wings.length; i++) { const w = wings[i]; w.pivot.rotation.x = w.s * (0.9 + 0.35 * s14); w.outer.rotation.x = w.s * 0.4; }
          g.rotation.set(this.spin, this.yaw, -1.3, 'YZX');
        }
      }
    };
    return d;
  }
  const duckPool = { black: [], blue: [], red: [], gold: [], mega: [] };
  function getDuck(color) {
    let d = duckPool[color].find(x => !x.inUse);
    if (!d) { d = makeDuck(color); duckPool[color].push(d); scene.add(d.group); }
    d.inUse = true; d.group.visible = true; d.t = 0; d.spin = 0; d.roll = 0; d.setFlash(0); return d;
  }
  function freeDuck(d) {
    d.inUse = false; d.held = false; d.group.visible = false;
    if (d.group.parent !== scene) scene.add(d.group);
    d.group.scale.setScalar(1); d.group.rotation.set(0, 0, 0); d.setFlash(0);
  }

  // ---------- dog ----------
  function makeDog() {
    const g = new T.Group(), side = new T.Group(), front = new T.Group(); g.add(side, front);
    const coat = toon(0xc77a2e), light = toon(0xf0b365), dark = toon(0x6a3512), noseM = toon(0x101010), white = toon(0xffffff, 0.5);
    const tongueM = toon(0xff6f86, 0.2), mouthM = toon(0x4a0e18), collarM = toon(0xd43a3a, 0.1), pup = toon(0x060606);
    // front (pop-up)
    mesh(SPH, coat, 0, 0.95, 0, 0.95, 1.0, 0.75, front);
    mesh(SPH, light, 0, 0.8, 0.5, 0.6, 0.7, 0.35, front);
    mesh(new T.TorusGeometry(0.55, 0.09, 8, 20), collarM, 0, 1.75, 0, 1, 1, 1, front).rotation.x = Math.PI / 2;
    const head = new T.Group(); head.position.set(0, 2.1, 0.05); front.add(head);
    mesh(SPH, coat, 0, 0, 0, 0.74, 0.68, 0.68, head);
    mesh(SPH, light, 0, -0.16, 0.5, 0.42, 0.3, 0.36, head);
    mesh(SPH, noseM, 0, -0.01, 0.84, 0.15, 0.11, 0.11, head);
    const eyes = [];
    for (const s of [-1, 1]) {
      const e = mesh(SPH, white, s * 0.27, 0.2, 0.52, 0.16, 0.18, 0.1, head);
      mesh(SPH, pup, 0, 0, 0.7, 0.45, 0.5, 0.4, e);
      eyes.push(e);
    }
    const mouth = mesh(SPH, mouthM, 0, -0.3, 0.56, 0.27, 0.02, 0.2, head);
    const tongue = mesh(SPH, tongueM, 0, -0.34, 0.62, 0.11, 0.02, 0.17, head);
    const jaw = mesh(SPH, light, 0, -0.38, 0.45, 0.28, 0.1, 0.27, head);
    const ears = [];
    for (const s of [-1, 1]) {
      const p = new T.Group(); p.position.set(s * 0.64, 0.32, 0); head.add(p);
      mesh(SPH, dark, s * 0.12, -0.45, 0, 0.2, 0.55, 0.14, p); ears.push(p);
    }
    const arms = [];
    for (const s of [-1, 1]) {
      const p = new T.Group(); p.position.set(s * 0.88, 1.4, 0.05); front.add(p);
      mesh(CYL, coat, 0, 0.5, 0, 0.17, 1.0, 0.17, p);
      mesh(SPH, light, 0, 1.03, 0, 0.23, 0.23, 0.23, p);
      const hold = new T.Group(); hold.position.set(0, 1.18, 0); p.add(hold);
      arms.push({ p, hold, s });
    }
    // side (walking)
    const sb = new T.Group(); side.add(sb);
    mesh(SPH, coat, 0, 1.0, 0, 1.15, 0.55, 0.5, sb); mesh(SPH, light, 0.1, 0.78, 0, 0.8, 0.28, 0.4, sb);
    const sh = new T.Group(); sh.position.set(1.05, 1.1, 0); sb.add(sh);
    mesh(SPH, coat, 0, 0, 0, 0.5, 0.45, 0.42, sh); mesh(SPH, light, 0.5, -0.12, 0, 0.38, 0.24, 0.26, sh); mesh(SPH, noseM, 0.86, -0.07, 0, 0.1, 0.09, 0.09, sh);
    for (const s of [-1, 1]) {
      const e = mesh(SPH, white, 0.22, 0.14, s * 0.3, 0.12, 0.13, 0.08, sh); mesh(SPH, pup, 0.5, 0, 0.6 * s, 0.4, 0.5, 0.3, e);
      const ep = new T.Group(); ep.position.set(-0.1, 0.22, s * 0.37); sh.add(ep); mesh(SPH, dark, 0, -0.34, 0, 0.2, 0.42, 0.1, ep);
    }
    const tail = new T.Group(); tail.position.set(-1.1, 1.2, 0); sb.add(tail); mesh(SPH, coat, -0.45, 0.2, 0, 0.55, 0.11, 0.11, tail);
    const legs = [];
    for (const x of [0.65, -0.65]) for (const z of [-0.28, 0.28]) {
      const p = new T.Group(); p.position.set(x, 0.85, z); sb.add(p);
      mesh(CYL, coat, 0, -0.4, 0, 0.13, 0.85, 0.13, p); mesh(SPH, light, 0.06, -0.85, 0, 0.2, 0.12, 0.16, p); legs.push(p);
    }
    const D = {
      group: g, pose: 'hidden', t: 0, held: [], jumpU: 0,
      setPose(name) {
        this.pose = name; g.visible = name !== 'hidden';
        side.visible = (name === 'walk' || name === 'alert' || name === 'jump'); front.visible = !side.visible;
        this.release();
      },
      hold(colors) {
        this.release();
        colors.forEach((c, i) => {
          const d = getDuck(c); d.group.parent && d.group.parent.remove(d.group);
          const a = arms[i === 0 ? 0 : 1]; a.hold.add(d.group); d.group.position.set(0, 0.25, 0);
          d.update(0.016, 'fall', 0, -1, 0); d.group.scale.setScalar(0.62); d.group.rotation.set(0.3, 0, -Math.PI / 2);
          for (const w of d.wings) { w.pivot.rotation.x = w.s * 1.1; w.outer.rotation.x = w.s * 0.5; }
          d.held = true; this.held.push(d);
        });
      },
      release() { for (const h of this.held) freeDuck(h); this.held.length = 0; },
      update(dt) {
        this.t += dt; const t = this.t, p = this.pose;
        if (p === 'walk') {
          legs.forEach((l, i) => l.rotation.z = Math.sin(t * 10 + (i % 3 === 0 ? 0 : Math.PI)) * 0.65);
          sb.position.y = Math.abs(Math.sin(t * 10)) * 0.08; sb.rotation.z = 0; sh.rotation.z = -0.55 + Math.sin(t * 8) * 0.12; tail.rotation.z = 0.5 + Math.sin(t * 14) * 0.35;
        } else if (p === 'alert') {
          legs.forEach(l => l.rotation.z = 0); legs[0].rotation.z = 1.15; sb.position.y = 0; sb.rotation.z = 0.05; sh.rotation.z = 0.4; tail.rotation.z = 0.8 + Math.sin(t * 20) * 0.1;
        } else if (p === 'jump') {
          const u = this.jumpU; sb.position.y = 0; sb.rotation.z = 0.55 - u * 1.2; sh.rotation.z = 0.2 - u * 0.5;
          legs.forEach((l, i) => l.rotation.z = (i < 2 ? 1 : -1) * (1.0 - u * 0.5)); tail.rotation.z = 0.2;
        } else if (p === 'one' || p === 'two' || p === 'laugh') {
          const lf = p === 'laugh';
          const open = lf ? 0.55 + 0.45 * Math.abs(Math.sin(t * 18)) : 0;
          mouth.scale.y = 0.02 + open * 0.2; mouth.position.y = -0.3 - open * 0.04; tongue.scale.y = 0.02 + open * 0.07; jaw.position.y = -0.38 - open * 0.13;
          const blink = !lf && (t % 2.4) < 0.12; eyes.forEach(e => e.scale.y = lf ? 0.04 : (blink ? 0.03 : 0.18));
          head.rotation.z = lf ? Math.sin(t * 26) * 0.1 : Math.sin(t * 2) * 0.03; head.rotation.x = lf ? -0.3 : 0;
          front.position.y = lf ? Math.abs(Math.sin(t * 18)) * 0.12 : Math.sin(t * 3) * 0.03;
          ears.forEach((e, i) => e.rotation.z = (i === 0 ? 1 : -1) * (0.25 + Math.sin(t * (lf ? 22 : 4) + i) * 0.18));
          arms.forEach((a) => {
            const s = a.s;
            if (lf) a.p.rotation.z = s > 0 ? Math.PI - 0.6 : -(Math.PI - 0.6);
            else if (p === 'two') a.p.rotation.z = -s * 0.32;
            else a.p.rotation.z = (s < 0) ? 0.3 : -(Math.PI - 0.3);
          });
        }
      }
    };
    D.setPose('hidden'); scene.add(g); return D;
  }
  const dog = makeDog();

  // ---------- particles ----------
  const MAXP = 700;
  const pg = new T.BufferGeometry(), pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 4), pSize = new Float32Array(MAXP);
  const pPosAttr = new T.BufferAttribute(pPos, 3), pColAttr = new T.BufferAttribute(pCol, 4), pSizeAttr = new T.BufferAttribute(pSize, 1);
  if (T.DynamicDrawUsage !== undefined) { pPosAttr.setUsage(T.DynamicDrawUsage); pColAttr.setUsage(T.DynamicDrawUsage); pSizeAttr.setUsage(T.DynamicDrawUsage); }
  pg.setAttribute('position', pPosAttr); pg.setAttribute('aCol', pColAttr); pg.setAttribute('aSize', pSizeAttr);
  pg.setDrawRange(0, 0);
  pm = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aCol; attribute float aSize; varying vec4 vC; uniform float uScale;
void main(){vec4 mv=modelViewMatrix*vec4(position,1.); vC=aCol; gl_PointSize=aSize*uScale/max(-mv.z,0.5); gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying vec4 vC; void main(){vec2 q=gl_PointCoord-.5; float d=length(q); float a=(1.-smoothstep(.15,.5,d))*vC.a; if(a<0.01)discard; gl_FragColor=vec4(vC.rgb*(1.+(1.-smoothstep(0.,.3,d))*.6),a);}`,
    uniforms: { uScale: { value: renderer.domElement.height * 0.9 / 38 } }
  });
  finish(pm); const pts = new T.Points(pg, pm); pts.frustumCulled = false; pts.visible = false; scene.add(pts);
  const parts = []; for (let i = 0; i < MAXP; i++) parts.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, r: 1, g: 1, b: 1, grav: 0, drag: 0, ph: 0 });
  let pCount = 0, pOver = 0;
  function spawnP(x, y, z, vx, vy, vz, life, size, r, g, b, grav, drag) {
    let p;
    if (pCount < MAXP) { p = parts[pCount++]; }
    else { p = parts[pOver]; pOver = (pOver + 1) % MAXP; }
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = life; p.max = life; p.size = size; p.r = r; p.g = g; p.b = b; p.grav = grav; p.drag = drag; p.ph = Math.random() * 6;
  }
  const FX = {
    feathers(pos, color) {
      const P = DPAL_LIN[color], c = P.body, c2 = P.belly, w = WHITE_COL;
      const cnt = tier === 0 ? 16 : 34;
      for (let i = 0; i < cnt; i++) { const cc = i % 5 === 0 ? w : (i % 2 ? c : c2); const a = Math.random() * 6.283, s = rnd(2, 7); spawnP(pos.x, pos.y, pos.z, Math.cos(a) * s, rnd(1, 6), Math.sin(a) * s * 0.5, rnd(1.2, 2.2), rnd(14, 30), cc.r * 1.6, cc.g * 1.6, cc.b * 1.6, -3.2, 1.6); }
    },
    sparks(pos, n) {
      const cnt = tier === 0 ? Math.max(3, (n * 0.5) | 0) : n;
      for (let i = 0; i < cnt; i++) { const a = Math.random() * 6.283, e = rnd(-0.5, 1), s = rnd(4, 11); spawnP(pos.x, pos.y, pos.z, Math.cos(a) * s, e * s, Math.sin(a) * s, rnd(0.25, 0.6), rnd(6, 11), 2.2, 1.6, 0.6, -9, 1.2); }
    },
    dust(pos) {
      const cnt = tier === 0 ? 7 : 14;
      for (let i = 0; i < cnt; i++) { const a = Math.random() * 6.283; spawnP(pos.x, pos.y, pos.z, Math.cos(a) * rnd(0.5, 2.5), rnd(0.3, 1.8), Math.sin(a) * rnd(0.3, 1.5), rnd(0.6, 1.3), rnd(40, 80), 0.5, 0.42, 0.28, 0.3, 2.2); }
    },
    stars(pos) {
      const cnt = tier === 0 ? 5 : 10;
      for (let i = 0; i < cnt; i++) { const a = i / cnt * 6.283; spawnP(pos.x, pos.y, pos.z, Math.cos(a) * 3, rnd(0, 2), Math.sin(a) * 1.5, rnd(0.5, 0.9), rnd(10, 16), 2.2, 1.9, 0.4, -1, 1.5); }
    },
    confetti(origin) {
      const cols = [[3, 0.4, 0.4], [0.5, 2.6, 0.7], [0.6, 1.1, 3.2], [3.2, 2.5, 0.4], [2.6, 0.7, 2.8]];
      const cnt = tier === 0 ? 70 : 140;
      let ox = 0, oy = 12, oz = -3;
      if (origin) { ox = origin.x; oy = origin.y; oz = origin.z; }
      else if (walkActive) { ox = W.x - Math.sin(W.yaw) * 12; oy = W.fy + 10; oz = W.z - Math.cos(W.yaw) * 12; }
      for (let i = 0; i < cnt; i++) { const c = cols[i % 5]; spawnP(ox + rnd(-10, 10), oy + rnd(-2, 5), oz + rnd(-6, 6), rnd(-1.5, 1.5), rnd(-3, 1), rnd(-0.8, 0.8), rnd(3, 5), rnd(14, 24), c[0], c[1], c[2], -3, 0.8); }
    },
    update(dt, t) {
      if (pCount === 0) { if (pts.visible) { pts.visible = false; pg.setDrawRange(0, 0); } return; }
      let i = 0;
      while (i < pCount) {
        const p = parts[i];
        p.life -= dt;
        if (p.life <= 0) {
          pCount--;
          if (i !== pCount) { const tmp = parts[i]; parts[i] = parts[pCount]; parts[pCount] = tmp; }
          continue;
        }
        const dr = Math.exp(-p.drag * dt);
        p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr + p.grav * dt;
        p.x += (p.vx + Math.sin(t * 5 + p.ph) * 0.8 * (p.grav < -2 && p.grav > -4 ? 1 : 0)) * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const k = p.life / p.max;
        const i3 = i * 3, i4 = i * 4;
        pPos[i3] = p.x; pPos[i3 + 1] = p.y; pPos[i3 + 2] = p.z;
        pCol[i4] = p.r; pCol[i4 + 1] = p.g; pCol[i4 + 2] = p.b; pCol[i4 + 3] = Math.min(1, k * 2.2);
        pSize[i] = p.size * (0.6 + 0.4 * Math.abs(Math.sin(t * 8 + p.ph)) + (1 - k) * 0.4);
        i++;
      }
      pts.visible = pCount > 0;
      pg.setDrawRange(0, pCount);
      if (pCount > 0) {
        pPosAttr.updateRange.offset = 0; pPosAttr.updateRange.count = pCount * 3; pPosAttr.needsUpdate = true;
        pColAttr.updateRange.offset = 0; pColAttr.updateRange.count = pCount * 4; pColAttr.needsUpdate = true;
        pSizeAttr.updateRange.offset = 0; pSizeAttr.updateRange.count = pCount; pSizeAttr.needsUpdate = true;
      }
    }
  };

  // ---------- HUD ----------
  const el = { score: $('score'), round: $('round'), need: $('need'), hi: $('hi'), shots: $('shots'), duckrow: $('duckrow'), banner: $('banner'), title: $('title'), over: $('over'), pause: $('pause'), cross: $('cross'), combo: $('combo'), hud: $('hud') };
  let shownScore = 0;
  for (let i = 0; i < 3; i++) { const b = document.createElement('i'); b.className = 'bul'; el.shots.appendChild(b); }
  const DUCKSVG = '<svg viewBox="0 0 24 24"><path d="M3 14c0-3 2-5 5-5 1 0 1-3 4-3s3 2 3 3c2 0 3 1 3 2l3 1-3 1c0 3-3 5-7 5s-8-1-8-4z"/></svg>';
  for (let i = 0; i < 10; i++) { const d = document.createElement('span'); d.className = 'dk none'; d.innerHTML = DUCKSVG; el.duckrow.appendChild(d); }
  const pad6 = (n) => String(Math.max(0, Math.floor(n))).padStart(6, '0');
  let bannerTimer = 0;
  function banner(lines, secs) {
    const dur = secs || 2.2;
    el.banner.innerHTML = lines.map(l => `<div class="bl s${l.s || 1}" style="--c1:${l.c1 || '#fff'};--c2:${l.c2 || '#9cf'}">${l.t}</div>`).join('');
    el.banner.style.animationDuration = dur + 's';
    el.banner.classList.remove('show'); void el.banner.offsetWidth; el.banner.classList.add('show'); bannerTimer = dur;
  }
  const _popV = new T.Vector3();
  function popup(worldPos, text, color) {
    _popV.copy(worldPos).project(camera); if (_popV.z > 1) return;
    const x = clamp((_popV.x * 0.5 + 0.5) * innerWidth, 40, innerWidth - 40), y = clamp((-_popV.y * 0.5 + 0.5) * innerHeight, 40, innerHeight - 40);
    const d = document.createElement('div'); d.className = 'pop'; d.textContent = text; d.style.left = x + 'px'; d.style.top = y + 'px'; if (color) d.style.color = color;
    $('app').appendChild(d); setTimeout(() => d.remove(), 1100);
  }
  function syncCross() {
    const im = $('infomodal');
    const hide = G.mode === 'title' || G.mode === 'walk' || (G.mode === 'roundend' && !G.pass) || G.paused || (im && im.classList.contains('show'));
    document.body.classList.toggle('nocross', hide);
  }

  // ---------- game state ----------
  let hi = 0; try { hi = Math.max(0, parseInt(localStorage.getItem('duckshoot3d-hi') || '0', 10) || 0); } catch (e) { }
  const POINTS = { black: 500, blue: 1000, red: 1500 };
  const G = { mode: 'title', t: 0, round: 1, score: 0, hi, results: [], duckIndex: 0, wave: null, combo: 0, ts: 1, tsT: 1, slowFor: 0, paused: false, clock: 0, mouse: { x: 0, y: 0, px: innerWidth / 2, py: innerHeight / 2 }, shake: 0, kick: 0, newHi: false, demo: false, themeForce: -1, demoT: 0, botT: 0 };
  const saveHi = () => { if (G.score > G.hi) { G.hi = G.score; G.newHi = true; try { localStorage.setItem('duckshoot3d-hi', String(G.hi)); } catch (e) { } } };
  const roundTheme = (r) => (G.themeForce >= 0 ? G.themeForce : (Math.floor((Math.max(1, r) - 1) / 2) % 6));
  const nres = () => { G.results = []; for (let i = 0; i < 10; i++) G.results.push('none'); };
  nres();
  const raycaster = new T.Raycaster(); const tmpV = new T.Vector3(), tmpV2 = new T.Vector3(), tmpV2d = new T.Vector2(); const sphere = new T.Sphere();

  function pickColor(r) { const q = Math.random(); if (r < 3) return 'black'; if (r < 6) return q < 0.6 ? 'black' : 'blue'; if (r < 9) return q < 0.25 ? 'black' : (q < 0.7 ? 'blue' : 'red'); return q < 0.5 ? 'blue' : 'red'; }
  function setHeading(d, upward) {
    const sp = d.speed; let el_;
    if (upward === true) el_ = rnd(20, 60); else if (upward === false) el_ = -rnd(5, 30); else el_ = rnd(-18, 55);
    const a = el_ * Math.PI / 180, sx = Math.random() < 0.5 ? -1 : 1, zdir = rnd(-0.25, 0.25);
    d.vx = Math.cos(a) * sp * sx; d.vy = Math.sin(a) * sp; d.vz = zdir * sp * 0.3;
  }
  function spawnDuck(slot) {
    const color = pickColor(G.round), duck = getDuck(color); const speed = Math.min(21, 9.5 + G.round * 1.15 + rnd(-0.8, 0.8));
    const d = { duck, color, slot, state: 'fly', t: 0, x: rnd(-6.5, 6.5), y: 0.3, z: rnd(-13.4, -11.6), vx: 0, vy: 0, vz: 0, speed, turn: rnd(0.6, 1.3), emerged: false, land: 0 };
    const sx = Math.random() < 0.5 ? -1 : 1, a = rnd(52, 72) * Math.PI / 180; d.vx = Math.cos(a) * speed * sx * 0.7; d.vy = Math.sin(a) * speed * 0.95; d.vz = 0;
    duck.yaw = Math.atan2(-d.vz, d.vx);
    duck.group.position.set(d.x, d.y, d.z); return d;
  }

  function startGame() {
    G.round = 1; G.score = 0; shownScore = 0; el.score.textContent = pad6(0);
    G.combo = 0; G.newHi = false; G.slowFor = 0; G.tsT = 1; G.ts = 1; Post.slowmo(0); G.shake = 0; G.kick = 0;
    nres(); G.duckIndex = 0;
    if (typeof Weapon !== 'undefined') { Weapon.reset(); Weapon.setUpgrades({ ammo: 0, zoom: 0 }); }
    startIntro(); syncHud(); syncCross();
  }
  function startIntro() {
    G.mode = 'intro'; G.t = 0; G.duckIndex = 0; nres(); el.title.classList.remove('show'); el.hud.classList.add('on');
    dog.setPose('walk'); dog.group.position.set(-15, 0, -1); dog.group.rotation.y = 0; dog.group.scale.setScalar(1); G.sniff = -1; G.jumped = false;
    Sfx.play('roundStart'); if (typeof Music !== 'undefined') { Music.play('game', { theme: roundTheme(G.round) }); Music.setTempoScale(Math.min(1.3, 0.98 + G.round * 0.03)); }
    banner([{ t: 'ROUND', s: 2, c1: '#fff', c2: '#bfe3ff' }, { t: String(G.round), s: 4, c1: '#fff3a0', c2: '#ff9a1f' }], 2.6);
    syncHud(); syncCross();
  }
  function startWave() {
    G.mode = 'play'; G.t = 0; dog.setPose('hidden');
    const left = 10 - G.duckIndex; const two = G.round >= 3 && left >= 2 && Math.random() < Math.min(0.7, 0.25 + G.round * 0.04);
    const n = two ? 2 : 1, ducks = []; for (let i = 0; i < n; i++) ducks.push(spawnDuck(G.duckIndex + i));
    G.wave = { ducks, shots: 3, timer: Math.max(5, 8 - G.round * 0.15), endTimer: -1, flyaway: false, blinkT: 0 }; G.duckIndex += n; Sfx.play('quack');
    if (G.duckIndex > n && typeof Weapon !== 'undefined') Weapon.onReload(0.65);
    syncHud(); syncCross();
  }
  function startFlyAway() { const w = G.wave; if (w.flyaway) return; w.flyaway = true; w.shots = 0; for (const d of w.ducks) if (d.state === 'fly') { d.state = 'away'; d.vx *= 0.4; d.vy = 14; d.vz = 0; } Sfx.play('flyaway'); banner([{ t: 'FLY AWAY', s: 3, c1: '#ffb199', c2: '#ff3d3d' }], 1.6); G.combo = 0; syncHud(); }
  function resolveWave() {
    const w = G.wave; let hits = 0, lx = 0, cols = [];
    for (const d of w.ducks) { if (d.state === 'landed') { G.results[d.slot] = 'hit'; hits++; lx = d.x; cols.push(d.color); } else G.results[d.slot] = 'miss'; freeDuck(d.duck); }
    G.mode = 'dog'; G.t = 0; G.dogHits = hits; G.dogSound = false;
    dog.setPose(hits === 0 ? 'laugh' : (hits === 1 ? 'one' : 'two')); if (hits) dog.hold(cols);
    dog.group.position.set(hits ? clamp(lx * 0.72, -8, 8) : 0, -2.8, -6); dog.group.rotation.y = 0; dog.group.scale.setScalar(1); syncHud();
  }
  const countHits = () => { let c = 0; for (let i = 0; i < G.results.length; i++) if (G.results[i] === 'hit') c++; return c; };
  function endRound() {
    const needed = Math.min(9, 6 + Math.floor((G.round - 1) / 3));
    if (G.demo && countHits() < needed) { G.results.fill('hit'); }
    const hits = countHits();
    G.mode = 'roundend'; G.t = 0; dog.setPose('hidden'); G.roundHits = hits; G.needed = needed;
    if (G.demo || hits >= needed) {
      G.pass = true; G.perfect = hits === 10;
      if (G.perfect) { G.score += 10000; saveHi(); Sfx.play('perfect'); FX.confetti(); banner([{ t: 'PERFECT!!', s: 4, c1: '#fff3a0', c2: '#ff9a1f' }, { t: '+10000', s: 2, c1: '#fff', c2: '#7dffb0' }], 3); }
      else { Sfx.play('roundClear'); banner([{ t: 'ROUND CLEAR', s: 3, c1: '#eaffd0', c2: '#4dff7a' }, { t: hits + ' / 10', s: 2 }], 2.4); }
      if (typeof Music !== 'undefined') Music.duck(2.5, 0.2);
    } else {
      G.pass = false; G.slowFor = 0; G.tsT = 1; G.ts = 1; Post.slowmo(0);
      Sfx.play('gameOver'); if (typeof Music !== 'undefined') Music.play('gameover');
      saveHi();
      $('ov-info').innerHTML = `NEED ${needed} &mdash; GOT ${hits}<br>SCORE ${pad6(G.score)}${G.newHi ? '<br><b>NEW HIGH SCORE!</b>' : ''}`;
      el.over.classList.add('show');
    }
    syncHud(); syncCross();
  }
  function syncHud() {
    el.round.textContent = 'ROUND ' + G.round; el.hi.textContent = 'HI ' + pad6(G.hi);
    if (el.need) {
      const needed = Math.min(9, 6 + Math.floor((G.round - 1) / 3));
      const got = countHits();
      el.need.textContent = (G.mode === 'title' || G.mode === 'walk') ? '' : ('NEED ' + got + '/' + needed);
    }
    const res = G.results.slice();
    if (G.mode === 'play' && G.wave) { const on = Math.floor(G.wave.blinkT / 0.18) % 2 === 0; for (const d of G.wave.ducks) if (res[d.slot] === 'none' && on) res[d.slot] = 'cur'; }
    const kids = el.duckrow.children; for (let i = 0; i < 10; i++) { const c = 'dk ' + res[i]; if (kids[i].className !== c) kids[i].className = c; }
    const sh = G.wave && G.mode === 'play' ? G.wave.shots : (G.mode === 'play' ? 3 : 0);
    for (let i = 0; i < 3; i++) el.shots.children[i].className = 'bul' + (i < sh ? '' : ' spent');
    if (G.combo >= 2) { el.combo.textContent = 'x' + Math.min(G.combo, 5) + ' COMBO'; el.combo.classList.add('show'); } else el.combo.classList.remove('show');
  }

  // ---------- input ----------
  function setMouse(e) {
    G.mouse.px = e.clientX; G.mouse.py = e.clientY; G.mouse.x = (e.clientX / Math.max(1, innerWidth)) * 2 - 1; G.mouse.y = -(e.clientY / Math.max(1, innerHeight)) * 2 + 1;
    if (G.mode !== 'walk') el.cross.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`;
  }
  function shoot() {
    const w = G.wave; if (!w || w.flyaway || G.paused) return;
    if (!w.ducks.some(d => d.state === 'fly')) return;
    if (w.shots <= 0) { Sfx.play('empty'); return; }
    w.shots--; Sfx.play('shot'); G.kick = 1; G.shake = Math.max(G.shake, 0.5); Post.punch(0.7);
    if (typeof Weapon !== 'undefined') Weapon.onShoot({ heavy: false });
    el.cross.classList.remove('rec'); void el.cross.offsetWidth; el.cross.classList.add('rec');
    camera.updateMatrixWorld(); tmpV2d.set(G.mouse.x, G.mouse.y); raycaster.setFromCamera(tmpV2d, camera);
    let any = false;
    for (const d of w.ducks) {
      if (d.state !== 'fly') continue;
      sphere.center.set(d.x, d.y, d.z); sphere.radius = d.duck.radius * 1.05;
      const hit = raycaster.ray.intersectSphere(sphere, tmpV);
      if (hit) {
        any = true; d.state = 'hit'; d.t = 0; d.duck.t = 0; G.combo++; const pts = POINTS[d.color] * (G.combo >= 2 ? Math.min(G.combo, 5) : 1); G.score += pts; saveHi();
        tmpV2.set(d.x, d.y + 1.3, d.z);
        popup(tmpV2, '+' + pts + (G.combo >= 2 ? ' x' + Math.min(G.combo, 5) : ''), d.color === 'red' ? '#ff9a7a' : (d.color === 'blue' ? '#8fc4ff' : '#ffe27a'));
        tmpV2.set(d.x, d.y, d.z); FX.feathers(tmpV2, d.color); FX.sparks(tmpV2, 18); tmpV2.y += 0.8; FX.stars(tmpV2);
        Sfx.play('hit'); Post.punch(1.0); Post.shock(tmpV.set(d.x, d.y, d.z)); G.shake = 1; G.tsT = 0.18; G.ts = 0.18; G.slowFor = 0.45; Post.slowmo(1);
      }
    }
    if (!any) { G.combo = 0; raycaster.ray.at(26, tmpV2); FX.sparks(tmpV2, 6); }
    if (w.shots === 0 && w.ducks.some(d => d.state === 'fly')) w.endTimer = 0.6;
    syncHud();
  }
  function action() {
    Sfx.init(); if (typeof Music !== 'undefined') Music.init();
    if (G.paused) return;
    if (G.demo) { exitDemo(); return; }
    if (G.mode === 'walk') return;
    if (G.mode === 'title') startGame();
    else if (G.mode === 'play') shoot();
    else if (G.mode === 'roundend' && !G.pass && G.t > 1.2) exitDemo();
  }
  window.addEventListener('pointermove', setMouse);
  window.addEventListener('pointerdown', (e) => {
    const im = $('infomodal');
    if (im.classList.contains('show')) {
      if (!(e.target.closest && e.target.closest('#infomodal,#info'))) { im.classList.remove('show'); syncCross(); e.stopImmediatePropagation(); }
      return;
    }
    if (G.mode === 'walk') {
      if (!(e.target.closest && e.target.closest('#wab,#wfire,#wjump,#wzoomb,#wreloadb,#wexit,#wcallb,#wsniffb,#wshopb,#shop,#wend,#mute,#qchip,#info,#infomodal,#pbtn,#pause'))) {
        e.preventDefault(); walkPointer(e);
      }
      return;
    }
    if (e.target.closest && e.target.closest('#mute,#qchip,#info,#infomodal,#pbtn,#pause,#demobtn,#walkbtn,#wexit,#wfire,#wjump,#wzoomb,#wreloadb,#shop,#wend')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); setMouse(e); action();
  });
  window.addEventListener('contextmenu', e => e.preventDefault());
  function toggleMute() { Sfx.init(); const m = !Sfx.isMuted(); Sfx.setMuted(m); if (typeof Music !== 'undefined') Music.setMuted(m); $('mute').classList.toggle('off', m); if (G.paused) refreshPM(); }
  $('mute').addEventListener('click', (e) => { e.stopPropagation(); toggleMute(); e.currentTarget.blur(); });
  const pmenu = $('pause'), pbtn = $('pbtn'), psens = $('psens'), psensv = $('psensv');
  let mouseSens = 1.0;
  try { const sv = parseFloat(localStorage.getItem('duckshoot3d-sens') || '1'); if (isFinite(sv)) mouseSens = clamp(sv, 0.4, 2.2); } catch (e) { }
  function syncSensUI() {
    if (psens) psens.value = mouseSens.toFixed(1);
    if (psensv) psensv.textContent = mouseSens.toFixed(1) + 'x';
  }
  syncSensUI();
  if (psens) {
    psens.addEventListener('pointerdown', (e) => e.stopPropagation());
    psens.addEventListener('input', (e) => {
      e.stopPropagation();
      mouseSens = clamp(parseFloat(psens.value) || 1, 0.4, 2.2);
      syncSensUI();
      try { localStorage.setItem('duckshoot3d-sens', mouseSens.toFixed(1)); } catch (er) { }
    });
  }
  function refreshPM() {
    pmenu.querySelector('[data-pm="sound"]').textContent = 'SOUND: ' + (Sfx.isMuted() ? 'OFF' : 'ON') + '  (M)';
    pmenu.querySelector('[data-pm="quality"]').textContent = 'QUALITY: ' + qchip.textContent.replace(/ \u00b7 \d+ FPS/, '') + '  (Q)';
    syncSensUI();
  }
  function setPause(p, keepFree) {
    if (G.paused === p) return;
    if (p && (G.mode === 'title' || (G.mode === 'roundend' && !G.pass) || (W.on && W.end))) return;
    G.paused = p; el.pause.classList.toggle('show', p);
    if (p) {
      Sfx.stopAll(); if (typeof Music !== 'undefined') Music.pause();
      refreshPM(); $('pctl').classList.remove('show');
      if (W.on) {
        if (W.shop) { W.shop = false; wel.shop.classList.remove('show'); }
        zoomOff();
        try { document.exitPointerLock(); } catch (e) { }
        wel.lock.classList.remove('show');
      }
      const rb = pmenu.querySelector('[data-pm="resume"]'); if (rb) rb.focus({ preventScroll: true });
    } else {
      if (typeof Music !== 'undefined') Music.resume();
      if (document.activeElement && pmenu.contains(document.activeElement)) document.activeElement.blur();
      if (W.on && !keepFree && !W.shop && !W.end) { W.keys = {}; lockPointer(false); }
    }
    syncCross();
  }
  function restartClassic() {
    G.demo = false; G.themeForce = -1; document.body.classList.remove('demo'); demoTag.classList.remove('show');
    if (G.wave) { for (const d of G.wave.ducks) freeDuck(d.duck); G.wave = null; }
    dog.release(); dog.setPose('hidden'); el.over.classList.remove('show'); bannerTimer = 0; el.banner.classList.remove('show');
    startGame();
  }
  function toMenu() { setPause(false, true); if (W.on) exitWalk(); else exitDemo(); }
  pmenu.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === pmenu) { setPause(false); return; }
    const b = e.target.closest('button[data-pm]'); if (!b) return; const a = b.dataset.pm;
    if (a === 'resume') setPause(false);
    else if (a === 'sound') { toggleMute(); refreshPM(); }
    else if (a === 'quality') { cycleQuality(); refreshPM(); }
    else if (a === 'controls') $('pctl').classList.toggle('show');
    else if (a === 'shop') { setPause(false, true); setShop(true); }
    else if (a === 'restart') { if (W.on) { resetRun(); setPause(false); } else { setPause(false, true); restartClassic(); } }
    else if (a === 'menu') toMenu();
  });
  pbtn.addEventListener('click', (e) => { e.stopPropagation(); if (G.mode !== 'title') setPause(!G.paused); pbtn.blur(); });
  let lockLostAt = -1e9;
  function onEscape() {
    const im = $('infomodal'); if (im.classList.contains('show')) { im.classList.remove('show'); syncCross(); return; }
    if (G.demo) { exitDemo(); return; }
    if (G.mode === 'title') return;
    if (G.mode === 'roundend' && !G.pass) return;
    if (W.on && W.shop) { setShop(false); return; }
    if (W.on && W.end) return;
    if (G.paused) { setPause(false); return; }
    if (W.on && W.locked) return;                       // the browser releases the lock itself; pointerlockchange opens the menu
    if (performance.now() - lockLostAt < 350) return;   // same Escape press, already handled
    setPause(true);
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (!e.repeat) onEscape(); return; }
    if ($('infomodal').classList.contains('show')) return;
    const k = e.key.toLowerCase();
    if (e.repeat && (k === 'm' || k === 'q' || k === 't' || k === 'p' || k === 'd' || k === 'w')) return;
    if (k === 'm') toggleMute();
    else if (k === 'q') { cycleQuality(); if (G.paused) refreshPM(); }
    else if (k === 't' && !W.on) {
      const curT = G.themeForce >= 0 ? G.themeForce : (G.mode === 'title' ? Math.floor(G.clock / 10) % 6 : roundTheme(G.round));
      G.themeForce = (curT + 1) % 6;
      if (G.mode !== 'title' && !(G.mode === 'roundend' && !G.pass) && typeof Music !== 'undefined') Music.play('game', { theme: G.themeForce });
    }
    else if (k === 'd' && G.mode === 'title') { e.stopImmediatePropagation(); startDemo(); }
    else if (k === 'w' && G.mode === 'title') { e.stopImmediatePropagation(); enterWalk(); }
    else if (k === 'p' && G.mode !== 'title' && !W.shop && !W.end && !(G.mode === 'roundend' && !G.pass)) setPause(!G.paused);
    else if ((k === ' ' || k === 'enter') && (G.mode === 'title' || (G.mode === 'roundend' && !G.pass && G.t > 1.2))) {
      const ae = document.activeElement;
      if (ae && ae.tagName === 'BUTTON') return;
      e.preventDefault(); action();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (G.mode !== 'title' && !G.paused && !(G.mode === 'roundend' && !G.pass) && !W.end) setPause(true);
      else if (typeof Music !== 'undefined') Music.pause();
    } else {
      last = performance.now();
      if (!G.paused && typeof Music !== 'undefined') Music.resume();
    }
  });


  // ---------- demo / showcase mode ----------
  const demoTag = $('demotag');
  function startDemo() {
    Sfx.init(); if (typeof Music !== 'undefined') Music.init();
    G.demo = true; G.demoT = 0; G.themeForce = 0; G.botT = 1.2; document.body.classList.add('demo'); demoTag.classList.add('show');
    startGame();
  }
  function exitDemo() {
    G.demo = false; G.themeForce = -1; document.body.classList.remove('demo'); demoTag.classList.remove('show');
    if (G.wave) for (const d of G.wave.ducks) freeDuck(d.duck);
    G.wave = null; dog.release(); dog.setPose('hidden'); G.mode = 'title'; G.t = 0; G.clock = 6;
    G.slowFor = 0; G.tsT = 1; G.ts = 1; Post.slowmo(0); G.shake = 0; G.kick = 0; bannerTimer = 0;
    el.over.classList.remove('show'); el.banner.classList.remove('show'); el.title.classList.add('show'); el.hud.classList.remove('on'); G.combo = 0;
    if (typeof Weapon !== 'undefined') Weapon.reset();
    saveHi(); $('t-hi').textContent = 'HI ' + pad6(G.hi);
    if (typeof Music !== 'undefined') { Music.setTempoScale(1); Music.play('title'); }
    syncHud(); syncCross();
  }
  const _pv = new T.Vector3();
  function demoTick(dt) {
    G.demoT += dt;
    const idx = Math.floor(G.demoT / 9) % 6; if (idx !== G.themeForce) G.themeForce = idx;
    if (G.mode !== 'play' || !G.wave || G.wave.flyaway) return;
    const w = G.wave; w.shots = Math.max(w.shots, 1);
    const d = w.ducks.find(x => x.state === 'fly' && x.emerged && x.y < B.y1 && Math.abs(x.x) < 10);
    if (!d) return;
    G.botT -= dt;
    _pv.set(d.x + d.vx * 0.07, d.y + d.vy * 0.07, d.z).project(camera);
    const miss = w.shots === 3 && d.slot % 3 === 1;
    const tx = _pv.x + (miss ? 0.16 : 0), ty = _pv.y + (miss ? 0.1 : 0);
    const k = damp(9, dt); G.mouse.x += (tx - G.mouse.x) * k; G.mouse.y += (ty - G.mouse.y) * k;
    G.mouse.px = (G.mouse.x * 0.5 + 0.5) * innerWidth; G.mouse.py = (-G.mouse.y * 0.5 + 0.5) * innerHeight;
    if (G.botT <= 0 && Math.hypot(tx - G.mouse.x, ty - G.mouse.y) < 0.05) { shoot(); G.botT = 0.3 + Math.random() * 0.3; }
  }

  // ---------- OPEN WORLD: hunting expedition ----------
  const SEQ = [0, 1, 5, 2, 3, 4], TNAMES = ['MORNING', 'AFTERNOON', 'SUNSET', 'DUSK', 'NIGHT', 'STORM'];
  const IS_TOUCH = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
  if (IS_TOUCH) document.body.classList.add('touch');
  // ---- persistent progress ----
  const SAVE_KEY = 'duckshoot3d-save-v1';
  const UPS = [
    { id: 'ammo', name: 'Extended Magazine', desc: '+1 shell per reload', max: 3, cost: [150, 300, 600] },
    { id: 'reload', name: 'Quick Hands', desc: 'Reload 15% faster', max: 4, cost: [100, 200, 350, 600] },
    { id: 'zoom', name: 'Long-Range Scope', desc: 'Stronger zoom', max: 3, cost: [150, 300, 500] },
    { id: 'call', name: 'Duck Call Pro', desc: 'Shorter cooldown, longer pull', max: 3, cost: [200, 350, 600] },
    { id: 'nose', name: 'Dog Nose & Legs', desc: 'Faster dog, longer tracking', max: 3, cost: [120, 250, 450] }
  ];
  const nat = (v) => { const n = Number(v); return (isFinite(n) && n > 0) ? Math.floor(n) : 0; };
  function loadSave() {
    const base = { coins: 0, best: 0, bagged: 0, xp: 0, bestRun: 0, runs: 0, fetched: 0, cdone: 0, tut: 0, ach: {}, up: { ammo: 0, reload: 0, zoom: 0, call: 0, nose: 0 } };
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (s && typeof s === 'object' && !Array.isArray(s)) {
        for (const k of ['coins', 'best', 'bagged', 'xp', 'bestRun', 'runs', 'fetched', 'cdone', 'tut']) base[k] = nat(s[k]);
        if (s.ach && typeof s.ach === 'object' && !Array.isArray(s.ach)) {
          for (const k of Object.keys(s.ach)) if (s.ach[k]) base.ach[k] = 1;
        }
        if (s.up && typeof s.up === 'object' && !Array.isArray(s.up)) {
          for (const u of UPS) base.up[u.id] = clamp(nat(s.up[u.id]), 0, u.max);
        }
      }
    } catch (e) { }
    return base;
  }
  let save = loadSave();
  const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } };
  const capAmmo = () => 3 + save.up.ammo, reloadTime = () => Math.max(0.25, 1.15 * (1 - 0.15 * save.up.reload)), zoomK = () => clamp(0.62 + 0.07 * save.up.zoom, 0.2, 0.86);
  const callCool = () => Math.max(6, 28 - 5 * save.up.call), callDur = () => 6 + 1.5 * save.up.call, sniffDur = () => 5 + 1.5 * save.up.nose, dogMul = () => 1 + 0.18 * save.up.nose;
  const W = {
    on: false, x: 0, z: 0, fy: 0, vy: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, ground: true, bob: 0, step: 0, zoom: 0, zoomHeld: false, zoomKey: false, zoomMouse: false, zoomTouch: false,
    ammo: 3, reload: 0, reloadDur: 1.15, autoReloadT: 0, score: 0, bag: 0, ducks: [], spawnT: 0, themeI: 0, themeT: 0, locked: false, noLock: false, lockFails: 0, kick: 0, quackT: 3,
    keys: {}, stick: { x: 0, y: 0, id: -1, ox: 0, oy: 0 }, look: { id: -1, lx: 0, ly: 0, moved: 0 }, fetch: null, hintT: 0,
    shop: false, combo: 0, comboT: 0, callT: 0, callCD: 0, sniffT: 0, sniffCD: 0, goldT: 55, boss: null, bossDone: false, bossT: 4, contracts: [], cap: false,
    tut: 0, tutAcc: 0, tutT: 0, lyaw: 0, lpit: 0, run: true, end: false, qmet: 0, pbag: 0, quota: 2, coins0: 0, coinsEarned: 0, prevYaw: 0, prevPitch: 0, coyote: 0, jumpBuf: 0, sprinting: false
  };
  const wel = { score: $('wscore'), bag: $('wbag'), coins: $('wcoins'), clock: $('wclock'), ammo: $('wammo'), prompt: $('wprompt'), lock: $('wlock'), scope: $('wscope'), mini: $('mini'), mini2: $('mini2'), stick: $('tstick'), con: $('wcon'), ab: $('wab'), combo: $('wcombo'), boss: $('wboss'), bossfill: $('wbossfill'), marks: $('wmarks'), rank: $('wrank'), quota: $('wquota'), end: $('wend'), obj: $('wobj'), way: $('wway'), tstat: $('t-wb'), shop: $('shop'), cross: $('wcross'), zoomb: $('wzoomb'), callb: $('wcallb'), sniffb: $('wsniffb') };
  const AMMO_BULS = [];
  for (let i = 0; i < 6; i++) { const b = document.createElement('i'); b.className = 'bul'; wel.ammo.insertBefore(b, wel.ammo.firstChild); AMMO_BULS.push(b); }
  const MARKS = []; for (let i = 0; i < 16; i++) { const m = document.createElement('div'); m.className = 'mk'; wel.marks.appendChild(m); MARKS.push(m); }
  const mctx = wel.mini2.getContext('2d');
  let miniDrawn = false, miniT = 0, lastClockTxt = '', lastQuotaTxt = '', lastQuotaVis = null, lastQuotaOk = null, lastRp = '', lastScopeOp = '', lastScopeVis = false, hintShown = false, lastMarkCount = 0;
  const wRay = new T.Raycaster(), wV = new T.Vector3(), wV2 = new T.Vector3(), wC = new T.Vector2(0, 0), wSph = new T.Sphere();
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const wGround = (x, z) => Land.surfaceAt(x, z);

  // ---- progression: ranks, journal, expedition ----
  const QUOTA = [2, 3, 4, 4, 5, 5], PHASE = 60, GRADE = ['D', 'D', 'D', 'C', 'B', 'A', 'S'];
  const RANKS = ['ROOKIE', 'HUNTER', 'MARKSMAN', 'SHARPSHOOTER', 'RANGER', 'VETERAN', 'MASTER', 'LEGEND'];
  const ACHS = {
    first: ['First Blood', 'Bag your first duck'], b25: ['Twenty-Five Down', 'Bag 25 ducks in total'], b100: ['Centurion', 'Bag 100 ducks in total'],
    far: ['Eagle Eye', 'Hit a duck from 80+ m'], combo: ['On Fire', 'Reach a x5 combo'], gold: ['Golden Touch', 'Hit a Golden Duck'],
    boss: ['Storm Breaker', 'Defeat the Thunder Mallard'], gear: ['Gearing Up', 'Buy a workshop upgrade'], fetch: ['Good Boy', 'Let the dog fetch 5 ducks'],
    pro: ['Professional', 'Complete 10 contracts'], rank: ['Marksman', 'Reach rank 3'], perfect: ['Perfect Day', 'Meet all 6 quotas in one expedition']
  };
  const lvlOf = (xp) => Math.floor(Math.sqrt(Math.max(0, Number(xp) || 0) / 400)) + 1, rankName = (l) => RANKS[Math.min(RANKS.length - 1, Math.max(0, l - 1))];
  function rankHud() { const l = lvlOf(save.xp), a = 400 * (l - 1) * (l - 1), b = 400 * l * l; wel.rank.textContent = 'LV ' + l + ' ' + rankName(l); wel.rank.style.setProperty('--p', Math.round(clamp((save.xp - a) / Math.max(1, b - a), 0, 1) * 100) + '%'); }
  // ---- HUD helpers ----
  function wAmmoHud() {
    const c = capAmmo();
    for (let i = 0; i < AMMO_BULS.length; i++) { const e = AMMO_BULS[i]; e.style.display = i < c ? '' : 'none'; e.className = 'bul' + (i < W.ammo ? '' : ' spent'); }
    wel.ammo.classList.toggle('rl', W.reload > 0);
    const pct = W.reload > 0 ? clamp((1 - W.reload / Math.max(0.05, W.reloadDur)) * 100, 0, 100) : 0;
    const rp = pct.toFixed(1) + '%';
    if (rp !== lastRp) { lastRp = rp; wel.ammo.style.setProperty('--rp', rp); }
  }
  function shopBadge() {
    const tile = wel.ab && wel.ab.children[2];
    if (!tile) return;
    const canBuy = UPS.some(u => save.up[u.id] < u.max && save.coins >= u.cost[save.up[u.id]]);
    tile.classList.toggle('can', canBuy);
  }
  function wScoreHud() { wel.score.textContent = 'SCORE ' + pad6(W.score); wel.bag.textContent = 'DUCKS ' + W.bag; wel.coins.textContent = '\u25ce ' + save.coins; shopBadge(); }
  function wToast(lines, s) { banner(lines, s || 2.2); }
  function ach(id, text) { if (save.ach[id]) return; save.ach[id] = 1; persist(); wToast([{ t: 'ACHIEVEMENT', s: 1, c1: '#fff', c2: '#9cd7ff' }, { t: text || ACHS[id][0], s: 2, c1: '#fff3a0', c2: '#ff9a1f' }], 2.6); Sfx.play('roundClear'); }
  function addXp(n) {
    const l0 = lvlOf(save.xp); save.xp += Math.max(0, Math.round(n)); const l1 = lvlOf(save.xp);
    if (l1 > l0) { const r = 100 * l1; save.coins += r; W.coinsEarned += r; wToast([{ t: 'RANK UP!', s: 3, c1: '#fff3a0', c2: '#ff9a1f' }, { t: rankName(l1) + '  +' + r + ' \u25ce', s: 2, c1: '#fff', c2: '#7dffb0' }], 3); Sfx.play('perfect'); FX.confetti(); wScoreHud(); if (l1 >= 3) ach('rank'); }
    persist(); rankHud();
  }
  function resetRun() {
    W.run = true; W.qmet = 0; W.pbag = 0; W.themeI = 0; W.themeT = 0; W.quota = QUOTA[0]; W.score = 0; W.bag = 0; W.coins0 = save.coins; W.coinsEarned = 0;
    W.combo = 0; W.comboT = 0; W.ammo = capAmmo(); W.reload = 0; W.reloadDur = reloadTime(); W.autoReloadT = 0; W.end = false;
    W.callT = 0; W.callCD = 0; W.sniffT = 0; W.sniffCD = 0; W.goldT = 50; W.bossDone = false; W.bossT = 4; W.fetch = null; wd.carry = null;
    W.x = Land.SPAWN.x; W.z = Land.SPAWN.z; W.fy = wGround(W.x, W.z); W.vx = W.vz = W.vy = 0; W.yaw = -0.17; W.pitch = 0.05; W.prevYaw = W.yaw; W.prevPitch = W.pitch; W.ground = true;
    W.zoom = 0; W.zoomHeld = false; W.zoomKey = false; W.zoomMouse = false; W.zoomTouch = false; W.sprinting = false;
    wel.scope.style.opacity = '0'; wel.scope.style.visibility = 'hidden'; lastScopeOp = '0'; lastScopeVis = false;
    if (wel.zoomb) wel.zoomb.classList.remove('on');
    G.slowFor = 0; G.tsT = 1; G.ts = 1; Post.slowmo(0);
    wel.end.classList.remove('show'); wel.boss.classList.remove('show'); wel.combo.classList.remove('pop'); wel.combo.textContent = '';
    for (let i = 0; i < MARKS.length; i++) { MARKS[i].style.display = 'none'; MARKS[i]._vis = false; } lastMarkCount = 0;
    wInitDucks(); wd.x = W.x + 3; wd.z = W.z + 3; wd.yaw = 0; dog.release(); dog.setPose('walk'); dog.group.scale.setScalar(0.62);
    if (typeof Weapon !== 'undefined') { Weapon.reset(); Weapon.setUpgrades(save.up); }
    if (typeof Music !== 'undefined') { Music.setTempoScale(1); Music.play('game', { theme: SEQ[0] }); }
    lastClockTxt = ''; lastQuotaTxt = ''; lastQuotaVis = null; lastQuotaOk = null; miniT = 1;
    wScoreHud(); wAmmoHud(); abHud();
  }
  function endPhase() {
    const met = W.pbag >= W.quota;
    if (met) { W.qmet++; const b = 40 * W.quota; save.coins += b; W.coinsEarned += b; addXp(40 * W.quota); wToast([{ t: 'QUOTA MET', s: 3, c1: '#eaffd0', c2: '#4dff7a' }, { t: '+' + b + ' \u25ce', s: 2, c1: '#fff3a0', c2: '#ff9a1f' }], 2.4); Sfx.play('gold'); wScoreHud(); }
    else wToast([{ t: 'QUOTA MISSED', s: 2, c1: '#ffd0d0', c2: '#ff6a5a' }, { t: W.pbag + ' of ' + W.quota + ' ducks', s: 1 }], 2.2);
    if (W.themeI >= SEQ.length - 1) { endRun(); return; }
    W.themeI++; W.themeT = 0; W.pbag = 0; W.quota = QUOTA[W.themeI];
    if (typeof Music !== 'undefined') Music.play('game', { theme: SEQ[W.themeI] });
  }
  function endRun() {
    W.end = true; W.autoReloadT = 0; zoomOff(); W.zoom = 0; wel.scope.style.opacity = '0'; wel.scope.style.visibility = 'hidden'; lastScopeOp = '0'; lastScopeVis = false;
    if (W.shop) { W.shop = false; wel.shop.classList.remove('show'); }
    try { document.exitPointerLock(); } catch (e) { } wel.lock.classList.remove('show');
    const g = GRADE[W.qmet], nb = W.score > save.bestRun; if (nb) save.bestRun = W.score; save.runs++;
    const bonus = 100 * W.qmet; save.coins += bonus; W.coinsEarned += bonus; if (W.qmet === 6) ach('perfect'); persist(); wScoreHud();
    wel.end.innerHTML = `<div class="e-h">EXPEDITION COMPLETE</div><div class="e-g g${g}">${g}</div><div class="e-r">${W.qmet} / 6 quotas met &middot; bonus \u25ce${bonus}</div>`
      + `<div class="e-s"><span>SCORE</span><b>${pad6(W.score)}</b></div><div class="e-s"><span>DUCKS</span><b>${W.bag}</b></div><div class="e-s"><span>COINS EARNED</span><b>\u25ce ${W.coinsEarned}</b></div>`
      + `<div class="e-s"><span>BEST RUN</span><b>${pad6(save.bestRun)}${nb ? ' &nbsp;NEW!' : ''}</b></div><div class="e-s"><span>RANK</span><b>${rankName(lvlOf(save.xp))}</b></div>`
      + '<div class="e-b"><button type="button" data-act="again">PLAY AGAIN</button><button type="button" data-act="free">KEEP EXPLORING</button><button type="button" data-act="menu">MENU</button></div>';
    wel.end.classList.add('show');
    if (typeof Music !== 'undefined') Music.duck(2.8, 0.25);
    Sfx.play(g === 'S' || g === 'A' ? 'perfect' : 'roundClear'); if (g === 'S' || g === 'A') FX.confetti();
  }
  wel.end.addEventListener('click', (e) => {
    e.stopPropagation(); const b = e.target.closest('button[data-act]'); if (!b) return; const a = b.dataset.act;
    if (a === 'menu') { wel.end.classList.remove('show'); W.end = false; exitWalk(); return; }
    if (a === 'again') resetRun(); else { W.run = false; W.end = false; wel.end.classList.remove('show'); }
    if (!IS_TOUCH && !W.noLock) lockPointer(true);
  });
  // ---- contracts ----
  const CT = [
    () => { const n = 3 + (Math.random() * 4 | 0); return { t: 'bag', n, p: 0, done: false, replaceT: 0, text: `Bag ${n} ducks`, reward: 60 * n }; },
    () => { const c = ['black', 'blue', 'red'][Math.random() * 3 | 0], n = 2 + (Math.random() * 3 | 0); return { t: 'color', c, n, p: 0, done: false, replaceT: 0, text: `Bag ${n} ${c} ducks`, reward: 90 * n }; },
    () => { const m = 50 + (Math.random() * 5 | 0) * 10; return { t: 'far', m, n: 1, p: 0, done: false, replaceT: 0, text: `Hit a duck from ${m}+ m`, reward: m * 4 }; },
    () => { const n = 3 + (Math.random() * 3 | 0); return { t: 'combo', n, p: 0, done: false, replaceT: 0, text: `Reach a x${n} combo`, reward: 50 * n + 100 }; },
    () => ({ t: 'gold', n: 1, p: 0, done: false, replaceT: 0, text: 'Hit the Golden Duck', reward: 600 })
  ];
  function newContract() {
    for (let k = 0; k < 8; k++) { const i = Math.random() < 0.12 ? 4 : (Math.random() * 4 | 0), c = CT[i](); if (!W.contracts.some(x => x && x.t === c.t && x.c === c.c)) return c; }
    return CT[0]();
  }
  function renderContracts() {
    wel.con.innerHTML = '<h4>CONTRACTS</h4>' + W.contracts.map(c => `<div class="ct${c.done || c.p >= c.n ? ' done' : ''}"><span>${c.text}</span><b>${Math.min(c.p, c.n)}/${c.n} &middot; \u25ce${c.reward}</b><i style="width:${Math.min(100, c.p / c.n * 100)}%"></i></div>`).join('');
  }
  function contractEvent(ev) {
    let any = false;
    W.contracts.forEach((c) => {
      if (c.done) return;
      if (c.t === 'bag' && ev.type === 'hit') c.p++;
      else if (c.t === 'color' && ev.type === 'hit' && ev.d.color === c.c) c.p++;
      else if (c.t === 'far' && ev.type === 'hit' && ev.dist >= c.m) c.p = 1;
      else if (c.t === 'combo' && ev.type === 'hit') c.p = Math.max(c.p, W.combo);
      else if (c.t === 'gold' && ev.type === 'hit' && ev.d.gold) c.p = 1;
      if (c.p >= c.n) {
        c.done = true; c.replaceT = 1.4; any = true;
        save.coins += c.reward; W.coinsEarned += c.reward; save.cdone++;
        if (save.cdone >= 10) ach('pro');
        addXp((c.reward / 4) | 0);
        wToast([{ t: 'CONTRACT COMPLETE', s: 1, c1: '#eaffd0', c2: '#4dff7a' }, { t: '+' + c.reward + ' \u25ce', s: 3, c1: '#fff3a0', c2: '#ff9a1f' }], 2.2);
        Sfx.play('gold');
      }
    });
    renderContracts(); if (any) wScoreHud();
  }
  // ---- abilities HUD ----
  let lastAbC = '', lastAbS = '', lastSpr = false;
  let lastFillC = '', lastFillS = '', lastRdyC = null, lastActC = null, lastRdyS = null, lastActS = null, lastCallOp = '', lastSniffOp = '';
  const abTileC = wel.ab.children[0], abTileS = wel.ab.children[1];
  const abEmC = abTileC && abTileC.querySelector('em');
  const abEmS = abTileS && abTileS.querySelector('em');
  function abHud() {
    const c = W.callCD > 0 ? 1 - W.callCD / callCool() : 1, s = W.sniffCD > 0 ? 1 - W.sniffCD / 18 : 1;
    const fc = (clamp(c, 0, 1) * 100).toFixed(0) + '%', fs = (clamp(s, 0, 1) * 100).toFixed(0) + '%';
    const rc = c >= 1, ac = W.callT > 0, rs = s >= 1, as = W.sniffT > 0;
    if (fc !== lastFillC) { lastFillC = fc; abTileC.style.setProperty('--fill', fc); }
    if (rc !== lastRdyC) { lastRdyC = rc; abTileC.classList.toggle('rdy', rc); }
    if (ac !== lastActC) { lastActC = ac; abTileC.classList.toggle('act', ac); }
    if (fs !== lastFillS) { lastFillS = fs; abTileS.style.setProperty('--fill', fs); }
    if (rs !== lastRdyS) { lastRdyS = rs; abTileS.classList.toggle('rdy', rs); }
    if (as !== lastActS) { lastActS = as; abTileS.classList.toggle('act', as); }
    const tc = W.callT > 0 ? Math.ceil(W.callT) + 's' : (W.callCD > 0 ? Math.ceil(W.callCD) + 's' : '');
    const ts = W.sniffT > 0 ? Math.ceil(W.sniffT) + 's' : (W.sniffCD > 0 ? Math.ceil(W.sniffCD) + 's' : '');
    if (abEmC && tc !== lastAbC) { lastAbC = tc; abEmC.textContent = tc; }
    if (abEmS && ts !== lastAbS) { lastAbS = ts; abEmS.textContent = ts; }
    const co = rc ? '1' : '0.45', so = rs ? '1' : '0.45';
    if (wel.callb && co !== lastCallOp) { lastCallOp = co; wel.callb.style.opacity = co; }
    if (wel.sniffb && so !== lastSniffOp) { lastSniffOp = so; wel.sniffb.style.opacity = so; }
  }
  wel.ab.addEventListener('pointerdown', (e) => {
    const t = e.target.closest('[data-ab]'); if (!t) return;
    e.stopPropagation(); e.preventDefault();
    if (!W.on || G.paused || W.end) return;
    const a = t.dataset.ab;
    if (a === 'call') useCall();
    else if (a === 'sniff') useSniff();
    else if (a === 'shop') setShop(!W.shop);
  });
  function useCall() { if (!W.on || G.paused || W.shop || W.end || W.callCD > 0) return; W.callT = callDur(); W.callCD = callCool(); Sfx.play('call'); wToast([{ t: 'DUCK CALL!', s: 2, c1: '#fff', c2: '#ffd23a' }], 1.3); }
  function useSniff() { if (!W.on || G.paused || W.shop || W.end || W.sniffCD > 0) return; W.sniffT = sniffDur(); W.sniffCD = 18; Sfx.play('sniff'); }
  function pinEdge(sx, sy, behind, lx, ly) {
    if (behind) {
      sx = -sx; sy = -sy;
      const m = Math.max(Math.abs(sx), Math.abs(sy), 1e-4);
      if (Math.hypot(sx, sy) < 0.01) { sx = 0; sy = -ly; }
      else { sx = (sx / m) * lx; sy = (sy / m) * ly; }
    }
    return [clamp(sx, -lx, lx), clamp(sy, -ly, ly)];
  }
  function updateMarks() {
    let n = 0;
    if (W.sniffT > 0 || W.gold || W.boss) {
      const iw = innerWidth, ih = innerHeight;
      for (let i = 0; i < W.ducks.length; i++) {
        const d = W.ducks[i];
        if (d.state !== 'fly' || n >= MARKS.length) continue;
        if (W.sniffT <= 0 && !d.gold && !d.boss) continue;
        wV2.set(d.x, d.y, d.z).project(camera);
        const behind = wV2.z > 1;
        const edge = behind || Math.abs(wV2.x) > 0.93 || Math.abs(wV2.y) > 0.9;
        const [sx, sy] = pinEdge(wV2.x, wV2.y, behind, 0.92, 0.86);
        const m = MARKS[n++];
        if (!m._vis) { m.style.display = 'block'; m._vis = true; }
        const mx = clamp((sx * 0.5 + 0.5) * iw, 34, iw - 34);
        const my = clamp((-sy * 0.5 + 0.5) * ih, 56, ih - 48);
        m.style.transform = `translate3d(${mx.toFixed(1)}px,${my.toFixed(1)}px,0) translate(-50%,-50%)`;
        const cls = 'mk' + (d.gold ? ' gold' : (d.boss ? ' boss' : '')) + (edge ? ' edge' : '');
        if (m._cls !== cls) { m._cls = cls; m.className = cls; }
        const txt = Math.round(Math.hypot(d.x - W.x, d.y - W.fy, d.z - W.z)) + 'm';
        if (m._txt !== txt) { m._txt = txt; m.textContent = txt; }
      }
    }
    for (let i = n; i < lastMarkCount; i++) {
      const m = MARKS[i];
      if (m._vis) { m.style.display = 'none'; m._vis = false; }
    }
    lastMarkCount = n;
  }
  // ---- shop ----
  function shopRender() {
    wel.shop.innerHTML = `<div class="sh-h"><b>WORKSHOP</b><span>\u25ce ${save.coins}</span><button class="xbtn" type="button" data-close="1" aria-label="Close">&times;</button></div>` + UPS.map((u, i) => {
      const lv = save.up[u.id], maxed = lv >= u.max, cost = u.cost[lv];
      return `<div class="sh-r"><div class="sh-t"><b>${u.name}</b><small>${u.desc}</small></div><div class="sh-p">${Array.from({ length: u.max }, (_, k) => `<i class="${k < lv ? 'on' : ''}"></i>`).join('')}</div><button type="button" data-up="${i}" ${maxed || save.coins < cost ? 'disabled' : ''}>${maxed ? 'MAX' : '\u25ce ' + cost}</button></div>`;
    }).join('') + '<div class="sh-j"><b>JOURNAL ' + Object.keys(ACHS).filter(k => save.ach[k]).length + ' / ' + Object.keys(ACHS).length + '</b>' + Object.keys(ACHS).map(k => `<span class="${save.ach[k] ? 'on' : ''}">${save.ach[k] ? '\u2713 ' : '\u25cb '}${ACHS[k][0]}<small>${ACHS[k][1]}</small></span>`).join('') + '</div><div class="sh-f">Press B or Esc to close &middot; Coins come from hits, long shots, fetching and contracts</div>';
  }
  wel.shop.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target.closest('button[data-close]')) { setShop(false); return; }
    const b = e.target.closest('button[data-up]'); if (!b) return;
    const u = UPS[+b.dataset.up], lv = save.up[u.id]; if (lv >= u.max || save.coins < u.cost[lv]) return;
    save.coins -= u.cost[lv]; save.up[u.id]++; persist(); Sfx.play('buy'); ach('gear', 'Gearing Up');
    if (typeof Weapon !== 'undefined') Weapon.setUpgrades(save.up);
    wScoreHud(); wAmmoHud(); shopRender();
  });
  function setShop(on) {
    if (on && (!W.on || W.end)) return;
    W.shop = on; wel.shop.classList.toggle('show', on);
    if (on) {
      zoomOff(); W.zoom = 0; wel.scope.style.opacity = '0'; wel.scope.style.visibility = 'hidden'; lastScopeOp = '0'; lastScopeVis = false;
      shopRender(); try { document.exitPointerLock(); } catch (e) { } wel.lock.classList.remove('show');
    } else if (W.on && !IS_TOUCH && !W.noLock && !G.paused && !W.end) {
      wel.lock.classList.add('show'); lockPointer(false);
    }
  }
  // ---- guided intro (first run only) ----
  const TUT = [
    () => IS_TOUCH ? 'Drag the right side of the screen to look around' : 'Move the mouse to look around',
    () => IS_TOUCH ? 'Use the left stick to walk to the glowing pier' : 'Walk to the pier: W A S D (hold Shift to sprint)',
    () => 'Aim at a duck and shoot it!',
    () => IS_TOUCH ? 'Nice shot! Tap SHOP to spend coins on upgrades.' : 'Nice shot! Contracts (right) pay coins. Press B for the workshop.'
  ];
  function tutSet(i) {
    W.tut = i; W.tutT = 0;
    if (i >= TUT.length) { save.tut = 1; persist(); wel.obj.classList.remove('show'); wel.way.style.display = 'none'; return; }
    wel.obj.innerHTML = '<small>STEP ' + (i + 1) + ' / ' + TUT.length + '</small>' + TUT[i](); wel.obj.classList.add('show');
    if (i === 2) W.sniffT = Math.max(W.sniffT, 5);
  }
  function tutUpdate(dt) {
    if (W.tut >= TUT.length) return; W.tutT += dt;
    if (W.tut === 0) { W.tutAcc += Math.abs(angDiff(W.yaw, W.lyaw)) + Math.abs(W.pitch - W.lpit); if (W.tutAcc > 1.0 || W.tutT > 14) tutSet(1); }
    else if (W.tut === 1) {
      const P = Land.PIER, px = P.x + P.dx * 2, pz = P.z + P.dz * 2;
      if (Math.hypot(W.x - px, W.z - pz) < 9 || W.tutT > 50) tutSet(2);
      else {
        wV2.set(px, P.y + 2.2, pz).project(camera);
        const [sx, sy] = pinEdge(wV2.x, wV2.y, wV2.z > 1, 0.9, 0.82);
        const w = wel.way;
        if (!w._vis) { w.style.display = 'block'; w._vis = true; }
        const wx = clamp((sx * 0.5 + 0.5) * innerWidth, 34, innerWidth - 34);
        const wy = clamp((-sy * 0.5 + 0.5) * innerHeight, 56, innerHeight - 48);
        w.style.transform = `translate3d(${wx.toFixed(1)}px,${wy.toFixed(1)}px,0) translate(-50%,-50%)`;
        const txt = Math.round(Math.hypot(W.x - px, W.z - pz)) + 'm';
        if (w._txt !== txt) { w._txt = txt; w.textContent = txt; }
      }
      if (W.tut !== 1 && wel.way._vis) { wel.way.style.display = 'none'; wel.way._vis = false; }
    }
    else if (W.tut === 2 && W.tutT > 45) tutSet(3);
    else if (W.tut === 3 && W.tutT > 9) tutSet(4);
    W.lyaw = W.yaw; W.lpit = W.pitch;
  }
  function titleStats() { if (!wel.tstat) return; const l = lvlOf(save.xp); wel.tstat.textContent = (save.best || save.coins || save.xp) ? rankName(l) + ' LV ' + l + ' \u00b7 BEST RUN ' + pad6(save.bestRun || 0) + ' \u00b7 \u25ce ' + save.coins + ' \u00b7 DUCKS ' + (save.bagged || 0) : ''; }
  titleStats();
  // ---- input ----
  let lockFromClick = false;
  function lockFailed() {
    if (lockFromClick) {
      W.lockFails = (W.lockFails || 0) + 1;
      if (W.lockFails >= 2) { W.noLock = true; wel.lock.classList.remove('show'); return; }
    }
    if (W.on && !G.paused && !W.shop && !W.end && !IS_TOUCH) wel.lock.classList.add('show');
  }
  function lockPointer(fromClick) {
    if (IS_TOUCH || W.noLock || !W.on || G.paused || W.shop || W.end) return;
    lockFromClick = !!fromClick;
    try { const p = renderer.domElement.requestPointerLock(); if (p && p.catch) p.catch(lockFailed); } catch (e) { lockFailed(); }
  }
  document.addEventListener('pointerlockchange', () => {
    const was = W.locked; W.locked = document.pointerLockElement === renderer.domElement;
    if (!W.locked) { W.zoomHeld = false; W.zoomKey = false; W.zoomMouse = false; W.zoomTouch = false; } else W.lockFails = 0;
    if (W.on) wel.lock.classList.toggle('show', !W.locked && !W.noLock && !IS_TOUCH && !W.shop && !G.paused && !W.end);
    if (was && !W.locked && W.on && !W.shop && !W.end && !G.paused && !IS_TOUCH) { lockLostAt = performance.now(); setPause(true); }
  });
  document.addEventListener('pointerlockerror', lockFailed);
  document.addEventListener('mousemove', (e) => {
    if (!W.on || !W.locked || W.shop || W.end || G.paused) return;
    const mx = clamp(e.movementX || 0, -180, 180), my = clamp(e.movementY || 0, -180, 180);
    const s = 0.0022 * mouseSens * (1 - W.zoom * 0.7);
    W.yaw -= mx * s; W.pitch = clamp(W.pitch - my * s, -1.45, 1.45);
  });
  function syncZoom() {
    W.zoomHeld = !!(W.zoomKey || W.zoomMouse || W.zoomTouch);
    if (wel.zoomb) wel.zoomb.classList.toggle('on', W.zoomTouch);
  }
  window.addEventListener('keydown', (e) => {
    if (!W.on || W.end || G.paused || $('infomodal').classList.contains('show')) return;
    W.keys[e.code] = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'Space' && !e.repeat && !W.shop) W.jumpBuf = 0.12;
    if (e.repeat && (e.code === 'KeyB' || e.code === 'KeyR' || e.code === 'KeyC' || e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'KeyT')) return;
    if (e.code === 'KeyB') setShop(!W.shop);
    else if (W.shop) return;
    else if (e.code === 'KeyR') wReload();
    else if (e.code === 'KeyZ') { W.zoomKey = true; syncZoom(); }
    else if (e.code === 'KeyC') useCall();
    else if (e.code === 'KeyE') useSniff();
    else if (e.code === 'KeyF') { W.cap = true; Sfx.play('click'); }
    else if (e.code === 'KeyT') { W.themeI = (W.themeI + 1) % SEQ.length; W.themeT = 0; W.pbag = 0; W.quota = QUOTA[W.themeI]; if (typeof Music !== 'undefined') Music.play('game', { theme: SEQ[W.themeI] }); }
  });
  window.addEventListener('keyup', (e) => { W.keys[e.code] = false; if (e.code === 'KeyZ') { W.zoomKey = false; syncZoom(); } });
  const zoomOff = () => {
    W.zoomHeld = false; W.zoomKey = false; W.zoomMouse = false; W.zoomTouch = false; W.keys = {};
    W.stick.id = -1; W.stick.x = 0; W.stick.y = 0;
    if (wel.stick) { wel.stick.classList.remove('on'); if (wel.stick.firstElementChild) wel.stick.firstElementChild.style.transform = ''; }
    W.look.id = -1;
    if (wel.zoomb) wel.zoomb.classList.remove('on');
  };
  window.addEventListener('blur', zoomOff); document.addEventListener('visibilitychange', zoomOff); window.addEventListener('pointercancel', zoomOff);
  window.addEventListener('mouseup', (e) => { if (e.button === 2) { W.zoomMouse = false; syncZoom(); } });
  window.addEventListener('pointerup', (e) => { if (e.button === 2) { W.zoomMouse = false; syncZoom(); } });
  window.addEventListener('mousemove', (e) => { if (W.zoomMouse && !(e.buttons & 2)) { W.zoomMouse = false; syncZoom(); } });

  // ---- ducks ----
  function wPos(d, x, y, z) { (d.wrap || d.duck.group).position.set(x, y, z); }
  function wRemove(d) {
    const i = W.ducks.indexOf(d); if (i >= 0) W.ducks.splice(i, 1);
    if (W.fetch && W.fetch.d === d) W.fetch = null;
    if (wd.carry === d) wd.carry = null;
    if (d.wrap) { d.wrap.remove(d.duck.group); scene.remove(d.wrap); scene.add(d.duck.group); d.wrap = null; }
    d.duck.group.scale.setScalar(1); d.duck.group.position.set(0, 0, 0); d.duck.setFlash(0); freeDuck(d.duck);
    if (W.gold === d) W.gold = null; if (W.boss === d) W.boss = null;
  }
  function wSpawnDuck(kind, far) {
    const color = kind === 'gold' ? 'gold' : kind === 'boss' ? 'mega' : ['black', 'black', 'blue', 'blue', 'red'][(Math.random() * 5) | 0], duck = getDuck(color);
    let x, z;
    const ang = Math.random() * 6.283;
    if (kind === 'boss') { x = clamp(W.x + Math.cos(ang) * 42, -132, 132); z = clamp(W.z + Math.sin(ang) * 42, -132, 132); }
    else {
      if (far) { x = W.x + Math.cos(ang) * 95; z = W.z + Math.sin(ang) * 95; }
      else { x = Land.lakes[0].x + rnd(-45, 45); z = Land.lakes[0].z + rnd(-45, 45); }
      x = clamp(x, -118, 118); z = clamp(z, -118, 118);
    }
    const spd = (W.run ? 1 + 0.05 * W.themeI : 1) * (kind === 'gold' ? rnd(14, 17) : kind === 'boss' ? 6 : color === 'red' ? rnd(10, 13) : color === 'blue' ? rnd(8, 10.5) : rnd(6.2, 8.2));
    const d = { duck, color, kind, gold: kind === 'gold', boss: kind === 'boss', state: 'fly', x, z, y: wGround(x, z) + rnd(14, 26), hd: Math.random() * 6.283, spd, alt: rnd(11, 30), altT: rnd(3, 7), turn: 0, turnT: 0, jinkT: rnd(1, 2.5), vx: 0, vy: 0, vz: 0, t: 0, downT: 0, hp: kind === 'boss' ? 6 : 1, life: kind === 'gold' ? 55 : Infinity, flashT: 0, wrap: null, A: ang };
    if (kind === 'boss') { d.wrap = new T.Group(); duck.group.parent && duck.group.parent.remove(duck.group); d.wrap.add(duck.group); d.wrap.scale.setScalar(3.1); scene.add(d.wrap); }
    if (kind === 'gold') duck.mats.forEach(m => { if (!m.userData.noGlow) m.uniforms.uEmis.value = 0.45; });
    duck.group.scale.setScalar(1); wPos(d, d.x, d.y, d.z); W.ducks.push(d); return d;
  }
  function wInitDucks() { for (const d of W.ducks.slice()) wRemove(d); for (let i = 0; i < 8; i++) wSpawnDuck('normal', false); }
  function wReload() {
    if (!W.on || G.paused || W.shop || W.end) return;
    if (W.reload > 0 || W.ammo >= capAmmo()) return;
    W.autoReloadT = 0; W.reloadDur = reloadTime(); W.reload = W.reloadDur;
    Sfx.play('reload'); if (typeof Weapon !== 'undefined') Weapon.onReload(W.reloadDur);
    wAmmoHud();
  }
  function hitMarker(kill) { wel.cross.classList.remove('hm', 'hk'); void wel.cross.offsetWidth; wel.cross.classList.add(kill ? 'hk' : 'hm'); }
  function wShoot() {
    if (!W.on || G.paused || W.shop || W.end) return;
    if (W.reload > 0) return;
    if (W.ammo <= 0) { wReload(); Sfx.play('empty'); return; }
    W.ammo--; W.autoReloadT = 0; Sfx.play('shot'); W.kick = 1; Post.punch(0.45);
    if (typeof Weapon !== 'undefined') Weapon.onShoot({ heavy: true });
    wAmmoHud();
    camera.updateMatrixWorld(); wRay.setFromCamera(wC, camera);
    let best = null, bd = 1e9;
    for (const d of W.ducks) {
      if (d.state !== 'fly') continue;
      wSph.center.set(d.x, d.y, d.z); wSph.radius = d.duck.radius * (d.boss ? 3.0 : 0.95 + 0.25 * W.zoom);
      const h = wRay.ray.intersectSphere(wSph, wV); if (h) { const dist = h.distanceTo(camera.position); if (dist < bd) { bd = dist; best = d; } }
    }
    if (best) {
      const d = best; wV.set(d.x, d.y, d.z);
      if (d.boss && --d.hp > 0) {
        d.flashT = 0.4; if (W.comboT > 0) W.comboT = Math.max(W.comboT, 4);
        FX.feathers(wV, 'mega'); FX.sparks(wV, 24); Sfx.play('bossHit'); Post.punch(1); Post.shock(wV); hitMarker(false);
        W.score += 1500; if (W.score > save.best) { save.best = W.score; persist(); } wScoreHud();
        tmpV2.set(d.x, d.y + 3, d.z); popup(tmpV2, 'HIT! ' + d.hp + ' left', '#ff8aa0'); wel.bossfill.style.width = (d.hp / 6 * 100) + '%';
      } else {
        W.comboT > 0 ? W.combo++ : W.combo = 1; W.comboT = 6; const mult = Math.min(5, W.combo);
        const base = d.boss ? 25000 : d.gold ? 5000 : POINTS[d.color === 'mega' ? 'red' : d.color] + Math.floor(bd / 10) * 150, pts = base * mult;
        const coin = d.boss ? 400 : 8 + Math.floor(bd / 12) + (d.gold ? 80 : 0); save.coins += coin; W.coinsEarned += coin; save.bagged++; if (W.score + pts > save.best) save.best = W.score + pts;
        d.state = 'fall'; d.t = 0; d.duck.t = 0; d.vx *= 0.3; d.vz *= 0.3; d.vy = 2; W.score += pts; W.bag += 1;
        FX.feathers(wV, d.color); FX.sparks(wV, 22); tmpV2.set(d.x, d.y + 0.8 * (d.boss ? 3 : 1), d.z); FX.stars(tmpV2);
        Sfx.play(d.boss ? 'perfect' : (d.gold ? 'goldHit' : 'hit')); Post.punch(1); Post.shock(wV); hitMarker(true);
        tmpV2.set(d.x, d.y + 1.4, d.z); popup(tmpV2, '+' + pts + (mult > 1 ? ' x' + mult : '') + ' \u00b7 ' + Math.round(bd) + 'm', d.gold ? '#ffe14a' : (d.color === 'red' ? '#ff9a7a' : (d.color === 'blue' ? '#8fc4ff' : '#ffe27a')));
        G.slowFor = d.boss ? 0.9 : 0.3; G.tsT = d.boss ? 0.25 : 0.35; G.ts = G.tsT; Post.slowmo(1);
        if (d.boss) { W.bossDone = true; wel.boss.classList.remove('show'); wToast([{ t: 'THUNDER MALLARD', s: 3, c1: '#fff3a0', c2: '#ff9a1f' }, { t: 'DOWN!  +' + pts, s: 2, c1: '#fff', c2: '#7dffb0' }], 3.4); FX.confetti(wV); ach('boss', 'Storm Breaker'); }
        else if (!W.fetch) W.fetch = { d, stage: 'wait', t: 0 };
        if (d.gold) { wToast([{ t: 'GOLDEN DUCK!', s: 3, c1: '#fff7b8', c2: '#ffc233' }], 2.4); ach('gold', 'Golden Touch'); }
        if (save.bagged === 1) ach('first', 'First Blood'); if (save.bagged >= 25) ach('b25', 'Twenty-Five Down'); if (bd >= 80) ach('far', 'Eagle Eye'); if (W.combo >= 5) ach('combo', 'On Fire');
        contractEvent({ type: 'hit', d, dist: bd }); wScoreHud(); if (W.tut === 2) tutSet(3); W.pbag += (d.boss || d.gold) ? 3 : 1; addXp(Math.round(pts / 25)); if (save.bagged >= 100) ach('b100');
        if (W.combo >= 2) { wel.combo.textContent = 'x' + Math.min(5, W.combo) + ' COMBO'; wel.combo.classList.remove('pop'); void wel.combo.offsetWidth; wel.combo.classList.add('pop'); }
      }
    } else {
      wel.cross.classList.remove('rec'); void wel.cross.offsetWidth; wel.cross.classList.add('rec');
      wRay.ray.at(40, tmpV2); FX.sparks(tmpV2, 5); W.comboT = Math.min(W.comboT, 1.2);
    }
    if (W.ammo === 0) W.autoReloadT = 0.25;
  }
  const wd = { x: 0, z: 0, yaw: 0, carry: null };
  function wDogUpdate(dt) {
    const g = dog.group; let tx = W.x - Math.sin(W.yaw) * 2.2 + Math.cos(W.yaw) * 3.2, tz = W.z - Math.cos(W.yaw) * 2.2 - Math.sin(W.yaw) * 3.2, sp = 0, run = false;
    // Queue next unfetched downed duck automatically (prevents leaks & Golden Duck lockout)
    if (!W.fetch && !wd.carry) {
      let best = null, bd = 1e9;
      for (const d of W.ducks) {
        if (d.boss || (d.state !== 'down' && d.state !== 'fall')) continue;
        const dd = Math.hypot(d.x - wd.x, d.z - wd.z);
        if (dd < bd) { bd = dd; best = d; }
      }
      if (best) W.fetch = { d: best, stage: best.state === 'down' ? 'go' : 'wait', t: 0 };
    }
    const F = W.fetch, mul = dogMul();
    if (F) {
      F.t = (F.t || 0) + dt;
      if (!wd.carry && F.stage === 'wait' && F.d.state === 'down') { F.stage = 'go'; F.t = 0; }
      if ((F.stage === 'wait' && F.t > 10) || (F.stage === 'go' && F.t > 25)) { W.fetch = null; }
    }
    if (W.fetch) {
      const f = W.fetch;
      if (f.stage === 'go') { tx = f.d.x; tz = f.d.z; run = true; if (Math.hypot(wd.x - tx, wd.z - tz) < 1.3) { f.stage = 'back'; f.t = 0; wd.carry = f.d; f.d.state = 'carried'; const dg = f.d.duck.group; dg.parent && dg.parent.remove(dg); g.add(dg); dg.position.set(0.95, 1.45, 0); f.d.duck.update(0.016, 'fall', 0, -1, 0); dg.scale.setScalar(0.9); dg.rotation.set(0.3, 0, -Math.PI / 2); Sfx.play('bark'); } }
      else if (f.stage === 'back') { tx = W.x; tz = W.z; run = true; if (Math.hypot(wd.x - W.x, wd.z - W.z) < 2.6) { const c = f.d; g.remove(c.duck.group); scene.add(c.duck.group); wd.carry = null; W.fetch = null; const gold = c.gold; wRemove(c); const rw = gold ? 40 : 5; save.coins += rw; W.coinsEarned += rw; if (++save.fetched >= 5) ach('fetch'); W.score += 300; if (W.score > save.best) save.best = W.score; persist(); wScoreHud(); Sfx.play('coin'); wV.set(wd.x, wGround(wd.x, wd.z) + 1.8, wd.z); popup(wV, 'FETCHED! +300', '#9dffb0'); FX.stars(wV); } }
    }
    const dx = tx - wd.x, dz = tz - wd.z, dist = Math.hypot(dx, dz);
    if (run) sp = dist > 0.6 ? 10.5 * mul : 0; else if (dist > 4.2) sp = Math.min(9.5 * mul, 3 + dist * 0.9); else if (dist > 2.6) sp = 3.2; else sp = 0;
    if (sp > 0) {
      const ny = Math.atan2(-dz, dx); wd.yaw += angDiff(ny, wd.yaw) * Math.min(1, dt * 9); const m = Math.min(dist, sp * dt);
      let nx = wd.x + dx / dist * m, nz = wd.z + dz / dist * m;
      const C = Land.CAB, hw = C.w / 2 + 0.8, hd = C.d / 2 + 0.8;
      if (Math.abs(nx - C.x) < hw && Math.abs(nz - C.z) < hd) {
        if (Math.abs(wd.x - C.x) >= hw - 0.2) {
          nx = wd.x;
          if (Math.abs(nz - wd.z) < m * 0.25) nz = wd.z + (wd.z >= C.z ? 1 : -1) * m;
        } else {
          nz = wd.z;
          if (Math.abs(nx - wd.x) < m * 0.25) nx = wd.x + (wd.x >= C.x ? 1 : -1) * m;
        }
      }
      wd.x = nx; wd.z = nz; dog.setPoseOnce('walk'); dog.update(dt * (sp / 5));
    } else { dog.setPoseOnce('alert'); dog.update(dt); const tw = Math.atan2(-(W.z - wd.z), W.x - wd.x); wd.yaw += angDiff(tw, wd.yaw) * Math.min(1, dt * 4); }
    const gy = wGround(wd.x, wd.z); g.position.set(wd.x, Math.max(gy, -0.5) - (gy < 0 ? 0.35 : 0), wd.z); g.rotation.set(0, wd.yaw, 0); g.scale.setScalar(0.62);
  }
  function wDucksUpdate(dt) {
    let flying = 0;
    // golden duck + boss management
    W.goldT -= dt; if (W.goldT <= 0 && !W.gold) { W.gold = wSpawnDuck('gold', true); W.goldT = rnd(110, 170); wToast([{ t: 'GOLDEN DUCK', s: 3, c1: '#fff7b8', c2: '#ffc233' }, { t: 'spotted nearby!', s: 1 }], 2.6); Sfx.play('gold'); }
    const storm = SEQ[W.themeI] === 5;
    if (storm && !W.boss && !W.bossDone) { W.bossT -= dt; if (W.bossT <= 0) { W.boss = wSpawnDuck('boss', true); W.boss.hd = 0; wel.boss.classList.add('show'); wel.bossfill.style.width = '100%'; wToast([{ t: 'THUNDER MALLARD', s: 3, c1: '#ffd0d8', c2: '#ff3a5a' }, { t: 'circles the storm!', s: 1 }], 3); Sfx.play('thunder'); } }
    if (!storm) { W.bossDone = false; W.bossT = 4; if (W.boss && W.boss.state === 'fly') { wRemove(W.boss); wel.boss.classList.remove('show'); } }
    for (let i = W.ducks.length - 1; i >= 0; i--) {
      const d = W.ducks[i]; d.t += dt;
      if (d.state === 'fly') {
        if (d.boss) {
          d.A += dt * 5.5 / 42; const R = 42, px = clamp(W.x + Math.cos(d.A) * R, -132, 132), pz = clamp(W.z + Math.sin(d.A) * R, -132, 132), py = Land.heightAt(px, pz) + 32 + Math.sin(d.t * 0.7) * 3;
          d.vx = dt > 1e-4 ? (px - d.x) / dt : -Math.sin(d.A) * 5.5; d.vz = dt > 1e-4 ? (pz - d.z) / dt : Math.cos(d.A) * 5.5; d.vy = 0;
          if (!isFinite(d.vx) || d.t < dt * 2) { d.vx = -Math.sin(d.A) * 5.5; d.vz = Math.cos(d.A) * 5.5; }
          d.x = px; d.y = py; d.z = pz;
        } else {
          flying += d.gold ? 0 : 1;
          if (d.gold) { d.life -= dt; if (d.life <= 0) { wToast([{ t: 'The Golden Duck got away...', s: 1 }], 2); wRemove(d); continue; } }
          d.turnT -= dt; if (d.turnT <= 0) { d.turn = rnd(-0.55, 0.55); d.turnT = rnd(2, 5); }
          d.altT -= dt; if (d.altT <= 0) { d.alt = rnd(10, 30); d.altT = rnd(3, 8); }
          if (d.color === 'red' || d.gold) { d.jinkT -= dt; if (d.jinkT <= 0) { d.hd += rnd(-1, 1) * (d.gold ? 1.7 : 0.9); d.jinkT = d.gold ? rnd(0.6, 1.6) : rnd(1.3, 2.7); } }
          const lk = Land.lakes[0], dl = Math.hypot(d.x - lk.x, d.z - lk.z), rWorld = Math.hypot(d.x, d.z); let callAlt = false;
          if (rWorld > 118) { const tgt = Math.atan2(-(lk.z - d.z), lk.x - d.x); d.hd += angDiff(tgt, d.hd) * dt * 1.4; }
          else if (W.callT > 0 && !d.gold) {
            const dist = Math.hypot(W.x - d.x, W.z - d.z);
            if (dist < 150) { let th = Math.atan2(-(W.z - d.z), W.x - d.x); if (dist < 16) th += 1.5; d.hd += angDiff(th, d.hd) * dt * 2.4; callAlt = true; }
          } else if (dl > 80) { const tgt = Math.atan2(-(lk.z - d.z), lk.x - d.x); d.hd += angDiff(tgt, d.hd) * dt * 0.9; }
          d.hd += d.turn * dt;
          const sp = d.spd * (callAlt ? 1.1 : 1); d.vx = Math.cos(d.hd) * sp; d.vz = -Math.sin(d.hd) * sp;
          const gnd = wGround(d.x, d.z), ty = gnd + (callAlt ? 8 + (d.alt % 6) : d.alt); d.vy = clamp((ty - d.y) * 0.8, -5, 5);
          d.x += d.vx * dt; d.y = Math.max(d.y + d.vy * dt, gnd + 2.5); d.z += d.vz * dt;
          if (d.gold && Math.random() < dt * 24) FX.sparks(wV.set(d.x, d.y, d.z), 1);
        }
        wPos(d, d.x, d.y, d.z); d.duck.update(dt, 'fly', d.vx, d.vy, d.vz);
        if (d.flashT > 0) { d.flashT -= dt; d.duck.setFlash(Math.max(0, d.flashT * 2.5)); }
      } else if (d.state === 'fall') {
        d.vy -= 20 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; wPos(d, d.x, d.y, d.z); d.duck.update(dt, d.t < 0.25 ? 'hit' : 'fall', 0, d.vy, 0);
        const rawGy = wGround(d.x, d.z), gy = Math.max(rawGy, 0), off = d.boss ? 1.4 : 0.45;
        if (d.y <= gy + off) {
          d.y = gy + off; d.state = 'down'; d.downT = 0; wPos(d, d.x, d.y, d.z); Sfx.play(rawGy < 0 ? 'splash' : 'land'); wV.set(d.x, gy + 0.2, d.z); FX.dust(wV);
          if (d.boss) { wRemove(d); continue; }
          d.duck.group.rotation.set(0, d.duck.yaw, -1.3);
        }
      } else if (d.state === 'down') {
        d.downT += dt;
        if (d.downT > 45 || (d.downT > 28 && (!W.fetch || W.fetch.d !== d))) wRemove(d);
      }
    }
    W.spawnT -= dt; if (flying < 6 && W.spawnT <= 0) { wSpawnDuck('normal', true); W.spawnT = 3.5; }
    W.quackT -= dt; if (W.quackT <= 0) { W.quackT = rnd(4, 9); if (W.ducks.some(d => d.state === 'fly' && Math.hypot(d.x - W.x, d.z - W.z) < 60)) Sfx.play('quack'); }
  }
  function walkable(nx, nz, curY) {
    if (Math.hypot(nx, nz) > 126 || Land.blocked(nx, nz)) return false;
    const onP = Land.onPier(nx, nz);
    if (onP && !Land.onPier(W.x, W.z) && curY < Land.PIER.y - 0.55) return false; // prevent jumping up through pier from water
    const h = wGround(nx, nz); if (h < -0.9) return false;
    if (h - curY >= 0.75) return false;
    if (!onP && !Land.onPorch(nx, nz) && h > curY + 0.08 && Land.slopeAt(nx, nz) > 1.35) return false;
    return true;
  }
  function updateWalk(dt) {
    W.hintT += dt; if (hintShown && W.hintT > 14) { hintShown = false; wel.prompt.classList.remove('show'); }
    if (W.shop || W.end) return;
    W.themeT += dt; if (W.run) { if (W.themeT > PHASE) endPhase(); } else if (W.themeT > 70) { W.themeT = 0; W.themeI = (W.themeI + 1) % SEQ.length; if (typeof Music !== 'undefined') Music.play('game', { theme: SEQ[W.themeI] }); }
    const ct = TNAMES[SEQ[W.themeI]]; if (ct !== lastClockTxt) { lastClockTxt = ct; wel.clock.textContent = ct; }
    if (W.run) {
      if (lastQuotaVis !== true) { lastQuotaVis = true; wel.quota.style.display = ''; }
      const qt = 'QUOTA ' + W.pbag + '/' + W.quota + ' \u00b7 ' + Math.max(0, Math.ceil(PHASE - W.themeT)) + 's';
      if (qt !== lastQuotaTxt) { lastQuotaTxt = qt; wel.quota.textContent = qt; }
      const qok = W.pbag >= W.quota;
      if (qok !== lastQuotaOk) { lastQuotaOk = qok; wel.quota.classList.toggle('ok', qok); }
    } else if (lastQuotaVis !== false) { lastQuotaVis = false; wel.quota.style.display = 'none'; }
    // contract replacement countdown (pauses cleanly with game)
    let conChanged = false;
    for (let i = 0; i < W.contracts.length; i++) {
      const c = W.contracts[i];
      if (c && c.done && c.replaceT > 0) { c.replaceT -= dt; if (c.replaceT <= 0) { W.contracts[i] = newContract(); conChanged = true; } }
    }
    if (conChanged) renderContracts();
    // timers
    if (W.callT > 0) W.callT -= dt; if (W.callCD > 0) W.callCD -= dt; if (W.sniffT > 0) W.sniffT -= dt; if (W.sniffCD > 0) W.sniffCD -= dt;
    if (W.autoReloadT > 0) { W.autoReloadT -= dt; if (W.autoReloadT <= 0) { W.autoReloadT = 0; wReload(); } }
    if (W.comboT > 0) { W.comboT -= dt; if (W.comboT <= 0) { W.combo = 0; wel.combo.classList.remove('pop'); wel.combo.textContent = ''; } }
    abHud(); updateMarks(); tutUpdate(dt);
    // input
    const k = W.keys; let mx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), mz = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    mx += W.stick.x; mz += -W.stick.y; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const sprint = (k.ShiftLeft || k.ShiftRight || ml > 0.92 && IS_TOUCH) && mz > 0.1;
    W.zoom += ((W.zoomHeld ? 1 : 0) - W.zoom) * damp(11, dt);
    const inWater = Land.heightAt(W.x, W.z) < -0.2 && !Land.onPier(W.x, W.z);
    const maxSp = (sprint ? 8.4 : 4.7) * (inWater ? 0.55 : 1) * (1 - W.zoom * 0.45);
    const fx = -Math.sin(W.yaw), fz = -Math.cos(W.yaw), rx = Math.cos(W.yaw), rz = -Math.sin(W.yaw);
    const tvx = (fx * mz + rx * mx) * maxSp, tvz = (fz * mz + rz * mx) * maxSp, a = damp(W.ground ? 13 : 2.8, dt);
    W.vx += (tvx - W.vx) * a; W.vz += (tvz - W.vz) * a;
    const nx = W.x + W.vx * dt, nz = W.z + W.vz * dt;
    if (walkable(nx, nz, W.fy)) { W.x = nx; W.z = nz; } else if (walkable(nx, W.z, W.fy)) { W.x = nx; } else if (walkable(W.x, nz, W.fy)) { W.z = nz; } else { W.vx *= 0.3; W.vz *= 0.3; }
    const gy = wGround(W.x, W.z);
    if (W.ground) W.coyote = 0.11; else if (W.coyote > 0) W.coyote = Math.max(0, W.coyote - dt);
    if (k.Space && W.ground) W.jumpBuf = Math.max(W.jumpBuf, 0.1);
    if (W.jumpBuf > 0) W.jumpBuf = Math.max(0, W.jumpBuf - dt);
    if (W.jumpBuf > 0 && W.coyote > 0) { W.vy = 7.4; W.ground = false; W.coyote = 0; W.jumpBuf = 0; }
    W.vy -= 22 * dt; W.fy += W.vy * dt;
    if (W.fy <= gy) { if (!W.ground && W.vy < -5) Sfx.play(gy < 0 ? 'splash' : 'step'); W.fy = gy; W.vy = 0; W.ground = true; } else if (W.fy - gy > 0.06) W.ground = false;
    const spd = Math.hypot(W.vx, W.vz);
    const isSpr = sprint && spd > 4.5 && W.zoom < 0.2;
    W.sprinting = isSpr;
    if (isSpr !== lastSpr) { lastSpr = isSpr; wel.cross.classList.toggle('spr', isSpr); }
    if (W.ground && spd > 0.5) { W.bob += dt * spd * 1.55; const s = Math.floor(W.bob / Math.PI); if (s !== W.step) { W.step = s; Sfx.play(inWater ? 'splash' : 'step'); } }
    const bobY = W.ground ? Math.sin(W.bob) * 0.045 * Math.min(1, spd / 4) : 0;
    W.kick *= Math.exp(-dt * 9);
    if (W.reload > 0) {
      W.reload -= dt;
      if (W.reload <= 0) { W.reload = 0; W.ammo = capAmmo(); Sfx.play('reloadClose'); wAmmoHud(); }
      else {
        const pct = clamp((1 - W.reload / Math.max(0.05, W.reloadDur)) * 100, 0, 100);
        const rp = pct.toFixed(1) + '%';
        if (rp !== lastRp) { lastRp = rp; wel.ammo.style.setProperty('--rp', rp); }
      }
    }
    const ar = Math.max(1, innerWidth) / Math.max(1, innerHeight);
    const base = ar >= 1.3 ? 72 : Math.min(98, 72 * Math.pow(1.3 / ar, 0.5));
    const tf = Math.max(10, (base + (sprint ? 6 : 0)) * (1 - W.zoom * zoomK()) - (G.slowFor > 0 ? 6 : 0));
    if (Math.abs(tf - camera.fov) > 1e-4) { camera.fov += (tf - camera.fov) * damp(11, dt); camera.updateProjectionMatrix(); }
    camera.rotation.order = 'YXZ'; camera.position.set(W.x, W.fy + 1.7 + bobY - (inWater ? 0.25 : 0), W.z); camera.rotation.set(W.pitch + W.kick * 0.035, W.yaw, Math.sin(W.bob) * 0.004 * Math.min(1, spd / 4)); camera.updateMatrixWorld();
    const sVis = W.zoom > 0.005;
    if (sVis !== lastScopeVis) { lastScopeVis = sVis; wel.scope.style.visibility = sVis ? 'visible' : 'hidden'; }
    const sOp = sVis ? (W.zoom * 0.92).toFixed(2) : '0';
    if (sOp !== lastScopeOp) { lastScopeOp = sOp; wel.scope.style.opacity = sOp; }
    wDucksUpdate(dt * G.ts); wDogUpdate(dt);
    rain.position.set(W.x, W.fy, W.z + 7); motes.position.set(W.x, W.fy - 0.4, W.z + 3);
    Land.update(W.x, W.fy, W.z, fx, fz, dt);
    miniT += dt; if (miniT >= 0.055) { miniT = 0; wMini(); }
  }
  function wMini() {
    const S = 150, sc = S / Land.SIZE, px = (x) => (x + Land.HALF) * sc;
    mctx.clearRect(0, 0, S, S);
    const blink = ((G.clock * 3.33) | 0) % 2;
    for (const d of W.ducks) { if (d.state !== 'fly') continue; if (d.gold) { mctx.fillStyle = blink ? '#fff7b8' : '#ffc233'; mctx.fillRect(px(d.x) - 3, px(d.z) - 3, 6, 6); } else if (d.boss) { mctx.fillStyle = '#ff3a5a'; mctx.fillRect(px(d.x) - 3, px(d.z) - 3, 6, 6); } else { mctx.fillStyle = '#ffd23a'; mctx.fillRect(px(d.x) - 1.5, px(d.z) - 1.5, 3, 3); } }
    mctx.fillStyle = '#ffb067'; mctx.beginPath(); mctx.arc(px(wd.x), px(wd.z), 2.4, 0, 6.283); mctx.fill();
    mctx.fillStyle = '#c0392b'; mctx.fillRect(px(Land.CAB.x) - 2.5, px(Land.CAB.z) - 2.5, 5, 5);
    mctx.save(); mctx.translate(px(W.x), px(W.z)); mctx.rotate(-W.yaw); mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1;
    mctx.beginPath(); mctx.moveTo(0, -6); mctx.lineTo(4.2, 4); mctx.lineTo(0, 2); mctx.lineTo(-4.2, 4); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
  }
  // ---- world props: log cabin, pier, lanterns ----
  function buildProps() {
    const grp = new T.Group(), eul = new T.Euler(), qq = new T.Quaternion();
    const M = (x, y, z, rx, ry, rz, sx, sy, sz) => { eul.set(rx, ry, rz); qq.setFromEuler(eul); return new T.Matrix4().compose(new T.Vector3(x, y, z), qq, new T.Vector3(sx, sy, sz)); };
    const CYLG = new T.CylinderGeometry(0.5, 0.5, 1, 9), BOX = new T.BoxGeometry(1, 1, 1);
    const logs = [], roof = [], stone = [], plank = [], plank2 = [], door = [];
    const C = Land.CAB, cx = C.x, cz = C.z, cy = C.y, w = C.w, dd = C.d;
    for (let r = 0; r < 10; r++) {
      const y = cy + 0.25 + r * 0.38;
      logs.push({ geo: CYLG, m: M(cx, y, cz - dd / 2, 0, 0, Math.PI / 2, 0.4, w + 0.5, 0.4), part: 0 }, { geo: CYLG, m: M(cx, y, cz + dd / 2, 0, 0, Math.PI / 2, 0.4, w + 0.5, 0.4), part: 0 });
      logs.push({ geo: CYLG, m: M(cx - w / 2, y, cz, Math.PI / 2, 0, 0, 0.4, dd + 0.5, 0.4), part: 0 });
      if (r >= 5) logs.push({ geo: CYLG, m: M(cx + w / 2, y, cz, Math.PI / 2, 0, 0, 0.4, dd + 0.5, 0.4), part: 0 });
      else { const seg = (dd - 1.3) / 2; for (const sg of [-1, 1]) logs.push({ geo: CYLG, m: M(cx + w / 2, y, cz + sg * (0.65 + seg / 2), Math.PI / 2, 0, 0, 0.4, seg + 0.2, 0.4), part: 0 }); }
    }
    for (let k = 0; k < 5; k++) { const y = cy + 0.25 + (10 + k) * 0.38, len = dd * (1 - k / 5.6); for (const sx of [-1, 1]) logs.push({ geo: CYLG, m: M(cx + sx * w / 2, y, cz, Math.PI / 2, 0, 0, 0.4, len, 0.4), part: 0 }); }
    const eave = cy + 0.25 + 10 * 0.38, ridge = cy + 0.25 + 15 * 0.38, th = Math.atan2(ridge - eave, dd / 2), sl = (dd / 2 + 0.6) / Math.cos(th);
    for (const s of [-1, 1]) roof.push({ geo: BOX, m: M(cx, (eave + ridge) / 2 + 0.12, cz + s * (dd / 4 + 0.28), s * th, 0, 0, w + 1.4, 0.16, sl), part: 0 });
    roof.push({ geo: BOX, m: M(cx, ridge + 0.28, cz, 0, 0, 0, w + 1.4, 0.16, 0.5), part: 0 });
    stone.push({ geo: BOX, m: M(cx, cy - 0.95, cz, 0, 0, 0, w + 0.5, 2.2, dd + 0.5), part: 0 }, { geo: BOX, m: M(cx - 1.4, ridge + 0.2, cz - 0.9, 0, 0, 0, 0.7, 2.4, 0.7), part: 0 });
    plank.push({ geo: BOX, m: M(cx + w / 2 + 0.9, cy + 0.12, cz, 0, 0, 0, 1.8, 0.14, dd * 0.7), part: 0 });
    stone.push({ geo: BOX, m: M(cx + w / 2 + 0.9, cy - 0.55, cz, 0, 0, 0, 1.7, 1.25, dd * 0.66), part: 0 });
    door.push({ geo: BOX, m: M(cx + w / 2 + 0.02, cy + 1.05, cz, 0, 0, 0, 0.12, 1.9, 1.2), part: 0 });
    // pier
    const P = Land.PIER, yaw = Math.atan2(-P.dz, P.dx);
    for (let a = -1.2, i = 0; a < P.len; a += 0.34, i++) { const px = P.x + P.dx * a, pz = P.z + P.dz * a; (i % 2 ? plank : plank2).push({ geo: BOX, m: M(px, P.y - 0.05, pz, 0, yaw, 0, 0.3, 0.1, P.w), part: 0 }); }
    for (let a = 0.5; a < P.len; a += 2.6) for (const s of [-1, 1]) { const px = P.x + P.dx * a - P.dz * s * P.w / 2, pz = P.z + P.dz * a + P.dx * s * P.w / 2; stone.push({ geo: CYLG, m: M(px, P.y - 2.6, pz, 0, 0, 0, 0.22, 5.4, 0.22), part: 0 }); }
    const mk = (list, hex) => { if (!list.length) return null; const m = new T.Mesh(mergeGeos(list), toon(hex)); m.frustumCulled = false; grp.add(m); return m; };
    mk(logs, 0x7a4a26); mk(roof, 0x9a2f27); mk(stone, 0x77737c); mk(plank, 0xa87846); mk(plank2, 0x8f6338); mk(door, 0x4d2c14);
    // lanterns (emissive bodies + additive glow sprites)
    const L = [[P.x + P.dx * P.len - P.dz * P.w / 2, P.y + 1.15, P.z + P.dz * P.len + P.dx * P.w / 2], [P.x + P.dx * P.len + P.dz * P.w / 2, P.y + 1.15, P.z + P.dz * P.len - P.dx * P.w / 2], [cx + w / 2 + 1.5, cy + 1.9, cz + dd * 0.33], [cx + w / 2 + 1.5, cy + 1.9, cz - dd * 0.33]];
    const lb = []; for (const l of L) lb.push({ geo: BOX, m: M(l[0], l[1], l[2], 0, 0, 0, 0.22, 0.32, 0.22), part: 0 }, { geo: CYLG, m: M(l[0], l[1] - 0.75, l[2], 0, 0, 0, 0.07, 1.4, 0.07), part: 0 });
    mk(lb.filter((_, i) => i % 2 === 0), 0xffd070).material.uniforms.uEmis.value = 1.3; mk(lb.filter((_, i) => i % 2 === 1), 0x4a3a2a);
    CYLG.dispose(); BOX.dispose();
    const gp = new Float32Array(L.length * 3); L.forEach((l, i) => { gp[i * 3] = l[0]; gp[i * 3 + 1] = l[1]; gp[i * 3 + 2] = l[2]; });
    const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.BufferAttribute(gp, 3));
    const gm = finish(new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uNight: motes.material.uniforms.uNight, uTime: U.uTime, uScale: { value: renderer.domElement.height * 0.65 } },
      vertexShader: 'uniform float uNight,uTime,uScale; varying float vA; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vA=0.22+0.78*uNight; gl_PointSize=min(180.,uScale*(0.9+uNight*2.2+0.12*sin(uTime*7.+position.x))/max(-mv.z,1.2)); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying float vA; void main(){ float d=length(gl_PointCoord-.5); float a=pow(max(1.-smoothstep(0.,.5,d),1e-4),2.2); gl_FragColor=vec4(vec3(1.,.72,.32)*a*vA*1.5,a*vA); }' }));
    const glow = new T.Points(gg, gm); glow.frustumCulled = false; grp.add(glow);
    grp.visible = false; scene.add(grp); return { grp, glow };
  }
  // ---- enter / exit ----
  function enterWalk() {
    Sfx.init(); if (typeof Music !== 'undefined') Music.init();
    if (G.demo) exitDemo();
    G.mode = 'walk'; G.paused = false; W.on = true; walkActive = true; W.noLock = false; W.lockFails = 0; document.body.classList.add('walk');
    el.title.classList.remove('show'); el.hud.classList.remove('on'); el.banner.classList.remove('show'); hideTitleDucks();
    if (autoQ && tier > 2) { applyTier(2); ceiling = Math.min(ceiling, 3); tuneCool = 1.0; }
    Land.enter(scene, tier); if (!miniDrawn) { Land.drawMini(wel.mini); miniDrawn = true; }
    if (!props) props = buildProps(); props.grp.visible = true;
    World.rate = 0.4; World.setDetail(TIERS[tier]);
    W.hintT = 0; W.shop = false; wel.shop.classList.remove('show');
    W.contracts = []; for (let i = 0; i < 3; i++) W.contracts.push(newContract()); renderContracts();
    resetRun(); rankHud(); W.lyaw = W.yaw; W.lpit = W.pitch; W.tutAcc = 0; tutSet(save.tut ? 99 : 0); wel.way.style.display = 'none'; wel.way._vis = false;
    hintShown = true; wel.prompt.classList.add('show');
    wel.prompt.innerHTML = IS_TOUCH ? 'Left stick: walk &middot; Drag right side: look &middot; FIRE: shoot' : '<kbd>WASD</kbd> walk &middot; <kbd>Shift</kbd> sprint &middot; <kbd>Click</kbd> shoot &middot; <kbd>RMB</kbd>/<kbd>Z</kbd> zoom &middot; <kbd>R</kbd> reload &middot; <kbd>C</kbd> call &middot; <kbd>E</kbd> sniff &middot; <kbd>B</kbd> shop &middot; <kbd>F</kbd> photo &middot; <kbd>Esc</kbd> menu';
    if (!IS_TOUCH) { wel.lock.classList.add('show'); lockPointer(false); }
    syncCross();
  }
  function exitWalk() {
    W.on = false; walkActive = false; W.autoReloadT = 0; W.cap = false; G.themeForce = -1; ceiling = 4;
    if (G.paused) setPause(false, true);
    zoomOff(); W.zoom = 0; W.sprinting = false; wel.scope.style.opacity = '0'; wel.scope.style.visibility = 'hidden'; lastScopeOp = '0'; lastScopeVis = false; hintShown = false;
    document.body.classList.remove('walk'); try { document.exitPointerLock(); } catch (e) { }
    Land.leave(); if (props) props.grp.visible = false; World.rate = 1; World.setDetail(TIERS[tier]); rain.position.set(0, 0, 0); motes.position.set(0, 0, 0);
    for (const d of W.ducks.slice()) wRemove(d); W.boss = null; W.gold = null; W.fetch = null; wd.carry = null; wel.shop.classList.remove('show'); W.shop = false;
    wel.boss.classList.remove('show'); wel.combo.classList.remove('pop'); wel.combo.textContent = '';
    for (let i = 0; i < MARKS.length; i++) { MARKS[i].style.display = 'none'; MARKS[i]._vis = false; } lastMarkCount = 0;
    dog.release(); dog.setPose('hidden'); dog.group.scale.setScalar(1); dog.group.rotation.set(0, 0, 0);
    if (typeof Weapon !== 'undefined') Weapon.reset();
    G.mode = 'title'; G.t = 0; G.clock = 6; G.slowFor = 0; G.tsT = 1; G.ts = 1; Post.slowmo(0); el.title.classList.add('show'); wel.lock.classList.remove('show');
    wel.obj.classList.remove('show'); wel.way.style.display = 'none'; wel.end.classList.remove('show'); W.end = false; titleStats();
    resizeCore(); $('t-hi').textContent = 'HI ' + pad6(G.hi);
    if (typeof Music !== 'undefined') { Music.setTempoScale(1); Music.play('title'); }
    syncCross();
  }
  function walkPointer(e) {
    if (G.paused || W.end) return;
    if (W.shop) return;
    if (e.button === 2) { W.zoomMouse = true; syncZoom(); return; }
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    if (!W.locked && !W.noLock) { lockPointer(true); return; }
    if (W.noLock) { W.look.id = e.pointerId; W.look.lx = e.clientX; W.look.ly = e.clientY; W.look.moved = 0; return; }
    wShoot();
  }
  window.addEventListener('pointermove', (e) => {
    if (!W.on || G.paused || W.shop || W.end) return;
    if (e.pointerType === 'touch') {
      if (e.pointerId === W.stick.id) { const dx = e.clientX - W.stick.ox, dy = e.clientY - W.stick.oy, l = Math.min(1, Math.hypot(dx, dy) / 55), an = Math.atan2(dy, dx); W.stick.x = Math.cos(an) * l; W.stick.y = Math.sin(an) * l; wel.stick.firstElementChild.style.transform = `translate(${Math.cos(an) * l * 34}px,${Math.sin(an) * l * 34}px)`; }
      else if (e.pointerId === W.look.id) { const s = 0.006 * (1 - W.zoom * 0.6); W.yaw -= (e.clientX - W.look.lx) * s; W.pitch = clamp(W.pitch - (e.clientY - W.look.ly) * s, -1.45, 1.45); W.look.lx = e.clientX; W.look.ly = e.clientY; }
    } else if (W.noLock && W.look.id === e.pointerId) {
      const dx = e.clientX - W.look.lx, dy = e.clientY - W.look.ly; W.look.moved += Math.abs(dx) + Math.abs(dy); W.look.lx = e.clientX; W.look.ly = e.clientY;
      const s = 0.004 * mouseSens * (1 - W.zoom * 0.6); W.yaw -= dx * s; W.pitch = clamp(W.pitch - dy * s, -1.45, 1.45);
    }
  });
  window.addEventListener('pointerup', (e) => {
    if (!W.on) return;
    if (e.pointerId === W.stick.id) { W.stick.id = -1; W.stick.x = W.stick.y = 0; wel.stick.classList.remove('on'); wel.stick.firstElementChild.style.transform = ''; }
    if (e.pointerId === W.look.id) { if (W.noLock && e.pointerType !== 'touch' && W.look.moved < 6 && !G.paused && !W.shop && !W.end) wShoot(); W.look.id = -1; }
  });
  window.addEventListener('pointerdown', (e) => {
    if (!W.on || G.paused || W.shop || W.end || e.pointerType !== 'touch') return;
    if (e.target.closest && e.target.closest('#wab,#wfire,#wjump,#wzoomb,#wreloadb,#wexit,#wcallb,#wsniffb,#wshopb,#shop,#wend,#mute,#qchip,#info,#infomodal,#pbtn,#pause')) return;
    if (e.clientX < innerWidth * 0.45 && W.stick.id < 0) { W.stick.id = e.pointerId; W.stick.ox = e.clientX; W.stick.oy = e.clientY; wel.stick.style.left = (e.clientX - 55) + 'px'; wel.stick.style.top = (e.clientY - 55) + 'px'; wel.stick.classList.add('on'); }
    else if (W.look.id < 0) { W.look.id = e.pointerId; W.look.lx = e.clientX; W.look.ly = e.clientY; }
  });
  const tapBtn = (id, fn) => { const elB = $(id); if (elB) elB.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); if (W.on && !G.paused && !W.end) fn(); }); };
  tapBtn('wfire', wShoot); tapBtn('wjump', () => { if (W.shop) return; W.jumpBuf = 0.14; W.keys.Space = true; setTimeout(() => { W.keys.Space = false; }, 120); });
  tapBtn('wcallb', useCall); tapBtn('wsniffb', useSniff); tapBtn('wshopb', () => setShop(!W.shop));
  tapBtn('wreloadb', wReload); tapBtn('wzoomb', () => { if (W.shop) return; W.zoomTouch = !W.zoomTouch; syncZoom(); });
  $('wexit').addEventListener('click', (e) => { e.stopPropagation(); if (!W.on || W.end) return; if (W.shop) setShop(false); setPause(true); });
  $('walkbtn').addEventListener('click', (e) => { e.stopPropagation(); enterWalk(); });
  function takePhoto() {
    const name = 'duck-shoot-3d-' + Date.now() + '.png', ok = () => wToast([{ t: 'PHOTO SAVED', s: 2, c1: '#fff', c2: '#9cd7ff' }], 1.4);
    const saveBlob = (blob) => {
      if (!blob) { wToast([{ t: 'Photo not available here', s: 1 }], 1.6); return; }
      const viaLink = () => { try { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); ok(); } catch (e) { wToast([{ t: 'Photo not available here', s: 1 }], 1.6); } };
      if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { if (!d) return viaLink(); return d.save({ filename: name, data: blob }).then(ok, () => wToast([{ t: 'Photo cancelled', s: 1 }], 1.2)); }, viaLink);
      else viaLink();
    };
    try {
      if (renderer.domElement.toBlob) { renderer.domElement.toBlob(saveBlob, 'image/png'); return; }
      const url = renderer.domElement.toDataURL('image/png');
      const bin = atob(url.split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      saveBlob(new Blob([u8], { type: 'image/png' }));
    } catch (e) { wToast([{ t: 'Photo not available here', s: 1 }], 1.6); }
  }


  // ---------- update ----------
  const B = { x0: -11, x1: 11, y0: 3.2, y1: 11.3, z0: -14.2, z1: -10 };
  function updateDuck(d, dt) {
    d.t += dt;
    if (d.state === 'fly' || d.state === 'away') {
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.state === 'fly') {
        if (d.y > B.y0 + 0.3) d.emerged = true;
        d.turn -= dt;
        if (d.turn <= 0) { d.turn = rnd(0.55, 1.35); if (d.y < 5.2) setHeading(d, true); else if (d.y > 9.6) setHeading(d, false); else setHeading(d); if (Math.random() < 0.15) Sfx.play('quack'); }
        if (d.x < B.x0) { d.x = B.x0; d.vx = Math.abs(d.vx); } if (d.x > B.x1) { d.x = B.x1; d.vx = -Math.abs(d.vx); }
        if (d.y > B.y1) { d.y = B.y1; d.vy = -Math.abs(d.vy); }
        if (d.emerged && d.y < B.y0 && d.vy < 0) d.vy = Math.abs(d.vy);
        if (d.z < B.z0) { d.z = B.z0; d.vz = Math.abs(d.vz); } if (d.z > B.z1) { d.z = B.z1; d.vz = -Math.abs(d.vz); }
        if (d.emerged && d.vz === 0) d.vz = rnd(-1.5, 1.5);
      } else if (d.y > 22) d.state = 'gone';
      const firstFly = G.wave && G.wave.ducks.find(x => x.state === 'fly' || x.state === 'away');
      if (firstFly && d.slot === firstFly.slot && ((G.clock * 3) | 0) !== d.lf) { d.lf = (G.clock * 3) | 0; Sfx.play('flap'); }
    } else if (d.state === 'hit') {
      if (d.t > 0.42) { d.state = 'fall'; d.t = 0; d.fallV = 0; d.duck.t = 0; Sfx.play('fall'); }
    } else if (d.state === 'fall') {
      d.fallV = Math.min(24, (d.fallV || 0) + 30 * dt); d.y -= d.fallV * dt;
      if (d.y <= 0.1) { d.y = 0.1; d.state = 'landed'; Sfx.play('land'); tmpV2.set(d.x, 0.2, d.z); FX.dust(tmpV2); G.shake = Math.max(G.shake, 0.35); }
    }
    d.duck.group.position.set(d.x, d.y, d.z);
    if (d.state !== 'landed' && d.state !== 'gone') d.duck.update(dt, d.state === 'away' ? 'fly' : d.state, d.vx, d.vy, d.vz);
    d.duck.group.visible = d.state !== 'landed' && d.state !== 'gone';
  }
  function updatePlay(dt) {
    const w = G.wave; w.blinkT += dt;
    for (const d of w.ducks) updateDuck(d, dt);
    if (w.endTimer >= 0) { w.endTimer -= dt; if (w.endTimer < 0) { w.endTimer = -1; startFlyAway(); } }
    w.timer -= dt; if (w.timer <= 0 && !w.flyaway && w.ducks.some(d => d.state === 'fly')) startFlyAway();
    if (w.ducks.every(d => d.state === 'landed' || d.state === 'gone')) resolveWave();
    if (((w.blinkT / 0.18) | 0) !== w.lastB) { w.lastB = (w.blinkT / 0.18) | 0; syncHud(); }
  }
  function updateIntro(dt) {
    const t = G.t, g = dog.group;
    if (t < 2.4) { dog.setPoseOnce('walk'); g.position.x = -15 + 15 * (t / 2.4); const s = Math.floor(t / 0.6); if (s !== G.sniff) { G.sniff = s; Sfx.play('dogSniff'); } }
    else if (t < 3.1) { dog.setPoseOnce('alert'); g.position.x = 0; }
    else if (t < 3.95) {
      const u = (t - 3.1) / 0.85; dog.setPoseOnce('jump'); dog.jumpU = u;
      if (!G.jumped) { G.jumped = true; Sfx.play('bark'); }
      g.position.x = 0 + u * 1.5; g.position.z = -1 - u * 4.5; g.position.y = u < 0.5 ? 3.4 * Math.sin(u * Math.PI) : 3.4 - 6.4 * Math.pow((u - 0.5) / 0.5, 2);
      g.rotation.y = 0;
    } else { dog.setPose('hidden'); startWave(); }
    dog.update(dt);
  }
  dog.setPoseOnce = function (p) { if (this.pose !== p) this.setPose(p); };
  function updateDog(dt) {
    const t = G.t, laugh = dog.pose === 'laugh';
    if (!G.dogSound) { G.dogSound = true; Sfx.play(laugh ? 'laugh' : 'bark'); if (laugh && typeof Music !== 'undefined') Music.duck(1.6, 0.25); }
    const up = 0.45, hold = laugh ? 1.6 : 1.2, down = 0.35, topY = 0.35, botY = -2.8;
    const e = (x) => 1 - Math.pow(1 - x, 3);
    if (t < up) dog.group.position.y = botY + (topY - botY) * e(t / up);
    else if (t < up + hold) dog.group.position.y = topY;
    else if (t < up + hold + down) dog.group.position.y = topY + (botY - topY) * ((t - up - hold) / down);
    else { dog.release(); dog.setPose('hidden'); if (G.duckIndex >= 10) endRound(); else startWave(); return; }
    dog.update(dt);
  }
  function update(dt) {
    if (G.paused) return;
    G.clock += dt;
    if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) el.banner.classList.remove('show'); }
    if (G.slowFor > 0) { G.slowFor -= dt; if (G.slowFor <= 0) { G.tsT = 1; Post.slowmo(0); } }
    G.ts += (G.tsT - G.ts) * (1 - Math.exp(-dt * (G.tsT < G.ts ? 30 : 6)));
    if (shownScore !== G.score) {
      const diff = G.score - shownScore;
      shownScore += Math.sign(diff) * Math.ceil(Math.abs(diff) * Math.min(1, dt * 8));
      if (Math.abs(G.score - shownScore) < 2) shownScore = G.score;
      el.score.textContent = pad6(shownScore);
    }
    const sdt = dt * G.ts; G.t += sdt;
    if (G.mode === 'intro') updateIntro(sdt); else if (G.mode === 'play') updatePlay(sdt); else if (G.mode === 'dog') updateDog(sdt); else if (G.mode === 'walk') updateWalk(dt);
    else if (G.mode === 'roundend') {
      if (G.pass) { if (G.t > (G.perfect ? 3.6 : 2.8)) { G.round++; startIntro(); } }
      else if (G.t > 0.6 && dog.pose !== 'laugh') { dog.setPose('laugh'); dog.group.position.set(0, -2.8, -6); Sfx.play('laugh'); G.goT = 0; }
      else if (dog.pose === 'laugh') { G.goT += sdt; dog.group.position.y = Math.min(0.35, -2.8 + 3.15 * (1 - Math.pow(1 - clamp(G.goT / 0.45, 0, 1), 3))); dog.update(sdt); }
    } else if (G.mode === 'title') updateTitle(sdt);
    if (G.demo) demoTick(dt);
    FX.update(dt, G.clock);
    // camera: mouse parallax + shake + recoil
    if (G.mode !== 'walk') {
    G.kick *= Math.exp(-dt * 10); G.shake *= Math.exp(-dt * 7);
    const sh = G.shake * 0.12, mx = G.mouse.x, my = G.mouse.y;
    let cx = CAM.x + mx * 1.1 + (Math.random() - 0.5) * sh, cy = CAM.y + my * 0.35 + (Math.random() - 0.5) * sh - G.kick * 0.05;
    let tx = TGT.x + mx * 3.2, ty = TGT.y + my * 1.4 + G.kick * 0.5;
    if (G.mode === 'title') { cx = Math.sin(G.clock * 0.18) * 2.4; cy = 2.6 + Math.sin(G.clock * 0.13) * 0.3; tx = Math.sin(G.clock * 0.18 + 0.6) * 3; ty = 5.6; }
    const dz = G.mode === 'title' ? Math.pow(Math.max(0, 1 - G.clock / 5), 3) * 11 : 0; camera.position.set(cx, cy - dz * 0.05, CAM.z + dz); camera.lookAt(tx, ty, TGT.z); camera.updateMatrixWorld();
    { const ar = Math.max(1, innerWidth) / Math.max(1, innerHeight), bf = ar >= 1.3 ? 55 : Math.min(85, 55 * Math.pow(1.3 / ar, 0.7)), tf = G.slowFor > 0 ? bf * 0.78 : bf; if (Math.abs(tf - camera.fov) > 1e-4) { camera.fov += (tf - camera.fov) * damp(9, dt); camera.updateProjectionMatrix(); } }
    }
    const tIdx = G.mode === 'walk' ? SEQ[W.themeI] : G.themeForce >= 0 ? G.themeForce : (G.mode === 'title' ? Math.floor(G.clock / 10) % 6 : -1);
    World.update(G.clock, dt, tIdx >= 0 ? 1 + 2 * tIdx : G.round, camera);
    if (typeof Weapon !== 'undefined') {
      if (G.mode === 'title' || (G.mode === 'roundend' && !G.pass) || (W.on && W.end)) {
        Weapon.update(dt, G.clock, { mode: 'hidden' });
      } else if (G.mode === 'walk') {
        const yd = clamp(angDiff(W.yaw, W.prevYaw), -0.35, 0.35), pd = clamp(W.pitch - W.prevPitch, -0.35, 0.35);
        W.prevYaw = W.yaw; W.prevPitch = W.pitch;
        const sp = Math.hypot(W.vx, W.vz);
        Weapon.update(dt, G.clock, { mode: 'walk', zoom: W.zoom, speed: sp, sprint: W.sprinting, grounded: W.ground, yawDelta: yd, pitchDelta: pd });
      } else if (G.mode === 'play') {
        Weapon.update(dt, G.clock, { mode: 'classic', mouseX: G.mouse.x, mouseY: G.mouse.y });
      } else {
        Weapon.update(dt, G.clock, { mode: 'classic_idle', mouseX: G.mouse.x, mouseY: G.mouse.y });
      }
    }
  }
  // title ducks
  const titleDucks = [getDuck('red'), getDuck('blue'), getDuck('black')];
  let titleDucksShown = true;
  function updateTitle(dt) {
    titleDucksShown = true;
    for (let i = 0; i < titleDucks.length; i++) {
      const d = titleDucks[i];
      const t = G.clock * (0.5 + i * 0.07) + i * 2.1, R = 8 + i * 2;
      const x = Math.cos(t) * R, z = -12 + Math.sin(t) * 1.5, y = 7 + Math.sin(t * 1.7 + i) * 1.6;
      const vx = -Math.sin(t) * R * (0.5 + i * 0.07), vz = Math.cos(t) * 1.5 * 0.5, vy = Math.cos(t * 1.7 + i) * 1.6 * 1.7 * 0.5;
      d.group.visible = true; d.group.position.set(x, y, z); d.update(dt, 'fly', vx, vy, vz);
    }
  }
  function hideTitleDucks() { if (!titleDucksShown) return; titleDucksShown = false; for (let i = 0; i < titleDucks.length; i++) titleDucks[i].group.visible = false; }

  // ---------- main loop ----------
  let last = performance.now();
  let pbtnState = null;
  function frame(now) {
    const raw = Math.max(0, (now - last) / 1000), dt = Math.min(0.05, raw); last = now;
    tune(raw);
    update(dt);
    if (G.mode !== 'title') hideTitleDucks();
    { const sp = (G.mode === 'title' || G.mode === 'walk') ? 'none' : ''; if (sp !== pbtnState) { pbtnState = sp; pbtn.style.display = sp; } }
    Post.render(G.paused ? 0 : dt, G.clock);
    if (W.cap) { W.cap = false; takePhoto(); }
    requestAnimationFrame(frame);
  }
  // initial state
  el.title.classList.add('show'); $('t-hi').textContent = 'HI ' + pad6(G.hi); syncHud(); syncCross();
  requestAnimationFrame(frame);
  $('demobtn').addEventListener('click', (e) => { e.stopPropagation(); startDemo(); });
  World.onThunder = () => Sfx.play('thunder');
  $('info').addEventListener('click', (e) => { e.stopPropagation(); $('infomodal').classList.toggle('show'); syncCross(); e.currentTarget.blur(); });
  $('infoclose').addEventListener('click', (e) => { e.stopPropagation(); $('infomodal').classList.remove('show'); syncCross(); });
  const unlockAudio = () => { Sfx.init(); if (typeof Music !== 'undefined') Music.init(); };
  window.addEventListener('touchend', unlockAudio, { once: true, passive: true });
  window.addEventListener('click', unlockAudio, { once: true, passive: true });
  window.__dh = { save: () => save, enterWalk, exitWalk, W, Land, Weapon: typeof Weapon !== 'undefined' ? Weapon : null, wShoot, startDemo, exitDemo, tiers: TIERS, setTier(i) { autoQ = false; applyTier(i); }, getTier: () => tier, tune, est: EST, G, update, shoot, action, dog, FX, camera, startGame, Post, World, renderer, scene, step(dt) { update(dt); if (G.mode !== 'title') hideTitleDucks(); Post.render(G.paused ? 0 : dt, G.clock); } };
})();
