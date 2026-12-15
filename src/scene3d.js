// ===== scene3d.js : world, shaders, themes, post-processing =====
const T = THREE;
const lin = (hex) => { const c = new T.Color(hex); c.convertSRGBToLinear(); return c; };
const U = {
  uTime: { value: 0 }, uSunV: { value: new T.Vector3(0, 1, 0) }, uSunW: { value: new T.Vector3(0, 1, 0) },
  uSunCol: { value: new T.Color() }, uAmb: { value: new T.Color() }, uFogCol: { value: new T.Color() },
  uFogDen: { value: 0.007 }, uWind: { value: 0.7 }, uRimCol: { value: new T.Color() },
  uTop: { value: new T.Color() }, uHor: { value: new T.Color() }, uOct: { value: 5 }, uPR: { value: 1 }
};
const ALLMATS = [];
function finish(m) {
  const before = m.fragmentShader;
  m.fragmentShader = before.replace(/\}\s*$/, '\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}');
  if (m.fragmentShader === before) console.warn('finish(): shader end not found');
  if (m.uniforms) m.uniforms.uOct = U.uOct;
  ALLMATS.push(m); return m;
}
const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
uniform float uOct;
float fbm(vec2 p){float a=.5,s=0.,w=0.;for(int i=0;i<5;i++){if(float(i)>=uOct)break;s+=a*vnoise(p);w+=a;p=p*2.03+7.1;a*=.5;}return s/max(w,1e-4);}
`;
const FOGF = `uniform vec3 uFogCol; uniform float uFogDen;
vec3 applyFog(vec3 c,float d){return mix(c,uFogCol,1.-exp(-uFogDen*d));}`;

// ---------------- themes ----------------
const THEMES = [
  { top: 0x2f7fe8, hor: 0xbfe3ff, sunC: 0xfff0c8, sunI: 0.95, amb: 0x86aee0, fog: 0xcfe6ff, fogD: 0.0048, gA: 0x3f9a34, gB: 0x86c94a, hill: 0x4f8f5c, fol: 0x2f8f3f, water: 0x1a6fa8, stars: 0, moon: 0, el: 30, az: -24, exp: 0.94, sat: 1.12, con: 1.06, tint: [1, 1, 1], bloom: 0.26 },
  { top: 0x2d78d8, hor: 0xffdc9a, sunC: 0xffcf85, sunI: 1.0, amb: 0xa6a0b8, fog: 0xffd9a8, fogD: 0.0058, gA: 0x5f9a2c, gB: 0xc0cc48, hill: 0x7b8f46, fol: 0x62982c, water: 0x2a6a8a, stars: 0, moon: 0, el: 19, az: 28, exp: 0.96, sat: 1.14, con: 1.06, tint: [1.03, 1.0, 0.96], bloom: 0.30 },
  { top: 0x2f3590, hor: 0xff9a62, sunC: 0xff7a3a, sunI: 1.25, amb: 0xb2708c, fog: 0xff9c78, fogD: 0.0072, gA: 0x557f34, gB: 0xd09a44, hill: 0x77566a, fol: 0x5f7e34, water: 0x6a3a6a, stars: 0, moon: 0, el: 7, az: 12, exp: 0.98, sat: 1.14, con: 1.07, tint: [1.05, 0.98, 0.95], bloom: 0.42 },
  { top: 0x181246, hor: 0xd0629a, sunC: 0xb4c0ff, sunI: 0.6, amb: 0x6a66aa, fog: 0x8a5c9c, fogD: 0.0078, gA: 0x34604a, gB: 0x5a8a6e, hill: 0x34406a, fol: 0x2c5a4a, water: 0x2a2a6a, stars: 0.55, moon: 1, el: 22, az: -22, exp: 1.02, sat: 1.12, con: 1.06, tint: [1.0, 0.99, 1.05], bloom: 0.50 },
  { top: 0x040922, hor: 0x1c3c70, sunC: 0xa8c4ff, sunI: 0.75, amb: 0x3a4c8a, fog: 0x142a52, fogD: 0.0085, gA: 0x1f4a3a, gB: 0x3a7a6a, hill: 0x16264a, fol: 0x1a4a40, water: 0x0a2a5a, stars: 1, moon: 1, el: 27, az: 18, exp: 1.15, sat: 1.10, con: 1.06, tint: [0.95, 0.99, 1.08], bloom: 0.58 },
  { top: 0x1f2733, hor: 0x66798c, sunC: 0x9fb0c8, sunI: 0.35, amb: 0x6c7c94, fog: 0x586679, fogD: 0.0105, gA: 0x2d5a2b, gB: 0x587f40, hill: 0x2e4448, fol: 0x254a33, water: 0x203446, stars: 0, moon: 0, el: 38, az: 0, exp: 1.04, sat: 1.06, con: 1.08, tint: [0.97, 1.0, 1.04], bloom: 0.36, storm: 1 }
].map(t => ({
  top: lin(t.top), hor: lin(t.hor), sunC: lin(t.sunC).multiplyScalar(t.sunI), amb: lin(t.amb), fog: lin(t.fog),
  gA: lin(t.gA), gB: lin(t.gB), hill: lin(t.hill), fol: lin(t.fol), water: lin(t.water),
  nums: [t.fogD, t.stars, t.moon, t.el, t.az, t.exp, t.sat, t.con, t.bloom, t.tint[0], t.tint[1], t.tint[2], t.storm || 0]
}));
const COLKEYS = ['top', 'hor', 'sunC', 'amb', 'fog', 'gA', 'gB', 'hill', 'fol', 'water'];
const cur = { nums: THEMES[0].nums.slice() };
COLKEYS.forEach(k => cur[k] = THEMES[0][k].clone());
let themeIdx = 0, themeTarget = 0;
const themeOf = (round) => { const r = (Math.max(1, round | 0) - 1) >> 1; return ((r % THEMES.length) + THEMES.length) % THEMES.length; };
const sunDirW = new T.Vector3();

// ---------------- sky ----------------
const skyMat = new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, fog: false,
  uniforms: {
    uTime: U.uTime, uTop: U.uTop, uHor: U.uHor, uSunDir: U.uSunW, uSunCol: U.uSunCol,
    uStars: { value: 0 }, uMoon: { value: 0 }, uAur: { value: 0 }, uStorm: { value: 0 }, uBolt: { value: 0 }, uBoltA: { value: 0 }, uCLit: { value: new T.Color() }, uCShade: { value: new T.Color() }
  },
  vertexShader: `varying vec3 vDir; void main(){vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: NOISE + `
varying vec3 vDir; uniform float uTime,uStars,uMoon,uAur,uStorm,uBolt,uBoltA; uniform vec3 uTop,uHor,uSunDir,uSunCol,uCLit,uCShade;
void main(){
  vec3 d=normalize(vDir); float h=d.y;
  vec3 col=mix(uHor,uTop,pow(max(clamp(h,0.,1.),1e-4),0.42));
  col=mix(uHor*0.7,col,smoothstep(-0.12,0.02,h));
  float sd=max(dot(d,uSunDir),0.);
  col+=uSunCol*(pow(max(sd,1e-4),5.)*0.18+pow(max(sd,1e-4),40.)*0.55)*(1.-uMoon*0.75);
  float disc=smoothstep(0.99935,0.99965,sd);
  float cres=1.;
  if(uMoon>0.01){
    vec3 off=normalize(uSunDir+vec3(0.006,0.0035,0.));
    cres=1.-smoothstep(0.99935,0.99965,dot(d,off))*0.92*step(0.5,uMoon);
  }
  col+=uSunCol*disc*mix(9.,2.4,uMoon)*mix(1.,cres,uMoon);
  float cloudCov=0.;
  if(h>-0.02){
    vec2 uv=d.xz/(max(h,0.)+0.14)*0.85+vec2(uTime*0.018,uTime*0.007);
    float c=fbm(uv*1.25); float cov=smoothstep(0.46-uStorm*0.34,0.74-uStorm*0.3,c);
    if(cov>0.005){
      float c2=uOct>2.5?fbm(uv*1.25+uSunDir.xz*0.22):c-0.04;
      float lit=clamp((c-c2)*3.4+0.55,0.,1.);
      vec3 cc=mix(uCShade,uCLit,lit)+uSunCol*pow(max(sd,1e-4),7.)*0.5*lit;
      cc+=vec3(0.42,0.48,0.68)*uBolt*0.6;
      cloudCov=cov*smoothstep(-0.02,0.16,h);
      col=mix(col,cc,cloudCov*0.96);
    }
  }
  float skyVis=1.-cloudCov*0.92;
  if(uAur>0.01&&h>0.04){
    float wv=sin(d.x*5.+fbm(d.xz*2.2+uTime*0.05)*5.+uTime*0.15)*0.5+0.5;
    float cur=smoothstep(0.06,0.4,h)*(1.-smoothstep(0.4,0.85,h));
    vec3 ac=mix(vec3(0.15,1.,0.55),vec3(0.65,0.3,1.),smoothstep(0.15,0.6,h));
    col+=ac*wv*wv*wv*cur*uAur*0.6*skyVis;
  }
  if(uStars>0.005&&h>0.02){
    vec3 p=d*70.; vec3 ip=floor(p); vec3 fp=fract(p)-.5;
    float r=hash(ip.xy+ip.z*17.3); float st=step(0.988,r)*(1.-smoothstep(0.,.34,length(fp)))*(0.55+0.45*sin(uTime*3.+r*60.));
    col+=vec3(1.,.95,.85)*st*uStars*smoothstep(0.03,0.3,h)*2.*skyVis;
    float ss=fract(uTime*0.09);
    if(ss<0.5){
      vec3 sdir=normalize(vec3(-0.5+ss*1.0,0.55-ss*0.25,-0.8)); float sh=smoothstep(0.99985,1.,dot(d,sdir));
      col+=vec3(1.)*sh*uStars*3.*skyVis;
    }
  }
  if(uBolt>0.01){
    float az=atan(d.x,-d.z+1e-5);
    float pth=uBoltA+(vnoise(vec2(h*16.,uBoltA*9.))-.5)*0.2+(vnoise(vec2(h*44.,3.7))-.5)*0.05;
    float da=az-pth; da=atan(sin(da),cos(da));
    float bd=abs(da);
    float m=smoothstep(0.02,0.07,h)*(1.-smoothstep(0.5,0.8,h));
    float br=(1.-smoothstep(0.0,0.010,bd))*2.6+exp(-bd*38.)*0.4;
    col+=vec3(0.78,0.84,1.)*br*m*uBolt+vec3(0.28,0.34,0.5)*uBolt*0.18;
  }
  gl_FragColor=vec4(col,1.);
}`
});
finish(skyMat);
const sky = new T.Mesh(new T.SphereGeometry(300, 48, 24), skyMat);
sky.renderOrder = -10; sky.frustumCulled = false;

