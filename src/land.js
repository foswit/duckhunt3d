// ===== land.js : procedural open world (terrain, lakes, forest, grass, mountains) =====
// Everything is generated from code: a heightfield, a baked ambient-occlusion layer, instanced trees and
// streamed, wind-swaying, player-reactive grass chunks. No images, no model files.
const Land = (function () {
  const SIZE = 320, N = 176, CELL = SIZE / N, HALF = SIZE / 2, W1 = N + 1;
  const SPAWN = { x: -4, z: 46 };
  const LAKES = [{ x: 14, z: -58, r: 48 }, { x: -78, z: 8, r: 17 }, { x: 70, z: 30, r: 13 }];
  const TABLE = [
    { trees: 70, bush: 40, gr: 22, gd: 600 }, { trees: 140, bush: 90, gr: 32, gd: 1300 }, { trees: 260, bush: 160, gr: 44, gd: 2400 },
    { trees: 400, bush: 240, gr: 56, gd: 3500 }, { trees: 560, bush: 320, gr: 66, gd: 4500 }
  ];
  const CS = 16, GD_MAX = 4500, PM = 512, TCELL = 8, TG = Math.ceil(SIZE / TCELL);
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // deterministic integer-hash value noise (identical on every browser)
  function h2(x, y) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
  }
  function vn(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return (h2(ix, iy) * (1 - ux) + h2(ix + 1, iy) * ux) * (1 - uy) + (h2(ix, iy + 1) * (1 - ux) + h2(ix + 1, iy + 1) * ux) * uy;
  }
  function fb(x, y, o) { let a = 0.5, s = 0, f = 1; for (let i = 0; i < o; i++) { s += a * vn(x * f + i * 7.3, y * f + i * 3.1); f *= 2.03; a *= 0.5; } return s; }

  function hf(x, z) {
    const r = Math.hypot(x, z);
    let h = 3.4 + (fb(x * 0.011 + 3, z * 0.011 + 9, 4) - 0.5) * 9.5 + (fb(x * 0.05, z * 0.05, 2) - 0.5) * 1.3;
    const sd = Math.hypot(x - SPAWN.x, z - SPAWN.z); h += (5.2 - h) * (1 - ss(12, 44, sd));
    for (let i = 0; i < LAKES.length; i++) {
      const L = LAKES[i];
      const d = Math.hypot(x - L.x, z - L.z) + (fb(x * 0.03 + 11, z * 0.03 + 5, 2) - 0.5) * L.r * 0.5;
      const m = 1 - ss(L.r * 0.5, L.r, d); h = h * (1 - m) + (-4.4) * m;
    }
    h += ss(98, 150, r) * (26 + 16 * fb(x * 0.02 + 20, z * 0.02 + 20, 3));
    return h;
  }

  // Lazy-initialized world data & GPU resources (avoids blocking title/classic boot)
  let inited = false, built = false, active = false;
  let cfg = TABLE[3], tier = 3, madeThisFrame = 0;
  let heights, CAB, SHORE, PIER, PATH, pathMask, pathTex, detailTex;
  let cabMinX, cabMaxX, cabMinZ, cabMaxZ, pierMinX, pierMaxX, pierMinZ, pierMaxZ;
  let treeOffs, bushOffs, heroOffs, treeGrid;
  let terrainMat, terrain, lake, rings, wTrees, wHero, wBush, grassBase, grassMat, grassGroup;
  let stageObjs, worldObjs;
  const chunks = new Map(), activeList = [], pool = [];

  function heightAtRaw(x, z) {
    let fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    fx = Math.min(N - 0.001, Math.max(0, fx)); fz = Math.min(N - 0.001, Math.max(0, fz));
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
    const row0 = j * W1 + i, row1 = row0 + W1;
    const a = heights[row0], b = heights[row0 + 1], c = heights[row1], d = heights[row1 + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  function slopeAtRaw(x, z) {
    const e = 1.2;
    return Math.hypot(heightAtRaw(x + e, z) - heightAtRaw(x - e, z), heightAtRaw(x, z + e) - heightAtRaw(x, z - e)) / (2 * e);
  }
  function pathAtRaw(x, z) {
    const i = Math.min(PM - 1, Math.max(0, ((x + HALF) / SIZE * PM) | 0));
    const j = Math.min(PM - 1, Math.max(0, ((z + HALF) / SIZE * PM) | 0));
    return pathMask[(j * PM + i) * 4] / 255;
  }
  function inCabinRaw(x, z, m) { return Math.abs(x - CAB.x) < CAB.w / 2 + m && Math.abs(z - CAB.z) < CAB.d / 2 + m; }
  function onPorchRaw(x, z) { return x >= CAB.x + CAB.w / 2 - 0.1 && x <= CAB.x + CAB.w / 2 + 1.85 && Math.abs(z - CAB.z) <= CAB.d * 0.35 + 0.08; }
  function onPierRaw(x, z) {
    const rx = x - PIER.x, rz = z - PIER.z;
    const a = rx * PIER.dx + rz * PIER.dz, b = -rx * PIER.dz + rz * PIER.dx;
    return a > -1.2 && a < PIER.len && Math.abs(b) < PIER.w / 2;
  }

  function ensureInit() {
    if (inited) return;
    inited = true;

    heights = new Float32Array(W1 * W1);
    for (let j = 0; j <= N; j++) {
      const z = -HALF + j * CELL, row = j * W1;
      for (let i = 0; i <= N; i++) heights[row + i] = hf(-HALF + i * CELL, z);
    }

    // ---------- landmarks: cabin, dirt path, pier ----------
    CAB = { x: -17, z: 38, w: 5.4, d: 4.4 };
    CAB.y = heightAtRaw(CAB.x, CAB.z);
    SHORE = { x: LAKES[0].x, z: LAKES[0].z + 40 };
    for (let t = 0.2; t < 1; t += 0.004) {
      const x = SPAWN.x + (LAKES[0].x - SPAWN.x) * t, z = SPAWN.z + (LAKES[0].z - SPAWN.z) * t;
      if (heightAtRaw(x, z) < 0.25) { SHORE = { x, z }; break; }
    }
    const pdx = LAKES[0].x - SHORE.x, pdz = LAKES[0].z - SHORE.z, pdl = Math.hypot(pdx, pdz);
    PIER = { x: SHORE.x, z: SHORE.z, dx: pdx / pdl, dz: pdz / pdl, len: 12, w: 2.3, y: 0.55 };

    // Precompute AABBs for fast per-chunk grass rejection
    cabMinX = CAB.x - CAB.w / 2 - 1.0; cabMaxX = CAB.x + CAB.w / 2 + 2.0;
    cabMinZ = CAB.z - CAB.d / 2 - 1.0; cabMaxZ = CAB.z + CAB.d / 2 + 1.0;
    const p0x = PIER.x - PIER.dx * 1.5, p0z = PIER.z - PIER.dz * 1.5;
    const p1x = PIER.x + PIER.dx * (PIER.len + 0.5), p1z = PIER.z + PIER.dz * (PIER.len + 0.5);
    const pw = PIER.w * 0.6 + 0.5;
    pierMinX = Math.min(p0x, p1x) - pw; pierMaxX = Math.max(p0x, p1x) + pw;
    pierMinZ = Math.min(p0z, p1z) - pw; pierMaxZ = Math.max(p0z, p1z) + pw;

    // dirt path: cubic bezier door -> shore
    PATH = [];
    {
      const P0 = { x: CAB.x + CAB.w / 2 + 1.2, z: CAB.z }, P3 = { x: SHORE.x, z: SHORE.z + 1.5 };
      const P1 = { x: SPAWN.x - 6, z: SPAWN.z + 2 }, P2 = { x: (SHORE.x + SPAWN.x) / 2 + 14, z: (SHORE.z + SPAWN.z) / 2 };
      for (let i = 0; i <= 120; i++) {
        const t = i / 120, u = 1 - t;
        PATH.push({
          x: u * u * u * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * P3.x,
          z: u * u * u * P0.z + 3 * u * u * t * P1.z + 3 * u * t * t * P2.z + t * t * t * P3.z
        });
      }
    }
    pathMask = new Uint8Array(PM * PM * 4);
    {
      const k = PM / SIZE, invK = SIZE / PM, maxR = 3.2, maxR2 = maxR * maxR;
      for (let qIdx = 0; qIdx < PATH.length; qIdx++) {
        const q = PATH[qIdx];
        const cx = (q.x + HALF) * k, cz = (q.z + HALF) * k, r = 3.4 * k;
        const j0 = Math.max(0, Math.floor(cz - r)), j1 = Math.min(PM - 1, Math.ceil(cz + r));
        const i0 = Math.max(0, Math.floor(cx - r)), i1 = Math.min(PM - 1, Math.ceil(cx + r));
        for (let j = j0; j <= j1; j++) {
          const dz = (j + 0.5 - cz) * invK, dz2 = dz * dz;
          if (dz2 >= maxR2) continue;
          const row = j * PM;
          for (let i = i0; i <= i1; i++) {
            const dx = (i + 0.5 - cx) * invK, d2 = dx * dx + dz2;
            if (d2 >= maxR2) continue;
            const v = (1 - ss(1.1, maxR, Math.sqrt(d2))) * 255;
            const o = (row + i) * 4;
            if (v > pathMask[o]) pathMask[o] = v;
          }
        }
      }
      for (let o = 0; o < pathMask.length; o += 4) { const v = pathMask[o]; pathMask[o + 1] = v; pathMask[o + 2] = v; pathMask[o + 3] = 255; }
    }
    pathTex = new T.DataTexture(pathMask, PM, PM, T.RGBAFormat);
    pathTex.minFilter = T.LinearFilter; pathTex.magFilter = T.LinearFilter;
    pathTex.wrapS = pathTex.wrapT = T.ClampToEdgeWrapping; pathTex.needsUpdate = true;

    // tileable procedural detail texture (grain / blotches / blade streaks), generated once
    const DT = 256, detail = new Uint8Array(DT * DT * 4);
    {
      // Fast periodic value noise for u,v in [0,1) — avoids modulo inside inner loop
      const vnp = (x, y, Px, Py) => {
        const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy;
        const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
        const ix1 = ix + 1 === Px ? 0 : ix + 1, iy1 = iy + 1 === Py ? 0 : iy + 1;
        return (h2(ix, iy) * (1 - ux) + h2(ix1, iy) * ux) * (1 - uy) + (h2(ix, iy1) * (1 - ux) + h2(ix1, iy1) * ux) * uy;
      };
      for (let y = 0; y < DT; y++) {
        const v = y / DT, row = y * DT;
        const v8 = v * 8, v12 = v * 12, v16 = v * 16, v24 = v * 24, v64 = v * 64, v128 = v * 128;
        for (let x = 0; x < DT; x++) {
          const u = x / DT, o = (row + x) * 4;
          const grain = vnp(u * 64, v64, 64, 64) * 0.5 + vnp(u * 128, v128, 128, 128) * 0.5;
          const blot = vnp(u * 8, v8, 8, 8) * 0.6 + vnp(u * 16, v16, 16, 16) * 0.4;
          const streak = vnp(u * 96, v12, 96, 12) * 0.7 + vnp(u * 192, v24, 192, 24) * 0.3;
          detail[o] = grain * 255; detail[o + 1] = blot * 255; detail[o + 2] = streak * 255; detail[o + 3] = 255;
        }
      }
    }
    detailTex = new T.DataTexture(detail, DT, DT, T.RGBAFormat);
    detailTex.wrapS = detailTex.wrapT = T.RepeatWrapping;
    detailTex.minFilter = T.LinearMipmapLinearFilter; detailTex.magFilter = T.LinearFilter;
    detailTex.generateMipmaps = true; detailTex.needsUpdate = true;

    // seeded rng
    let sd = 12345;
    const rnd = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; };

    // distance from a point to the spawn->lake sight corridor
    const cAx = SPAWN.x, cAz = SPAWN.z, cDx = LAKES[0].x - cAx, cDz = (LAKES[0].z + 30) - cAz, cLen2 = cDx * cDx + cDz * cDz;
    function corr(x, z) {
      const t = Math.max(0, Math.min(1, ((x - cAx) * cDx + (z - cAz) * cDz) / cLen2));
      return Math.hypot(x - (cAx + cDx * t), z - (cAz + cDz * t));
    }

    // ---------- trees / bushes placement ----------
    const MAXT = 560;
    treeOffs = []; bushOffs = []; heroOffs = [];
    const treeRands = [], bushRands = [], heroRands = [];
    for (let k = 0; k < 9000 && treeOffs.length / 4 < MAXT; k++) {
      const x = (rnd() - 0.5) * 270, z = (rnd() - 0.5) * 270, h = heightAtRaw(x, z);
      if (h < 1.4 || h > 24 || slopeAtRaw(x, z) > 0.55) continue;
      if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 15 || Math.hypot(x - PIER.x, z - PIER.z) < 9 || corr(x, z) < 16 || pathAtRaw(x, z) > 0.02 || inCabinRaw(x, z, 6)) continue;
      if (fb(x * 0.022 + 50, z * 0.022 + 50, 3) < 0.5 && rnd() > 0.06) continue;
      treeOffs.push(x, h - 0.15, z, 1.5 + rnd() * 2.3); treeRands.push(rnd(), rnd());
    }
    for (let k = 0; k < 4000 && bushOffs.length / 4 < 320; k++) {
      const x = (rnd() - 0.5) * 270, z = (rnd() - 0.5) * 270, h = heightAtRaw(x, z);
      if (h < 1.0 || h > 22 || slopeAtRaw(x, z) > 0.6 || Math.hypot(x - SPAWN.x, z - SPAWN.z) < 9 || Math.hypot(x - PIER.x, z - PIER.z) < 7 || corr(x, z) < 8 || pathAtRaw(x, z) > 0.02 || inCabinRaw(x, z, 6)) continue;
      bushOffs.push(x, h - 0.1, z, 0.34 + rnd() * 0.34); bushRands.push(rnd(), rnd());
    }
    for (let k = 0; k < 3000 && heroOffs.length / 4 < 14; k++) {
      const x = (rnd() - 0.5) * 220, z = (rnd() - 0.5) * 220, h = heightAtRaw(x, z);
      if (h < 1.5 || h > 10 || slopeAtRaw(x, z) > 0.3 || Math.hypot(x - SPAWN.x, z - SPAWN.z) < 22 || Math.hypot(x - PIER.x, z - PIER.z) < 12 || corr(x, z) < 14 || pathAtRaw(x, z) > 0.02 || inCabinRaw(x, z, 6)) continue;
      heroOffs.push(x, h - 0.2, z, 1.0 + rnd() * 0.7); heroRands.push(rnd(), rnd());
    }

    // spatial hash for fast O(1) tree & hero-tree trunk collision
    treeGrid = new Array(TG * TG);
    function addCollider(x, z, r, idx) {
      const gx = Math.floor((x + HALF) / TCELL), gz = Math.floor((z + HALF) / TCELL);
      if (gx < 0 || gx >= TG || gz < 0 || gz >= TG) return;
      const k = gz * TG + gx; (treeGrid[k] || (treeGrid[k] = [])).push({ x, z, r, i: idx });
    }
    for (let i = 0; i < treeOffs.length; i += 4) addCollider(treeOffs[i], treeOffs[i + 2], Math.min(0.68, Math.max(0.45, 0.22 * treeOffs[i + 3])), i >> 2);
    for (let i = 0; i < heroOffs.length; i += 4) addCollider(heroOffs[i], heroOffs[i + 2], Math.min(0.90, Math.max(0.68, 0.45 * heroOffs[i + 3])), -1);

    // ---------- terrain mesh ----------
    const pos = new Float32Array(W1 * W1 * 3), nor = new Float32Array(W1 * W1 * 3), ao = new Float32Array(W1 * W1).fill(1);
    const twoCell = 2 * CELL;
    for (let j = 0; j < W1; j++) {
      const z = -HALF + j * CELL, row = j * W1;
      const jm = (j > 0 ? j - 1 : 0) * W1, jp = (j < N ? j + 1 : N) * W1;
      for (let i = 0; i < W1; i++) {
        const k = row + i, x = -HALF + i * CELL, y = heights[k];
        pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
        const hl = heights[row + (i > 0 ? i - 1 : 0)], hr = heights[row + (i < N ? i + 1 : N)];
        const hu = heights[jm + i], hd = heights[jp + i];
        const nx = hl - hr, nz = hu - hd, l = Math.hypot(nx, twoCell, nz);
        nor[k * 3] = nx / l; nor[k * 3 + 1] = twoCell / l; nor[k * 3 + 2] = nz / l;
      }
    }
    // baked canopy shade
    for (let t = 0; t < treeOffs.length; t += 4) {
      const tx = treeOffs[t], tz = treeOffs[t + 2], s = treeOffs[t + 3], rad = 2.2 + s * 1.5, rad2 = rad * rad;
      const i0 = Math.max(0, Math.floor((tx - rad + HALF) / CELL)), i1 = Math.min(N, Math.ceil((tx + rad + HALF) / CELL));
      const j0 = Math.max(0, Math.floor((tz - rad + HALF) / CELL)), j1 = Math.min(N, Math.ceil((tz + rad + HALF) / CELL));
      for (let j = j0; j <= j1; j++) {
        const dz = -HALF + j * CELL - tz, dz2 = dz * dz, row = j * W1;
        if (dz2 >= rad2) continue;
        for (let i = i0; i <= i1; i++) {
          const dx = -HALF + i * CELL - tx, d2 = dx * dx + dz2;
          if (d2 < rad2) { const q = 1 - Math.sqrt(d2) / rad; ao[row + i] *= 1 - 0.5 * q * q; }
        }
      }
    }
    const idx = new Uint16Array(N * N * 6); let ip = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * W1 + i, b = a + 1, c = a + W1, d = c + 1;
      idx[ip++] = a; idx[ip++] = c; idx[ip++] = b; idx[ip++] = b; idx[ip++] = c; idx[ip++] = d;
    }
    const tg = new T.BufferGeometry();
    tg.setAttribute('position', new T.BufferAttribute(pos, 3));
    tg.setAttribute('normal', new T.BufferAttribute(nor, 3));
    tg.setAttribute('aAO', new T.BufferAttribute(ao, 1));
    tg.setIndex(new T.BufferAttribute(idx, 1));
    terrainMat = finish(new T.ShaderMaterial({
      uniforms: { uTime: U.uTime, uA: { value: new T.Color() }, uB: { value: new T.Color() }, uHill: { value: new T.Color() }, uSand: { value: lin(0xd8c48a) }, uPath: { value: pathTex }, uDetail: { value: detailTex }, uDirt: { value: lin(0x8a6a44) }, uSunW: U.uSunW, uSunCol: U.uSunCol, uAmb: U.uAmb, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
      vertexShader: `attribute float aAO; varying vec3 vWP,vN; varying float vAO,vD; void main(){ vWP=position; vN=normal; vAO=aAO; vec4 mv=modelViewMatrix*vec4(position,1.); vD=length(mv.xyz); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: NOISE + FOGF + `
varying vec3 vWP,vN; varying float vAO,vD; uniform vec3 uA,uB,uHill,uSand,uSunW,uSunCol,uAmb,uDirt; uniform float uTime; uniform sampler2D uPath,uDetail;
void main(){
  vec3 N=normalize(vN); float sl=1.-N.y;
  float n1=fbm(vWP.xz*0.07), n2=vnoise(vWP.xz*1.3), n3=vnoise(vWP.xz*6.);
  vec3 g=mix(uA,uB,clamp(n1*1.5-0.25+n2*0.25,0.,1.))*(0.88+0.24*n3);
  if(vWP.y>1.2&&sl<0.25&&n1>0.3){
    float fl=step(0.9,vnoise(vWP.xz*2.3+9.))*(1.-smoothstep(0.1,0.25,sl));
    if(fl>0.01){
      float fh=vnoise(vWP.xz*0.9+3.);
      vec3 fc=fh<0.33?vec3(0.8,0.75,0.7):(fh<0.66?vec3(0.9,0.55,0.04):vec3(0.8,0.18,0.32));
      g=mix(g,fc,fl*0.9);
    }
  }
  vec3 dtA=texture2D(uDetail,vWP.xz*0.42).rgb, dtB=texture2D(uDetail,vWP.xz*0.043+0.37).rgb;
  g*=(0.80+0.40*dtA.b)*(0.86+0.28*dtB.g)*(0.94+0.12*dtA.r);
  float pm=texture2D(uPath,(vWP.xz+160.)/320.).r;
  if(pm>0.02){
    pm=smoothstep(0.12,0.75,pm+(n3-0.5)*0.3);
    vec3 dirt=uDirt*(0.7+0.5*dtA.r)*(0.85+0.3*dtB.g)*(0.9+0.2*step(0.8,dtA.g));
    g=mix(g,dirt,pm);
  }
  vec3 rock=uHill*(0.8+0.6*n2)*1.25*(0.8+0.4*dtA.g); float rm=smoothstep(0.2,0.42,sl+n1*0.06);
  vec3 c=mix(g,rock,rm);
  if(vWP.y<1.5){
    float sand=(1.-smoothstep(0.3,1.2,vWP.y+n2*0.3))*(1.-rm); c=mix(c,uSand,sand);
    c*=mix(0.5,1.,smoothstep(-1.6,0.1,vWP.y));
  }
  if(vWP.y>22.0){
    float sn=smoothstep(30.,38.,vWP.y+n1*6.-sl*10.); c=mix(c,vec3(0.8,0.85,0.95),sn);
  }
  if(abs(vWP.y)<0.35){
    float fo=1.-smoothstep(0.,0.17,abs(vWP.y-0.03-0.05*sin(uTime*1.1+vWP.x*0.7+vWP.z*0.5))); c=mix(c,vec3(1.),fo*0.5);
  }
  float ndl=max(dot(N,uSunW),0.);
  vec3 col=c*(uAmb*1.05+uSunCol*ndl*0.95)*vAO;
  gl_FragColor=vec4(applyFog(col,vD),1.);
}`
    }));
    terrain = new T.Mesh(tg, terrainMat); terrain.frustumCulled = false;
    lake = new T.Mesh(new T.PlaneGeometry(340, 340), waterMat); lake.rotation.x = -Math.PI / 2; lake.position.y = 0;

    // ---------- mountain rings ----------
    function ringGeo(R, base, amp, jag, ph, seg) {
      const p = new Float32Array((seg + 1) * 6), ix = new Uint16Array(seg * 6);
      let pp = 0, ip2 = 0;
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * Math.PI * 2;
        let m = 0.55 + 0.3 * Math.sin(a * 7 + ph) + 0.25 * Math.sin(a * 13 + ph * 1.7) + 0.15 * Math.sin(a * 29 + 2.1);
        if (jag) m = Math.pow(Math.abs(Math.sin(a * 9 + ph) * 0.7 + Math.sin(a * 21 + ph * 1.3) * 0.5), 1.15) * 1.05;
        const h = base + amp * Math.max(0.05, m), rx = R * Math.cos(a), rz = R * Math.sin(a);
        p[pp++] = rx; p[pp++] = -30; p[pp++] = rz;
        p[pp++] = rx; p[pp++] = h; p[pp++] = rz;
        if (i < seg) { const k = i * 2; ix[ip2++] = k; ix[ip2++] = k + 1; ix[ip2++] = k + 2; ix[ip2++] = k + 1; ix[ip2++] = k + 3; ix[ip2++] = k + 2; }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setIndex(new T.BufferAttribute(ix, 1)); return g;
    }
    rings = [new T.Mesh(ringGeo(232, 8, 38, false, 0.7, 320), hillMat(0.85, 0)), new T.Mesh(ringGeo(285, 26, 86, true, 2.2, 360), hillMat(0.7, 1))];
    rings.forEach(r => { r.frustumCulled = false; });

    // ---------- instanced forest ----------
    const icoLow = new T.IcosahedronGeometry(1, 1);
    const treeGeoLow = mergeGeos([
      { geo: cylG, m: mtx(0, 1.2, 0, 1, 2.4, 1), part: 0 },
      { geo: icoLow, m: mtx(0, 3.4, 0, 1.7, 1.5, 1.7), part: 1 },
      { geo: icoLow, m: mtx(0.5, 4.5, 0.2, 1.2, 1.1, 1.2), part: 1 },
      { geo: icoLow, m: mtx(-0.5, 2.8, 0.3, 1.1, 0.9, 1.1), part: 1 }
    ]);
    icoLow.dispose();
    wTrees = instancedScenery(treeGeoLow, sceneryMat({ bump: 0.2 }), treeOffs, treeRands);
    wHero = instancedScenery(heroGeo, sceneryMat({ bump: 0.3 }), heroOffs, heroRands);
    wBush = instancedScenery(bushGeo, sceneryMat({ sx: 1.9, sy: 2.2, sz: 1.4, bump: 0.32, dark: 0.95 }), bushOffs, bushRands);

    // ---------- streamed grass ----------
    grassBase = makeBladeGeo();
    grassMat = finish(new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { uTime: U.uTime, uWind: U.uWind, uSunCol: U.uSunCol, uAmb: U.uAmb, uFogCol: U.uFogCol, uFogDen: U.uFogDen, uRoot: { value: new T.Color() }, uTip: { value: new T.Color() }, uPlayer: { value: new T.Vector3() }, uFade: { value: 40 } },
      vertexShader: NOISE + `
attribute vec4 aOff; attribute float aY; uniform float uTime,uWind,uFade; uniform vec3 uPlayer; varying float vT,vR,vD;
void main(){
  vec2 xz=aOff.xy;
  float dist=length(xz-cameraPosition.xz);
  float h=aOff.z*(1.-smoothstep(uFade*0.7,uFade,dist));
  if(h<0.005){ gl_Position=vec4(2.,2.,2.,1.); vT=0.; vR=0.; vD=0.; return; }
  float t=position.y,side=position.x;
  float w=0.07*(1.-t*0.88)*(1.+smoothstep(12.,46.,dist)*1.7);
  float ang=aOff.w*6.283; vec2 dir=vec2(cos(ang),sin(ang));
  vec3 wp=vec3(xz.x,aY+t*h,xz.y); wp.xz+=vec2(-dir.y,dir.x)*side*w;
  float g=vnoise(wp.xz*0.16+uTime*0.4); float wv=sin(uTime*1.7+wp.x*0.4+wp.z*0.25)*0.5+0.5;
  float bend=(wv*0.5+g*0.95)*uWind*t*t*h*0.5; wp.x+=bend; wp.z+=bend*0.3; wp.y-=bend*0.18*t;
  wp.xz+=dir*t*t*h*0.2;
  vec2 pd=wp.xz-uPlayer.xz; float pl=length(pd); float push=(1.-smoothstep(0.,1.7,pl))*t*t;
  wp.xz+=pd/max(pl,0.05)*push*0.8; wp.y-=push*0.3*h;
  vec4 mv=viewMatrix*vec4(wp,1.); vT=t; vR=aOff.w; vD=length(mv.xyz); gl_Position=projectionMatrix*mv;
}`,
      fragmentShader: FOGF + `
varying float vT,vR,vD; uniform vec3 uRoot,uTip,uSunCol,uAmb;
void main(){
  vec3 c=mix(uRoot,uTip,vT)*(0.75+0.5*vR);
  vec3 lit=uAmb*0.95+uSunCol*(0.22+0.4*vT);
  c=c*lit+uSunCol*uTip*0.35*vT*vT;
  gl_FragColor=vec4(applyFog(c,vD),1.);
}`
    }));
    grassGroup = new T.Group(); grassGroup.visible = false;
    stageObjs = [ground, water, ...hills, treesM, heroM, bushM, grass];
    worldObjs = [terrain, lake, ...rings, wTrees, wHero, wBush, grassGroup];
  }

  function heightAt(x, z) { ensureInit(); return heightAtRaw(x, z); }
  function slopeAt(x, z) { ensureInit(); return slopeAtRaw(x, z); }
  function onPier(x, z) { ensureInit(); return onPierRaw(x, z); }
  function onPorch(x, z) { ensureInit(); return onPorchRaw(x, z); }
  function surfaceAt(x, z) {
    ensureInit();
    const h = heightAtRaw(x, z);
    if (onPierRaw(x, z)) return Math.max(h, PIER.y);
    if (onPorchRaw(x, z)) return Math.max(h, CAB.y + 0.19);
    return h;
  }
  function blocked(x, z) {
    ensureInit();
    if (inCabinRaw(x, z, 0.55)) return true;
    const lim = Math.min(cfg.trees, treeOffs.length >> 2);
    const gx = Math.floor((x + HALF) / TCELL), gz = Math.floor((z + HALF) / TCELL);
    for (let dz = -1; dz <= 1; dz++) {
      const nz = gz + dz; if (nz < 0 || nz >= TG) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = gx + dx; if (nx < 0 || nx >= TG) continue;
        const cell = treeGrid[nz * TG + nx]; if (!cell) continue;
        for (let k = 0; k < cell.length; k++) {
          const c = cell[k]; if (c.i >= lim) continue;
          const ox = x - c.x, oz = z - c.z;
          if (ox * ox + oz * oz < c.r * c.r) return true;
        }
      }
    }
    return false;
  }

  function makeChunk() {
    const g = new T.InstancedBufferGeometry(); g.index = grassBase.index; g.attributes.position = grassBase.attributes.position;
    const off = new T.InstancedBufferAttribute(new Float32Array(GD_MAX * 4), 4);
    const ay = new T.InstancedBufferAttribute(new Float32Array(GD_MAX), 1);
    if (T.DynamicDrawUsage !== undefined) { off.setUsage(T.DynamicDrawUsage); ay.setUsage(T.DynamicDrawUsage); }
    g.setAttribute('aOff', off); g.setAttribute('aY', ay); g.instanceCount = 0;
    const m = new T.Mesh(g, grassMat); m.frustumCulled = false; grassGroup.add(m); return m;
  }
  const keyOf = (cx, cz) => ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
  function fillChunk(m, cx, cz) {
    const g = m.geometry, aOff = g.attributes.aOff, aY = g.attributes.aY;
    const off = aOff.array, ay = aY.array;
    const lim = cfg.gd;
    let s = (Math.imul(cx + 1000, 73856093) ^ Math.imul(cz + 1000, 19349663)) >>> 0 || 1;
    const x0 = cx * CS, z0 = cz * CS;
    let n = 0;
    if (x0 + CS > -HALF + 4 && x0 < HALF - 4 && z0 + CS > -HALF + 4 && z0 < HALF - 4) {
      const chkCab = x0 + CS >= cabMinX && x0 <= cabMaxX && z0 + CS >= cabMinZ && z0 <= cabMaxZ;
      const chkPier = x0 + CS >= pierMinX && x0 <= pierMaxX && z0 + CS >= pierMinZ && z0 <= pierMaxZ;
      for (let i = 0; i < lim; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const x = x0 + (s / 4294967296) * CS;
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const z = z0 + (s / 4294967296) * CS;
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const rh = s / 4294967296;
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const ang = s / 4294967296;
        if (Math.abs(x) > HALF - 4 || Math.abs(z) > HALF - 4) continue;
        if (chkCab && (inCabinRaw(x, z, 0.9) || onPorchRaw(x, z))) continue;
        if (chkPier && onPierRaw(x, z)) continue;
        const h = heightAtRaw(x, z);
        if (h < 0.45 || h > 28 || pathAtRaw(x, z) > 0.3 || slopeAtRaw(x, z) > 0.62) continue;
        const patch = 0.65 + 0.9 * fb(x * 0.06 + 5, z * 0.06 + 5, 2);
        const o = n * 4;
        off[o] = x; off[o + 1] = z; off[o + 2] = (0.45 + rh * 0.75) * patch; off[o + 3] = ang; ay[n] = h - 0.02;
        n++;
      }
    }
    if (n > 0) {
      aOff.updateRange.offset = 0; aOff.updateRange.count = n * 4; aOff.needsUpdate = true;
      aY.updateRange.offset = 0; aY.updateRange.count = n; aY.needsUpdate = true;
    }
    const ud = m.userData;
    ud.key = keyOf(cx, cz); ud.cx = cx; ud.cz = cz; ud.count = n; ud.gd = lim;
  }
  function updateGrass(px, pz, camFx, camFz) {
    const R = cfg.gr, rc = Math.ceil(R / CS) + 1, pcx = Math.floor(px / CS), pcz = Math.floor(pz / CS);
    const maxMake = (tier <= 2 || cfg.gd <= 1800) ? 1 : 2;
    const evictR = R + CS * 1.6, evictR2 = evictR * evictR;
    const addR = R + CS * 0.7, addR2 = addR * addR;
    madeThisFrame = 0;
    for (let i = activeList.length - 1; i >= 0; i--) {
      const m = activeList[i], ud = m.userData;
      const ex = (ud.cx + 0.5) * CS - px, ez = (ud.cz + 0.5) * CS - pz;
      if (ex * ex + ez * ez > evictR2) {
        chunks.delete(ud.key); m.visible = false; m.geometry.instanceCount = 0; pool.push(m);
        const last = activeList.length - 1;
        if (i !== last) activeList[i] = activeList[last];
        activeList.pop();
      }
    }
    // iterate near-to-far rings so chunks around the player always populate first
    for (let ring = 0; ring <= rc; ring++) {
      for (let dz = -ring; dz <= ring; dz++) {
        const stepX = (dz === -ring || dz === ring || ring === 0) ? 1 : ring * 2;
        for (let dx = -ring; dx <= ring; dx += stepX) {
          const cx = pcx + dx, cz = pcz + dz, mx = (cx + 0.5) * CS, mz = (cz + 0.5) * CS;
          if (Math.abs(mx) > HALF || Math.abs(mz) > HALF) continue;
          const rx = mx - px, rz = mz - pz, d2 = rx * rx + rz * rz;
          if (d2 > addR2) continue;
          const k = keyOf(cx, cz); let m = chunks.get(k);
          if (!m) {
            if (madeThisFrame >= maxMake) continue; madeThisFrame++;
            m = pool.pop() || makeChunk(); fillChunk(m, cx, cz); chunks.set(k, m); activeList.push(m);
          }
          const count = m.userData.count || 0;
          if (count === 0) { m.visible = false; m.geometry.instanceCount = 0; continue; }
          const ahead = rx * camFx + rz * camFz;
          let vis = ahead > -CS * 1.35;
          if (vis && d2 > 625) {
            const side = Math.abs(-rx * camFz + rz * camFx);
            if (side > Math.max(0, ahead) * 1.55 + CS * 1.6) vis = false;
          }
          m.visible = vis;
          if (vis) {
            const lod = d2 < 196 ? 1 : (d2 < 900 ? 0.42 : 0.16);
            m.geometry.instanceCount = Math.min(count, Math.max(1, Math.floor(count * lod)));
          }
        }
      }
    }
  }

  // ---------- stage <-> world switching ----------
  function setTier(i) {
    ensureInit();
    const nextTier = Math.max(0, Math.min(4, i | 0));
    const next = TABLE[nextTier];
    const gdChanged = next.gd !== cfg.gd;
    tier = nextTier;
    cfg = next;
    wTrees.geometry.instanceCount = Math.min(cfg.trees, treeOffs.length / 4);
    wBush.geometry.instanceCount = Math.min(cfg.bush, bushOffs.length / 4);
    wHero.geometry.instanceCount = heroOffs.length / 4;
    grassMat.uniforms.uFade.value = cfg.gr;
    if (gdChanged && activeList.length > 0) {
      for (let j = 0; j < activeList.length; j++) { const m = activeList[j]; m.visible = false; m.geometry.instanceCount = 0; pool.push(m); }
      activeList.length = 0;
      chunks.clear();
    }
  }
  function enter(scene, tierIdx) {
    ensureInit();
    if (!built) { built = true; for (let i = 0; i < worldObjs.length; i++) scene.add(worldObjs[i]); }
    setTier(tierIdx); active = true;
    for (let i = 0; i < stageObjs.length; i++) stageObjs[i].visible = false;
    for (let i = 0; i < worldObjs.length; i++) worldObjs[i].visible = true;
    World.setWalkMode(true);
  }
  function leave() {
    if (!inited) return;
    active = false;
    for (let i = 0; i < stageObjs.length; i++) stageObjs[i].visible = true;
    for (let i = 0; i < worldObjs.length; i++) worldObjs[i].visible = false;
    World.setWalkMode(false);
  }
  function update(px, py, pz, fx, fz, dt) {
    if (!active || !inited) return;
    grassMat.uniforms.uPlayer.value.set(px, py, pz);
    // theme colours for terrain & grass (grass shares the stage grass palette)
    terrainMat.uniforms.uA.value.copy(grass.material.uniforms.uRoot.value).multiplyScalar(1.5);
    terrainMat.uniforms.uB.value.copy(grass.material.uniforms.uTip.value).multiplyScalar(0.8);
    terrainMat.uniforms.uHill.value.copy(hillCol.value);
    grassMat.uniforms.uRoot.value.copy(grass.material.uniforms.uRoot.value);
    grassMat.uniforms.uTip.value.copy(grass.material.uniforms.uTip.value);
    updateGrass(px, pz, fx, fz);
  }
  function onContextRestored() {
    if (!inited) return;
    if (pathTex) pathTex.needsUpdate = true;
    if (detailTex) detailTex.needsUpdate = true;
  }

  // ---------- minimap texture ----------
  function drawMini(cv) {
    ensureInit();
    const S = cv.width, ctx = cv.getContext('2d'), im = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const wx = -HALF + (x + 0.5) / S * SIZE, wz = -HALF + (y + 0.5) / S * SIZE, h = heightAtRaw(wx, wz), r = Math.hypot(wx, wz);
      let R, Gc, B;
      if (h < 0) { const d = Math.min(1, -h / 4.4); R = 40 - 20 * d; Gc = 120 - 40 * d; B = 190 - 30 * d; }
      else if (h < 1) { R = 216; Gc = 196; B = 138; }
      else if (h < 14) { const t = h / 14; R = 70 + 40 * t; Gc = 150 - 20 * t; B = 60 + 10 * t; }
      else { const t = Math.min(1, (h - 14) / 22); R = 120 + 110 * t; Gc = 120 + 110 * t; B = 115 + 120 * t; }
      if (r > 138) { R *= 0.45; Gc *= 0.45; B *= 0.45; }
      const k = (y * S + x) * 4; im.data[k] = R; im.data[k + 1] = Gc; im.data[k + 2] = B; im.data[k + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
  }

  return {
    SIZE, HALF, SPAWN, lakes: LAKES,
    get CAB() { ensureInit(); return CAB; },
    get PIER() { ensureInit(); return PIER; },
    get SHORE() { ensureInit(); return SHORE; },
    get PATH() { ensureInit(); return PATH; },
    heightAt, surfaceAt, blocked, onPier, onPorch, slopeAt,
    enter, leave, update, setTier, drawMini, onContextRestored,
    get active() { return active; }
  };
})();
