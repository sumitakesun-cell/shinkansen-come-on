/* 速さと脱線の演出。煙・爆発・破片・集中線・風の線・加速の炎をまとめて受け持つ */
(function () {
'use strict';
const T = window.THREE, S = window.Sim, Toon = window.Toon; if (!T) return;
const rnd = (a, b) => a + Math.random() * (b - a), INK = '#141a2c';

/* 4つの絵を横にならべた1枚：もくもく、ギザギザの星、輪、丸 */
function atlas() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.lineJoin = 'round'; x.strokeStyle = INK; x.fillStyle = '#fff';
  const b = [[64, 67, 35], [37, 75, 22], [91, 75, 22], [48, 45, 24], [80, 44, 24]];
  x.lineWidth = 9; for (const e of b) { x.beginPath(); x.arc(e[0], e[1], e[2], 0, 7); x.stroke(); } for (const e of b) { x.beginPath(); x.arc(e[0], e[1], e[2], 0, 7); x.fill(); }
  x.beginPath(); for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r = i % 2 ? 32 : i % 4 ? 46 : 58; x.lineTo(192 + Math.cos(a) * r, 64 + Math.sin(a) * r); } x.closePath(); x.lineWidth = 7; x.stroke(); x.fill();
  x.strokeStyle = '#fff'; x.lineWidth = 7; x.beginPath(); x.arc(320, 64, 56, 0, 7); x.stroke();
  x.beginPath(); x.arc(448, 64, 54, 0, 7); x.fill();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
const PC = { smoke: [0xffffff, 0xd9dde6], water: [0xffffff, 0xbfe9ff], snow: [0xffffff, 0xe6f1ff], star: [0xffe36b, 0xff9fe0], fire: [0xffe14a, 0xffb020, 0xff7a1c, 0xf2431d], soot: [0x565b6b, 0x3c4152, 0x83899a] };
const col = {}; const rgb = h => col[h] || (col[h] = new T.Color(h));

function create(scene) {
  /* ---- 粒（1回の描画でまとめて出す） ---- */
  const N = 240, g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const aP = new T.InstancedBufferAttribute(new Float32Array(N * 4), 4), aC = new T.InstancedBufferAttribute(new Float32Array(N * 4), 4), aR = new T.InstancedBufferAttribute(new Float32Array(N * 2), 2);
  for (const a of [aP, aC, aR]) a.setUsage(T.DynamicDrawUsage); g.setAttribute('aP', aP); g.setAttribute('aC', aC); g.setAttribute('aR', aR); g.instanceCount = 0;
  const cloud = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: atlas() } },
    vertexShader: 'attribute vec4 aP,aC;attribute vec2 aR;varying vec2 u;varying vec4 c;void main(){float s=sin(aR.x),k=cos(aR.x);vec2 q=mat2(k,s,-s,k)*position.xy*aP.w;vec4 m=modelViewMatrix*vec4(aP.xyz,1.);m.xy+=q;gl_Position=projectionMatrix*m;u=vec2((aR.y+(position.x*.5+.5)*.98+.01)*.25,position.y*.5+.5);c=aC;}',
    fragmentShader: 'uniform sampler2D map;varying vec2 u;varying vec4 c;void main(){vec4 t=texture2D(map,u);if(t.a<.02)discard;gl_FragColor=vec4(t.rgb*c.rgb,t.a*c.a);\n#include <colorspace_fragment>\n}' }));
  cloud.frustumCulled = false; cloud.renderOrder = 6; scene.add(cloud);
  const P = Array.from({ length: N }, () => ({ l: 0, p: new T.Vector3(), v: new T.Vector3() })); let pi = 0;
  function add(p, o) {
    const e = P[pi = (pi + 1) % N]; e.p.copy(p); e.v.set(o.vx || 0, o.vy || 0, o.vz || 0); e.g = o.g || 0; e.drag = o.drag || 0; e.s = o.s; e.from = o.from === undefined ? .4 : o.from; e.L = e.l = o.l; e.wait = o.wait || 0;
    e.c = rgb(o.c); e.r = Math.random() * 6; e.w = o.w || 0; e.k = o.k || 0; e.z = o.z || 0; e.a = o.a || 1; return e;
  }
  const q0 = new T.Vector3();
  function puff(p, kind, size, sp) {
    q0.set(p.x + rnd(-2, 2), p.y, p.z + rnd(-2, 2)); const wet = kind === 'water', cs = PC[kind];
    add(q0, { vx: rnd(-.5, .5) * sp, vy: Math.random() * sp * (wet ? 1.3 : .7), vz: rnd(-.5, .5) * sp, g: wet ? 22 : 2, s: size * rnd(.35, .7), l: rnd(.7, 1.2), c: cs[Math.random() * cs.length | 0] });
  }

  /* ---- 破片 ---- */
  const DN = 54, dm = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), Toon.mat(0xffffff), DN), D = Array.from({ length: DN }, () => ({ l: 0, p: new T.Vector3(), v: new T.Vector3(), q: new T.Quaternion(), ax: new T.Vector3(), s: new T.Vector3() })); let di = 0;
  dm.frustumCulled = false; dm.instanceMatrix.setUsage(T.DynamicDrawUsage); const M0 = new T.Matrix4().makeScale(0, 0, 0), M = new T.Matrix4(), Q = new T.Quaternion(); for (let i = 0; i < DN; i++) { dm.setMatrixAt(i, M0); dm.setColorAt(i, rgb(0xffffff)); } Toon.outline(dm, { w: 2.6, max: .4 }); dm.visible = false; scene.add(dm);

  /* 爆発。もとの勢い v を少し残して広がる */
  function boom(p, v, info, big) {
    const bx = v.x * .25, by = v.y * .2, bz = v.z * .25, K = big ? 1.65 : 1.2;
    if (big) { add(p, { s: 23, from: .55, l: .13, c: 0xffffff, k: 1, z: 5 }); add(p, { s: 21, from: .5, l: .26, c: 0xffe14a, k: 1, z: 4, w: 2 }); add(p, { s: 46, from: .15, l: .5, c: 0xffffff, k: 2, z: 1, a: .75 }); }
    for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, u = rnd(-.5, 1), h = Math.sqrt(1 - u * u), w = rnd(8, 30) * K; add(p, { vx: bx + Math.cos(a) * h * w, vy: by + u * w, vz: bz + Math.sin(a) * h * w, drag: 2.6, s: rnd(4, 7.5) * K, from: .45, l: rnd(.6, 1.25), c: PC.fire[Math.random() * 4 | 0], w: rnd(-1, 1), z: 2 }); }
    for (let i = 0; i < 9; i++) { const a = Math.random() * 6.283, w = rnd(4, 14) * K; add(p, { vx: bx + Math.cos(a) * w, vy: by + rnd(4, 15), vz: bz + Math.sin(a) * w, g: -4, drag: 1.4, s: rnd(5, 8.5) * K, from: .4, l: rnd(1.2, 2.1), wait: rnd(.25, .6), c: PC.soot[Math.random() * 3 | 0], w: rnd(-.6, .6), z: 0 }); }
    const cs = [info.main, info.main, info.sub, '#2b303a', '#c9ced8'];
    for (let i = 0; i < 11; i++) { const j = di = (di + 1) % DN, d = D[j], a = Math.random() * 6.283, w = rnd(9, 27); d.l = rnd(1.5, 2.3); d.hit = 0; d.p.copy(p); d.v.set(v.x * .45 + Math.cos(a) * w, by + rnd(3, 25), v.z * .45 + Math.sin(a) * w); d.ax.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); d.w = rnd(5, 14); d.q.setFromAxisAngle(d.ax, rnd(0, 6)); d.s.set(rnd(.8, 2.2), rnd(.2, .7), rnd(1.2, 3.8)); dm.setColorAt(j, rgb(cs[i % 5])); }
    dm.instanceColor.needsUpdate = true;
  }
  /* 加速の衝撃：輪がひとつ広がる */
  function burst(p, v) { add(p, { vx: v.x, vy: v.y, vz: v.z, s: 15, from: .15, l: .45, c: 0x8ff0ff, k: 2, a: .9 }); for (let i = 0; i < 5; i++) add(p, { vx: v.x * .5 + rnd(-9, 9), vy: v.y * .5 + rnd(0, 9), vz: v.z * .5 + rnd(-9, 9), s: rnd(1.2, 2.2), l: rnd(.3, .55), c: 0xdffaff }); }

  const live = [];
  function step(dt, cam, ground, kind) {
    live.length = 0;
    for (const e of P) {
      if (e.l <= 0) continue; if (e.wait > 0) { e.wait -= dt; continue; } if ((e.l -= dt) <= 0) continue;
      e.v.y -= e.g * dt; if (e.drag) e.v.multiplyScalar(Math.exp(-e.drag * dt)); e.p.addScaledVector(e.v, dt); e.r += e.w * dt; e.d = e.p.distanceToSquared(cam.position) - e.z * 2500; live.push(e);
    }
    live.sort((a, b) => b.d - a.d); g.instanceCount = live.length; cloud.visible = live.length > 0;
    live.forEach((e, i) => { const k = 1 - e.l / e.L, u = 1 - (1 - k) * (1 - k); aP.setXYZW(i, e.p.x, e.p.y, e.p.z, e.s * (e.from + (1 - e.from) * u)); aC.setXYZW(i, e.c.r, e.c.g, e.c.b, e.a * Math.min(1, (1 - k) * 2.6)); aR.setXY(i, e.r, e.k); });
    if (live.length) for (const a of [aP, aC, aR]) a.needsUpdate = true;
    let any = false; D.forEach((d, i) => {
      if (d.l <= 0) return; d.l -= dt; if (d.l <= 0) { dm.setMatrixAt(i, M0); any = true; return; } any = true;
      d.v.y -= 30 * dt; d.p.addScaledVector(d.v, dt); d.q.premultiply(Q.setFromAxisAngle(d.ax, d.w * dt));
      if (ground !== null && ground !== undefined && d.p.y < ground + .5 && d.v.y < 0) { if (!d.hit++) puff(d.p, kind, 4, 9); if (kind === 'water') { d.l = 0; dm.setMatrixAt(i, M0); return; } d.p.y = ground + .5; d.v.set(d.v.x * .5, -d.v.y * .35, d.v.z * .5); d.w *= .5; }
      const k = Math.min(1, d.l * 3); M.compose(d.p, d.q, q0.copy(d.s).multiplyScalar(k)); dm.setMatrixAt(i, M);
    });
    dm.visible = any; if (any) dm.instanceMatrix.needsUpdate = true;
  }

  /* ---- 集中線：速いほど濃く、まわりから中央へ。加速中（bo）は、ふちが暗くなり色つきの線が走る ---- */
  const lu = { c: { value: new T.Vector2() }, asp: { value: 1 }, lv: { value: 0 }, bo: { value: 0 }, dim: { value: 1 }, t: { value: 0 }, col: { value: new T.Color() } };
  const lines = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: lu,
    vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `precision highp float;uniform vec2 c;uniform float asp,lv,bo,dim,t;uniform vec3 col;varying vec2 p;
float h(float n){return fract(sin(n*12.9898)*43758.5453);}
float ring(vec2 q,float r,float N,float o,float wd,out float id){float a=atan(q.y,q.x)/6.2831853+.5,f=abs(fract(a*N)-.5);id=floor(a*N);float e=h(id+o),k=t*(.8+e*.6)+e*7.,cy=floor(k),hd=fract(k);
 float on=step(1.-(lv*.6+bo*.12),h(id*3.1+o+mod(cy,64.)*7.7)),head=.3+hd*1.7,len=.4+.6*lv+.3*bo,b=smoothstep(head-len,head-len*.2,r)*(1.-smoothstep(head,head+.05,r)),w=(.13+.3*e)*b*wd;
 return on*(1.-smoothstep(w,w+.06,f))*step(.01,b);}
void main(){vec2 q=(p-c)*vec2(asp,1.);float r=length(q)/length(vec2(asp,1.)),edge=max(abs(p.x),abs(p.y)*.96),v=min(1.,lv+bo*.4),top=smoothstep(-.05,.5,p.y);   // top：画面の上側。空と文字が見えるように弱める

 float m=dim*(1.-.5*top)*smoothstep(mix(.74,.36,v)+.24*top,mix(1.,.86,v)+.12*top,edge)*smoothstep(.16,.42,r),i1,i2,i3;
 float a1=ring(q,r,58.,1.,1.,i1),a2=ring(q,r,101.,37.,1.,i2)*.8,a3=bo>.01?ring(q,r,34.,71.,.8,i3)*bo:0.;
 float a=max(a1,a2)*m*min(1.,.4+lv);vec3 k=col;
 vec3 hot=h(i3*5.3)<.5?vec3(1.,.72,.02):vec3(.98,.12,.42);          // 加速中だけの、黄色と赤むらさきの太い線
 float dark=bo*(.62-.36*top)*smoothstep(.34,1.1,edge)*smoothstep(.1,.5,r);    // ふちを暗くして、線を光らせる
 vec3 base=vec3(.008,.012,.07);float A=dark;vec3 C=base;
 float s1=a3*m*.95;C=mix(C,hot,s1/(s1+A*(1.-s1)+1e-4));A=s1+A*(1.-s1);
 C=mix(C,k,a/(a+A*(1.-a)+1e-4));A=a+A*(1.-a);if(A<.01)discard;gl_FragColor=vec4(C,A*.94);
#include <colorspace_fragment>
}` }));
  lines.frustumCulled = false; lines.renderOrder = 50; lines.visible = false; scene.add(lines);

  /* ---- 風の線：線路のわきを後ろへ流れる ---- */
  const WN = 76, WL = 300, wm = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), WN), W = Array.from({ length: WN }, (_, i) => ({ a: (i + Math.random()) * WL / WN, x: (i % 2 ? 1 : -1) * rnd(11, 21), y: rnd(.3, 9), w: rnd(.09, .24) }));
  // ループに近いほど1。線路の横の線は、ループの中と前後では出さない（宙に浮いて見え、ループの形が分かりにくくなるため）
  const nearLoop = (tk, s, before, after) => { let k = 0; for (const o of tk.loops) { const n = tk.length, q = (((s - o.s0 + before + 70) % n) + n) % n - before - 70, e = q < 0 ? -q - before : q - (o.s1 - o.s0) - after; k = Math.max(k, 1 - S.smooth(e / 70)); } return k; };
  wm.frustumCulled = false; wm.visible = false; wm.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(wm);
  const A = {}, X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), V = new T.Vector3(); let lv = 0, bo = 0, run = 0; const cc = new T.Vector2();
  const COL = { sea: 0xffffff, snow: 0x4f86cc, city: 0xa8ecff, space: 0xe2d4ff };
  /* v＝速さ（m/秒）、soft＝酔いにくさの設定で弱める量 */
  function speed(dt, o) {
    const n = o.v * 3.6, to = o.on ? (S.smooth((n - 110) / 250) * .78 + S.smooth((n - 370) / 100) * .22) * o.soft : 0, tb = o.on && o.boost ? o.soft : 0; bo += (tb - bo) * (1 - Math.exp(-dt * (tb > bo ? 9 : 3))); lv += (to - lv) * (1 - Math.exp(-dt * (to > lv ? 7 : 4)));
    const cl = 1 - nearLoop(o.track, o.s, 90, 20); lines.visible = lv > .02; if (lines.visible) {
      S.sample(o.track, o.s + 160, 0, A); V.set(A.x, A.y, A.z).project(o.cam); const ok = V.z < 1 && Math.abs(V.x) < 1.6 && Math.abs(V.y) < 1.6; cc.set(ok ? S.clamp(V.x, -.5, .5) : 0, ok ? S.clamp(V.y, -.4, .5) : 0);
      lu.c.value.lerp(cc, 1 - Math.exp(-dt * 3)); lu.asp.value = o.cam.aspect; lu.lv.value = lv; lu.dim.value = .3 + .7 * cl; lu.bo.value = bo; lu.t.value = (lu.t.value + dt * (.9 + 1.1 * lv)) % 1000; lu.col.value.set(COL[o.theme] || 0xffffff).lerp(rgb(0xffffff), bo);
    }
    hoops(o); wm.visible = lv * cl > .04; run = (run + o.v * .35 * dt) % (WL * 1000); if (!wm.visible) return;
    wm.material.opacity = Math.min(.92, lv * 1.15) * cl; wm.material.color.set(COL[o.theme] || 0xffffff); const L = 4 + 30 * lv + 16 * bo;
    W.forEach((w, i) => { const d = (((w.a - o.s - run) % WL) + WL) % WL - 100; S.sample(o.track, o.s + d, w.x, A); X.set(-A.rx, -A.ry, -A.rz); Y.set(A.ux, A.uy, A.uz); Z.set(A.tx, A.ty, A.tz); const px = A.x + Y.x * w.y, py = A.y + Y.y * w.y, pz = A.z + Y.z * w.y, c = o.cam.position, ex = c.x - px, ey = c.y - py, ez = c.z - pz, q = S.clamp(ex * Z.x + ey * Z.y + ez * Z.z, -L / 2, L / 2);
      const near = (1 - nearLoop(o.track, o.s + d, 30, 10)) * S.smooth((Math.hypot(ex - Z.x * q, ey - Z.y * q, ez - Z.z * q) - 12) / 6), ww = w.w * near;   // カメラのすぐ前を横切って列車をかくさないように、近い線は消す
      M.makeBasis(X.multiplyScalar(ww), Y.clone().multiplyScalar(ww), Z.multiplyScalar(L)); M.setPosition(px, py, pz); wm.setMatrixAt(i, M); });
    wm.instanceMatrix.needsUpdate = true;
  }

  /* ---- 加速中だけ：光の輪のトンネルをくぐる（コースに固定。1秒に2〜3本） ---- */
  const HN = 6, HG = 58, hg = new T.TorusGeometry(25, .5, 4, 28), hm = new T.InstancedMesh(hg, new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), HN), HC = [0x2fe0ff, 0xffd21f, 0xff4f9a];
  hm.frustumCulled = false; hm.visible = false; hm.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(hm);
  function hoops(o) {
    hm.visible = bo > .03; if (!hm.visible) return; hm.material.opacity = Math.min(.95, bo * 1.1); const k0 = Math.ceil((o.s + 4) / HG);
    for (let i = 0; i < HN; i++) { const k = k0 + i; S.sample(o.track, k * HG, 0, A); X.set(-A.rx, -A.ry, -A.rz); Y.set(A.ux, A.uy, A.uz); Z.set(A.tx, A.ty, A.tz); const g = S.clamp((k * HG - o.s) / 26, .05, 1), far = S.clamp((HN * HG - k * HG + o.s) / 60, .05, 1), z = (.55 + .45 * bo) * Math.min(1, far * 2); M.makeBasis(X.multiplyScalar(z), Y.multiplyScalar(z), Z.multiplyScalar(g)); M.setPosition(A.x + A.ux * 6, A.y + A.uy * 6, A.z + A.uz * 6); hm.setMatrixAt(i, M); hm.setColorAt(i, rgb(HC[((k % 3) + 3) % 3])); }
    hm.instanceMatrix.needsUpdate = true; hm.instanceColor.needsUpdate = true;
  }

  /* ---- 光の帯：速い列車のうしろに残る。ふだんは細く、加速中は太く明るい ---- */
  const TN = 14, trails = Array.from({ length: 4 }, () => {
    const G = new T.BufferGeometry(), p = new Float32Array(TN * 6), u = new Float32Array(TN * 4), I = []; for (let i = 0; i < TN; i++) { u.set([0, i / (TN - 1), 1, i / (TN - 1)], i * 4); if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
    G.setAttribute('position', new T.BufferAttribute(p, 3).setUsage(T.DynamicDrawUsage)); G.setAttribute('uv', new T.BufferAttribute(u, 2)); G.setIndex(I);
    const m = new T.Mesh(G, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { a: { value: 0 }, b: { value: 0 }, t: { value: 0 } },
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float a,b,t;varying vec2 u;void main(){float x=abs(u.x-.5)*2.,f=1.-u.y;
 float lamp=(1.-smoothstep(.1,.2,abs(x-.72)))*f*a;float jag=.62+.2*step(.5,fract(u.y*5.-t*2.))+.1*step(.5,fract(u.y*11.-t*3.));
 float body=(1.-smoothstep(jag*f+.02,jag*f+.1,x))*b,core=(1.-smoothstep(jag*f*.45,jag*f*.45+.08,x))*b;
 vec3 c=mix(vec3(1.,.16,.1),vec3(.02,.62,1.),body);c=mix(c,vec3(.85,1.,1.),core);float A=max(lamp*.9,max(body*.85,core))*min(1.,f*3.);if(A<.01)discard;gl_FragColor=vec4(c,A);
#include <colorspace_fragment>
}` })); m.frustumCulled = false; m.visible = false; m.renderOrder = 5; m.userData.k = 0; scene.add(m); return m; });
  function trail(i, tk, s, off, v, on, show, dt) {
    const m = trails[i], u = m.userData, un = m.material.uniforms; u.k += ((on ? 1 : 0) - u.k) * (1 - Math.exp(-dt * (on ? 10 : 3.5))); const a = S.smooth((v * 3.6 - 150) / 200); m.visible = show && (a > .02 || u.k > .02); if (!m.visible) return;
    un.a.value = a; un.b.value = u.k; un.t.value = (un.t.value + dt * 3) % 100; const L = 6 + 20 * a + 34 * u.k, w = 1.35 + 1 * u.k, p = m.geometry.attributes.position;
    for (let j = 0; j < TN; j++) { S.sample(tk, s - j / (TN - 1) * L, off, A); for (const e of [0, 1]) { const q = e ? w : -w, h = 1; p.setXYZ(j * 2 + e, A.x + A.rx * q + A.ux * h, A.y + A.ry * q + A.uy * h, A.z + A.rz * q + A.uz * h); } } p.needsUpdate = true;
  }

  /* ---- 加速の炎（最後尾から後ろへ）と、鼻先の衝撃波 ---- */
  const shockG = new T.ConeGeometry(5.6, 15, 18, 1, true); shockG.translate(0, -7.5, 0); shockG.rotateX(Math.PI / 2);
  const shockM = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { k: { value: 0 }, t: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float k,t;varying vec2 u;void main(){float y=1.-u.y,b=step(.42,fract(y*2.6-t*2.+.08*sin(u.x*50.)));float a=(.16+.62*b)*k*smoothstep(0.,.12,y)*(1.-smoothstep(.45,1.,y));if(a<.01)discard;gl_FragColor=vec4(mix(vec3(.1,.72,1.),vec3(1.),b),a);
#include <colorspace_fragment>
}` });
  const shock = new T.Mesh(shockG, shockM); shock.visible = false; shock.renderOrder = 7; scene.add(shock);
  function nose(car, len, dt) { shock.visible = bo > .04 && car.visible; if (!shock.visible) return; shockM.uniforms.k.value = bo; shockM.uniforms.t.value = (shockM.uniforms.t.value + dt) % 100; shock.quaternion.copy(car.quaternion); shock.position.set(0, 1.5, len / 2 + 2.6).applyQuaternion(car.quaternion).add(car.position); }
  const cone = (r, l) => { const c = new T.ConeGeometry(r, l, 10, 1, true); c.translate(0, l / 2, 0); c.rotateX(-Math.PI / 2); return c; }, c1 = cone(1.25, 1), c2 = cone(.7, 1);
  const m1 = new T.MeshBasicMaterial({ color: 0x19c8ff, side: T.DoubleSide }), m2 = new T.MeshBasicMaterial({ color: 0xf2feff, side: T.DoubleSide });
  const jets = Array.from({ length: 4 }, () => { const j = new T.Group(); j.add(new T.Mesh(c1, m1), new T.Mesh(c2, m2)); j.children[1].position.z = -.05; j.visible = false; j.userData.k = 0; scene.add(j); return j; });
  function jet(i, car, tail, on, dt) { const j = jets[i], u = j.userData; u.k += ((on ? 1 : 0) - u.k) * (1 - Math.exp(-dt * (on ? 12 : 6))); j.visible = u.k > .06 && car.visible; if (!j.visible) return; j.quaternion.copy(car.quaternion); j.position.set(0, 1.7, -tail).applyQuaternion(car.quaternion).add(car.position); const f = .85 + Math.random() * .3; j.children[0].scale.set(u.k, u.k, 9 * u.k * f); j.children[1].scale.set(u.k, u.k, 5.5 * u.k * f); }

  function clear() { P.forEach(e => e.l = 0); D.forEach((d, i) => { d.l = 0; dm.setMatrixAt(i, M0); }); dm.instanceMatrix.needsUpdate = true; dm.visible = cloud.visible = lines.visible = wm.visible = hm.visible = shock.visible = false; lv = bo = 0; trails.forEach(m => { m.visible = false; m.userData.k = 0; }); jets.forEach(j => { j.visible = false; j.userData.k = 0; }); }
  return { puff, boom, burst, step, speed, jet, trail, nose, clear, get level() { return lv; }, get boost() { return bo; } };
}
window.FX = { create };
})();