// ---------------- ground / water / hills ----------------
const groundMat = new T.ShaderMaterial({
  uniforms: { uA: { value: new T.Color() }, uB: { value: new T.Color() }, uSunW: U.uSunW, uSunCol: U.uSunCol, uAmb: U.uAmb, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
  vertexShader: `varying vec3 vWP; void main(){vec4 w=modelMatrix*vec4(position,1.);vWP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: NOISE + FOGF + `
varying vec3 vWP; uniform vec3 uA,uB,uSunW,uSunCol,uAmb;
void main(){
  float n=fbm(vWP.xz*0.12); float m=0.5+0.5*sin(vWP.x*0.9+n*6.);
  float micro=vnoise(vWP.xz*2.6)*0.12+vnoise(vWP.xz*9.5)*0.06;
  vec3 c=mix(uA,uB,smoothstep(0.3,0.75,n))*(0.82+0.12*m+micro);
  c*=0.55+0.45*smoothstep(-12.,-6.,vWP.z); // darker near hedge shadow
  c*=1.-0.35*(1.-smoothstep(-10.,-8.,vWP.z))*smoothstep(-16.,-10.,vWP.z);
  vec3 lit=uAmb*0.95+uSunCol*max(uSunW.y,0.15)*0.5;
  gl_FragColor=vec4(applyFog(c*lit,length(cameraPosition-vWP)),1.);
}`
});
finish(groundMat);
const ground = new T.Mesh(new T.PlaneGeometry(700, 700), groundMat);
ground.rotation.x = -Math.PI / 2;

const waterMat = new T.ShaderMaterial({
  uniforms: { uTime: U.uTime, uSunW: U.uSunW, uSunCol: U.uSunCol, uTop: U.uTop, uHor: U.uHor, uFogCol: U.uFogCol, uFogDen: U.uFogDen, uDeep: { value: new T.Color() } },
  vertexShader: `varying vec3 vWP; void main(){vec4 w=modelMatrix*vec4(position,1.);vWP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: NOISE + FOGF + `
varying vec3 vWP; uniform float uTime; uniform vec3 uSunW,uSunCol,uTop,uHor,uDeep;
vec3 vnoiseG(vec2 p){
  vec2 i=floor(p),f=fract(p);
  vec2 u=f*f*(3.-2.*f),du=6.*f*(1.-f);
  float a=hash(i),b=hash(i+vec2(1.,0.)),c=hash(i+vec2(0.,1.)),d=hash(i+vec2(1.,1.));
  float k0=b-a,k1=c-a,k2=a-b-c+d;
  return vec3(a+k0*u.x+k1*u.y+k2*u.x*u.y, du*vec2(k0+k2*u.y,k1+k2*u.x));
}
vec2 fbmGrad(vec2 p){
  float a=.5,w=0.,sc=1.; vec2 g=vec2(0.);
  for(int i=0;i<3;i++){
    if(float(i)>=uOct)break;
    g+=vnoiseG(p).yz*(sc*a); w+=a;
    p=p*2.03+7.1; sc*=2.03; a*=.5;
  }
  return g/max(w,1e-4);
}
void main(){
  vec3 toCam=cameraPosition-vWP;
  float dist=length(toCam);
  vec3 V=toCam/max(dist,1e-4);
  vec2 q1=vWP.xz*0.75+vec2(uTime*0.32,uTime*0.21);
  vec2 q2=vWP.xz*1.15+vec2(-uTime*0.24,uTime*0.29);
  vec2 dh=(fbmGrad(q1)*0.6+vnoiseG(q2).yz*0.4)*0.315;
  vec3 n=normalize(vec3(-dh.x,1.,-dh.y));
  float fr=0.04+0.96*pow(max(1.-max(dot(n,V),0.),1e-4),4.);
  vec3 R=reflect(-V,n); R.y=abs(R.y);
  vec3 sk=mix(uHor,uTop,pow(max(clamp(R.y,0.,1.),1e-4),0.5));
  vec3 col=mix(uDeep,sk,clamp(fr*1.25,0.,0.82));
  float rds=max(dot(R,uSunW),0.);
  if(rds>0.65){
    float sp=pow(max(rds,1e-4),180.);
    float spk=smoothstep(0.76,0.92,vnoise(vWP.xz*2.8+vec2(uTime*0.5,-uTime*0.35)))*pow(max(rds,1e-4),30.);
    col+=uSunCol*(sp*2.4+spk*1.3);
  }
  gl_FragColor=vec4(applyFog(col,dist),1.);
}`
});
finish(waterMat);
const water = new T.Mesh(new T.PlaneGeometry(260, 46), waterMat);
water.rotation.x = -Math.PI / 2; water.position.set(0, 0.18, -58);

function ribbon(z, amp, base, f1, f2, ph, jag, seg) {
  const pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const x = -320 + 640 * i / seg;
    let h = base + amp * (0.5 + 0.5 * Math.sin(x * f1 + ph) + 0.35 * Math.sin(x * f2 + ph * 2.3)) / 1.35;
    if (jag) h = base + amp * Math.pow(Math.abs(Math.sin(x * f1 + ph) * 0.7 + Math.sin(x * f2 + ph * 1.7) * 0.5), 0.8);
    pos.push(x, -20, z, x, h, z);
    if (i < seg) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
const hillCol = { value: new T.Color() };
function hillMat(mix, snow) {
  return finish(new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { uCol: hillCol, uMix: { value: mix }, uSnow: { value: snow }, uSunCol: U.uSunCol, uAmb: U.uAmb, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
    vertexShader: `varying vec3 vWP; varying float vD; void main(){vec4 mv=viewMatrix*vec4(position,1.);vWP=position;vD=length(mv.xyz);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: NOISE + FOGF + `
varying vec3 vWP; varying float vD; uniform vec3 uCol,uSunCol,uAmb; uniform float uMix,uSnow;
void main(){
  float n=fbm(vWP.xy*0.05+vWP.z);
  vec3 c=uCol*(0.8+0.5*n)*uMix; c*=0.5+0.6*smoothstep(-5.,40.,vWP.y);
  if(uSnow>0.5){c=mix(c,vec3(0.9,0.93,1.),smoothstep(48.,62.,vWP.y+n*10.));}
  c*=uAmb*1.0+uSunCol*0.45;
  gl_FragColor=vec4(applyFog(c,vD),1.);
}`
  }));
}
const hills = [
  new T.Mesh(ribbon(-120, 10, 2, 0.02, 0.05, 0.4, false, 160), hillMat(1.0, 0)),
  new T.Mesh(ribbon(-170, 22, 4, 0.012, 0.03, 2.1, false, 160), hillMat(0.85, 0)),
  new T.Mesh(ribbon(-240, 70, 8, 0.018, 0.045, 1.2, true, 200), hillMat(0.7, 1))
];

// ---------------- instanced scenery (trees, hedge) ----------------
function mergeGeos(list) {
  let totalVerts = 0;
  const prepared = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    const g = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone();
    g.applyMatrix4(it.m);
    const vCount = g.attributes.position.count;
    totalVerts += vCount;
    prepared.push(g, it.part, vCount);
  }
  const P = new Float32Array(totalVerts * 3), N = new Float32Array(totalVerts * 3), A = new Float32Array(totalVerts);
  let vOff = 0;
  for (let i = 0; i < prepared.length; i += 3) {
    const g = prepared[i], part = prepared[i + 1], vCount = prepared[i + 2];
    P.set(g.attributes.position.array, vOff * 3);
    N.set(g.attributes.normal.array, vOff * 3);
    if (part !== 0) A.fill(part, vOff, vOff + vCount);
    vOff += vCount;
    g.dispose();
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(P, 3));
  g.setAttribute('normal', new T.BufferAttribute(N, 3));
  g.setAttribute('aPart', new T.BufferAttribute(A, 1));
  return g;
}
const mtx = (x, y, z, sx, sy, sz) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion(), new T.Vector3(sx, sy, sz));
const sceneryMats = [];
function sceneryMat(opts) {
  const m = new T.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uWind: U.uWind, uSunV: U.uSunV, uSunCol: U.uSunCol, uAmb: U.uAmb, uRimCol: U.uRimCol, uFogCol: U.uFogCol, uFogDen: U.uFogDen,
      uStretch: { value: new T.Vector3(opts.sx || 1, opts.sy || 1, opts.sz || 1) }, uBump: { value: opts.bump || 0.25 },
      uFol: { value: new T.Color() }, uTrunk: { value: lin(0x5a3a22) }, uDark: { value: opts.dark || 1 }
    },
    vertexShader: NOISE + `
attribute float aPart; attribute vec4 aOff; attribute vec2 aRand;
uniform float uTime,uWind,uBump; uniform vec3 uStretch;
varying vec3 vN,vV; varying float vD,vPart,vShade,vY;
void main(){
  float c=cos(aRand.x*6.283),s=sin(aRand.x*6.283); vec3 p=position,n=normal;
  if(aPart>0.5){float b=vnoise(p.xz*2.7+p.y*2.1+aRand.y*10.)*2.-1.; p+=n*b*uBump;}
  p*=uStretch*aOff.w;
  vec3 rp=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c); vec3 rn=vec3(n.x*c-n.z*s,n.y,n.x*s+n.z*c);
  float hNorm=rp.y/max(aOff.w,0.001);
  float sway=smoothstep(0.25,3.2,hNorm);
  rp.x+=sin(uTime*1.3+aOff.x*.15+aOff.z*.1+aRand.y*6.)*uWind*0.035*max(rp.y,0.)*(0.15+0.85*sway);
  vec3 wp=rp+aOff.xyz; vec4 mv=viewMatrix*vec4(wp,1.);
  vN=mat3(viewMatrix)*rn; vV=-mv.xyz; vD=length(mv.xyz); vPart=aPart; vShade=aRand.y; vY=hNorm;
  gl_Position=projectionMatrix*mv;
}`,
    fragmentShader: FOGF + `
varying vec3 vN,vV; varying float vD,vPart,vShade,vY; uniform vec3 uSunV,uSunCol,uAmb,uRimCol,uFol,uTrunk; uniform float uDark;
void main(){
  vec3 N=normalize(vN),V=normalize(vV),L=normalize(uSunV);
  float ndl=dot(N,L); float lit=smoothstep(-0.1,0.1,ndl)*0.55+smoothstep(0.3,0.5,ndl)*0.45;
  vec3 base=vPart<0.5?uTrunk:mix(uFol*0.7,uFol*1.35,vShade);
  base*=mix(0.55,1.,smoothstep(0.0,3.5,vY))*uDark;
  vec3 col=base*(uAmb*1.0+uSunCol*lit*0.8);
  col+=uRimCol*pow(max(1.-max(dot(N,V),0.),1e-4),3.)*0.28*(0.4+lit);
  gl_FragColor=vec4(applyFog(col,vD),1.);
}`
  });
  sceneryMats.push(m); return finish(m);
}
function instancedScenery(geo, mat, offs, rands) {
  const g = new T.InstancedBufferGeometry();
  g.index = geo.index; g.attributes.position = geo.attributes.position; g.attributes.normal = geo.attributes.normal; g.attributes.aPart = geo.attributes.aPart;
  g.setAttribute('aOff', new T.InstancedBufferAttribute(new Float32Array(offs), 4));
  g.setAttribute('aRand', new T.InstancedBufferAttribute(new Float32Array(rands), 2));
  g.instanceCount = offs.length / 4;
  const m = new T.Mesh(g, mat); m.frustumCulled = false; return m;
}
let seed = 7; const rr = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const ico2 = new T.IcosahedronGeometry(1, 3), ico1 = new T.IcosahedronGeometry(1, 2), cylG = new T.CylinderGeometry(0.12, 0.2, 1, 7);
const treeGeo = mergeGeos([
  { geo: cylG, m: mtx(0, 1.2, 0, 1, 2.4, 1), part: 0 },
  { geo: ico1, m: mtx(0, 3.4, 0, 1.7, 1.5, 1.7), part: 1 },
  { geo: ico1, m: mtx(0.5, 4.5, 0.2, 1.2, 1.1, 1.2), part: 1 },
  { geo: ico1, m: mtx(-0.5, 2.8, 0.3, 1.1, 0.9, 1.1), part: 1 }
]);
const heroGeo = mergeGeos([
  { geo: cylG, m: mtx(0, 2.2, 0, 2.2, 4.4, 2.2), part: 0 },
  { geo: ico2, m: mtx(0, 6.6, 0, 3.4, 2.6, 3.2), part: 1 },
  { geo: ico2, m: mtx(2.4, 5.4, 0.6, 2.3, 1.8, 2.3), part: 1 },
  { geo: ico2, m: mtx(-2.4, 5.8, -0.4, 2.4, 1.9, 2.3), part: 1 },
  { geo: ico2, m: mtx(0.4, 8.6, 0.2, 2.2, 1.7, 2.1), part: 1 },
  { geo: ico2, m: mtx(1.4, 3.8, 1.8, 1.7, 1.3, 1.7), part: 1 }
]);
const bushGeo = mergeGeos([{ geo: ico2, m: mtx(0, 0.4, 0, 1, 1, 1), part: 1 }]);
const treeOffs = [], treeRands = [];
for (let i = 0; i < 70; i++) {
  const x = -150 + rr() * 300, z = -32 - rr() * 70; if (Math.abs(x) < 8 && z > -45) continue;
  treeOffs.push(x, 0, z, 1.6 + rr() * 2.2); treeRands.push(rr(), rr());
}
const heroOffs = [-17, 0, -13, 1.35, 21, 0, -20, 1.0], heroRands = [0.2, 0.5, 0.6, 0.3];
const bushOffs = [], bushRands = [];
for (let x = -60; x < 60; x += 2.3) { bushOffs.push(x + rr() * 1.2, 0, -9.3 - rr() * 1.6, 1.0 + rr() * 0.35); bushRands.push(rr(), rr()); }
for (let x = -60; x < 60; x += 3.1) { bushOffs.push(x + rr() * 1.5, 0, -8.6 - rr(), 0.85 + rr() * 0.3); bushRands.push(rr(), rr()); }
const treesM = instancedScenery(treeGeo, sceneryMat({ bump: 0.18 }), treeOffs, treeRands);
const heroM = instancedScenery(heroGeo, sceneryMat({ bump: 0.3 }), heroOffs, heroRands);
const bushM = instancedScenery(bushGeo, sceneryMat({ sx: 1.9, sy: 2.2, sz: 1.4, bump: 0.32, dark: 0.95 }), bushOffs, bushRands);

// ---------------- grass blades ----------------
function makeBladeGeo() {
  // 3-segment tapered blade with single pointed tip (7 verts, 5 tris vs 10 verts, 8 tris)
  const pos = new Float32Array([
    -1, 0.00, 0,  1, 0.00, 0,
    -1, 0.35, 0,  1, 0.35, 0,
    -1, 0.72, 0,  1, 0.72, 0,
     0, 1.00, 0
  ]);
  const idx = new Uint16Array([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setIndex(new T.BufferAttribute(idx, 1));
  return g;
}
function makeGrass() {
  const g = makeBladeGeo();
  const N = 30000, off = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    let x, z, h;
    if (i % 6 === 0) {
      // Feathered foreground grass concentrated in front of the camera for natural transition on tall/portrait screens
      const u = rr();
      x = -16 + rr() * 32;
      z = -2.5 + u * u * 5.4;
      h = (0.38 + rr() * 0.48) * (1 - u * 0.5);
    } else {
      x = -26 + rr() * 52;
      z = -8.4 + rr() * 5.9;
      h = 0.75 + rr() * 0.85 + (z < -6 ? 0.25 : 0);
    }
    off[i * 4] = x; off[i * 4 + 1] = z; off[i * 4 + 2] = h; off[i * 4 + 3] = rr();
  }
  g.setAttribute('aOff', new T.InstancedBufferAttribute(off, 4)); g.instanceCount = N;
  const m = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { uTime: U.uTime, uWind: U.uWind, uSunCol: U.uSunCol, uAmb: U.uAmb, uFogCol: U.uFogCol, uFogDen: U.uFogDen, uRoot: { value: new T.Color() }, uTip: { value: new T.Color() } },
    vertexShader: NOISE + `
attribute vec4 aOff; uniform float uTime,uWind; varying float vT,vR,vD;
void main(){
  float t=position.y,side=position.x,h=aOff.z; float w=0.075*(1.-t*0.88);
  float ang=aOff.w*6.283; vec2 dir=vec2(cos(ang),sin(ang));
  vec3 wp=vec3(aOff.x,t*h,aOff.y); wp.xz+=vec2(-dir.y,dir.x)*side*w;
  float g=vnoise(wp.xz*0.16+uTime*0.4); float wv=sin(uTime*1.7+wp.x*0.4+wp.z*0.25)*0.5+0.5;
  float bend=(wv*0.5+g*0.95)*uWind*t*t*h*0.5; wp.x+=bend; wp.z+=bend*0.3; wp.y-=bend*0.18*t;
  wp.xz+=dir*t*t*h*0.2;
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
  });
  finish(m); const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}
const grass = makeGrass();

// ---------------- motes / fireflies ----------------
function makeMotes() {
  const N = 220, p = new Float32Array(N * 3), s = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { p[i * 3] = -20 + rr() * 40; p[i * 3 + 1] = 0.4 + rr() * 6; p[i * 3 + 2] = -9 + rr() * 12; s[i * 2] = rr(); s[i * 2 + 1] = rr(); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('aSeed', new T.BufferAttribute(s, 2));
  const m = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { uTime: U.uTime, uPR: U.uPR, uNight: { value: 0 }, uCol: { value: new T.Color() } },
    vertexShader: `attribute vec2 aSeed; uniform float uTime,uPR,uNight; varying float vA;
void main(){ vec3 p=position; float t=uTime*(0.25+aSeed.y*0.3);
  p.x+=sin(t+aSeed.x*40.)*1.6; p.y+=sin(t*1.3+aSeed.y*30.)*0.9; p.z+=cos(t*0.8+aSeed.x*20.)*1.2;
  vec4 mv=modelViewMatrix*vec4(p,1.); float pulse=mix(0.5,0.5+0.5*sin(uTime*2.2+aSeed.x*60.),uNight);
  vA=mix(0.35,1.,uNight)*pulse;
  gl_PointSize=min(24.*uPR,mix(3.,9.,uNight)*uPR*(28./max(-mv.z,0.8))*(0.6+aSeed.y));
  gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; uniform vec3 uCol; void main(){ float d=length(gl_PointCoord-.5); float a=1.-smoothstep(0.,.5,d); gl_FragColor=vec4(uCol*a*vA*1.6,a*vA); }`
  });
  finish(m); const pts = new T.Points(g, m); pts.frustumCulled = false; return pts;
}
const motes = makeMotes();

// ---------------- birds ----------------
function makeBirds() {
  const N = 9, p = new Float32Array(N * 3), sd = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { sd[i * 2] = rr(); sd[i * 2 + 1] = rr(); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('aSeed', new T.BufferAttribute(sd, 2));
  const m = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: U.uTime, uH: { value: 600 }, uDay: { value: 1 }, uCol: { value: new T.Color() } },
    vertexShader: `attribute vec2 aSeed; uniform float uTime,uH; varying float vS;
void main(){ float sp=1.4+aSeed.y*1.6; float x=mod(uTime*sp+aSeed.x*170.,190.)-95.; float grp=floor(aSeed.x*3.);
  vec3 p=vec3(x,24.+grp*6.+sin(uTime*0.3+aSeed.x*20.)*3.+sin(x*0.15+aSeed.y*9.)*1.4,-62.-aSeed.y*34.);
  vec4 mv=viewMatrix*vec4(p,1.); vS=aSeed.x;
  gl_PointSize=min(64.,(1.8+aSeed.y*0.9)*projectionMatrix[1][1]*uH*0.5/max(-mv.z,0.8)); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vS; uniform float uTime,uDay; uniform vec3 uCol;
void main(){ vec2 q=gl_PointCoord-.5; q.y=-q.y; float fl=sin(uTime*(7.+vS*3.)+vS*30.);
  float w=abs(q.x); float yl=w*(0.5+0.9*fl)*0.8-0.06; float d=abs(q.y-yl);
  float a=(1.-smoothstep(0.02,0.07,d))*(1.-smoothstep(0.36,0.46,w))*uDay*0.85; if(a<0.02)discard; gl_FragColor=vec4(uCol,a); }`
  });
  finish(m); const pts = new T.Points(g, m); pts.frustumCulled = false; return pts;
}
const birds = makeBirds();


// ---------------- rain ----------------
const RAIN_MAX = 2600;
const rain = (function () {
  const pos = new Float32Array(RAIN_MAX * 6), end = new Float32Array(RAIN_MAX * 2), seed = new Float32Array(RAIN_MAX * 2);
  for (let i = 0; i < RAIN_MAX; i++) {
    const x = (Math.random() - 0.5) * 70, y = Math.random() * 24, z = -22 + Math.random() * 30, sd = Math.random();
    for (let k = 0; k < 2; k++) { pos[i * 6 + k * 3] = x; pos[i * 6 + k * 3 + 1] = y; pos[i * 6 + k * 3 + 2] = z; end[i * 2 + k] = k; seed[i * 2 + k] = sd; }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aEnd', new T.BufferAttribute(end, 1)); g.setAttribute('aSeed', new T.BufferAttribute(seed, 1));
  const m = new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: U.uTime, uStorm: { value: 0 }, uCol: { value: new T.Color(0.78, 0.86, 1.0) } },
    vertexShader: `attribute float aEnd,aSeed; uniform float uTime,uStorm; varying float vA;
void main(){ vec3 p=position; p.y=mod(p.y-uTime*(20.+aSeed*8.),24.); p+=aEnd*vec3(0.16,1.25,0.); vA=uStorm*(0.62-aEnd*0.5)*(0.45+0.55*aSeed);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `varying float vA; uniform vec3 uCol; void main(){ gl_FragColor=vec4(uCol,vA); }`
  });
  finish(m);
  const l = new T.LineSegments(g, m); l.frustumCulled = false; l.renderOrder = 5; l.visible = false; return l;
})();

// ---------------- world init / update ----------------
const _c1 = new T.Color(), _gr = { exp: 1, sat: 1, con: 1, bloom: 0.3, stars: 0, tint: [1, 1, 1] };
let settle = 0, lastTarget = -1, rainMax = 0, lightT = 3, strikeT = 99, strikeDouble = false, thunderDone = true, thunderAt = 1;
const World = {
  COVER_Z: -9, rate: 1, flash: 0, onThunder: null, inWalk: false, _q: null, storm() { return cur.nums[12]; },
  init(scene) {
    scene.add(sky, ground, water, ...hills, treesM, heroM, bushM, grass, motes, birds, rain);
    this.applyTheme(1, true);
  },
  setWalkMode(on) {
    this.inWalk = !!on;
    birds.visible = !this.inWalk && !!(this._q && this._q.birds > 0);
  },
  setDetail(q) {
    this._q = q;
    grass.geometry.instanceCount = q.grass;
    treesM.geometry.instanceCount = Math.min(q.trees, treeOffs.length / 4);
    motes.geometry.setDrawRange(0, q.motes); motes.visible = q.motes > 0;
    birds.geometry.setDrawRange(0, q.birds); birds.visible = !this.inWalk && q.birds > 0;
    rain.geometry.setDrawRange(0, (q.rain || 0) * 2); rainMax = q.rain || 0; U.uOct.value = q.oct; settle = 0;
  },
  setViewport(h) { birds.material.uniforms.uH.value = h; },
  applyTheme(dt, snap) {
    const k = snap ? 1 : 1 - Math.exp(-dt * 1.3 * this.rate);
    const tg = THEMES[themeTarget];
    for (let i = 0; i < COLKEYS.length; i++) { const key = COLKEYS[i]; cur[key].lerp(tg[key], k); }
    for (let i = 0; i < cur.nums.length; i++) cur.nums[i] += (tg.nums[i] - cur.nums[i]) * k;
    const n = cur.nums;
    U.uFogDen.value = n[0];
    const el = n[3] * Math.PI / 180, az = n[4] * Math.PI / 180;
    sunDirW.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    U.uSunW.value.copy(sunDirW);
    U.uSunCol.value.copy(cur.sunC); U.uAmb.value.copy(cur.amb); U.uFogCol.value.copy(cur.fog);
    U.uTop.value.copy(cur.top); U.uHor.value.copy(cur.hor);
    _c1.copy(cur.sunC).multiplyScalar(0.12); U.uRimCol.value.copy(cur.hor).multiplyScalar(0.7).add(_c1);
    skyMat.uniforms.uStars.value = n[1]; skyMat.uniforms.uMoon.value = n[2];
    skyMat.uniforms.uAur.value = Math.max(0, Math.min(1, (n[1] - 0.8) * 5));
    _c1.copy(cur.hor).multiplyScalar(0.5); skyMat.uniforms.uCLit.value.copy(cur.sunC).multiplyScalar(0.55).add(_c1).addScalar(0.12);
    _c1.copy(cur.hor).multiplyScalar(0.45); skyMat.uniforms.uCShade.value.copy(cur.top).multiplyScalar(0.55).add(_c1).multiplyScalar(0.8);
    groundMat.uniforms.uA.value.copy(cur.gA); groundMat.uniforms.uB.value.copy(cur.gB);
    waterMat.uniforms.uDeep.value.copy(cur.water);
    hillCol.value.copy(cur.hill);
    for (let i = 0; i < sceneryMats.length; i++) sceneryMats[i].uniforms.uFol.value.copy(cur.fol);
    grass.material.uniforms.uRoot.value.copy(cur.gA).multiplyScalar(0.45);
    grass.material.uniforms.uTip.value.copy(cur.gB).multiplyScalar(1.25);
    const night = Math.min(1, n[1] * 1.6);
    motes.material.uniforms.uNight.value = night;
    _c1.set(1, 0.95, 0.75); motes.material.uniforms.uCol.value.set(0.9, 1, 0.5).lerp(_c1, 1 - night);
    skyMat.uniforms.uStorm.value = n[12]; rain.material.uniforms.uStorm.value = n[12]; rain.visible = rainMax > 0 && n[12] > 0.03;
    birds.material.uniforms.uDay.value = Math.max(0, 1 - n[1] * 1.8) * (1 - n[12] * 0.8);
    birds.material.uniforms.uCol.value.copy(cur.top).multiplyScalar(0.3);
  },
  update(t, dt, round, camera) {
    themeTarget = themeOf(round);
    if (themeTarget !== lastTarget) { lastTarget = themeTarget; settle = 0; }
    U.uTime.value = t;
    U.uWind.value = (0.65 + 0.35 * Math.sin(t * 0.23) + 0.2 * Math.sin(t * 0.71)) * (1 + cur.nums[12] * 1.1);
    // lightning
    const storm = cur.nums[12];
    if (storm > 0.55) {
      lightT -= dt; strikeT += dt;
      if (lightT <= 0) { lightT = 2.2 + Math.random() * 4.5; strikeT = 0; strikeDouble = Math.random() < 0.65; thunderDone = false; thunderAt = 0.5 + Math.random() * 1.3; skyMat.uniforms.uBoltA.value = (Math.random() - 0.5) * Math.PI * 2; }
      let f = Math.exp(-strikeT * 10); if (strikeDouble && strikeT > 0.15) f = Math.max(f, 0.85 * Math.exp(-(strikeT - 0.15) * 7));
      this.flash = strikeT < 1.2 ? f : 0;
      if (!thunderDone && strikeT > thunderAt) { thunderDone = true; if (this.onThunder) this.onThunder(); }
    } else { this.flash = 0; thunderDone = true; strikeT = 99; }
    skyMat.uniforms.uBolt.value = this.flash;
    if (settle < 7 / this.rate) { settle += dt; this.applyTheme(dt, false); }
    U.uSunV.value.copy(U.uSunW.value).transformDirection(camera.matrixWorldInverse);
    sky.position.copy(camera.position);
  },
  grade() { const n = cur.nums; _gr.flash = this.flash; _gr.exp = n[5]; _gr.sat = n[6]; _gr.con = n[7]; _gr.bloom = n[8]; _gr.stars = n[1]; _gr.tint[0] = n[9]; _gr.tint[1] = n[10]; _gr.tint[2] = n[11]; return _gr; },
  theme() { return themeTarget; }
};

// ---------------- procedural 3D over-under hunting shotgun ----------------
const Weapon = (function () {
  const wScene = new T.Scene(), wCam = new T.PerspectiveCamera(52, 16 / 9, 0.02, 5.0), wMuzU = { value: 0 };
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const sm = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const damp = (k, dt) => 1 - Math.exp(-k * dt);
  const WVERT = `varying vec3 vN,vV,vP;void main(){vP=position;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`;
  const WFRAG = `varying vec3 vN,vV,vP;uniform vec3 uSunV,uSunCol,uAmb,uRimCol,uTop,uHor,uCol,uCol2;uniform float uRough,uMetal,uWood,uEmis,uMuzzle;
void main(){
  vec3 N=normalize(vN),V=normalize(vV),L=normalize(uSunV),base=uCol;
  if(uWood>0.5){float g=sin(vP.z*56.+sin(vP.y*24.+vP.x*18.)*2.4+vP.y*12.)*.5+.5,f=sin(vP.z*180.+vP.y*85.)*.5+.5;base=mix(uCol2,uCol,g*.78+f*.22);}
  float ndl=max(dot(N,L),0.),ndv=max(dot(N,V),0.),ndh=max(dot(N,normalize(L+V)),0.);
  float spec=pow(max(ndh,1e-4),mix(96.,10.,clamp(uRough,.05,1.)))*(.25+.95*(1.-uRough));
  vec3 R=reflect(-V,N),env=mix(uHor*.42,uTop*.85,smoothstep(-.25,.65,R.y));
  float fr=pow(max(1.-ndv,1e-4),3.2);
  vec3 col=base*(1.-uMetal*.65)*(uAmb*.84+uSunCol*(.24+.88*ndl))+mix(vec3(1.),base,uMetal)*(uSunCol*spec*.95+env*(uMetal*.40+fr*.24)*(1.-uRough*.65))+uRimCol*fr*.22;
  float mf=max(dot(N,normalize(vec3(0.,.2,-1.))),0.)*.7+.3;
  col+=vec3(1.5,.85,.32)*uMuzzle*mf*(.55+.6*(1.-uRough))*mix(base,vec3(1.),.35)+uCol*uEmis;
  gl_FragColor=vec4(col,1.);
}`;
  const wMat = (hex, o) => {
    o = o || {};
    return finish(new T.ShaderMaterial({
      uniforms: {
        uSunV: U.uSunV, uSunCol: U.uSunCol, uAmb: U.uAmb, uRimCol: U.uRimCol, uTop: U.uTop, uHor: U.uHor, uMuzzle: wMuzU,
        uCol: { value: lin(hex) }, uCol2: { value: lin(o.c2 !== undefined ? o.c2 : hex) },
        uRough: { value: o.r !== undefined ? o.r : 0.5 }, uMetal: { value: o.m || 0 }, uWood: { value: o.w ? 1 : 0 }, uEmis: { value: o.e || 0 }
      },
      vertexShader: WVERT, fragmentShader: WFRAG
    }));
  };

  let built = false, vis = false, upCfg = { ammo: 0, zoom: 0 };
  let root, gun, barPiv, levPiv, scopeG, scopeExt, sadG, flG, flMat;
  const sadPairs = [], chShells = [], pool = [], _v = new T.Vector3();
  let rec = 0, recR = 0, flT = 0, relT = 0, relD = 1.2, ejec = false, snapK = 0;
  let bobP = 0, sprA = 0, swX = 0, swY = 0, lDip = 0, lVel = 0, wasG = true, cX = 0, cY = 0, idlA = 0;

  const P = (g, m, p, x, y, z, rx, ry, rz, sx, sy, sz) => {
    const o = new T.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) o.rotation.set(rx || 0, ry || 0, rz || 0);
    if (sx !== undefined) o.scale.set(sx, sy, sz);
    p.add(o); return o;
  };
  let _shG1, _shG2;
  const mkShell = (rm, bm) => {
    const g = new T.Group();
    P(_shG1, rm, g, 0, 0, -0.008, Math.PI / 2); P(_shG2, bm, g, 0, 0, 0.016, Math.PI / 2); return g;
  };

  function build() {
    if (built) return; built = true;
    const BX = new T.BoxGeometry(1, 1, 1), CY = new T.CylinderGeometry(1, 1, 1, 10), PI2 = Math.PI / 2;
    _shG1 = new T.CylinderGeometry(0.0092, 0.0092, 0.036, 8); _shG2 = new T.CylinderGeometry(0.0098, 0.0098, 0.013, 8);
    const wood = wMat(0x7c4a26, { c2: 0x3b1e0c, r: 0.48, w: 1 }), rub = wMat(0x1b1a1d, { r: 0.92 }),
      stl = wMat(0x6f7884, { r: 0.34, m: 0.80 }), blu = wMat(0x28313e, { r: 0.24, m: 0.86 }),
      bore = wMat(0x050608, { r: 0.95 }), brs = wMat(0xd6a638, { r: 0.22, m: 0.92 }),
      bead = wMat(0x66ff55, { r: 0.15, e: 1.9 }), opt = wMat(0x1e2228, { r: 0.36, m: 0.6 }),
      lens = wMat(0x1aa878, { r: 0.1, m: 0.4, e: 0.42 }), lth = wMat(0x4b2a17, { r: 0.78 }), red = wMat(0xb82420, { r: 0.42 });

    root = new T.Group(); gun = new T.Group(); root.add(gun); wScene.add(root);
    // Stock, pad, grip (real dims on wood parts so shader grain scales cleanly)
    P(new T.BoxGeometry(0.044, 0.094, 0.28), wood, gun, 0, -0.054, 0.22, -0.14);
    P(BX, rub, gun, 0, -0.074, 0.362, -0.14, 0, 0, 0.046, 0.098, 0.022);
    P(new T.CylinderGeometry(0.020, 0.023, 0.115, 8), wood, gun, 0, -0.042, 0.095, 0.62);
    // Satin brushed-steel receiver, top tang, break-action top lever, trigger guard & dual brass triggers
    P(BX, stl, gun, 0, 0, 0, 0, 0, 0, 0.048, 0.072, 0.14);
    P(BX, stl, gun, 0, 0.032, 0.084, -0.22, 0, 0, 0.030, 0.017, 0.082);
    levPiv = new T.Group(); levPiv.position.set(0, 0.041, 0.038); gun.add(levPiv);
    P(BX, stl, levPiv, 0, 0, 0.018, 0, 0, 0, 0.011, 0.008, 0.046);
    P(new T.TorusGeometry(0.022, 0.0038, 6, 12, Math.PI), blu, gun, 0, -0.036, 0.024, Math.PI, PI2, 0);
    P(BX, brs, gun, 0, -0.040, 0.015, 0.2, 0, 0, 0.004, 0.017, 0.006);
    P(BX, brs, gun, 0, -0.040, 0.029, 0.2, 0, 0, 0.004, 0.017, 0.006);

    // Hinged over-under barrels, bores, ventilated rib, fiber-optic bead, walnut forend
    barPiv = new T.Group(); barPiv.position.set(0, -0.008, -0.070); gun.add(barPiv);
    const barG = new T.CylinderGeometry(0.0124, 0.0136, 0.62, 12);
    for (const y of [0.024, 0.0]) {
      P(barG, blu, barPiv, 0, y, -0.31, PI2);
      P(CY, bore, barPiv, 0, y, -0.620, PI2, 0, 0, 0.0096, 0.004, 0.0096);
      P(CY, bore, barPiv, 0, y, 0.001, PI2, 0, 0, 0.0096, 0.004, 0.0096);
    }
    P(BX, blu, barPiv, 0, 0.039, -0.305, 0, 0, 0, 0.0095, 0.007, 0.61);
    P(BX, brs, barPiv, 0, 0.044, -0.602, 0, 0, 0, 0.011, 0.006, 0.018);
    P(CY, bead, barPiv, 0, 0.048, -0.602, PI2, 0, 0, 0.0028, 0.016, 0.0028);
    P(new T.BoxGeometry(0.044, 0.036, 0.24), wood, barPiv, 0, -0.008, -0.14);
    P(new T.CylinderGeometry(0.016, 0.022, 0.048, 8), wood, barPiv, 0, -0.006, -0.278, PI2);
    for (let i = 0; i < 2; i++) { const sh = mkShell(red, brs); sh.position.set(0, i ? 0 : 0.024, 0.06); sh.visible = false; barPiv.add(sh); chShells.push(sh); }

    // Upgrade 1: Scope (zoom >= 1, sunshade + turret at zoom >= 2)
    scopeG = new T.Group(); scopeG.position.set(0, 0.040, -0.01); scopeG.visible = false; gun.add(scopeG);
    P(BX, opt, scopeG, 0, 0.004, 0, 0, 0, 0, 0.018, 0.008, 0.11);
    for (const z of [-0.032, 0.032]) P(CY, opt, scopeG, 0, 0.024, z, PI2, 0, 0, 0.016, 0.012, 0.016);
    P(CY, opt, scopeG, 0, 0.024, -0.005, PI2, 0, 0, 0.015, 0.145, 0.015);
    P(new T.CylinderGeometry(0.018, 0.015, 0.028, 12), opt, scopeG, 0, 0.024, 0.078, PI2);
    for (const z of [0.091, -0.078]) P(CY, lens, scopeG, 0, 0.024, z, PI2, 0, 0, 0.013, 0.003, 0.013);
    scopeExt = new T.Group(); scopeExt.visible = false; scopeG.add(scopeExt);
    P(new T.CylinderGeometry(0.021, 0.016, 0.064, 12), opt, scopeExt, 0, 0.024, -0.105, PI2);
    P(CY, lens, scopeExt, 0, 0.024, -0.137, PI2, 0, 0, 0.018, 0.003, 0.018);
    P(CY, brs, scopeExt, 0, 0.043, -0.005, 0, 0, 0, 0.007, 0.014, 0.007);

    // Upgrade 2: Leather & brass side shell saddle (ammo >= 1..3 pairs)
    sadG = new T.Group(); sadG.position.set(-0.025, -0.038, 0.155); sadG.rotation.x = -0.14; sadG.visible = false; gun.add(sadG);
    P(BX, lth, sadG, 0, 0, 0, 0, 0, 0, 0.007, 0.056, 0.125);
    for (let p = 0; p < 3; p++) {
      const pair = new T.Group(); pair.visible = false; sadG.add(pair);
      for (let k = 0; k < 2; k++) {
        const z = -0.050 + (p * 2 + k) * 0.020, sh = mkShell(red, brs);
        sh.rotation.x = PI2; sh.position.set(-0.008, 0.004, z); pair.add(sh);
        P(BX, brs, pair, -0.005, -0.002, z, 0, 0, 0, 0.012, 0.014, 0.011);
      }
      sadPairs.push(pair);
    }

    // Muzzle flash: 3 crossed additive star planes
    flMat = finish(new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { uAlpha: { value: 0 } },
      vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 vUv;uniform float uAlpha;void main(){vec2 p=vUv*2.-1.;float r=length(p),a=atan(p.y,p.x+1e-5);
float ray=.55+.45*pow(max(abs(cos(a*3.)),1e-4),3.),core=exp(-r*r*9.),m=clamp((core*1.4+exp(-r*3.8)*ray)*uAlpha,0.,2.);
gl_FragColor=vec4(mix(vec3(1.,.42,.08),vec3(1.,.96,.78),clamp(core*1.2,0.,1.))*m,clamp(m,0.,1.));}`
    }));
    flG = new T.Group(); flG.position.set(0, 0.016, -0.64); flG.visible = false; barPiv.add(flG);
    const fPl = new T.PlaneGeometry(0.24, 0.24);
    for (let i = 0; i < 3; i++) P(fPl, flMat, flG, 0, 0, 0, 0, 0, i * Math.PI / 3);
    P(new T.PlaneGeometry(0.14, 0.22), flMat, flG, 0, 0, -0.06, PI2);

    for (let i = 0; i < 4; i++) { const m = mkShell(red, brs); m.visible = false; wScene.add(m); pool.push({ m, a: false, l: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0 }); }
    applyUp();
  }

  function applyUp() {
    if (!built) return;
    const z = upCfg.zoom | 0, a = upCfg.ammo | 0;
    scopeG.visible = z >= 1; scopeExt.visible = z >= 2; sadG.visible = a >= 1;
    for (let i = 0; i < sadPairs.length; i++) sadPairs[i].visible = a >= i + 1;
  }
  function eject() {
    root.updateMatrixWorld(true);
    for (let k = 0; k < 2; k++) {
      const s = pool.find(q => !q.a) || pool[k];
      _v.set(0, k ? 0 : 0.024, 0.01); barPiv.localToWorld(_v);
      s.m.position.copy(_v); s.m.rotation.set(0.3, 0.2, 0); s.m.visible = s.a = true; s.l = 1.4;
      s.vx = 0.22 + Math.random() * 0.16 + k * 0.06; s.vy = 0.55 + Math.random() * 0.24; s.vz = 0.52 + Math.random() * 0.22;
      s.rx = (Math.random() - 0.5) * 14; s.ry = 8 + Math.random() * 6; s.rz = (Math.random() - 0.5) * 10;
    }
  }

  return {
    init() { build(); },
    setUpgrades(u) { upCfg = u ? { ammo: u.ammo | 0, zoom: u.zoom | 0 } : { ammo: 0, zoom: 0 }; applyUp(); },
    onShoot(o) {
      build(); const h = o && o.heavy ? 1.25 : 1;
      rec = Math.min(1.4, rec + h); recR = (Math.random() - 0.5) * 0.08 * h; flT = 0.06;
      flG.rotation.z = Math.random() * 6.283; flG.scale.setScalar(0.88 + Math.random() * 0.34);
    },
    onReload(dur) { build(); relD = Math.max(0.45, dur || 1.2); relT = relD; ejec = false; },
    reset() {
      rec = recR = flT = relT = snapK = swX = swY = lDip = lVel = sprA = idlA = wMuzU.value = 0; ejec = false;
      if (built) { flG.visible = false; chShells.forEach(s => s.visible = false); pool.forEach(s => { s.a = s.m.visible = false; }); }
    },
    resize(w, h) {
      const a = Math.max(0.3, (w || 1) / Math.max(1, h || 1));
      wCam.aspect = a;
      wCam.fov = a >= 1.0 ? 52 : Math.min(78, 52 * Math.pow(1.0 / a, 0.42));
      wCam.updateProjectionMatrix();
    },
    isVisible() { return built && vis; },
    render(r) { if (built && vis) r.render(wScene, wCam); },
    update(dt, t, st) {
      build(); dt = cl(dt || 0, 0, 0.1); st = st || {};
      const mode = st.mode || 'hidden', zoom = cl(st.zoom || 0, 0, 1);
      rec *= Math.exp(-dt * 12); snapK *= Math.exp(-dt * 16);
      if (flT > 0) { flT = Math.max(0, flT - dt); const f = flT / 0.06; flG.visible = f > 0.01; flMat.uniforms.uAlpha.value = f; wMuzU.value = f * 1.15; }
      else if (flG.visible || wMuzU.value !== 0) { flG.visible = false; wMuzU.value = 0; }
      for (let i = 0; i < pool.length; i++) {
        const s = pool[i];
        if (!s.a) continue; s.l -= dt; s.vy -= 4.8 * dt;
        s.m.position.x += s.vx * dt; s.m.position.y += s.vy * dt; s.m.position.z += s.vz * dt;
        s.m.rotation.x += s.rx * dt; s.m.rotation.y += s.ry * dt; s.m.rotation.z += s.rz * dt;
        if (s.l <= 0 || s.m.position.y < -1.4) s.a = s.m.visible = false;
      }
      if (mode === 'hidden' || (mode === 'walk' && zoom > 0.74)) { vis = false; return; }
      vis = true;

      let relOpen = 0, relLift = 0, lev = 0;
      if (relT > 0) {
        relT = Math.max(0, relT - dt); const p = 1 - relT / relD;
        relLift = sm(0, 0.14, p) * (1 - sm(0.88, 1, p)); lev = sm(0.04, 0.16, p) * (1 - sm(0.78, 0.9, p));
        relOpen = sm(0.16, 0.32, p) * (1 - sm(0.74, 0.87, p));
        if (p >= 0.25 && !ejec) { ejec = true; eject(); }
        if (p >= 0.85 && p < 0.91 && snapK < 0.05) snapK = 0.75;
        for (let k = 0; k < 2; k++) {
          const sh = chShells[k], s0 = 0.36 + k * 0.14;
          if (p > s0 && p < 0.82) { const u = sm(s0, s0 + 0.18, p); sh.visible = true; sh.position.set(0, (k ? 0 : 0.024) + (1 - u) * 0.025, 0.12 * (1 - u) - 0.015 * u); }
          else sh.visible = false;
        }
      } else { chShells[0].visible = chShells[1].visible = false; }
      barPiv.rotation.x = -relOpen * 0.66; levPiv.rotation.y = -lev * 0.58;

      const arK = wCam.aspect > 1.85 ? cl(1 + (wCam.aspect - 1.85) * 0.16, 1, 1.12) : (wCam.aspect < 1.0 ? cl(wCam.aspect * 0.68, 0.26, 0.68) : cl(wCam.aspect / 1.1, 0.45, 1));
      if (mode === 'walk') {
        const spd = st.speed || 0, gr = st.grounded !== undefined ? !!st.grounded : true;
        if (gr && !wasG) lVel = -0.32; wasG = gr;
        const sdt = dt > 0.033 ? 0.033 : dt;
        lVel += (-lDip * 85 - lVel * 12) * sdt; lDip = cl(lDip + lVel * sdt, -0.06, 0.04);
        const ads = sm(0, 0.56, zoom), tuck = sm(0.56, 0.74, zoom);
        sprA += (((st.sprint && relT <= 0 && ads < 0.15) ? 1 : 0) - sprA) * damp(10, dt);
        if (gr && spd > 0.35) bobP += dt * (4.2 + spd * 0.95);
        const bS = (1 - ads * 0.90) * (gr ? cl(spd / 5.5, 0, 1.25) : 0);
        const bx = Math.cos(bobP) * 0.012 * bS, by = (Math.abs(Math.sin(bobP)) - 0.5) * 0.016 * bS;
        const brS = 1 - ads * 0.88;
        const brX = Math.sin(t * 1.7) * 0.0022 * brS, brY = Math.cos(t * 1.3) * 0.0026 * brS;
        const rate = (1 / 60) / Math.max(dt, 0.0025), swK = damp(12, dt);
        swX += (cl(-(st.yawDelta || 0) * rate * 1.4, -0.055, 0.055) - swX) * swK;
        swY += (cl(-(st.pitchDelta || 0) * rate * 1.2, -0.045, 0.045) - swY) * swK;
        const adsY = scopeG.visible ? -0.118 : -0.102, mS = 1 - ads * 0.82, rS = 1 - ads * 0.72;
        root.position.set(0.21 * arK * (1 - ads) - 0.03 * sprA + bx + brX + swX * mS - relLift * 0.04, -0.205 * (1 - ads) + adsY * ads - 0.038 * sprA - tuck * 0.14 + by + brY + lDip + swY * mS - relLift * 0.02, -0.34 * (1 - ads) - 0.26 * ads + 0.03 * sprA);
        root.rotation.set(0.02 * (1 - ads) - 0.14 * sprA + swY * 0.6 * rS, -0.04 * (1 - ads) + 0.36 * sprA + swX * 0.8 * rS + relLift * 0.24, 0.12 * sprA + relLift * 0.30 - bx * 1.2);
      } else {
        idlA += ((mode === 'classic_idle' ? 1 : 0) - idlA) * damp(6.5, dt);
        const cK = damp(16, dt);
        cX += (cl(st.mouseX || 0, -1, 1) - cX) * cK; cY += (cl(st.mouseY || 0, -1, 1) - cY) * cK;
        root.position.set(0.27 * arK + cX * 0.065 * arK - relLift * 0.04, -0.25 + cY * 0.038 + Math.sin(t * 1.6) * 0.003 - idlA * 0.045 - relLift * 0.02, -0.39);
        root.rotation.set(cY * 0.26 + 0.08 - idlA * 0.15, -cX * 0.40 + relLift * 0.22, -cX * 0.05 + relLift * 0.26);
      }
      gun.position.set(0, rec * 0.012, rec * 0.085);
      gun.rotation.set(rec * 0.20 + snapK * 0.06, 0, rec * recR);
    }
  };
})();

// ---------------- post-processing ----------------
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAb: { value: 0.0012 }, uVig: { value: 0.36 }, uGrain: { value: 0.035 }, uExp: { value: 1.0 }, uSat: { value: 1.1 }, uCon: { value: 1.05 }, uPunch: { value: 0 }, uSlow: { value: 0 }, uTint: { value: new T.Vector3(1, 1, 1) }, uSunUV: { value: new T.Vector2(0.5, 0.8) }, uShafts: { value: 0 }, uShock: { value: new T.Vector3(0.5, 0.5, -1) }, uAsp: { value: 1.7 }, uFlare: { value: 0 }, uFlash: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `
varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTime,uAb,uVig,uGrain,uExp,uSat,uCon,uPunch,uSlow,uShafts,uAsp,uFlare,uFlash; uniform vec3 uTint,uShock; uniform vec2 uSunUV;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.,1.);}
void main(){
  vec2 c=vUv-.5; float r2=dot(c,c); vec2 uv=.5+c*(1.+0.035*r2);
  float ring=0., zb=0.;
  if(uShock.z>=0.){ vec2 sc=(vUv-uShock.xy)*vec2(uAsp,1.); float dd=length(sc); float rr=uShock.z*0.7; float fade=1.-uShock.z;
    float d1=(dd-rr)*11.; ring=exp(-d1*d1)*fade; uv+=(sc/max(dd,1e-4))/vec2(uAsp,1.)*ring*0.035; zb=fade; }
  uv=clamp(uv,0.001,0.999);
  float ab=uAb+uPunch*0.010+uSlow*0.002; vec2 off=c*ab*(0.4+r2*4.);
  vec3 col; col.r=texture2D(tDiffuse,clamp(uv+off,0.001,0.999)).r; col.g=texture2D(tDiffuse,uv).g; col.b=texture2D(tDiffuse,clamp(uv-off,0.001,0.999)).b;
  if(uShafts>0.001){
    vec2 dir=(uSunUV-uv)*0.07; vec2 p=uv; vec3 acc=vec3(0.); float w=1.;
    for(int i=0;i<9;i++){ p+=dir; vec3 s=texture2D(tDiffuse,clamp(p,0.001,0.999)).rgb; float l=max(dot(s,vec3(.333))-0.9,0.); acc+=s*l*w; w*=0.9; }
    col+=acc*uShafts*0.22*(1.-smoothstep(0.,1.1,length(uv-uSunUV)));
  }
  if(zb>0.02){ vec2 dir=(uShock.xy-uv)*0.06*zb; vec3 acc=col; for(int i=1;i<5;i++) acc+=texture2D(tDiffuse,clamp(uv+dir*float(i),0.001,0.999)).rgb; col=acc*0.2; }
  col+=ring*vec3(0.55,0.5,0.35)*0.7;
  if(uFlare>0.001){
    vec2 fv=vec2(uAsp,1.); vec2 sc=uSunUV-.5; vec3 fl=vec3(0.);
    float occ=smoothstep(0.8,2.2,dot(texture2D(tDiffuse,clamp(uSunUV,0.01,0.99)).rgb,vec3(.333)));
    float ds=length((vUv-uSunUV)*fv); float d2=(ds-0.16)*18.; fl+=vec3(1.,.85,.6)*exp(-d2*d2)*0.10;
    fl+=vec3(1.,.9,.7)*exp(-ds*6.)*0.12;
    vec2 g1=.5-sc*0.55; vec2 g2=.5-sc*1.0; vec2 g3=.5-sc*1.5; vec2 g4=.5-sc*2.1;
    fl+=vec3(.4,.7,1.)*(1.-smoothstep(0.02,0.045,length((vUv-g1)*fv)))*0.10;
    fl+=vec3(1.,.5,.3)*(1.-smoothstep(0.04,0.075,length((vUv-g2)*fv)))*0.07;
    fl+=vec3(.5,1.,.6)*(1.-smoothstep(0.015,0.035,length((vUv-g3)*fv)))*0.12;
    fl+=vec3(.8,.5,1.)*(1.-smoothstep(0.07,0.11,length((vUv-g4)*fv)))*0.05;
    col+=fl*uFlare*occ;
  }
  col+=uFlash*vec3(0.06,0.07,0.11);
  col*=uExp*uTint*(1.+uPunch*0.06)*(1.+uFlash*0.45); col=aces(max(col,vec3(0.))); col=pow(max(col,vec3(1e-4)),vec3(1./2.2));
  float l=dot(col,vec3(.299,.587,.114)); col=mix(vec3(l),col,uSat*(1.-uSlow*0.55)); col=(col-.5)*uCon+.5;
  col=mix(col,col*vec3(0.85,0.95,1.15),uSlow*0.5);
  col*=1.-(uVig+uPunch*0.18+uSlow*0.25)*smoothstep(.22,.82,length(c*vec2(1.05,1.)));
  if(uGrain>0.001) col+=(h21(gl_FragCoord.xy+fract(uTime)*91.)-.5)*uGrain;
  gl_FragColor=vec4(clamp(col,0.,1.),1.);
}`
};
class WeaponPass extends T.Pass {
  constructor() { super(); this.needsSwap = false; }
  render(renderer, writeBuffer, readBuffer) {
    if (!Weapon.isVisible()) return;
    const old = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.clearDepth();
    Weapon.render(renderer);
    renderer.autoClear = old;
  }
}
const _sv = new T.Vector3(), _sz = new T.Vector2();
const Post = {
  ok: false, shockT: 9, shockX: 0.5, shockY: 0.5, punchV: 0, slow: 0, slowT: 0, q: null, composer: null, bloom: null, fin: null, wPass: null, _lastPunchOp: '',
  _builtMsaa: -1, _builtBloom: -1, _lastDirect: null,
  init(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.punchEl = document.getElementById('punch');
    Weapon.init();
    const s = size0(renderer); Weapon.resize(Math.max(1, s.x), Math.max(1, s.y));
  },
  _dispose() {
    this.wPass = null; this._builtMsaa = -1; this._builtBloom = -1;
    if (this.bloom) {
      try {
        this.bloom.dispose();
        if (this.bloom.materialHighPassFilter) this.bloom.materialHighPassFilter.dispose();
        if (this.bloom.compositeMaterial) this.bloom.compositeMaterial.dispose();
        if (this.bloom.materialCopy) this.bloom.materialCopy.dispose();
        if (this.bloom.basic) this.bloom.basic.dispose();
        if (this.bloom.separableBlurMaterials) this.bloom.separableBlurMaterials.forEach(m => m.dispose());
      } catch (e) { }
      this.bloom = null;
    }
    if (this.fin) {
      try { if (this.fin.material) this.fin.material.dispose(); } catch (e) { }
      this.fin = null;
    }
    if (this.composer) {
      try {
        this.composer.renderTarget1.dispose();
        this.composer.renderTarget2.dispose();
        if (this.composer.copyPass && this.composer.copyPass.material) this.composer.copyPass.material.dispose();
      } catch (e) { }
      this.composer = null;
    }
  },
  build(q, force) {
    this.q = q; const r = this.renderer;
    const size = size0(r), w = Math.max(1, size.x || this.w || 1), h = Math.max(1, size.y || this.h || 1), pr = r.getPixelRatio() || 1;
    this.w = w; this.h = h; U.uPR.value = pr; Weapon.resize(w, h);
    // Fast path: if pipeline topology is unchanged, just resize instead of destroying RTs & recompiling shaders
    if (!force && q.post && this.ok && this.composer && this._builtMsaa === q.msaa && this._builtBloom === q.bloom) {
      this.resize(w, h, pr);
      return;
    }
    if (!force && !q.post && !this.ok && this._lastDirect === true) {
      return;
    }
    this._dispose();
    this.ok = false;
    if (q.post) {
      try {
        const isW2 = r.capabilities.isWebGL2;
        const hasCBFloat = isW2 && r.extensions.has('EXT_color_buffer_float');
        const half = isW2
          ? (hasCBFloat || r.extensions.has('EXT_color_buffer_half_float'))
          : (r.extensions.has('EXT_color_buffer_half_float') && r.extensions.has('OES_texture_half_float') && r.extensions.has('OES_texture_half_float_linear'));
        const rw = Math.max(1, Math.round(w * pr)), rh = Math.max(1, Math.round(h * pr));
        const opts = { type: half ? T.HalfFloatType : T.UnsignedByteType, format: T.RGBAFormat };
        let rt;
        if (isW2 && q.msaa > 0 && T.WebGLMultisampleRenderTarget && (hasCBFloat || !half)) {
          try {
            rt = new T.WebGLMultisampleRenderTarget(rw, rh, opts);
            rt.samples = Math.min(q.msaa, r.capabilities.maxSamples || 4);
          } catch (e) { rt = new T.WebGLRenderTarget(rw, rh, opts); }
        } else {
          rt = new T.WebGLRenderTarget(rw, rh, opts);
        }
        this.composer = new T.EffectComposer(r, rt);
        this.composer._width = rw; this.composer._height = rh; this.composer._pixelRatio = 1;
        this.composer.addPass(new T.RenderPass(this.scene, this.camera));
        this.wPass = new WeaponPass(); this.composer.addPass(this.wPass);
        if (q.bloom) { this.bloom = new T.UnrealBloomPass(new T.Vector2(rw, rh), 0.3, 0.55, 1.15); this.composer.addPass(this.bloom); }
        this.fin = new T.ShaderPass(FinalShader); this.composer.addPass(this.fin);
        r.toneMapping = T.NoToneMapping; r.outputEncoding = T.LinearEncoding; this.ok = true;
        this._builtMsaa = q.msaa; this._builtBloom = q.bloom;
        if (this.punchEl) { this.punchEl.style.opacity = '0'; this._lastPunchOp = '0'; }
      } catch (e) { this._dispose(); this.ok = false; }
    }
    const direct = !this.ok;
    if (direct) { r.toneMapping = T.ACESFilmicToneMapping; r.outputEncoding = T.sRGBEncoding; }
    if (force || this._lastDirect !== direct) {
      this._lastDirect = direct;
      for (let i = 0; i < ALLMATS.length; i++) ALLMATS[i].needsUpdate = true;
    }
    document.body.classList.toggle('direct', direct);
  },
  onContextRestored() {
    this._lastDirect = null;
    if (this.q) this.build(this.q, true);
  },
  resize(w, h, pr) {
    w = Math.max(1, w | 0); h = Math.max(1, h | 0); pr = pr || (this.renderer ? this.renderer.getPixelRatio() : 1) || 1;
    this.w = w; this.h = h; U.uPR.value = pr;
    Weapon.resize(w, h);
    if (this.ok && this.composer) {
      const rw = Math.max(1, Math.round(w * pr)), rh = Math.max(1, Math.round(h * pr));
      this.composer._pixelRatio = 1;
      this.composer.setSize(rw, rh);
    }
  },
  punch(v) { this.punchV = Math.max(this.punchV, v); },
  shock(wp) { _sv.copy(wp).project(this.camera); this.shockX = _sv.x * 0.5 + 0.5; this.shockY = _sv.y * 0.5 + 0.5; this.shockT = 0; },
  slowmo(v) { this.slowT = v; },
  render(dt, t) {
    const g = World.grade(), r = this.renderer;
    this.punchV *= Math.exp(-dt * 9); this.slow += (this.slowT - this.slow) * (1 - Math.exp(-dt * 8));
    if (!this.ok) {
      r.toneMappingExposure = g.exp * 1.0 * (1 + g.flash * 0.42);
      if (this.punchEl) {
        const op = this.punchV > 0.02 ? Math.min(0.4, this.punchV * 0.22 + this.slow * 0.1).toFixed(3) : (this.slow > 0.05 ? (this.slow * 0.1).toFixed(3) : '0');
        if (op !== this._lastPunchOp) { this.punchEl.style.opacity = op; this._lastPunchOp = op; }
      }
      r.render(this.scene, this.camera);
      if (Weapon.isVisible()) {
        const old = r.autoClear; r.autoClear = false;
        r.clearDepth();
        Weapon.render(r);
        r.autoClear = old;
      }
      return;
    }
    if (this.wPass) this.wPass.enabled = Weapon.isVisible();
    const u = this.fin.uniforms;
    this.shockT += dt; const sp = this.shockT / 0.75;
    u.uShock.value.set(this.shockX, this.shockY, sp < 1 ? sp : -1); u.uAsp.value = Math.max(0.1, this.w / Math.max(1, this.h)); u.uFlash.value = g.flash;
    u.uTime.value = t; u.uPunch.value = this.punchV; u.uSlow.value = this.slow;
    u.uExp.value = g.exp; u.uSat.value = g.sat; u.uCon.value = g.con; u.uTint.value.set(g.tint[0], g.tint[1], g.tint[2]);
    u.uGrain.value = this.q.grain ? 0.035 : 0.0;
    if (this.bloom) this.bloom.strength = g.bloom + this.punchV * 0.12 + this.slow * 0.12;
    if (this.q.shafts) {
      _sv.copy(U.uSunW.value).multiplyScalar(400).add(this.camera.position).project(this.camera);
      const edge = Math.max(Math.abs(_sv.x), Math.abs(_sv.y));
      u.uSunUV.value.set(_sv.x * 0.5 + 0.5, _sv.y * 0.5 + 0.5);
      u.uShafts.value = _sv.z < 1 ? (1 - Math.min(1, Math.max(0, (edge - 0.9) / 1.3))) * (1 - g.stars * 0.45) : 0;
      u.uFlare.value = _sv.z < 1 && edge < 1.0 && g.stars < 0.5 ? (1 - edge) * 1.6 : 0;
    } else { u.uShafts.value = 0; u.uFlare.value = 0; }
    this.composer.render(dt);
  }
};
function size0(r) { return r.getSize(_sz); }
