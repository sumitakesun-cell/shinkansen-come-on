/* 線路と景色を作る。景色はコースごとに4種類。
   細かい物は場所ごとに1枚の形へまとめて（Buf / Batch）、描く回数をへらす */
(function () {
'use strict';
const T = THREE, Sm = window.Sim, Toon = window.Toon;
const THEMES = {
  sea:   { sky: [0x1668cf, 0x4db2f2, 0xd4f3fb], fog: 0xbfe6f6, near: 650, far: 2900, sun: 0xfff1d2, sunI: 2.5, hemi: [0xe4f5ff, 0x86b2c4, 1.55], ink: 0x14223f, farInk: 0x3d6f9c, deck: 0xaeb8c1, conc: 0xe9ebe6, cap: 0x2f79c9, rail: 0xf2f7fa, pillar: 0xdfe0da, fallY: 0, splash: 'water' },
  snow:  { sky: [0x2f77c4, 0x86c1ea, 0xfbeadd], fog: 0xdfebf5, near: 520, far: 2700, sun: 0xffeccf, sunI: 2.2, hemi: [0xeaf3ff, 0xa9bedb, 1.7], ink: 0x1c2a48, farInk: 0x5b7fa8, deck: 0x9aa7b5, conc: 0xe3e6ea, cap: 0xd9463c, rail: 0xf2f7fa, pillar: 0xc7ced8, fallY: 0, splash: 'snow' },
  city:  { sky: [0x080b2c, 0x2c2466, 0x9a4f8e], fog: 0x43306e, near: 260, far: 1900, sun: 0xb9c6ff, sunI: 1.7, hemi: [0xb0b0fa, 0x7450a4, 2.1], ink: 0x0b0d26, farInk: 0x14143a, deck: 0x7d86b6, conc: 0x8d93c4, cap: 0x36e0d0, rail: 0xc9d2f5, pillar: 0x787eb0, night: 1, capGlow: 1, fallY: 0, splash: 'smoke' },
  space: { sky: [0x060420, 0x1a1050, 0x4a2288], fog: 0x20124a, near: 1100, far: 4600, sun: 0xffe2c4, sunI: 2.1, hemi: [0xb0a4f5, 0x6d4a98, 1.9], ink: 0x0a0720, farInk: 0x2a1c58, deck: 0xaaa6ee, conc: 0xb2aef4, cap: 0xffc94d, rail: 0xd6d4ff, pillar: 0, night: 1, capGlow: 1, fallY: null, splash: 'star' },
};
const LANE_COL = [0xff5a4e, 0xffd23f, 0x3ddc84, 0x4aa8ff];
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const lerp = (a, b, t) => a + (b - a) * t, clamp = Sm.clamp, smooth = Sm.smooth, TAU = Math.PI * 2;
const rgbC = {}, rgb = h => rgbC[h] || (rgbC[h] = (c => [c.r, c.g, c.b])(new T.Color(h)));
const mixC = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function canvasTex(w, h, draw, rep) { const t = new T.CanvasTexture(canvas(w, h, draw)); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; return t; }

/* ---- 頂点をためる入れ物。面の番号は3つ：塗り（I）、遠くでは省く細部（J）、輪郭線（L） ---- */
class Buf {
  constructor(n) { this.n = 0; this.cap = n || 2048; this.f = new Float32Array(this.cap * 14); this.I = []; this.J = []; this.L = []; }
  v(x, y, z, nx, ny, nz, ax, ay, az, r, g, b, u, v) {
    if (this.n === this.cap) { this.cap *= 2; const f = new Float32Array(this.cap * 14); f.set(this.f); this.f = f; }
    const f = this.f; let o = this.n * 14;
    f[o++] = x; f[o++] = y; f[o++] = z; f[o++] = nx; f[o++] = ny; f[o++] = nz; f[o++] = ax; f[o++] = ay; f[o++] = az; f[o++] = r; f[o++] = g; f[o++] = b; f[o++] = u; f[o] = v;
    return this.n++;
  }
  /* 仕上げ。fill＝塗り、line＝輪郭線（太さなどは lo） */
  mesh(mat, lo) {
    if (!this.n) return null;
    const ib = new T.InterleavedBuffer(this.f.slice(0, this.n * 14), 14), at = (g, k, n, o) => g.setAttribute(k, new T.InterleavedBufferAttribute(ib, n, o));
    const g = new T.BufferGeometry(); at(g, 'position', 3, 0); at(g, 'normal', 3, 3); at(g, 'color', 3, 9); at(g, 'uv', 2, 12); g.setIndex(this.I.concat(this.J)); g.computeBoundingSphere();
    const fill = new T.Mesh(g, mat); let line = null;
    if (lo && this.L.length) { const q = new T.BufferGeometry(); at(q, 'position', 3, 0); at(q, 'normal', 3, 3); at(q, 'aN', 3, 6); q.setIndex(this.L); q.boundingSphere = g.boundingSphere; line = Toon.outline(new T.Mesh(q, mat), lo); }
    return { fill, line, nI: this.I.length, nA: this.I.length + this.J.length, c: g.boundingSphere.center, r: g.boundingSphere.radius };
  }
}

/* ---- 1枚の大きな絵（窓、標識、看板）。色だけの面は「白」、光る面は「光」の場所を使う ---- */
const AS = 1024, REG = { white: [2, 2, 12, 12], glow: [18, 2, 12, 12], arrow: [772, 24, 120, 120], cross: [900, 24, 120, 120], clock: [772, 220, 90, 90], gate: [4, 160, 0, 0] };
const SIGNS = ['ラーメン', 'カラオケ', '喫茶月', 'ゲーム', 'おでん', '本と音'], BOARDS = ['夜空シネマ', 'レール百貨', '光のまち', 'ナイト市場'];
for (let i = 0; i < 4; i++) { REG['lim' + i] = [4 + i * 192, 22, 184, 184]; REG['bd' + i] = [500 + (i % 2) * 260, 322 + (i >> 1) * 94, 252, 86]; }
for (let i = 0; i < 3; i++) REG['st' + i] = [4 + i * 256, 218, 248, 88];
for (let i = 0; i < 6; i++) REG['ne' + i] = [4 + i * 82, 322, 74, 184];
const CW = 16, CH = 20, FCOL = 32, FROW = 25;
function atlas(th, name, limits) {
  const R = rng(77), night = !!th.night, em = canvas(AS, AS, c => { c.fillStyle = '#000'; c.fillRect(0, 0, AS, AS); }), e = em.getContext('2d');
  const both = (c, f) => { f(c); f(e); };
  const cv = canvas(AS, AS, c => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, AS, AS); c.fillStyle = '#000'; c.fillRect(16, 0, 16, 16); e.fillStyle = '#fff'; e.fillRect(16, 0, 16, 16);
    // 制限速度の丸い標識
    limits.forEach((n, i) => both(c, q => { const [x, y, w] = REG['lim' + i], r = w / 2; q.save(); q.translate(x + r, y + r); q.fillStyle = '#e3202b'; q.fillRect(-r - 3, -r - 3, w + 6, w + 6); q.fillStyle = '#fff'; q.beginPath(); q.arc(0, 0, r * .72, 0, 7); q.fill(); q.fillStyle = '#12235e'; q.font = `900 ${n > 99 ? 74 : 92}px "Arial Black",Arial,sans-serif`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(n, 0, 5, r * 1.3); q.restore(); }));
    both(c, q => { const [x, y, w] = REG.arrow; q.fillStyle = '#ffd400'; q.fillRect(x - 3, y - 3, w + 6, w + 6); q.strokeStyle = '#16161c'; q.lineWidth = 27; q.beginPath(); q.moveTo(x + 36, y + 12); q.lineTo(x + 82, y + 60); q.lineTo(x + 36, y + 108); q.stroke(); q.lineWidth = 6; q.strokeRect(x + 3, y + 3, w - 6, w - 6); });
    { const [x, y, w] = REG.cross; c.save(); c.translate(x + w / 2, y + w / 2); c.fillStyle = '#ffd21f'; c.fillRect(-64, -64, 128, 128); c.restore(); }
    { const [x, y, w] = REG.clock; both(c, q => { q.fillStyle = '#fff'; q.fillRect(x, y, w, w); q.strokeStyle = '#1b2745'; q.lineWidth = 7; q.beginPath(); q.moveTo(x + 45, y + 45); q.lineTo(x + 45, y + 13); q.moveTo(x + 45, y + 45); q.lineTo(x + 66, y + 57); q.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; q.fillStyle = '#1b2745'; q.fillRect(x + 43 + Math.cos(a) * 38, y + 43 + Math.sin(a) * 38, 4, 4); } }); }
    // 駅名の板
    [['スタート', 'START'], ['ようこそ', 'スタート駅'], ['のりば', 'ひだり  みぎ']].forEach((s, i) => { const [x, y, w, h] = REG['st' + i]; const f = q => { q.fillStyle = '#fff'; q.fillRect(x, y, w, h); q.fillStyle = '#1d5fb8'; q.fillRect(x, y + 60, w, 10); q.fillStyle = '#ff8a2a'; q.fillRect(x + w / 2 - 8, y + 60, 16, 10); q.fillStyle = '#14213f'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '900 40px sans-serif'; q.fillText(s[0], x + w / 2, y + 30); q.font = '700 14px sans-serif'; q.fillText(s[1], x + w / 2, y + 79); }; f(c); if (night) f(e); });
    // 看板
    const NC = [['#ff3f8f', '#fff'], ['#12c7e8', '#fff'], ['#ffb52e', '#40200a'], ['#7a52ff', '#fff'], ['#ff5a35', '#fff6c8'], ['#1fc98a', '#06301f']];
    SIGNS.forEach((s, i) => { const [x, y, w, h] = REG['ne' + i]; const f = q => { q.fillStyle = NC[i][0]; q.fillRect(x - 3, y - 3, w + 6, h + 6); q.strokeStyle = NC[i][1]; q.lineWidth = 4; q.strokeRect(x + 5, y + 5, w - 10, h - 10); q.fillStyle = NC[i][1]; q.textAlign = 'center'; q.textBaseline = 'middle'; const l = [...s], p = (h - 24) / l.length; q.font = `900 ${Math.min(46, p)}px sans-serif`; l.forEach((k, j) => { q.save(); q.translate(x + w / 2, y + 12 + p * (j + .5)); if (k === 'ー') q.rotate(Math.PI / 2); q.fillText(k, 0, 0); q.restore(); }); }; f(c); if (night) f(e); });
    BOARDS.forEach((s, i) => { const [x, y, w, h] = REG['bd' + i]; const f = q => { const g = q.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, ['#2036c9', '#d42f73', '#0f8f86', '#c9461f'][i]); g.addColorStop(1, ['#e13fae', '#ffb347', '#a8ff78', '#ffd84a'][i]); q.fillStyle = g; q.fillRect(x - 2, y - 2, w + 4, h + 4); q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '900 42px sans-serif'; q.lineWidth = 7; q.strokeStyle = 'rgba(20,10,60,.75)'; q.strokeText(s, x + w / 2, y + h / 2); q.fillText(s, x + w / 2, y + h / 2); }; f(c); if (night) f(e); });
    // 窓。左＝ひとつずつの窓、右＝横に長い窓
    for (let k = 0; k < 2; k++) for (let j = 0; j < FROW; j++) {
      const rowLit = R() < .18;
      for (let i = 0; i < FCOL; i++) {
        const x = k * 512 + i * CW, y = 512 + j * CH, v = R();
        c.fillStyle = night ? (k ? '#4a4f86' : '#5a5890') : '#ffffff'; c.fillRect(x, y, CW, CH);
        c.fillStyle = night ? '#3a3e70' : (k ? '#c9d3da' : '#dfe3e4'); c.fillRect(x, y + CH - 3, CW, 3);
        const wx = k ? x : x + 3, ww = k ? CW - 1 : 10, wy = y + 4, wh = 11;
        if (!night) { c.fillStyle = v < .5 ? '#5f8fb5' : v < .8 ? '#7fb0cf' : '#47749c'; c.fillRect(wx, wy, ww, wh); c.fillStyle = 'rgba(235,250,255,.75)'; c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx + 5, wy); c.lineTo(wx, wy + 6); c.fill(); }
        else { const lit = v < (rowLit ? .95 : k ? .34 : .44); c.fillStyle = lit ? '#806040' : '#1d2350'; c.fillRect(wx, wy, ww, wh); if (lit) { const h = R(); e.fillStyle = h < .62 ? '#ffcf7a' : h < .84 ? '#fff0c8' : h < .94 ? '#9fdcff' : '#ff9a7a'; e.fillRect(wx, wy, ww, wh); if (R() < .3) { e.fillStyle = 'rgba(60,30,40,.6)'; e.fillRect(wx, wy + 6, ww * .5, wh - 6); } } }
      }
    }
  });
  const mk = c => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
  return { map: mk(cv), emissiveMap: mk(em) };
}
/* 絵と頂点の色をかけあわせる塗り。光る所は頂点の色で光る */
function paintMat(tex, extra) {
  const m = Toon.mat(0xffffff, Object.assign({ vertexColors: true, emissive: 0xffffff }, tex));
  m.onBeforeCompile = s => { if (extra) extra(s); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor;'); };
  m.customProgramCacheKey = () => 'paint' + (extra ? 'F' : ''); return m;
}

/* ---- 部品の形。底が y=0、大きさ1 ---- */
const GEO = {};
function base(name, g, o) {
  o = o || {}; const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, c = p.count, a = new Float32Array(c * 3), map = new Map(), key = i => (Math.round(p.getX(i) * 300) + 900) * 4e6 + (Math.round(p.getY(i) * 300) + 900) * 2e3 + Math.round(p.getZ(i) * 300) + 900;
  for (let i = 0; i < c; i++) { const k = key(i); let e = map.get(k); if (!e) map.set(k, e = [0, 0, 0, []]); const v = [n.getX(i), n.getY(i), n.getZ(i)]; if (e[3].some(q => q[0] * v[0] + q[1] * v[1] + q[2] * v[2] > .995)) continue; e[3].push(v); e[0] += v[0]; e[1] += v[1]; e[2] += v[2]; }
  for (let i = 0; i < c; i++) { const e = map.get(key(i)), l = Math.hypot(e[0], e[1], e[2]) || 1; a[i * 3] = e[0] / l; a[i * 3 + 1] = e[1] / l; a[i * 3 + 2] = e[2] / l; }
  let ix = g.index ? Array.from(g.index.array) : Array.from({ length: c }, (_, i) => i);
  { const k = [], X = i => [p.getX(i), p.getY(i), p.getZ(i)]; for (let i = 0; i < ix.length; i += 3) { const [A, B, C] = [X(ix[i]), X(ix[i + 1]), X(ix[i + 2])], u = B.map((e, j) => e - A[j]), v = C.map((e, j) => e - A[j]), y = u[2] * v[0] - u[0] * v[2], l = Math.hypot(u[1] * v[2] - u[2] * v[1], y, u[0] * v[1] - u[1] * v[0]); if (l < 1e-6 || (o.open && y / l < -.99)) continue; k.push(ix[i], ix[i + 1], ix[i + 2]); } ix = k; }   // つぶれた面と、（open なら）底の面を省く
  GEO[name] = { c, p: p.array, n: n.array, a, u: uv ? uv.array : null, i: ix, col: g.attributes.color ? g.attributes.color.array : null, flat: o.flat }; g.dispose(); return GEO[name];
}
function initGeo() {
  if (GEO.box) return;
  const up = g => { g.translate(0, .5, 0); return g; }, B = () => up(new T.BoxGeometry(1, 1, 1));
  base('box', B()); { const g = B(), ix = Array.from(g.index.array); ix.splice(18, 6); g.setIndex(ix); base('obox', g); }   // obox＝底のない箱
  const trap = (name, kx, kz) => { const g = B().toNonIndexed(), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > .5) { p.setX(i, p.getX(i) * kx); p.setZ(i, p.getZ(i) * kz); } g.computeVertexNormals(); base(name, g, { open: name === 'hip' }); };
  trap('trap', .7, .7); trap('capb', 1.9, 1.25); trap('hip', .45, .7); trap('spire', .22, .22); trap('hull', 1.35, 1.12);
  { const g = B().toNonIndexed(), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > .5) p.setX(i, 0); g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (!isFinite(n.getX(i)) || Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < .5) n.setXYZ(i, 0, 1, 0); base('gable', g, { open: 1 }); }
  base('cyl', up(new T.CylinderGeometry(1, 1, 1, 10))); base('cyl20', up(new T.CylinderGeometry(1, 1, 1, 24))); base('taper', up(new T.CylinderGeometry(.62, 1, 1, 12)));
  base('cone', up(new T.ConeGeometry(1, 1, 6, 1, true))); base('frus', up(new T.CylinderGeometry(.5, 1, 1, 6, 1, true)));
  base('ball', new T.SphereGeometry(1, 7, 4)); base('head', new T.SphereGeometry(1, 6, 4)); base('body', up(new T.CylinderGeometry(.62, 1, 1, 6))); base('bush', new T.SphereGeometry(1, 6, 4));
  { const g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .2 * Math.sin(x * 5 + y * 3) * Math.cos(z * 4 + x * 2); p.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); base('rock', g); }
  base('quad', (() => { const g = new T.PlaneGeometry(1, 1); g.rotateY(Math.PI); g.translate(0, .5, 0); return g; })()); base('flat', (() => { const g = new T.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; })());
  base('disc', (() => { const g = new T.CircleGeometry(1, 28); g.rotateY(Math.PI); return g; })());
  base('dome', new T.SphereGeometry(1, 16, 7, 0, TAU, 0, Math.PI / 2));
}
/* 部品を組み合わせて1つの模型にする。色が null の所は置くときに色を決める */
function model(parts) {
  const P = [], N = [], A = [], U = [], C = [], K = [], I = [], J = [], L = [], e = new T.Euler(), m = new T.Matrix4(), v = new T.Vector3(); let n = 0;
  for (const [gn, x, y, z, sx, sy, sz, col, o0] of parts) {
    const g = GEO[gn], o = o0 || {}, r = REG[o.reg || (o.glow ? 'glow' : 'white')], tex = !!o.reg, cc = col === null ? [1, 1, 1] : rgb(col); m.makeRotationFromEuler(e.set(o.rx || 0, o.ry || 0, o.rz || 0));
    for (let i = 0; i < g.c; i++) {
      v.set(g.p[i * 3] * sx, g.p[i * 3 + 1] * sy, g.p[i * 3 + 2] * sz).applyMatrix4(m); P.push(v.x + x, v.y + y, v.z + z);
      v.set(g.n[i * 3] / sx, g.n[i * 3 + 1] / sy, g.n[i * 3 + 2] / sz).applyMatrix4(m).normalize(); N.push(v.x, v.y, v.z);
      v.set(g.a[i * 3], g.a[i * 3 + 1], g.a[i * 3 + 2]).applyMatrix4(m); A.push(v.x, v.y, v.z);
      let u = tex ? g.u[i * 2] : .5; const w = tex ? g.u[i * 2 + 1] : .5; if (o.flip) u = 1 - u;
      U.push((r[0] + u * r[2]) / AS, 1 - (r[1] + (1 - w) * r[3]) / AS);
      if (g.col) C.push(g.col[i * 3] * cc[0], g.col[i * 3 + 1] * cc[1], g.col[i * 3 + 2] * cc[2]); else C.push(cc[0], cc[1], cc[2]); K.push(col === null ? 1 : 0);
    }
    const nl = o.nl || o.glow || o.reg || gn === 'quad' || gn === 'flat' || gn === 'disc';
    for (const i of g.i) { (o.d ? J : I).push(i + n); if (!nl) L.push(i + n); } n += g.c;
  }
  return { n, P, N, A, U, C, K, I, J, L };
}
/* 模型を置く。o：ry＝向き、fr＝線路の向き[左,上,前]、s＝大きさ、c＝色 */
function put(b, m, x, y, z, o) {
  o = o || {}; const s = o.s || 1, sx = s.length ? s[0] : s, sy = s.length ? s[1] : s, sz = s.length ? s[2] : s, t = o.c === undefined ? [1, 1, 1] : o.c.length ? o.c : rgb(o.c), q = b.n; let a, u, f;
  const co = Math.cos(o.ry || 0), si = Math.sin(o.ry || 0);
  if (o.fr) { const [A, B, C] = o.fr; a = [A[0] * co - C[0] * si, A[1] * co - C[1] * si, A[2] * co - C[2] * si]; u = B; f = [A[0] * si + C[0] * co, A[1] * si + C[1] * co, A[2] * si + C[2] * co]; } else { a = [co, 0, -si]; u = [0, 1, 0]; f = [si, 0, co]; }
  const { P, N, A, U, C, K } = m;
  for (let i = 0, j = 0; i < m.n; i++, j += 3) {
    const px = P[j] * sx, py = P[j + 1] * sy, pz = P[j + 2] * sz; let nx = N[j] / sx, ny = N[j + 1] / sy, nz = N[j + 2] / sz; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const ax = A[j], ay = A[j + 1], az = A[j + 2], k = K[i];
    b.v(x + a[0] * px + u[0] * py + f[0] * pz, y + a[1] * px + u[1] * py + f[1] * pz, z + a[2] * px + u[2] * py + f[2] * pz,
      a[0] * nx + u[0] * ny + f[0] * nz, a[1] * nx + u[1] * ny + f[1] * nz, a[2] * nx + u[2] * ny + f[2] * nz,
      a[0] * ax + u[0] * ay + f[0] * az, a[1] * ax + u[1] * ay + f[1] * az, a[2] * ax + u[2] * ay + f[2] * az,
      k ? C[j] * t[0] : C[j], k ? C[j + 1] * t[1] : C[j + 1], k ? C[j + 2] * t[2] : C[j + 2], U[i * 2], U[i * 2 + 1]);
  }
  const bi = o.det ? b.J : b.I; for (const i of m.I) bi.push(i + q); for (const i of m.J) b.J.push(i + q); if (!o.nl) for (const i of m.L) b.L.push(i + q);
}
/* 窓のあるビル。窓の大きさが、どのビルでもそろうように絵を割りつける */
function tower(b, x, y, z, ry, w, h, d, tint, style, R, roof) {
  const c = rgb(tint), rf = rgb(roof), co = Math.cos(ry), si = Math.sin(ry), W = u => u / AS, wu = REG.white, wx = (wu[0] + 6) / AS, wv = 1 - 8 / AS, q = Math.SQRT1_2;
  const rows = clamp(Math.round(h / 3.7), 1, FROW), r0 = Math.floor(R() * (FROW - rows + 1)), v0 = 1 - (512 + (r0 + rows) * CH) / AS, v1 = 1 - (512 + r0 * CH) / AS;
  const pt = (lx, ly, lz, nx, ny, nz, u, v, k) => b.v(x + co * lx + si * lz, y + ly, z - si * lx + co * lz, co * nx + si * nz, ny, -si * nx + co * nz, (co * Math.sign(lx) + si * Math.sign(lz)) * q, ly ? .5 : 0, (-si * Math.sign(lx) + co * Math.sign(lz)) * q, k[0], k[1], k[2], u, v);
  for (const [nx, nz, len] of [[1, 0, d], [-1, 0, d], [0, 1, w], [0, -1, w]]) {
    const cols = clamp(Math.round(len / 3.4), 1, FCOL), c0 = Math.floor(R() * (FCOL - cols + 1)), u0 = W(style * 512 + c0 * CW), u1 = W(style * 512 + (c0 + cols) * CW), hx = w / 2, hz = d / 2;
    const A = nx ? [nx * hx, nx * hz] : [-nz * hx, nz * hz], B = nx ? [nx * hx, -nx * hz] : [nz * hx, nz * hz];
    const i = pt(A[0], 0, A[1], nx, 0, nz, u0, v0, c); pt(B[0], 0, B[1], nx, 0, nz, u1, v0, c); pt(A[0], h, A[1], nx, 0, nz, u0, v1, c); pt(B[0], h, B[1], nx, 0, nz, u1, v1, c);
    b.I.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); b.L.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  }
  const i = pt(-w / 2, h, d / 2, 0, 1, 0, wx, wv, rf); pt(w / 2, h, d / 2, 0, 1, 0, wx, wv, rf); pt(-w / 2, h, -d / 2, 0, 1, 0, wx, wv, rf); pt(w / 2, h, -d / 2, 0, 1, 0, wx, wv, rf);
  b.I.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); b.L.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
}
/* 2点を結ぶ角材。ケーブルや斜めの骨組みに */
function beam(b, a, c, w, h, col, o) {
  const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], l = Math.hypot(...d) || 1, f = d.map(e => e / l); let x = [f[2], 0, -f[0]]; const k = Math.hypot(...x); x = k < 1e-3 ? [1, 0, 0] : x.map(e => e / k);
  const u = [f[1] * x[2] - f[2] * x[1], f[2] * x[0] - f[0] * x[2], f[0] * x[1] - f[1] * x[0]];
  put(b, o && o.glow ? M.gbar : M.bar, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, { fr: [x, u, f], s: [w, h, l], c: col, nl: o && o.nl });
}
class Batch {
  constructor(size) { this.size = size; this.m = new Map(); }
  key(k) { let b = this.m.get(k); if (!b) this.m.set(k, b = new Buf()); return b; }
  at(x, z) { return this.key(Math.floor(x / this.size) + ',' + Math.floor(z / this.size)); }
}

let M = null;       // 模型の一覧
function initModels() {
  if (M) return; initGeo();
  const D = 0x2b3142;
  M = {
    cont: model([['obox', 0, 0, 0, 1, 1, 1, null]]),
    bar: model([['box', 0, -.5, 0, 1, 1, 1, null]]), gbar: model([['box', 0, -.5, 0, 1, 1, 1, null, { glow: 1 }]]), box: model([['box', 0, 0, 0, 1, 1, 1, null]]), gbox: model([['box', 0, 0, 0, 1, 1, 1, null, { glow: 1 }]]), trap: model([['trap', 0, 0, 0, 1, 1, 1, null]]), capb: model([['capb', 0, 0, 0, 1, 1, 1, null]]),
    cyl: model([['cyl', 0, 0, 0, 1, 1, 1, null]]), cyl20: model([['cyl20', 0, 0, 0, 1, 1, 1, null]]), taper: model([['taper', 0, 0, 0, 1, 1, 1, null]]), ball: model([['ball', 0, 0, 0, 1, 1, 1, null]]), rock: model([['rock', 0, 0, 0, 1, 1, 1, null]]), dome: model([['dome', 0, 0, 0, 1, 1, 1, null]]), gable: model([['gable', 0, 0, 0, 1, 1, 1, null]]), flat: model([['flat', 0, 0, 0, 1, 1, 1, null]]), gflat: model([['flat', 0, 0, 0, 1, 1, 1, null, { glow: 1 }]]),
    // 街の家：かわら屋根、ひさし、窓、戸
    houseA: model([['obox', 0, 0, 0, 10, 5.4, 8.4, null], ['gable', 0, 5.2, 0, 11.6, 3.6, 10, 0x4a6a8c], ['obox', 0, 2.6, -4.6, 9, .3, 1.4, 0x4a6a8c, { nl: 1, d: 1 }], ['quad', -2.4, 3.3, -4.26, 2.4, 1.5, 1, 0x86c4e2, { d: 1, nl: 1 }], ['quad', 2.4, 3.3, -4.26, 2.4, 1.5, 1, 0x86c4e2, { d: 1 }], ['quad', 2.6, .1, -4.26, 1.6, 2.3, 1, 0x7b4d33, { d: 1 }], ['quad', -2, .5, -4.26, 3.6, 1.8, 1, 0x6aa9cc, { d: 1 }], ['quad', 0, 2.8, 4.26, 3, 1.7, 1, 0x86c4e2, { d: 1, ry: Math.PI }]]),
    houseB: model([['obox', 0, 0, 0, 9, 3.4, 11, null], ['obox', -1, 3.2, .8, 6.4, 3, 7.6, null], ['hip', 0, 3.2, 0, 10.6, 1.5, 12.6, 0xb8573f], ['hip', -1, 6, .8, 7.8, 2, 9, 0xb8573f], ['quad', -1, 4.2, -3.06, 3.6, 1.3, 1, 0x7fbede, { d: 1 }], ['quad', 1.6, .2, -5.56, 1.6, 2.2, 1, 0x5b3b2b, { d: 1 }], ['quad', -2, .8, -5.56, 3, 1.5, 1, 0x7fbede, { d: 1 }]]),
    bush: model([['bush', 0, 5, 0, 3.4, 3.2, 3.2, null]]),
    broad: model([['box', 0, 0, 0, .9, 3.4, .9, 0x7a5638, { nl: 1, d: 1 }], ['ball', 0, 5, 0, 3.1, 2.7, 3.1, null], ['ball', 1.2, 6.9, .5, 2, 1.8, 2, null]]),
    pineJ: model([['box', 0, 0, 0, .8, 5, .8, 0x7a5638, { nl: 1, d: 1 }], ['ball', 0, 5, 0, 3, 1.1, 2.4, null], ['ball', .8, 6.9, 0, 2.1, .9, 1.8, null]]),
    // 雪をかぶった針葉樹
    fir: model([['box', 0, 0, 0, .9, 2.4, .9, 0x6b4a35, { nl: 1, d: 1 }], ['cone', 0, 1.8, 0, 3.6, 5.2, 3.6, null], ['cone', 0, 4.6, 0, 2.9, 4.8, 2.9, null], ['cone', 0, 7.4, 0, 2.1, 4.6, 2.1, null], ['cone', 0, 9.7, 0, 1.12, 2.4, 1.12, 0xffffff, { nl: 1 }], ['frus', 0, 5.6, 0, 2.42, 1.9, 2.42, 0xffffff, { nl: 1 }], ['frus', 0, 2.9, 0, 2.98, 1.9, 2.98, 0xf4f9ff, { nl: 1, d: 1 }]]),
    // 合掌造り風の家
    gassho: model([['obox', 0, 0, 0, 11, 3.6, 15, 0x8a5f43], ['gable', 0, 3.2, 0, 15, 12.5, 16.4, 0x9b7350], ['gable', 0, 3.9, 0, 15.6, 12.9, 14.6, 0xfbfdff], ['quad', -2.6, 1, -7.56, 2.2, 1.9, 1, 0xffd98a, { glow: 1 }], ['quad', 2.6, 1, -7.56, 2.2, 1.9, 1, 0xffd98a, { glow: 1 }], ['quad', 0, 5.6, -8.26, 3.4, 1.9, 1, 0xffd98a, { glow: 1 }], ['quad', 0, 9.6, -8.26, 1.6, 1.6, 1, 0xffd98a, { glow: 1 }], ['quad', 0, 5.6, 8.26, 3.4, 1.9, 1, 0xffd98a, { glow: 1, ry: Math.PI }], ['quad', -5.56, 1, 0, 6, 1.7, 1, 0xffd98a, { glow: 1, ry: Math.PI / 2 }], ['quad', 5.56, 1, 0, 6, 1.7, 1, 0xffd98a, { glow: 1, ry: -Math.PI / 2 }]]),
    // 港のクレーン
    crane: model([...[-9, 9].flatMap(x => [-10, 10].map(z => ['box', x, 0, z, 1.8, 34, 1.8, null])), ['box', 0, 14, -10, 18, 1.6, 1.4, null], ['box', 0, 14, 10, 18, 1.6, 1.4, null], ['box', -9, 21, 0, 1.4, 1.4, 20, null], ['box', 9, 21, 0, 1.4, 1.4, 20, null], ['box', 0, 33, -22, 5, 2.6, 92, null], ['box', 0, 35.6, 8, 9, 6, 13, 0xf5f7f9], ['box', 0, 33, -9, 2, 23, 2, null], ['box', 0, 45, -35, .7, .7, 53, null, { rx: -.33 }], ['box', 0, 44, 8, .7, .7, 36, null, { rx: .5 }], ['box', 0, 29.4, -30, 4, 3.4, 4.6, 0x35506e], ['box', 0, 14, -30, .4, 16, .4, D, { nl: 1 }], ['box', 0, 11, -30, 4, 3, 10.5, 0xf0a93a]]),
    ship: model([['hull', 0, -1, 0, 13, 7, 60, null], ['obox', 0, -.6, 0, 13.6, 1.2, 60.6, 0xb7392f, { nl: 1 }], ['obox', 0, 6, 25, 14, 13, 9, 0xfafbfb], ['obox', 0, 14.5, 23, 17, 2.4, 5, 0xfafbfb], ['quad', 0, 15, 20.4, 15, 1.4, 1, 0x35506e], ['cyl', 0, 18, 27, 2, 6, 2, 0xf08a2c], ...[-22, -11, 0, 11].flatMap((z, i) => [['obox', -3.4, 6, z, 6.2, 5 + (i * 7 % 3) * 2.5, 10, [0xd8493f, 0x2b7fc4, 0xf0a93a, 0x3b9c74][i]], ['obox', 3.4, 6, z, 6.2, 5 + (i * 5 % 3) * 2.5, 10, [0xf0a93a, 0xe9edf0, 0xd8493f, 0x2b7fc4][i]]])]),
    ferry: model([['hull', 0, -1, 0, 11, 6, 44, 0xffffff], ['obox', 0, .8, 0, 14, 1.2, 47, null, { nl: 1 }], ['obox', 0, 5, 3, 12, 4, 34, 0xffffff], ['obox', 0, 9, 1, 10, 3.4, 24, 0xffffff], ['obox', 0, 6, 3, 12.3, 1.5, 32, 0x4b7ea6, { nl: 1 }], ['obox', 0, 10, 1, 10.3, 1.4, 22, 0x4b7ea6, { nl: 1 }], ['cyl', 0, 12, 6, 2, 5, 2.6, null]]),
    boat: model([['hull', 0, -.5, 0, 3.6, 2.4, 11, 0xffffff], ['obox', 0, .9, 0, 5, .5, 12.6, null, { nl: 1 }], ['obox', 0, 1.8, 2, 3, 2.6, 3.6, 0xf7fafb], ['cyl', 0, 1.8, -2, .14, 6, .14, D, { nl: 1 }]]),
    sail: model([['hull', 0, -.4, 0, 2.6, 1.8, 9, 0xffffff], ['cyl', 0, 1, 0, .14, 13, .14, D, { nl: 1 }], ['gable', 0, 2.2, 2.2, .3, 10, 4.4, null]]),
    light: model([['cyl20', 0, -1, 0, 6, 3.4, 6, 0xc9ccc8], ['taper', 0, 2.4, 0, 3, 19, 3, 0xffffff], ['cyl', 0, 7, 0, 2.72, 3.4, 2.72, null], ['cyl', 0, 14.4, 0, 2.25, 3.4, 2.25, null], ['cyl', 0, 21.2, 0, 2.6, .8, 2.6, null], ['cyl', 0, 22, 0, 1.4, 2.6, 1.4, 0xfff2a8, { glow: 1 }], ['cone', 0, 24.4, 0, 2.2, 2, 2.2, null]]),
    pole: model([['cyl', 0, 0, 0, .3, 10, .3, 0x9a8f84], ['box', 0, 8.6, 0, 3.4, .3, .3, 0x6d6a68], ['box', 0, 7.4, 0, 2.6, .3, .3, 0x6d6a68], ['cyl', .8, 5.8, 0, .5, 1.3, .5, 0xb9bdc0]]),
    lamp: model([['cyl', 0, 0, 0, .16, 7, .16, 0x60668c, { nl: 1 }], ['box', 0, 7, -1, .3, .24, 2.4, 0x60668c, { nl: 1 }], ['box', 0, 6.7, -1.7, .7, .36, 1.2, 0xffe9b0, { glow: 1 }]]),
    torii: model([['cyl', -4, 0, 0, .6, 9, .6, 0xe2452f], ['cyl', 4, 0, 0, .6, 9, .6, 0xe2452f], ['box', 0, 6.4, 0, 9.6, .8, .7, 0xe2452f], ['box', 0, 8.7, 0, 12.4, 1.1, 1.3, 0xe2452f], ['box', 0, 9.7, 0, 13.4, .6, 1.7, 0x2b2b35]]),
    // 踏切：しましまの棒、×の板、赤い目
    xing: model([['cyl', 0, 0, 0, .25, 6.4, .25, 0xffd21f], ['box', 0, 5.6, -.4, 3, .55, .2, 0xffd21f, { rz: .7 }], ['box', 0, 5.6, -.5, 3, .55, .2, 0xffd21f, { rz: -.7 }], ['box', 0, 3.4, -.3, 2.6, .9, .4, 0x20222e], ['ball', -.8, 3.85, -.6, .42, .42, .2, 0xff3a2e, { glow: 1 }], ['ball', .8, 3.85, -.6, .42, .42, .2, 0xff3a2e, { glow: 1 }], ...[0, 1, 2, 3, 4, 5].map(i => ['box', .6 + i * 1.6, 1.3 + i * .9, .3, 1.7, .32, .32, i % 2 ? 0x20222e : 0xffd21f, { rz: .5 }])]),
    human: model([['body', 0, 0, 0, .42, 1.25, .34, null, { nl: 1 }], ['head', 0, 1.5, 0, .3, .33, .3, 0xffd9b8, { nl: 1 }], ['head', 0, 1.62, .05, .33, .3, .33, 0x3a2b2b, { nl: 1 }]]),
    // ローカル電車
    local: model([['box', 0, .9, 0, 2.8, 2.7, 18, 0xfff4dc], ['box', 0, .9, 0, 2.9, .9, 18.1, 0xe0503c, { nl: 1 }], ['box', 0, 2.1, 0, 2.86, .9, 16.6, 0x3d5a78, { nl: 1 }], ['box', 0, 3.6, 0, 2.5, .3, 17.6, 0x9aa7b0], ['box', 0, .2, 0, 2.2, .7, 15, D]]),
    // スキー場のリフトの柱といす
    lift: model([['taper', 0, 0, 0, .8, 14, .8, 0x7a8ca0], ['box', 0, 13.4, 0, 9, .8, .8, 0x7a8ca0], ['box', -4, 12.9, 0, .8, .7, 3, 0xe0503c], ['box', 4, 12.9, 0, .8, .7, 3, 0xe0503c]]),
    chair: model([['box', 0, -3.4, 0, .14, 3.4, .14, 0x40506a, { nl: 1 }], ['box', 0, -3.8, 0, 2.6, .3, 1, 0xe0503c], ['box', 0, -3.6, .5, 2.6, 1.2, .2, 0xe0503c]]),
    // 線路ぎわ
    mast: model([['box', 0, -1.2, 0, .42, 9.8, .42, 0xd3dae0], ['box', 0, -1.4, 0, 1, 1.6, 1.1, 0xb9bec2]]),
    stub: model([['box', 0, -.2, 0, .34, 1.3, .3, 0xf2f2f2, { nl: 1 }], ['box', 0, .55, 0, .4, .35, .34, 0xe8323a]]),
    guard: model([0, 1, 2, 3, 4].map(i => ['box', 0, 0, i * 1.4 + .7, .26, .75, 1.4, i % 2 ? 0xffffff : 0xe8323a])),
    arrowR: model([['box', 0, 0, .14, 5.2, 5.2, .24, 0x23252f], ['quad', 0, .1, 0, 5, 5, 1, 0xffffff, { reg: 'arrow' }], ['box', -1.6, -3.4, .4, .3, 3.6, .3, 0x6c7684], ['box', 1.6, -3.4, .4, .3, 3.6, .3, 0x6c7684]]),
    arrowL: model([['box', 0, 0, .14, 5.2, 5.2, .24, 0x23252f], ['quad', 0, .1, 0, 5, 5, 1, 0xffffff, { reg: 'arrow', flip: 1 }], ['box', -1.6, -3.4, .4, .3, 3.6, .3, 0x6c7684], ['box', 1.6, -3.4, .4, .3, 3.6, .3, 0x6c7684]]),
    // ホーム1こま（長さ12m）。x＋は線路と反対がわ
    plat: model([['box', 4.4, -1.4, 0, 8.6, 2.7, 12, 0xd9d6cc], ['box', .5, 1.3, 0, .8, .05, 12, 0xffd21f, { nl: 1 }], ['box', 4.4, 1.28, 0, 8.4, .04, 12, 0xeeeae0, { nl: 1 }], ['box', 8.5, 1.3, 0, .3, 3.2, 12, 0xf3f1ea], ['quad', 8.3, 2.1, 0, 9.4, 1.7, 1, 0x8fcbe6, { ry: Math.PI / 2 }], ['box', 5.4, 1.3, 0, .5, 5, .5, 0xffffff], ['box', 4.9, 6.2, 0, 8.6, .4, 12, null], ['box', .75, 5.9, 0, .4, .9, 12, 0xffffff], ['box', 3.4, 5.9, 0, .3, .1, 9, 0xfffbe2, { glow: 1 }]]),
    bench: model([['box', 0, .5, 0, .9, .2, 3, 0x3d8fd0], ['box', .4, .7, 0, .16, .8, 3, 0x3d8fd0]]),
    vend: model([['box', 0, 0, 0, 1, 2.1, 1.3, null], ['quad', -.52, 1, 0, 1, .8, 1, 0xf4fbff, { ry: Math.PI / 2, glow: 1 }]]),
    satel: model([['cyl', 0, -4, 0, 2.4, 8, 2.4, 0xe8e2ff], ['box', 10, -2, 0, 14, 4.4, .3, 0x4f7cff], ['box', -10, -2, 0, 14, 4.4, .3, 0x4f7cff], ['cone', 0, 4, 0, 3.4, 2, 3.4, 0xffc94d]]),
  };
  for (let i = 0; i < 4; i++) { M['lim' + i] = model([['cyl20', 0, 4, .55, 4, .5, 4, 0xf4f4f4, { rx: Math.PI / 2 }], ['disc', 0, 4, .02, 3.85, 3.85, 1, 0xffffff, { reg: 'lim' + i }], ['box', 0, -9, 1.1, .8, 14, .8, 0x7c8794]]); M['bd' + i] = model([['box', 0, 0, .3, 24.6, 8.8, .5, 0x23264a], ['quad', 0, .2, 0, 24, 8.2, 1, 0xffffff, { reg: 'bd' + i }], ['quad', 0, .2, .6, 24, 8.2, 1, 0xffffff, { reg: 'bd' + i, ry: Math.PI }]]); }
  for (let i = 0; i < 6; i++) M['ne' + i] = model([['box', 0, 0, 0, 4.4, 10.4, .7, 0x23264a], ['quad', 0, .2, -.4, 4, 10, 1, 0xffffff, { reg: 'ne' + i }], ['quad', 0, .2, .4, 4, 10, 1, 0xffffff, { reg: 'ne' + i, ry: Math.PI }]]);
  for (let i = 0; i < 3; i++) M['st' + i] = model([['box', 0, 0, 0, 5.2, 1.9, .2, 0x33415f], ['quad', 0, .05, -.12, 5, 1.8, 1, 0xffffff, { reg: 'st' + i }], ['quad', 0, .05, .12, 5, 1.8, 1, 0xffffff, { reg: 'st' + i, ry: Math.PI }]]);
  M.arch = model([['cyl20', 0, 4.4, 0, 6.8, .8, 6.8, 0xdfe3e8, { rx: Math.PI / 2 }], ['disc', 0, 4.4, -.12, 5.6, 5.6, 1, 0x141a2c], ['box', 0, -.4, -.1, 13.6, 4.8, .8, 0xdfe3e8], ['quad', 0, -.4, -.62, 11.2, 5, 1, 0x141a2c]]); M.spike = model([['cone', 0, 0, 0, .5, 2, .5, null, { glow: 1 }], ['cone', 0, 0, 0, .5, .8, .5, null, { glow: 1, rx: Math.PI }]]);
  M.clock = model([['cyl20', 0, 0, .4, 1, .4, 1, 0x2b3142, { rx: Math.PI / 2 }], ['disc', 0, 0, -.02, .9, .9, 1, 0xffffff, { reg: 'clock' }]]);
}

/* ---- 線路。断面の形を前へのばしていく ---- */
const HALF = Sm.LANE_W * 2 + .9, WW = .7, WH = 1.25, CHUNK = 320;
const TU = { deck: [8, 816], hot: [840, 816], wall: [1672, 128], conc: [1816, 96], glow: [1936, 90] };
function trackTex() {
  const map = canvasTex(2048, 256, (c, w, h) => {
    const R = rng(5), K = 816 / (HALF * 2); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    for (const k of ['deck', 'hot']) {
      const X = TU[k][0], hot = k === 'hot', px = x => X + (x + HALF) * K; c.fillStyle = hot ? '#6d7076' : '#a2a7ad'; c.fillRect(X - 8, 0, 832, h);
      for (let i = 0; i < 260; i++) { c.fillStyle = R() < .5 ? 'rgba(60,66,80,.10)' : 'rgba(255,255,255,.12)'; c.fillRect(X + R() * 816, R() * h, 3 + R() * 7, 2 + R() * 4); }
      if (hot) { c.save(); c.beginPath(); c.rect(X - 8, 0, 832, h); c.clip(); c.fillStyle = '#fff'; for (let j = -2; j < 3; j++) { const y = j * 128; c.beginPath(); c.moveTo(X - 8, y + 190); c.lineTo(X + 408, y + 60); c.lineTo(X + 824, y + 190); c.lineTo(X + 824, y + 254); c.lineTo(X + 408, y + 124); c.lineTo(X - 8, y + 254); c.fill(); } c.restore(); }
      for (let l = 0; l < 4; l++) {
        const o = Sm.laneOffset(l);
        if (!hot) { c.fillStyle = '#e9ebec'; c.fillRect(px(o - 1.5), 0, 3 * K, h); }
        c.fillStyle = 'rgba(50,58,76,.55)'; c.fillRect(px(o - 1.55), 0, 3, h); c.fillRect(px(o + 1.5), 0, 3, h);
        for (let j = 0; j < 2; j++) { if (hot) continue; c.fillStyle = 'rgba(40,46,62,.75)'; c.fillRect(px(o - 1.5), j * 128, 3 * K, 5); c.beginPath(); c.arc(px(o), j * 128 + 2, 9, 0, 7); c.fill(); }
        for (const e of [-.9, .9]) { c.fillStyle = 'rgba(54,50,56,.5)'; c.fillRect(px(o + e) - 11, 0, 22, h); for (let j = 0; j < 10; j++) { c.fillStyle = hot ? 'rgba(30,34,48,.3)' : 'rgba(30,34,48,.85)'; c.fillRect(px(o + e) - 13, j * 25.6 + 8, 26, 8); } }
      }
      for (const x of [-4.7, 0, 4.7]) { c.fillStyle = 'rgba(48,56,74,.55)'; c.fillRect(px(x) - 7, 0, 14, h); }
      const g = c.createLinearGradient(X, 0, X + 40, 0); g.addColorStop(0, 'rgba(30,40,70,.45)'); g.addColorStop(1, 'rgba(30,40,70,0)'); c.fillStyle = g; c.fillRect(X, 0, 40, h);
      const g2 = c.createLinearGradient(X + 816, 0, X + 776, 0); g2.addColorStop(0, 'rgba(30,40,70,.45)'); g2.addColorStop(1, 'rgba(30,40,70,0)'); c.fillStyle = g2; c.fillRect(X + 776, 0, 40, h);
    }
    { const [x, w] = TU.wall; c.fillStyle = '#fff'; c.fillRect(x - 8, 0, w + 16, h); c.fillStyle = '#d3d7da'; c.fillRect(x - 8, 0, 44, h); for (let j = 0; j < 2; j++) { c.fillStyle = 'rgba(40,52,78,.75)'; c.fillRect(x - 8, j * 128, w + 16, 5); c.fillStyle = 'rgba(60,72,98,.16)'; c.fillRect(x + 20, j * 128 + 12, 70, 104); } }
    { const [x, w] = TU.conc; for (let j = 0; j < 1; j++) { c.fillStyle = 'rgba(60,72,98,.35)'; c.fillRect(x - 8, j * 128, w + 16, 4); } }
    c.fillStyle = '#000'; c.fillRect(TU.glow[0] - 6, 0, 118, h);
  }, true);
  const emissiveMap = canvasTex(256, 1, c => { c.fillStyle = '#000'; c.fillRect(0, 0, 256, 1); c.fillStyle = '#fff'; c.fillRect(242, 0, 14, 1); }, true); emissiveMap.magFilter = emissiveMap.minFilter = T.NearestFilter; emissiveMap.generateMipmaps = false;
  return { map, emissiveMap };
}
const boostSign = () => canvasTex(512, 256, (c, w, h) => { c.fillStyle = '#19d3ff'; c.fillRect(0, 0, w, h); c.fillStyle = '#0b2350'; c.fillRect(14, 14, w - 28, h - 28); c.fillStyle = '#fff'; c.font = '900 150px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('加速', w / 2 - 50, h / 2 + 8); c.strokeStyle = '#ffd21f'; c.lineWidth = 26; for (const y of [98, 158]) { c.beginPath(); c.moveTo(388, y + 34); c.lineTo(426, y); c.lineTo(464, y + 34); c.stroke(); } });
/* その場所の線路のようす：ガラス床か、開いた側（−1左 +1右）、赤みの強さ */
function trackState(t) {
  const n = t.n, glass = new Uint8Array(n), open = new Int8Array(n), hot = new Float32Array(n), warn = new Uint8Array(n);
  const each = (a, b, f) => { for (let s = a; s < b; s += t.ds) { const i = ((Math.round(s / t.ds) % n) + n) % n; f(i, s); } };
  t.loops.concat(t.twists).forEach(o => each(o.s0 + 20, o.s1 - 20, i => { glass[i] = 1; }));
  t.cautions.forEach(c => { each(c.s0 - 200, c.s1 + 12, (i, s) => { if (glass[i]) return; warn[i] = 1; hot[i] = Math.max(hot[i], s < c.s0 ? .12 + .88 * (s - c.s0 + 200) / 200 : 1); }); each(c.s0 - 24, c.s1 + 36, i => { if (!glass[i]) open[i] = -c.dir; }); });
  return { glass, open, hot, warn };
}
function buildTrackMesh(t, th, st, lod, g) {
  const n = t.n, tex = trackTex(), mat = paintMat(tex), gm = Toon.mat(th.night ? 0x9db4ff : 0xbfe6ff, { transparent: true, opacity: .28, depthWrite: false, side: T.DoubleSide });
  const cDeck = rgb(th.deck), cConc = rgb(th.conc), cCap = rgb(th.cap), cRail = rgb(th.rail), ink = rgb(th.ink), red = rgb(0xff4238), hotC = [1.3, .13, .1], white = rgb(0xffffff), lanes = LANE_COL.map(rgb), under = cConc.map(e => e * .72);
  const glass = new Buf(4096);
  // 1こまの長さ：まがりがゆるい所は長く
  const same = (i, j) => st.glass[i] === st.glass[j] && st.open[i] === st.open[j] && st.warn[i] === st.warn[j], chunks = Math.ceil(t.length / CHUNK), out = [];
  const stepAt = (i, end) => { for (const k of [8, 4, 3, 2]) { const j = i + k; if (j > end) continue; const a = i, b = j % n; if (k > 2) { if (!same(a, b) || !same(a, (i + (k >> 1)) % n) || st.open[a] || t.tx[a] * t.tx[b] + t.ty[a] * t.ty[b] + t.tz[a] * t.tz[b] < 1 - .0014 || t.ux[a] * t.ux[b] + t.uy[a] * t.uy[b] + t.uz[a] * t.uz[b] < 1 - .0014) continue; } return j; } return end; };
  let ring = 0;
  for (let c0 = 0; c0 < chunks; c0++) {
    const b = new Buf(8192), i0 = Math.round(c0 * CHUNK / t.ds), i1 = c0 === chunks - 1 ? n : Math.round((c0 + 1) * CHUNK / t.ds), s0 = i0 * t.ds; let i = i0;
    while (i < i1) {
      const j = stepAt(i, i1), p = i % n, q = j % n, gl = st.glass[p], op = st.open[p], sa = i * t.ds - s0, sb = j * t.ds - s0, warn = st.warn[p]; ring++;
      const strip = (x0, y0, x1, y1, reg, c, o) => {
        o = o || {}; const B = o.b || b, [U, UW] = TU[reg]; let nx = -(y1 - y0), ny = x1 - x0; const l = Math.hypot(nx, ny); nx /= l; ny /= l; const vk = o.v || 8, k = B.n, d = o.c2 || c;
        const f = (e, x, y, u, v, c) => B.v(t.x[e] + t.rx[e] * x + t.ux[e] * y, t.y[e] + t.ry[e] * x + t.uy[e] * y, t.z[e] + t.rz[e] * x + t.uz[e] * y, t.rx[e] * nx + t.ux[e] * ny, t.ry[e] * nx + t.uy[e] * ny, t.rz[e] * nx + t.uz[e] * ny, 0, 1, 0, c[0], c[1], c[2], (U + (o.u ? lerp(o.u[0], o.u[1], u) : u) * UW) / 2048, v);
        f(p, x0, y0, 0, sa / vk, c); f(p, x1, y1, 1, sa / vk, c); f(q, x0, y0, 0, sb / vk, d); f(q, x1, y1, 1, sb / vk, d); (c === ink || c === cRail ? B.J : B.I).push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      };
      // 断面（時計まわり）。壁の高さは左右で変わる
      const wl = op < 0 ? .3 : WH, wr = op > 0 ? .3 : WH, H = HALF, O = HALF + WW, bot = gl ? -.55 : -1.3, stripe = ring % 2 ? red : white;
      const colL = op < 0 ? stripe : cConc, colR = op > 0 ? stripe : cConc, capL = op < 0 ? stripe : cCap, capR = op > 0 ? stripe : cCap, capReg = th.capGlow || op ? 'glow' : 'conc';
      // ねじれの強いこまは床を4つに割る（床がレールより上にふくらまないように）
      const cut = t.ux[p] * t.ux[q] + t.uy[p] * t.uy[q] + t.uz[p] * t.uz[q] < 1 - .00005 ? 4 : 1, h0 = st.hot[p], h1 = Math.max(h0, st.hot[q]);
      for (let k = 0; k < cut; k++) { const x0 = -H + 2 * H * k / cut, x1 = -H + 2 * H * (k + 1) / cut, u = [k / cut, (k + 1) / cut]; if (gl) strip(x0, 0, x1, 0, 'deck', white, { b: glass, u }); else if (warn) strip(x0, 0, x1, 0, 'hot', mixC(cDeck, hotC, h0), { c2: mixC(cDeck, hotC, h1), v: 16, u }); else strip(x0, 0, x1, 0, 'deck', cDeck, { u }); }
      strip(-O, bot, -O, wl, 'wall', colL); strip(-O, wl, -H, wl, op < 0 ? 'glow' : capReg, capL); strip(-H, wl, -H, 0, 'wall', colL);
      strip(H, 0, H, wr, 'wall', colR); strip(H, wr, O, wr, op > 0 ? 'glow' : capReg, capR); strip(O, wr, O, bot, 'wall', colR);
      // ふちの濃い線
      strip(-H - .02, .03, -H + .24, .03, 'conc', ink); strip(H - .24, .03, H + .02, .03, 'conc', ink);
      strip(-O - .02, wl + .02, -O + .2, wl + .02, 'conc', ink); strip(O - .2, wr + .02, O + .02, wr + .02, 'conc', ink); strip(-H - .16, wl + .02, -H + .02, wl + .02, 'conc', ink); strip(H - .02, wr + .02, H + .16, wr + .02, 'conc', ink);
      strip(-O - .03, bot, -O - .03, bot + .24, 'conc', ink); strip(O + .03, bot + .24, O + .03, bot, 'conc', ink);
      let poly;
      if (gl) { strip(-H, bot, -O, bot, 'conc', under); strip(O, bot, H, bot, 'conc', under); poly = [[[-O, bot], [-O, wl], [-H, wl], [-H, bot]], [[H, bot], [H, wr], [O, wr], [O, bot]]]; }
      else {
        const G = [[O, bot], [6.4, -2], [5.5, -3.8], [-5.5, -3.8], [-6.4, -2], [-O, bot]]; for (let k = 0; k < 5; k++) strip(...G[k], ...G[k + 1], 'conc', k === 2 ? under : k === 1 || k === 3 ? cConc : under);
        strip(5.55, -3.5, 5.42, -3.82, 'conc', ink); strip(-5.42, -3.82, -5.55, -3.5, 'conc', ink);
        poly = [[[-O, bot], [-O, wl], [-H, wl], [-H, .02], [H, .02], [H, wr], [O, wr], ...G.slice(0, 5)]];
      }
      for (let l = 0; l < 4; l++) { const o = Sm.laneOffset(l); strip(o - .17, .15, o + .17, .15, 'glow', lanes[l]); for (const e of [-.9, .9]) { strip(o + e - .13, .16, o + e + .13, .16, 'glow', cRail); if (gl) strip(o + e - .3, .06, o + e + .3, .06, 'conc', ink); } }
      // 輪郭線のためのひとまわり大きい形
      for (const P of poly) {
        const m = P.length, k0 = b.n;
        for (const e of [p, q]) for (let k = 0; k < m; k++) {
          const a = P[(k + m - 1) % m], c = P[k], d = P[(k + 1) % m]; let n1 = [a[1] - c[1], c[0] - a[0]], n2 = [c[1] - d[1], d[0] - c[0]]; const l1 = Math.hypot(...n1) || 1, l2 = Math.hypot(...n2) || 1; let x = n1[0] / l1 + n2[0] / l2, y = n1[1] / l1 + n2[1] / l2; const l = Math.hypot(x, y) || 1; x /= l; y /= l;
          b.v(t.x[e] + t.rx[e] * c[0] + t.ux[e] * c[1], t.y[e] + t.ry[e] * c[0] + t.uy[e] * c[1], t.z[e] + t.rz[e] * c[0] + t.uz[e] * c[1], 0, 1, 0, t.rx[e] * x + t.ux[e] * y, t.ry[e] * x + t.uy[e] * y, t.rz[e] * x + t.uz[e] * y, 0, 0, 0, 0, 0);
        }
        for (let k = 0; k < m; k++) { const o = k0 + k, d = k0 + (k + 1) % m; b.L.push(o, d, o + m, d, d + m, o + m); }
      }
      i = j;
    }
    out.push(b);
  }
  out.forEach(b => lod(b.mesh(mat, { w: 3.2, max: .6, fade: 1000, color: th.ink }), 1e9, 720, 460));
  const gx = glass.mesh(gm); if (gx) { gx.fill.renderOrder = 2; g.add(gx.fill); }
}

/* ==================================================== */
function build(track) {
  initModels();
  const th = THEMES[track.course.theme], name = track.course.theme, g = new T.Group(), R = rng(name.length * 991 + track.n), t = track, n = t.n, anim = [], lods = [];
  const wrap = i => ((i % n) + n) % n, idx = s => wrap(Math.round(s / t.ds));
  const lod = (m, dFill, dLine, dDet) => { if (!m) return; g.add(m.fill); if (m.line) g.add(m.line); lods.push({ f: m.fill, l: m.line, c: m.c, r: m.r, a: dFill, b: dLine, d: m.nA > m.nI ? dDet || 600 : 0, nI: m.nI, nA: m.nA, on: -1 }); };
  const st = trackState(t); buildTrackMesh(t, th, st, lod, g);

  /* 置いてよい場所を調べる道具：線路、カメラの通り道、カメラと列車の間、吹っ飛んだ列車の通り道には近づけない。近所だけ調べるように、ます目に分ける */
  const GC = 50, grid = new Map(), add = (x, z, r) => { const k = Math.floor(x / GC) * 4096 + Math.floor(z / GC); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(x, z, r); };
  for (let i = 0; i < n; i += 8) { add(t.x[i], t.z[i], 15); const j = (i + Math.round(170 / t.ds)) % n; for (const f of [.2, .4, .6, .8]) add(t.x[i] + (t.x[j] - t.x[i]) * f, t.z[i] + (t.z[j] - t.z[i]) * f, 10); }   // カーブの先も見通せるように
  t.cams.forEach(c => { for (let i = 0; i < n; i += 12) { add(c.p[0][i], c.p[2][i], 9); for (const f of [.2, .4, .6, .8]) add(c.p[0][i] + (t.x[i] - c.p[0][i]) * f, c.p[2][i] + (t.z[i] - c.p[2][i]) * f, 10); } });
  const falls = [];
  t.cautions.forEach(c => { for (let s = c.s0; s <= c.s1 + 10; s += 22) { const i = idx(s), h = Math.hypot(t.tx[i], t.tz[i]), fx = t.tx[i] / h, fz = t.tz[i] / h, ox = fz * c.dir, oz = -fx * c.dir;   // o＝外側
    for (let a = 20; a <= 230; a += 21) for (let e = 0; e <= 60; e += 20) { const x = t.x[i] + fx * a + ox * e, z = t.z[i] + fz * a + oz * e; add(x, z, 13); falls.push([x, z]); } } });
  const free = (x, z, r) => { const m = r + 15, a0 = Math.floor((x - m) / GC), a1 = Math.floor((x + m) / GC), b0 = Math.floor((z - m) / GC), b1 = Math.floor((z + m) / GC); for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const l = grid.get(a * 4096 + b); if (l) for (let i = 0; i < l.length; i += 3) { const d = r + l[i + 2], dx = l[i] - x, dz = l[i + 1] - z; if (dx * dx + dz * dz < d * d) return false; } } return true; };
  let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9, mx = 0, mz = 0;
  for (let i = 0; i < n; i += 5) { bx0 = Math.min(bx0, t.x[i]); bx1 = Math.max(bx1, t.x[i]); bz0 = Math.min(bz0, t.z[i]); bz1 = Math.max(bz1, t.z[i]); mx += t.x[i] * 5 / n; mz += t.z[i] * 5 / n; }
  const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2, span = Math.max(bx1 - bx0, bz1 - bz0);
  const spots = (k, pad, rmin, rmax, ok) => { const out = []; let guard = 0; while (out.length < k && guard++ < k * 14) { const x = bx0 - pad + R() * (bx1 - bx0 + pad * 2), z = bz0 - pad + R() * (bz1 - bz0 + pad * 2), r = rmin + R() * (rmax - rmin); if ((!ok || ok(x, z, r)) && free(x, z, r)) out.push({ x, z, r }); } return out; };
  const near = (x, z) => { let d = 1e9; for (let i = 0; i < n; i += 24) d = Math.min(d, (t.x[i] - x) ** 2 + (t.z[i] - z) ** 2); return Math.sqrt(d); };

  const limits = [], limOf = v => { const k = Math.round(v * 3.6 / 10) * 10; let i = limits.indexOf(k); if (i < 0 && limits.length < 4) i = limits.push(k) - 1; return Math.max(0, i); };
  t.cautions.forEach(c => limOf(c.v));
  const tex = atlas(th, name, limits), mat = paintMat(tex);
  const sc = new Batch(560), far = new Batch(1500), tr = new Batch(1), fad = new Batch(1);      // 景色／遠くの大きな物／線路ぎわ／近づくと消える物
  /* 線路の上の点（右、上）と向き */
  const TP = (s, x, y) => { const i = idx(s), ox = t.x[i] + t.rx[i] * x + t.ux[i] * y, oy = t.y[i] + t.ry[i] * x + t.uy[i] * y, oz = t.z[i] + t.rz[i] * x + t.uz[i] * y; return { x: ox, y: oy, z: oz, i, ry: Math.atan2(t.tx[i], t.tz[i]), fr: [[-t.rx[i], -t.ry[i], -t.rz[i]], [t.ux[i], t.uy[i], t.uz[i]], [t.tx[i], t.ty[i], t.tz[i]]] }; };
  const ck = s => Math.floor((((s % t.length) + t.length) % t.length) / CHUNK), putT = (B, m, s, x, y, o) => { const p = TP(s, x, y); put(B.key(ck(s)), m, p.x, p.y, p.z, Object.assign({}, o, o && o.up ? { ry: p.ry + (o.ry || 0) } : { fr: p.fr })); return p; };
  const inS = (s, l, a, b) => l.some(o => { let d = ((s - o.s0) % t.length + t.length) % t.length; if (d > t.length - a) d -= t.length; return d > -a && d < o.s1 - o.s0 + b; });
  /* ほかの線路や、カメラと列車の間に近すぎないか（高さも見る） */
  const lines = []; t.cams.forEach(c => { for (let i = 0; i < n; i += 6) for (const f of [0, .2, .4, .6, .8]) lines.push(lerp(c.p[0][i], t.x[i], f), lerp(c.p[1][i], t.y[i] + 2, f), lerp(c.p[2][i], t.z[i], f)); });
  const lg = new Map(); for (let i = 0; i < lines.length; i += 3) { const k = Math.floor(lines[i] / 20) * 8192 + Math.floor(lines[i + 2] / 20); let a = lg.get(k); if (!a) lg.set(k, a = []); a.push(i); }
  const clear = (x, z, y0, y1, r) => { const a = Math.floor(x / 20), b = Math.floor(z / 20); for (let e = -1; e < 2; e++) for (let f = -1; f < 2; f++) { const l = lg.get((a + e) * 8192 + b + f); if (l) for (const i of l) if (lines[i + 1] > y0 - 2 && lines[i + 1] < y1 + 2 && Math.hypot(lines[i] - x, lines[i + 2] - z) < r) return false; } return true; };
  const otherTrack = (i, x, z, y0, y1, r) => { for (let j = 0; j < n; j += 5) { const d = Math.min(Math.abs(j - i), n - Math.abs(j - i)); if (d > 30 && t.y[j] > y0 && t.y[j] < y1 && Math.hypot(t.x[j] - x, t.z[j] - z) < r) return true; } return false; };

  /* 橋脚。頭の梁は床のかたむきに合わせて、桁の下につける */
  if (th.pillar) for (let s = 14; s < t.length; s += 36) {
    const i = idx(s); if (t.uy[i] < .8 || inS(s, t.loops, 6, 6) || inS(s, t.twists, 0, 0) && t.uy[i] < .985) continue;
    const p = TP(s, 0, -3.75), top = TP(s, 0, -5.8), h = top.y; if (h < .5 || otherTrack(i, t.x[i], t.z[i], -5, t.y[i] - 9, 21)) continue;
    let ok = true; t.cams.forEach(c => { for (let j = 0; j < n && ok; j += 5) if (c.p[1][j] < t.y[i] && Math.hypot(c.p[0][j] - t.x[i], c.p[2][j] - t.z[i]) < 9) ok = false; }); if (!ok) continue;
    const b = sc.at(p.x, p.z), tall = h > 13;
    put(b, M.capb, top.x, top.y, top.z, { fr: top.fr, s: [6.6, 2.1, 2.5], c: th.pillar });
    if (tall) { put(b, M.cont, top.x, -2, top.z, { ry: p.ry, s: [4, h + 2.5, 2.8], c: th.pillar }); } else for (const e of [-1, 1]) { const q = TP(s, e * 2.3, -5.6); put(b, M.cont, q.x, -2, q.z, { ry: p.ry, s: [1.5, q.y + 2.3, 2], c: th.pillar }); }
    // 基礎の上の面：港は陸の地面が高さ1、波打ちぎわの帯が1.9まであるので、同じ高さで重なってちらつかないよう2.8まで出す
    put(b, M.cont, top.x, -2, top.z, { ry: p.ry, s: [8, name === 'sea' ? Math.min(4.8, h + 1.4) : 3, 5.4], c: name === 'snow' ? 0xf4f8fc : th.pillar });
  }
  /* ループの支え */
  t.loops.forEach(o => { if (th.pillar) { const e = o.shift > 0 ? -1 : 1, x = (o.x0 + o.x1) / 2 + o.rx * e * (Math.abs(o.shift) / 2 + 19), z = (o.z0 + o.z1) / 2 + o.rz * e * (Math.abs(o.shift) / 2 + 19), top = o.y + o.r * 2.05, b = far.at(x, z), ry = Math.atan2(o.fx, o.fz); put(b, M.trap, x, -2, z, { ry, s: [6, top + 2, 6], c: th.capGlow ? 0x8d93c4 : 0xf2f4f5 }); for (let y = 14; y < top - 8; y += 16) put(b, M.box, x, y, z, { ry, s: [lerp(6.6, 4.8, y / top), 1.4, lerp(6.6, 4.8, y / top)], c: th.cap, nl: 1 }); beam(b, [x, o.y + o.r * 2 - 1, z], [(o.x0 + o.x1) / 2 + o.rx * e * 11, o.y + o.r * 2 + 1.2, (o.z0 + o.z1) / 2 + o.rz * e * 11], 1.6, 1.6, th.cap); } });

  /* 架線柱と架線。ループ・ひねり・脱線カーブには置かない。細い腕と梁は、近づくと消える */
  const wires = new Map(), wv = (s, x, y) => { const k = ck(s); let a = wires.get(k); if (!a) wires.set(k, a = []); const p = TP(s, x, y); return [a, p.x, p.y, p.z]; }, seg = (s0, x0, y0, s1, x1, y1) => { const a = wv(s0, x0, y0), b = wv(s1, x1, y1); a[0].push(a[1], a[2], a[3], b[1], b[2], b[3]); };
  const straight = s => { const i = idx(s); return t.uy[i] > .985 && Math.abs(t.k[i]) < .0009 && !st.warn[i] && !st.glass[i]; };
  const okMast = s => { const i = idx(s); return t.uy[i] > .9 && !st.open[i] && !inS(s, t.loops, 70, 70) && !inS(s, t.twists, 10, 10); }, NP = Math.round(t.length / 48), PS = t.length / NP;
  const MX = HALF + 1.25;
  for (let k = 0; k < NP; k++) {
    const s = (k + .5) * PS, i = idx(s); if (!okMast(s) || otherTrack(i, t.x[i], t.z[i], t.y[i] + 4, t.y[i] + 24, 24)) continue;
    const portal = k % 2 === 0, B = fad.key(ck(s)), gray = 0x76828f;
    for (const e of [-1, 1]) {
      const p = TP(s, e * MX, 0); if (!(((s + 110) % t.length) < 196 && (straight(s - 8) && straight(s + 8))) && clear(p.x, p.z, p.y, p.y + 9, 4.5)) putT(tr, M.mast, s, e * MX, 0);
      const box = (x, y, sx, sy) => putT(fad, M.box, s, x, y, { s: [sx, sy, .28], c: gray });
      if (portal) { if (e > 0) { box(0, 8.1, MX * 2, .34); box(0, 6.9, MX * 2, .26); for (let x = -10; x <= 10; x += 2.5) box(x, 6.9, .2, 1.4); } } else { box(e * (MX - 3.6), 7.6, 7.2, .28); box(e * (MX - 2.6), 5.7, 5.2, .2); }
      for (const l of [0, 1]) box(e * Math.abs(Sm.laneOffset(l)), 5.35, .16, portal ? 1.6 : 2.3);
    }
    if (okMast(s + PS) && !otherTrack(idx(s + PS), t.x[idx(s + PS)], t.z[idx(s + PS)], t.y[idx(s + PS)] + 4, t.y[idx(s + PS)] + 24, 24)) for (let l = 0; l < 4; l++) { const x = Sm.laneOffset(l), y = f => 5.75 + 1.25 * (1 - 4 * f * (1 - f)); for (let q = 0; q < 6; q++) { const a = q / 6, b = (q + 1) / 6; seg(s + a * PS, x, y(a), s + b * PS, x, y(b)); seg(s + a * PS, x, 5.3, s + b * PS, x, 5.3); if (q) seg(s + a * PS, x, 5.3, s + a * PS, x, y(a)); } }
  }

  /* スタートの駅（ホームは線路の両がわ）と門 */
  const roofC = { sea: 0x3f8fd6, snow: 0xf7fbff, city: 0x5a62a8, space: 0x6f62d8 }[name], cloth = [0xe8544a, 0x3f7fd0, 0xf2b63c, 0x4aa86a, 0xf0f0f0, 0x7a5cc0, 0x2f3a5a];
  for (let s = -102; s <= 78; s += 12) if (straight(s - 8) && straight(s + 8)) for (const e of [-1, 1]) {
    const o = e > 0 ? { ry: Math.PI } : {}, X = HALF + WW + .12; if (!clear(TP(s, e * (X + 4), 0).x, TP(s, e * (X + 4), 0).z, t.y[idx(s)] - 3, t.y[idx(s)] + 7, 8)) continue; putT(tr, M.plat, s, e * X, 0, Object.assign({ c: roofC }, o));
    const k = Math.round(s / 12); if (k % 4 === 0) putT(tr, M['st' + (k % 8 ? 1 : 0)], s, e * (X + 3.4), 3.7); if (k % 4 === 2) { putT(tr, M.bench, s, e * (X + 6.8), 1.3, o); putT(tr, M.vend, s + 3.5, e * (X + 7.4), 1.3, Object.assign({ c: k % 8 === 2 ? 0xe8544a : 0x3f7fd0 }, o)); }
    for (let q = 0; q < 3; q++) if (R() < .75) putT(tr, M.human, s - 5 + R() * 10, e * (X + 1.8 + R() * 4), 1.3, { det: 1, ry: R() * 6, c: cloth[Math.floor(R() * 7)], s: 1.05 + R() * .3 });
    if (th.pillar && k % 2 === 0) { const p = TP(s, e * (X + 5), -1.4); put(tr.key(ck(s)), M.box, p.x, -2, p.z, { ry: p.ry, s: [1.6, p.y + 2, 1.6], c: th.pillar }); }
  }
  const gc = name === 'space' ? 0x7d5cff : name === 'city' ? 0x4a55c8 : 0x1d5fb8; for (const e of [-1, 1]) { putT(tr, M.box, 0, e * 12.7, -2, { s: [1.7, 32, 1.7], c: gc }); for (let i = 0; i < 8; i++) putT(tr, M.box, 0, e * 12.7, 1 + i * 3.4, { s: [1.8, 1.5, 1.8], c: 0xffffff, nl: 1 }); }
  putT(tr, M.box, 0, 0, 27, { s: [27.4, 4, 1.1], c: gc });
  const gate = new T.Group(), sign = canvasTex(1024, 128, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 && (i < 6 || i > 25)) { c.fillStyle = '#14161f'; c.fillRect(i * 32, j * 32, 32, 32); } c.fillStyle = '#12235e'; c.font = '900 84px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('スタート / ゴール', w / 2, 68, 600); });
  const bd = new T.Mesh(new T.PlaneGeometry(26.4, 3.3), new T.MeshBasicMaterial({ map: sign })); bd.rotation.y = Math.PI; bd.position.set(0, 29, -.58); gate.add(bd);
  const line = new T.Mesh(new T.PlaneGeometry(HALF * 2, 4), new T.MeshBasicMaterial({ map: canvasTex(256, 48, (c) => { for (let i = 0; i < 22; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#14161f' : '#fff'; c.fillRect(i * 12, j * 12, 12, 12); } }) })); line.rotation.x = -Math.PI / 2; line.position.y = .12; gate.add(line);
  gate.position.set(t.x[0], t.y[0], t.z[0]); gate.rotation.y = Math.atan2(t.tx[0], t.tz[0]); g.add(gate);

  /* 脱線コーナー：制限速度の標識、矢印板、折れたガードレール */
  t.cautions.forEach(c => {
    const out = -c.dir, li = 'lim' + limOf(c.v), good = s => { const i = idx(s); return t.uy[i] > .93 && !inS(s, t.loops, 20, 20) && !inS(s, t.twists, 0, 0); };
    let ps = -1e9; for (const d of [350, 180, 4]) { let s = c.s0 - d, k = 0; while (!good(s) && k++ < 14) s += 10; if (!good(s) || s > c.s0 + 4 || s - ps < 90 || (d > 4 && s > c.s0 - 90)) continue; ps = s; const x = out * (HALF + 6.4); putT(tr, M[li], s, x, 4.6, { up: 1, s: d === 4 ? 1.12 : 1 }); putT(tr, M.box, s, out * (HALF + 3.6), -1.1, { s: [7.6, .8, 1.4], c: th.conc }); }
    for (let s = c.s0 - 78; s < c.s1 + 10; s += 26) if (good(s) && Math.abs(s - c.s0 + 4) > 14) putT(tr, c.dir > 0 ? M.arrowR : M.arrowL, s, out * (HALF + (s > c.s0 - 24 ? 4.6 : 3.4)), s > c.s0 - 24 ? 1.4 : 2.6, {});
    for (let s = c.s0 - 14; s < c.s1 + 30; s += 9) { const p = TP(s, out * (HALF + .35), .3), a = out * -(.2 + R() * .7), co = Math.cos(a), si = Math.sin(a), A = p.fr[0], B = p.fr[1]; put(tr.key(ck(s)), M.stub, p.x, p.y, p.z, { fr: [A.map((e, i) => e * co + B[i] * si), B.map((e, i) => e * co - A[i] * si), p.fr[2]] }); }
    for (const [s, yaw, pit] of [[c.s0 - 24, .34, .1], [c.s0 - 17, .8, .34], [c.s0 + 34, 1.1, -.2], [c.s0 + 80, .7, .25], [c.s1 + 6, 1.2, -.12], [c.s1 + 36, 2.75, .15]]) { const p = TP(s, out * (HALF + .4), .7), a = -out * yaw, co = Math.cos(a), si = Math.sin(a), [A, B, C] = p.fr; let f = C.map((e, i) => e * co + A[i] * si); const x = A.map((e, i) => e * co - C[i] * si), cp = Math.cos(pit), sp = Math.sin(pit), u = B.map((e, i) => e * cp - f[i] * sp); f = f.map((e, i) => e * cp + B[i] * sp); put(tr.key(ck(s)), M.guard, p.x, p.y, p.z, { fr: [x, u, f] }); }
  });

  /* 加速ゾーン：流れる矢羽根の床、光る柱、「加速」の看板 */
  if (t.boosts.length) {
    const map = canvasTex(256, 128, (c, w, h) => { c.fillStyle = '#0b2350'; c.fillRect(0, 0, w, h); c.lineJoin = 'miter'; for (const [dy, col, lw] of [[0, '#19d3ff', 30], [0, '#e9fdff', 12]]) { c.strokeStyle = col; c.lineWidth = lw; for (let k = -1; k < 3; k++) for (const x of [0, 128]) { c.beginPath(); c.moveTo(x + 14, k * 64 + 78 + dy); c.lineTo(x + 64, k * 64 + 34 + dy); c.lineTo(x + 114, k * 64 + 78 + dy); c.stroke(); } } }, true);
    const bm = new T.MeshBasicMaterial({ map, side: T.DoubleSide }), G = new T.BufferGeometry(), P = [], U = [], I = [];
    t.boosts.forEach(b => {
      const i0 = Math.round(b.s0 / t.ds), i1 = Math.round(b.s1 / t.ds);
      for (const [xa, ya, xb, yb, ua, ub] of [[-HALF, .1, HALF, .1, 0, 2], [-HALF + .04, .1, -HALF + .04, WH, 0, .25], [HALF - .04, WH, HALF - .04, .1, 0, .25]]) for (let i = i0; i <= i1; i++) {
        const e = i % n, k = P.length / 3; for (const [x, y] of [[xa, ya], [xb, yb]]) P.push(t.x[e] + t.rx[e] * x + t.ux[e] * y, t.y[e] + t.ry[e] * x + t.uy[e] * y, t.z[e] + t.rz[e] * x + t.uz[e] * y);
        U.push(ua, (i - i0) * t.ds / 9, ub, (i - i0) * t.ds / 9); if (i < i1) I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
      for (let s = b.s0 + 5; s < b.s1; s += 12) for (const e of [-1, 1]) { putT(tr, M.box, s, e * (HALF + 1.3), -.6, { s: [.9, 5.4, .9], c: 0x19d3ff, nl: 1 }); putT(tr, M.box, s, e * (HALF + 1.3), 4.7, { s: [1.3, .8, 1.3], c: 0xffffff, nl: 1 }); }
      const p = TP(b.s0 - 7, HALF + 6.5, 6), pf = p.fr[2], sg = new T.Mesh(new T.PlaneGeometry(9, 4.5), new T.MeshBasicMaterial({ map: boostSign() })); sg.position.set(p.x - pf[0] * .6, p.y - pf[1] * .6, p.z - pf[2] * .6); sg.rotation.y = p.ry + Math.PI; g.add(sg);
      putT(tr, M.box, b.s0 - 7, HALF + 6.5, 3.45, { s: [9.6, 5.1, .6], c: 0x0b2350 }); putT(tr, M.box, b.s0 - 7, HALF + 6.5, -1.4, { s: [.7, 6, .5], c: th.conc }); putT(tr, M.box, b.s0 - 7, HALF + 3.6, -1.4, { s: [7.6, .8, 1.4], c: th.conc });
    });
    G.setAttribute('position', new T.Float32BufferAttribute(P, 3)); G.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); G.setIndex(I); G.computeBoundingSphere(); g.add(new T.Mesh(G, bm));
    anim.push(time => { map.offset.y = -(time * 1.6 % 1); });
  }

  /* 空と景色 */
  const o = { g, R, t, th, name, spots, free, near, falls, cx, cz, mx, mz, span, anim, bx0, bx1, bz0, bz1, sc, far, tr, mat, putT, TP, straight, lod };
  const sky = skyDome(o); scenery[name](o);

  const L1 = { w: 3, max: .55, fade: 720, color: th.ink }, L2 = { w: 2, max: 5, fade: 4000, color: th.farInk };
  for (const b of sc.m.values()) lod(b.mesh(mat, L1), th.far * (name === 'space' || name === 'sea' ? .58 : .66), name === 'city' ? 420 : 500, 380); for (const b of far.m.values()) lod(b.mesh(mat, L2), th.far * 1.4, 1e9); for (const b of tr.m.values()) lod(b.mesh(mat, L1), 720, 400, 300);
  /* 近づくと点々になって消える塗り（架線と梁が列車にかぶらないように） */
  const fade = { value: 110 }, dither = s => { s.uniforms.fadeD = fade; s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float fadeD;\nvoid main() { { float k = smoothstep(fadeD, fadeD + 35., vFogDepth) * (1. - smoothstep(520., 640., vFogDepth)); vec2 q = floor(mod(gl_FragCoord.xy, 4.)); float d = mod(q.x * 5. + q.y * 7. + q.x * q.y * 3., 16.) / 16. + .03; if (k < d) discard; }'); };
  const fm = paintMat(tex, dither); for (const b of fad.m.values()) lod(b.mesh(fm), 520, 0);
  const wm = new T.LineBasicMaterial({ color: th.night ? 0xaab4e8 : 0x33405a }); wm.onBeforeCompile = dither; for (const a of wires.values()) { const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(a, 3)); G.computeBoundingSphere(); const m = new T.LineSegments(G, wm); g.add(m); lods.push({ f: m, c: G.boundingSphere.center, r: G.boundingSphere.radius, a: 520, b: 0 }); }

  const hemi = new T.HemisphereLight(...th.hemi), sun = new T.DirectionalLight(th.sun, th.sunI); sun.position.set(-.5, 1, -.45); g.add(hemi, sun);
  /* いまのカメラが列車からどれくらい後ろかを調べて、架線の消える距離を決める */
  const backOf = p => { let bd = 1e12, r = 78; t.cams.forEach(c => { for (let i = 0; i < n; i += 10) { const d = (c.p[0][i] - p.x) ** 2 + (c.p[1][i] - p.y) ** 2 + (c.p[2][i] - p.z) ** 2; if (d < bd) { bd = d; r = Math.hypot(c.p[0][i] - t.x[i], c.p[1][i] - t.y[i], c.p[2][i] - t.z[i]); } } }); return r; };
  return { group: g, theme: th, fog: new T.Fog(th.fog, th.near, th.far), night: !!th.night, fallY: th.fallY, splash: th.splash,
    update(time, cam) {
      const p = cam.position; sky(p); fade.value += (clamp(backOf(p), 60, 190) + 22 - fade.value) * .15;
      for (const e of lods) { const d = Math.hypot(e.c.x - p.x, e.c.y - p.y, e.c.z - p.z) - e.r; e.f.visible = d < e.a; if (e.l) e.l.visible = d < e.b && e.f.visible; if (e.d) { const k = d < e.d ? e.nA : e.nI; if (k !== e.on) e.f.geometry.setDrawRange(0, e.on = k); } }
      for (const f of anim) f(time, cam);
    },
    dispose() { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.userData.shared) return; for (const k of ['map', 'emissiveMap']) if (m[k]) m[k].dispose(); m.dispose(); }); if (o.isInstancedMesh) o.dispose(); }); } };
}

/* ---- 空：色の移り変わり、入道雲、山なみ。カメラについてくる ---- */
function skyDome(o) {
  const { g, R, th, name, cx, cz } = o, S = new T.Group(), Rg = new T.Group(); g.add(S, Rg);
  const dome = new T.Mesh(new T.SphereGeometry(5200, 24, 24), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { a: { value: new T.Color(th.sky[0]) }, b: { value: new T.Color(th.sky[1]) }, c: { value: new T.Color(th.sky[2]) }, f: { value: new T.Color(th.fog) } },
    vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 a,b,c,f;varying vec3 p;void main(){float h=normalize(p).y;vec3 k=mix(c,b,smoothstep(.0,.17,h));k=mix(k,a,smoothstep(.12,.5,h));k=mix(f,k,smoothstep(-.01,.03,h));gl_FragColor=vec4(k,1.);\n#include <colorspace_fragment>\n}' }));
  dome.renderOrder = -20; dome.frustumCulled = false; S.add(dome);
  const mk = () => ({ p: [], c: [], i: [] }), bm = new T.MeshBasicMaterial({ vertexColors: true, fog: false, depthTest: false, depthWrite: false, side: T.DoubleSide });
  const done = (q, par, ro, m) => { if (!q.i.length) return; const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(q.p, 3)); G.setAttribute('color', new T.Float32BufferAttribute(q.c, 3)); G.setIndex(q.i); G.computeBoundingSphere(); const e = new T.Mesh(G, m || bm); e.renderOrder = ro; par.add(e); return e; };
  if (th.night) stars(S, R, name === 'space' ? 1500 : 500);
  if (name === 'city') { const m = mk(), D = 4000, az = Math.atan2(o.t.tx[0], o.t.tz[0]) - .42, el = .21, c = [Math.sin(az) * D, el * D, Math.cos(az) * D], rx = [Math.cos(az), 0, -Math.sin(az)]; const disc = (r, a, b, k0) => { const k = m.p.length / 3; for (let i = 0; i < 48; i++) { const q = i / 48 * TAU, u = Math.cos(q) * r + a, v = Math.sin(q) * r + b; m.p.push(c[0] + rx[0] * u, c[1] + v, c[2] + rx[2] * u); m.c.push(...k0); if (i > 1) m.i.push(k, k + i - 1, k + i); } }; const s1 = rgb(th.sky[1]), M0 = rgb(0xfff0c4); disc(330, 0, 0, mixC(s1, M0, .12)); disc(260, 0, 0, mixC(s1, M0, .24)); disc(195, 0, 0, M0); [[-60, 40, 42], [50, 70, 26], [40, -60, 50], [-80, -70, 24]].forEach(e => disc(e[2], e[0], e[1], rgb(0xf3d9a0))); done(m, S, -18); }

  /* 入道雲：丸をたくさん重ねる。影の色→中間→明るい色の3段 */
  const night = th.night, tone = name === 'sea' ? [0x7fb2dd, 0xc7e3f6, 0xffffff] : name === 'snow' ? [0x9fb6d6, 0xe3e4ee, 0xfffaf2] : [0x2b2560, 0x4a3a86, 0x7d5ba6], T3 = tone.map(rgb), haze = rgb(th.sky[2]);
  if (name !== 'space') for (let q = 0; q < 4; q++) {
    const m = mk(), W = 4000;
    const disc = (az, a, b, r, floor, col) => { const k = m.p.length / 3, N = r > 90 ? 16 : 10; for (let i = 0; i < N; i++) { const w = i / N * TAU, u = az + (a + Math.cos(w) * r) / W, v = Math.max(floor, b + Math.sin(w) * r), c = mixC(haze, col, clamp((v - floor) / 330 + .25, 0, 1)); m.p.push(Math.sin(u) * W, v, Math.cos(u) * W); m.c.push(...c); if (i > 1) m.i.push(k, k + i - 1, k + i); } };
    const cloud = (az, w, h, fl) => {
      const P = [], n = Math.round(9 + w / 46); for (let i = 0; i < n; i++) { const y = Math.pow(R(), 1.25), ww = w * (.2 + .8 * Math.pow(1 - y, 1.15)); P.push([(R() - .5) * ww, fl + y * h * .86, w * lerp(.15, .085, y) * (.65 + R() * .8)]); }
      const cor = [], tw = h > 400 ? 9 : 5; for (let i = 0; i < tw; i++) { const y = i / (tw - 1); cor.push([(R() - .5) * w * .22 * (1 - y), fl + y * h * .84, w * lerp(.27, .13, y)]); } const A = cor.concat(P);
      for (const p of A) disc(az, p[0], p[1], p[2], fl, T3[0]);
      for (const p of A) disc(az, p[0] - w * .022, p[1] + w * .024, p[2] * .95, fl, T3[1]);
      for (const p of A) if (p[1] > fl + h * .12) disc(az, p[0] - w * .055, p[1] + w * .05, p[2] * .84, fl, T3[2]);
      for (const p of P) if (R() < .42) { disc(az, p[0] + p[2] * .1, p[1] - p[2] * .2, p[2] * .62, fl, T3[1]); disc(az, p[0] - p[2] * .06, p[1] + p[2] * .02, p[2] * .62, fl, T3[2]); }
    };
    for (let i = 0; i < 3; i++) { const az = (q + (i + .2 + R() * .5) / 3) * TAU / 4, big = (i + q) % 3 !== 1; if (night) cloud(az, 700 + R() * 500, 90 + R() * 80, 260 + R() * 420); else cloud(az, big ? 1150 + R() * 500 : 420 + R() * 260, big ? 620 + R() * 420 : 130 + R() * 120, big ? 60 : 420 + R() * 500); }
    if (!night) for (let i = 0; i < 4; i++) { const az = (q + R()) * TAU / 4, y = 900 + R() * 900, w = 300 + R() * 500; const k = m.p.length / 3, c = mixC(rgb(th.sky[1]), T3[2], .6); for (let e = 0; e <= 10; e++) { const u = az + (e / 10 - .5) * w * 2 / W, h = Math.sin(e / 10 * Math.PI) * 13, yy = y + e * 7; m.p.push(Math.sin(u) * W, yy - h, Math.cos(u) * W, Math.sin(u) * W, yy + h, Math.cos(u) * W); m.c.push(...c, ...c); if (e < 10) { const j = k + e * 2; m.i.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); } } }
    done(m, S, -16);
  }
  if (name === 'space') nebula(S, R);

  /* 遠景の重なり：山なみ、または街の影 */
  const ridge = (Rad, hf, col, low, ln, N) => { const m = mk(), a = rgb(col), b = rgb(low), l = rgb(ln), w = Rad * .0026; for (let i = 0; i <= N; i++) { const q = i / N * TAU, h = hf(q, i % N), s = Math.sin(q) * Rad, c = Math.cos(q) * Rad; m.p.push(s, h + w, c, s, h, c, s, h, c, s, -260, c); m.c.push(...l, ...l, ...a, ...mixC(a, b, .85)); if (i < N) { const k = i * 4; m.i.push(k, k + 1, k + 4, k + 1, k + 5, k + 4, k + 2, k + 3, k + 6, k + 3, k + 7, k + 6); } } return done(m, Rg, -14 + (ridge.k = (ridge.k || 0) + 1)); };
  const wav = (q, s, a) => a * (.5 + .22 * Math.sin(q * 5 + s) + .16 * Math.sin(q * 11 + s * 2.3) + .09 * Math.sin(q * 23 + s * 5) + .05 * Math.sin(q * 47 + s) + .03 * Math.sin(q * 91 + s * 3));
  if (name === 'sea') { ridge(3600, q => wav(q, 1, 420) - 40, 0x8fc1e2, 0xc4e6f4, 0x6fa6cf, 260); ridge(3300, q => wav(q, 4, 300) - 60, 0x6ba7c4, 0xb4ddeb, 0x4d88ad, 260); }
  if (name === 'snow') { ridge(3700, q => wav(q, 2, 900) + 60 * Math.abs(Math.sin(q * 31)), 0xb7cfe8, 0xeaf0f6, 0x8fadd0, 300); ridge(3400, q => wav(q, 5, 560) + 40 * Math.abs(Math.sin(q * 37)), 0x93b3d6, 0xdfe9f3, 0x6f93bd, 300); }
  if (name === 'city') { const hs = Array.from({ length: 200 }, () => 60 + R() * R() * 420), h2 = Array.from({ length: 200 }, () => 40 + R() * R() * 300), sk = (h, N) => (q, i) => h[Math.floor(i / 3) % 200] - (i % 3 === 2 ? 60 : 0); ridge(3700, sk(hs), 0x51387e, 0x7a4684, 0x6b4a92, 600); ridge(3400, sk(h2), 0x33285f, 0x5a3a78, 0x4b3a7c, 600);
    const p = [], c = []; for (let i = 0; i < 900; i++) { const q = R() * TAU, k = Math.floor(q / TAU * 200), h = R() * h2[k] * .8; p.push(Math.sin(q) * 3380, h, Math.cos(q) * 3380); c.push(...rgb([0xffcf7a, 0xffe6b0, 0x9fdcff][i % 3])); } const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(p, 3)); G.setAttribute('color', new T.Float32BufferAttribute(c, 3)); const e = new T.Points(G, new T.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false, depthTest: false, depthWrite: false })); e.renderOrder = -8; Rg.add(e); }
  return p => { S.position.copy(p); Rg.position.set(cx + (p.x - cx) * .75, p.y * .6, cz + (p.z - cz) * .75); };
}
function stars(par, R, n) { const dot = canvasTex(32, 32, c => { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(16, 0); c.quadraticCurveTo(17.5, 14.5, 32, 16); c.quadraticCurveTo(17.5, 17.5, 16, 32); c.quadraticCurveTo(14.5, 17.5, 0, 16); c.quadraticCurveTo(14.5, 14.5, 16, 0); c.fill(); c.beginPath(); c.arc(16, 16, 5, 0, 7); c.fill(); }); const mk = (n, size) => { const p = [], c = []; for (let i = 0; i < n; i++) { const a = R() * TAU, y = R() * 2 - 1, r = Math.sqrt(1 - y * y), k = .55 + R() * .45, w = R(); p.push(Math.cos(a) * r * 4800, y * 4800, Math.sin(a) * r * 4800); c.push(k * (w < .2 ? 1 : .85), k * .9, k * (w > .75 ? .7 : 1)); } const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(p, 3)); G.setAttribute('color', new T.Float32BufferAttribute(c, 3)); const m = new T.Points(G, new T.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false, depthTest: false, alphaTest: size > 3 ? .4 : 0, map: size > 3 ? dot : null })); m.renderOrder = -19; m.frustumCulled = false; par.add(m); }; mk(n, 1.6); mk(n * .16 | 0, 9); }
/* 星雲：段のある色を重ねた雲 */
function nebula(S, R) {
  const cols = [['#4a1f8f', '#a23bb8', '#ff7fb8'], ['#14407e', '#2b8fc4', '#8ff0e8'], ['#5a1f66', '#c4496e', '#ffb36b']];
  cols.forEach((c3, k) => { const tx = canvasTex(1024, 512, (c, w, h) => { const P = []; for (let i = 0; i < 190; i++) { const u = (R() + R()) / 2, e = Math.sin(u * Math.PI); P.push([w * (.08 + u * .84), h * (.5 + .2 * Math.sin(u * 6 + k)) + 0, (14 + R() * 40) * (.35 + e * .8), (R() + R() - 1) * e]); P[i][1] += P[i][3] * h * .26; }
      c.globalAlpha = .3; c.fillStyle = c3[0]; for (const p of P) { c.beginPath(); c.arc(p[0], p[1], p[2] * 1.5, 0, 7); c.fill(); c.globalAlpha = .22; } c.globalAlpha = 1;
      [[c3[0], 1, 0, 1], [c3[1], .95, 5, .42], [c3[2], .8, 10, .16]].forEach(([col, z, d, lim]) => { c.fillStyle = col; c.beginPath(); for (const p of P) { if (Math.abs(p[3]) > lim) continue; c.moveTo(p[0], p[1]); c.arc(p[0] - d, p[1] - d, p[2] * z, 0, 7); } c.fill(); }); });
    for (let j = 0; j < 2; j++) { const m = new T.Mesh(new T.PlaneGeometry(4200, 2000), new T.MeshBasicMaterial({ map: tx, transparent: true, opacity: .62, fog: false, depthWrite: false })); const a = (k + j * 3) / 6 * TAU + .5, y = 700 - j * 900 + k * 260; m.position.set(Math.sin(a) * 4300, y, Math.cos(a) * 4300); m.lookAt(0, 0, 0); m.rotateZ(.4 - k * .4); m.renderOrder = -17; S.add(m); } });
}
/* 地面。まわりの景色と同じかすみで遠くへ消える */
function ground(o, col, size, px, draw, y) { const tx = canvasTex(px, px, draw, true); tx.repeat.set(10000 / size, 10000 / size); const m = new T.Mesh(new T.PlaneGeometry(10000, 10000), new T.MeshBasicMaterial({ map: tx, color: col })); m.rotation.x = -Math.PI / 2; m.position.set(o.cx, y || 0, o.cz); m.renderOrder = -5; o.g.add(m); return m; }
/* 山の形：ひだのある立体。o＝雪の線など */
function peak(name, seed, cols, snowY, rough) {
  const R = rng(seed), N = 18, H = 7, p = [], c = [], cc = cols.map(rgb), ph = [R() * 6, R() * 6, R() * 6], V = [];
  for (let j = 0; j <= H; j++) for (let i = 0; i < N; i++) { const a = i / N * TAU, f = j / H, r = Math.pow(1 - f, .82) * (1 + rough * (.5 * Math.sin(a * 3 + ph[0] + f * 2) + .34 * Math.sin(a * 7 + ph[1] - f * 3)) + (R() - .5) * rough * .5); V.push([Math.cos(a) * r, f === 1 ? 1 : f + (R() - .5) * .07 * (j ? 1 : 0), Math.sin(a) * r]); }
  const tri = (a, b, d) => { const y = (a[1] + b[1] + d[1]) / 3 + (R() - .5) * .1, k = y > snowY ? cc[2] : mixC(cc[0], cc[1], clamp(y / snowY + (R() - .5) * .3, 0, 1)); for (const v of [a, b, d]) { p.push(...v); c.push(...k); } };
  for (let j = 0; j < H; j++) for (let i = 0; i < N; i++) { const a = V[j * N + i], b = V[j * N + (i + 1) % N], d = V[(j + 1) * N + i], e = V[(j + 1) * N + (i + 1) % N]; tri(a, d, b); if (j < H - 1) tri(b, d, e); }
  const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(p, 3)); G.setAttribute('color', new T.Float32BufferAttribute(c, 3)); G.computeVertexNormals(); base(name, G); return model([[name, 0, 0, 0, 1, 1, 1, 0xffffff]]);
}
function mountains(o, n, dist, hMin, hMax, models, ok) {
  const { R } = o; for (let i = 0; i < n; i++) { const a = (i + R() * .6) / n * TAU, h = hMin + R() * (hMax - hMin), w = h * (1.25 + R() * .5); let e = o.span * .55 + dist * (.6 + R() * .8); const X = () => o.cx + Math.sin(a) * e, Z = () => o.cz + Math.cos(a) * e; let k = 0; while ((!o.free(X(), Z(), w * 1.2) || (ok && !ok(X(), Z(), w))) && k++ < 14) e += 90; if (k > 14) continue; put(o.far.at(X(), Z()), models[i % models.length], X(), -6, Z(), { ry: R() * 6, s: [w, h, w] }); }
}
/* 細い帯の面（道、線路じき、川）。点の列にそって、かすかな高さで重ねる */
function ribbon(list) { const p = [], c = [], ix = []; for (const { pts, w, y, col } of list) { const k = p.length / 3, cc = rgb(col); pts.forEach((q, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l * w / 2, nz = -(b[0] - a[0]) / l * w / 2; p.push(q[0] - nx, y, q[1] - nz, q[0] + nx, y, q[1] + nz); c.push(...cc, ...cc); if (i) { const j = k + i * 2; ix.push(j - 2, j - 1, j, j - 1, j + 1, j); } }); } const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(p, 3)); G.setAttribute('color', new T.Float32BufferAttribute(c, 3)); G.setIndex(ix); return new T.Mesh(G, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })); }
/* ゆっくり走るローカル電車 */
function localTrain(o, A, B, y, cars, speed, back) {
  const b = new Buf(), L = Math.hypot(B[0] - A[0], B[1] - A[1]), f = [(B[0] - A[0]) / L, (B[1] - A[1]) / L]; for (let i = 0; i < cars; i++) put(b, M.local, 0, 0, -i * 18.8, {});
  const m = b.mesh(o.mat, { w: 3, max: .4, fade: 900, color: o.th.ink }), G = new T.Group(); G.add(m.fill, m.line); G.rotation.y = Math.atan2(f[0], f[1]); o.g.add(G);
  o.anim.push(tm => { const s = back ? 45 + (L - 60) * (.5 - .5 * Math.cos(tm * speed * 2.4 / L)) : (tm * speed) % L; G.position.set(A[0] + f[0] * s, y, A[1] + f[1] * s); G.visible = s > cars * 19; });
}

const scenery = {
  /* ---- 海ぞいの港町。スタートの直線のわきが陸、コースの大部分は海の上 ---- */
  sea(o) {
    const { g, R, t, th, sc, far, free, spots, anim } = o;
    const wave = (c, w, k, col, lw) => { c.fillStyle = col; for (let i = 0; i < k; i++) { const x = R() * w, y = R() * w, l = 16 + R() * 34, q = (R() - .5) * .5, h = lw * (.8 + R()); for (const [a, b] of [[0, 0], [-w, 0], [0, -w], [-w, -w]]) { c.save(); c.translate(x + a, y + b); c.rotate(q); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * .5, -h * 2.6, l, 0); c.quadraticCurveTo(l * .5, -h * .9, 0, 0); c.fill(); c.beginPath(); c.moveTo(l * .8, h); c.quadraticCurveTo(l * 1.15, -h, l * 1.5, h); c.quadraticCurveTo(l * 1.15, h * .2, l * .8, h); c.fill(); c.restore(); } } };
    // 白波が橋脚の足もとに透けて出ないよう、白波を手前に出すのではなく、海の面のほうを少し奥へずらす
    const seaM = ground(o, 0xffffff, 330, 512, (c, w) => { c.fillStyle = '#1f86c4'; c.fillRect(0, 0, w, w); for (let i = 0; i < 26; i++) { const x = R() * w, y = R() * w; c.fillStyle = i % 2 ? 'rgba(20,108,176,.5)' : 'rgba(58,164,214,.45)'; for (const a of [0, -w, w]) for (const b of [0, -w, w]) { c.beginPath(); c.ellipse(x + a, y + b, 60, 13, 0, 0, 7); c.fill(); } } wave(c, w, 70, '#156dab', 4.4); wave(c, w, 60, '#6cc9ea', 3.6); });
    Object.assign(seaM.material, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    const hi = new T.Mesh(new T.PlaneGeometry(10000, 10000), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTex(512, 512, (c, w) => wave(c, w, 46, 'rgba(255,255,255,.95)', 3.4), true) })); hi.material.map.repeat.set(10000 / 260, 10000 / 260); hi.rotation.x = -Math.PI / 2; hi.position.set(o.cx, .05, o.cz); g.add(hi); anim.push(tm => { hi.material.map.offset.set(tm * .006 % 1, Math.sin(tm * .25) * .012); });
    // 海岸線：a＝岸にそった向き、d＝陸のほうへの距離
    const p0 = [t.x[0], t.z[0]], A = [t.tx[0], t.tz[0]]; let S = [A[1], -A[0]]; if ((o.mx - p0[0]) * S[0] + (o.mz - p0[1]) * S[1] > 0) S = [-S[0], -S[1]];
    const W = (a, d) => [p0[0] + A[0] * a + S[0] * d, p0[1] + A[1] * a + S[1] * d], AD = (x, z) => [(x - p0[0]) * A[0] + (z - p0[1]) * A[1], (x - p0[0]) * S[0] + (z - p0[1]) * S[1]];
    const N = 180, a0 = -4500, da = 50; let cs = Array.from({ length: N + 1 }, (_, i) => { const a = a0 + i * da; return -96 + 34 * Math.sin(a / 260) + 18 * Math.sin(a / 97 + 1) + Math.max(0, Math.abs(a) - 900) * .12; });
    const lim = cs.map(() => -1e9); o.falls.forEach(f => { const [a, d] = AD(f[0], f[1]), i = Math.round((a - a0) / da); for (let k = -3; k <= 3; k++) if (lim[i + k] !== undefined) lim[i + k] = Math.max(lim[i + k], d + 45); }); cs = cs.map((c, i) => Math.max(c, lim[i])); for (let q = 0; q < 3; q++) cs = cs.map((c, i) => Math.max(lim[i], ((cs[i - 1] || c) + c * 2 + (cs[i + 1] || c)) / 4));
    const coast = a => { const f = clamp((a - a0) / da, 0, N - .01), i = f | 0; return lerp(cs[i], cs[i + 1], f - i); }, land = (x, z, m) => { const [a, d] = AD(x, z); return d - coast(a) > (m || 0); };
    const line = (off, wob) => cs.map((c, i) => { const a = a0 + i * da; return W(a, c + off + (wob ? wob * Math.sin(a / 31) : 0)); });
    { // 陸の面と、砂浜、白い波打ちぎわ
      const p = [], u = [], ix = []; cs.forEach((c, i) => { const a = a0 + i * da, q = W(a, c), r = W(a, c + 5200); p.push(q[0], 1, q[1], r[0], 1, r[1]); u.push(q[0] / 170, q[1] / 170, r[0] / 170, r[1] / 170); if (i) { const j = i * 2; ix.push(j - 2, j - 1, j, j - 1, j + 1, j); } });
      const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(p, 3)); G.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); G.setIndex(ix);
      g.add(new T.Mesh(G, new T.MeshBasicMaterial({ side: T.DoubleSide, map: canvasTex(256, 256, (c, w) => { c.fillStyle = '#93c86a'; c.fillRect(0, 0, w, w); for (let i = 0; i < 40; i++) { c.fillStyle = i % 2 ? '#84bb5e' : '#a6d57b'; c.beginPath(); c.ellipse(R() * w, R() * w, 8 + R() * 26, 5 + R() * 10, 0, 0, 7); c.fill(); } }, true) })));
      g.add(ribbon([{ pts: line(-34), w: 70, y: .3, col: 0x45b9d4 }, { pts: line(-20), w: 40, y: .55, col: 0x7cdce0 }, { pts: line(-3, 3), w: 11, y: .8, col: 0xffffff }, { pts: line(9), w: 20, y: 1.25, col: 0xf6e3b0 }, { pts: line(25), w: 11, y: 1.5, col: 0xaab0ba }, { pts: line(25), w: .9, y: 1.9, col: 0xffffff }]));
    }
    // 防潮堤
    for (let a = -1300; a < 1300; a += 24) { const c = coast(a), c2 = coast(a + 24), p = W(a, c + 17.5), q = W(a + 24, c2 + 17.5); if (free((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 2)) beam(sc.at(p[0], p[1]), [p[0], 1.8, p[1]], [q[0], 1.8, q[1]], 1.2, 2, 0xd6d8d3); }
    // 街割り。海から山へ：通り、家、ローカル線、家、山すその森
    const RL = 178, roads = [], ang = Math.atan2(S[0], S[1]), HC = [0xfff6e6, 0xf6e4c8, 0xe9f1f4, 0xffe3cf, 0xf3efe2];
    for (let a = -1280; a <= 1280; a += 80) if (coast(a) < 390) roads.push({ pts: [W(a, coast(a) + 26), W(a, 440)], w: 7, y: 1.4, col: 0xaab0ba });
    for (const d of [84, 250, 340]) { const l = []; for (let a = -1280; a <= 1280; a += 80) l.push(W(a, d)); let run = []; const cut = () => { if (run.length > 1) roads.push({ pts: run, w: 7, y: 1.55, col: 0xaab0ba }, { pts: run, w: .5, y: 1.95, col: 0xffffff }); run = []; }; l.forEach(q => { if (land(q[0], q[1], 28)) run.push(q); else cut(); }); cut(); }
    let ra = 100, rb = 100; while (ra > -1500 && coast(ra) < RL - 24) ra -= 10; while (rb < 1500 && coast(rb) < RL - 24) rb += 10; const rl = [W(ra, RL), W(rb, RL)]; roads.push({ pts: rl, w: 9, y: 1.75, col: 0x9a8d7e }); for (const e of [-.8, .8]) roads.push({ pts: [W(ra, RL + e), W(rb, RL + e)], w: .35, y: 2.15, col: 0x4b5262 }); g.add(ribbon(roads)); localTrain(o, rl[0], rl[1], 2.1, 2, 13, 1);
    for (const a of [-240, 0, 160, 400]) for (const e of [-1, 1]) { const p = W(a + e * 5.5, RL + e * 8); if (a > ra + 20 && a < rb - 20 && free(p[0], p[1], 3)) put(sc.at(p[0], p[1]), M.xing, p[0], 1.2, p[1], { ry: ang + (e > 0 ? Math.PI : 0) }); }
    for (let a = -1290; a < 1290; a += 40) for (const d of [89, 255]) { const p = W(a, d); if (d > coast(a) + 30 && free(p[0], p[1], 2)) put(sc.at(p[0], p[1]), M.pole, p[0], 1, p[1], { ry: ang, det: 1 }); }
    const field = (a, d) => (a > 260 && a < 740 && d > 262) || (a < -520 && a > -960 && d > 190);
    for (let a = -1264; a < 1280; a += 16) if (((a + 1280) % 80) > 8) for (const d of [48, 64, 100, 116, 132, 150, 200, 216, 232, 268, 284, 300, 316, 358, 374, 390, 406]) {
      const p = W(a, d), dc = d - coast(a); if (dc < 38 || field(a, d)) continue; const v = R(), b = sc.at(p[0], p[1]), big = v > .955 && d > 100; if (v < .12 || !free(p[0], p[1], big ? 12 : 8)) { continue; }
      if (big) tower(b, p[0], .8, p[1], ang, 17 + R() * 5, 16 + R() * 30, 14, HC[Math.floor(R() * 5)], R() < .5 ? 0 : 1, R, 0xc3cacf);
      else if (v < .27) put(b, M.broad, p[0], 1, p[1], { s: .9 + R() * .6, c: [0x4fa052, 0x3f8f4e, 0x68b256][Math.floor(R() * 3)] });
      else put(b, R() < .55 ? M.houseA : M.houseB, p[0], 1, p[1], { ry: ang + (Math.floor(R() * 4)) * Math.PI / 2, s: .95 + R() * .2, c: HC[Math.floor(R() * 5)] });
    }
    // 田んぼ：水の色と苗の列
    const rf = []; for (let a = -960; a < 740; a += 52) for (let d = 270; d < 440; d += 34) if (field(a, d) && field(a + 44, d)) { rf.push({ pts: [W(a, d), W(a + 46, d)], w: 29, y: 1.6, col: (a + d) % 3 ? 0x7fcf6a : 0x9fdcd0 }); for (let q = -12; q <= 12; q += 4) rf.push({ pts: [W(a + 1, d + q), W(a + 45, d + q)], w: 1.1, y: 1.95, col: 0x4c9c4c }); } if (rf.length) g.add(ribbon(rf));
    // 山すその丘と森、遠くの山
    const G3 = [0x4fa052, 0x3f8f4e, 0x5cab52]; for (let i = 0; i < 26; i++) { const a = -1500 + i * 120 + R() * 50, d = 560 + R() * 160, r = 80 + R() * 70, p = W(a, d); if (!free(p[0], p[1], r)) continue; put(far.at(p[0], p[1]), M.dome, p[0], -6, p[1], { s: [r * 1.3, r * .62, r], ry: ang, c: 0x68ad58 }); for (let k = 0; k < 9; k++) { const q = R() * TAU, e = Math.sqrt(R()) * .8, x = p[0] + Math.cos(q) * r * e, z = p[1] + Math.sin(q) * r * e; put(sc.at(x, z), M.bush, x, r * .62 * Math.sqrt(1 - e * e) - 9, z, { s: 1.6 + R(), c: G3[k % 3] }); } }
    const pk = [peak('mtA', 3, [0x3f8a55, 0x5ba35c, 0x7fb86a], .8, .3), peak('mtB', 9, [0x3a8060, 0x559a66, 0x79b070], .85, .36)];
    for (let i = 0; i < 13; i++) { const a = -2300 + i * 390 + R() * 120, d = 1000 + R() * 420, h = 190 + R() * 230, p = W(a, d), w = h * 1.55; if (free(p[0], p[1], w * 1.2)) put(far.at(p[0], p[1]), pk[i % 2], p[0], -6, p[1], { ry: R() * 6, s: [w, h, w] }); }
    // 沖の島：松と鳥居
    const sea = m => (x, z, r) => !land(x, z, -r - m), isl = spots(16, 420, 26, 58, sea(60)); isl.forEach((e, i) => { const b = sc.at(e.x, e.z), r = e.r; put(b, M.taper, e.x, -2, e.z, { s: [r, 4.4, r * .8], c: 0xf2dfa8 }); put(b, M.dome, e.x, 1.6, e.z, { s: [r * .66, r * .28, r * .52], c: 0x63b05a }); put(b, M.rock, e.x + r * .7, 1, e.z, { s: [5, 6, 5], c: 0xa39c92 }); for (let k = 0; k < 9; k++) { const q = R() * TAU, d = Math.sqrt(R()) * r * .46, h = r * .28 * Math.sqrt(Math.max(0, 1 - (d / r / .58) ** 2)); put(b, k % 3 ? M.pineJ : M.broad, e.x + Math.cos(q) * d, 1.2 + h * .9, e.z + Math.sin(q) * d * .8, { s: 1.1 + R() * .7, ry: q, c: [0x2f8352, 0x3f9656, 0x4fa552][k % 3] }); } if (i % 4 === 0) put(b, M.torii, e.x - r * .86, 1.4, e.z, { ry: q90(i), s: 1.1, c: 0xffffff }); });
    // コンテナ港：岸からつき出した岸壁
    const CC = [0xd8493f, 0x2b7fc4, 0xf0a93a, 0x3b9c74, 0xe9edf0, 0x7a5cc0]; let ports = 0;
    for (const a of [560, 760, 420, -420, -640, 960, -860, 1160]) { if (ports >= 3) break; const c = coast(a), p = W(a, c - 40); if (!free(p[0], p[1], 66)) continue; ports++; const at = (u, v) => W(a + u, c - 40 + v), put2 = (m, u, v, y, q) => { const w = at(u, v); put(sc.at(p[0], p[1]), m, w[0], y, w[1], Object.assign({ ry: ang }, q)); };
      put2(M.box, 0, 4, -2, { s: [130, 5.4, 104], c: 0xc9ccd0 }); put2(M.box, 0, -47.5, 3.4, { s: [130, .4, 2], c: 0xffd21f, nl: 1 }); for (const u of [-38, 34]) put2(M.crane, u, -30, 3.4, { c: ports % 2 ? 0xe8542f : 0x2f86c9 }); for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) { const h = 1 + Math.floor(R() * 3.4); for (let k = 0; k < h; k++) put2(M.cont, -52 + i * 13, 4 + j * 8, 3.4 + k * 4.2, { s: [11.6, 4.1, 5], c: CC[Math.floor(R() * 6)] }); }
      const w = at(0, -66); if (free(w[0], w[1], 26)) put(sc.at(w[0], w[1]), M.ship, w[0], 0, w[1], { ry: Math.atan2(A[0], A[1]), s: 1.4, c: 0x24507e }); }
    // 防波堤と灯台
    for (const [a1, a2, off] of [[-380, 60, 190], [250, 520, 260], [-1000, -640, 170]]) { let last = null; for (let a = a1; a <= a2; a += 26) { const c = coast(a), p = W(a, Math.min(c - off, c - 60)), q = W(a + 26, Math.min(coast(a + 26) - off, coast(a + 26) - 60)); if (!free(p[0], p[1], 14) || !free(q[0], q[1], 14)) { continue; } const b = sc.at(p[0], p[1]); beam(b, [p[0], 1, p[1]], [q[0], 1, q[1]], 9, 5.4, 0xcfd2cf); beam(b, [p[0] - S[0] * 3.4, 4.4, p[1] - S[1] * 3.4], [q[0] - S[0] * 3.4, 4.4, q[1] - S[1] * 3.4], 1.4, 2, 0xdfe1dc); for (let k = 0; k < 3; k++) put(b, M.rock, p[0] - S[0] * 8 + A[0] * k * 9, .6, p[1] - S[1] * 8 + A[1] * k * 9, { s: 3.2, ry: k * 2, c: 0xb3b8ba }); if (!last) put(b, M.light, p[0], 3, p[1], { c: 0xe2452f }); last = q; } if (last) put(sc.at(last[0], last[1]), M.light, last[0], 3, last[1], { c: a1 < 0 ? 0x2f9e78 : 0xe2452f, s: 1.1 }); }
    // 船
    spots(7, 380, 46, 50, sea(20)).forEach((e, i) => put(sc.at(e.x, e.z), i % 2 ? M.ferry : M.ship, e.x, 0, e.z, { ry: R() * TAU, s: 1.15, c: [0xc33b33, 0x2f86c9, 0x2f3b46][i % 3] })); spots(34, 200, 9, 10, sea(6)).forEach((e, i) => put(sc.at(e.x, e.z), i % 3 ? M.boat : M.sail, e.x, 0, e.z, { ry: R() * TAU, s: 1.2, c: [0x2f86c9, 0xe2452f, 0xffffff, 0xf2b63c][i % 4] }));
    // つり橋：スタートの正面の沖を横切る
    { let aM = -1e9, dm = 1e9; for (let i = 0; i < t.n; i += 5) { const [a, d] = AD(t.x[i], t.z[i]); aM = Math.max(aM, a); dm = Math.min(dm, d); } const a = aM + 190, d0 = coast(a) + 60, d1 = Math.min(d0 - 1300, dm * .8), y = 38, tw = [lerp(d0, d1, .24), lerp(d0, d1, .76)], at = (d, h, e) => { const p = W(a + (e || 0), d); return [p[0], h, p[1]]; }, B = d => { const p = W(a, d); return far.at(p[0], p[1]); }, col = 0xf4f7f8, red = 0xe8604a;
      const nseg = 26, H = 150; for (let i = 0; i < nseg; i++) beam(B(lerp(d0, d1, i / nseg)), at(lerp(d0, d1, i / nseg), y), at(lerp(d0, d1, (i + 1) / nseg), y), 17, 4, col);
      for (const d of tw) { for (const e of [-9, 9]) { const p = at(d, -2, e); put(B(d), M.trap, p[0], -2, p[2], { ry: ang, s: [8, H + 6, 9], c: red }); } for (const h of [y - 6, 80, 112, H - 4]) beam(B(d), at(d, h, -9), at(d, h, 9), 5, 5, red); const p = at(d, -2); put(B(d), M.box, p[0], -2, p[2], { ry: ang, s: [44, 9, 26], c: 0xc9ccc8 }); }
      const cab = d => { const [q, r] = tw; if (d > q) { const f = (d0 - d) / (d0 - q); return lerp(y + 3, H, f * f * .4 + f * .6); } if (d < r) { const f = (d - d1) / (r - d1); return lerp(y + 3, H, f * f * .4 + f * .6); } const f = (d - r) / (q - r); return y + 9 + (H - y - 9) * (2 * f - 1) ** 2; };
      for (const e of [-8.4, 8.4]) for (let i = 0; i < 40; i++) { const u = lerp(d0, d1, i / 40), v = lerp(d0, d1, (i + 1) / 40); beam(B(u), at(u, cab(u), e), at(v, cab(v), e), 1.7, 1.7, red); if (i) beam(B(u), at(u, y, e), at(u, cab(u), e), .5, .5, col, { nl: 1 }); } }
    // 駅の建物
    stationHouse(o, S, 0xfff3dc, 0x3f6f9c);
  },

  /* ---- 雪山の里 ---- */
  snow(o) {
    const { g, R, t, sc, far, free, spots, anim, cx, cz } = o;
    ground(o, 0xffffff, 420, 512, (c, w) => { c.fillStyle = '#eef4fb'; c.fillRect(0, 0, w, w); for (let i = 0; i < 34; i++) { const x = R() * w, y = R() * w, a = 14 + R() * 26, b = 7 + R() * 11; for (const [p, q] of [[0, 0], [-w, 0], [w, 0], [0, -w], [0, w]]) { c.fillStyle = '#d3e1f1'; c.beginPath(); c.ellipse(x + p, y + q, a, b, 0, 0, 7); c.fill(); c.fillStyle = '#f9fcff'; c.beginPath(); c.ellipse(x + p - 5, y + q - b * .5, a * .94, b * .8, 0, 0, 7); c.fill(); } } });
    // こおった川：コースの下を横切る
    const ex = t.tx[0], ez = t.tz[0], X = (a, d) => [cx + ex * a + ez * d, cz + ez * a - ex * d], river = (u) => X(140 + 120 * Math.sin(u / 340) + 50 * Math.sin(u / 130), u), rv = []; for (let u = -2600; u <= 2600; u += 40) rv.push(river(u));
    const rail = [X(-1700, -30), X(1700, 60)]; const LU = [(rail[1][0] - rail[0][0]), (rail[1][1] - rail[0][1])];
    const list = [{ pts: rv, w: 58, y: .3, col: 0xbcd2e8 }, { pts: rv, w: 46, y: .6, col: 0x7fb8de }, { pts: rv, w: 20, y: .9, col: 0x9fd0ea }];
    // 村の道と雪の段々畑
    const vill = spots(7, -40, 80, 105), dR = (x, z) => { let d = 1e9; for (const q of rv) d = Math.min(d, Math.hypot(q[0] - x, q[1] - z)); return d; };
    list.push({ pts: rail, w: 11, y: 1.1, col: 0xc3cedb }); { const L = Math.hypot(...LU), nx = LU[1] / L, nz = -LU[0] / L; for (const e of [-.8, .8]) list.push({ pts: rail.map(p => [p[0] + nx * e, p[1] + nz * e]), w: .4, y: 1.5, col: 0x3f4c62 }); }
    spots(26, 60, 26, 30, (x, z) => dR(x, z) > 70).forEach(e => { const a = R() * 3; for (let k = 0; k < 3; k++) { const x = e.x + Math.sin(a) * k * 17, z = e.z + Math.cos(a) * k * 17, d = [Math.cos(a) * 26, -Math.sin(a) * 26]; list.push({ pts: [[x - d[0], z - d[1]], [x + d[0], z + d[1]]], w: 15, y: .5, col: 0xb9cfe6 }, { pts: [[x - d[0] * .95, z - d[1] * .95], [x + d[0] * .95, z + d[1] * .95]], w: 12.4, y: .9, col: 0xfbfdff }); } });
    g.add(ribbon(list)); localTrain(o, rail[0], rail[1], 1.4, 2, 12);
    const railD = (x, z) => { const L = Math.hypot(...LU); return Math.abs((x - rail[0][0]) * LU[1] - (z - rail[0][1]) * LU[0]) / L; }, ok = m => (x, z) => dR(x, z) > 32 + m && railD(x, z) > 7 + m;
    // 合掌造り風の村
    const occ = []; vill.forEach((v, i) => { const a = R() * TAU; for (let k = 0; k < 11; k++) { const q = k / 11 * TAU + R() * .3, d = k % 3 ? v.r * (.55 + R() * .3) : v.r * .2, x = v.x + Math.cos(q) * d, z = v.z + Math.sin(q) * d; if (!ok(10)(x, z) || !free(x, z, 12) || occ.some(p => Math.hypot(p[0] - x, p[1] - z) < 23)) continue; occ.push([x, z]); put(sc.at(x, z), M.gassho, x, 0, z, { ry: a + (R() - .5) * .3, s: .95 + R() * .25 }); } });
    spots(70, 60, 13, 14, ok(12)).forEach(e => { if (occ.some(p => Math.hypot(p[0] - e.x, p[1] - e.z) < 23)) return; occ.push([e.x, e.z]); put(sc.at(e.x, e.z), M.gassho, e.x, 0, e.z, { ry: R() * 6, s: .8 + R() * .3 }); });
    // 針葉樹の森：かたまりで生やす
    const green = [0x2a6b58, 0x347a60, 0x235a50, 0x3f8468]; let cnt = 0; const tree = (x, z) => { if (cnt > 1200 || !ok(3)(x, z) || !free(x, z, 4) || occ.some(p => Math.hypot(p[0] - x, p[1] - z) < 14)) return; cnt++; const s = 1 + R() * 1.1; put(sc.at(x, z), M.fir, x, -.4, z, { s: [s, s * (1 + R() * .3), s], ry: R() * 6, c: green[Math.floor(R() * 4)] }); };
    for (let i = 0; i < 90; i++) { const j = Math.floor(R() * t.n), e = (R() < .5 ? -1 : 1) * (48 + R() * 80), x = t.x[j] + t.rx[j] * e, z = t.z[j] + t.rz[j] * e, k = 5 + R() * 6; if (t.uy[j] > .8) for (let q = 0; q < k; q++) tree(x + (R() + R() - 1) * 34, z + (R() + R() - 1) * 34); }
    for (let i = 0; i < 130; i++) { const x = o.bx0 - 260 + R() * (o.bx1 - o.bx0 + 520), z = o.bz0 - 260 + R() * (o.bz1 - o.bz0 + 520), k = 5 + R() * 7; for (let q = 0; q < k; q++) tree(x + (R() + R() - 1) * 52, z + (R() + R() - 1) * 52); }
    // なだらかな雪の丘、大きな山
    spots(24, 420, 62, 120, ok(110)).forEach(e => put(far.at(e.x, e.z), M.dome, e.x, -6, e.z, { s: [e.r, e.r * .36, e.r * .9], ry: e.x, c: 0xf3f8fd }));
    const pk = [peak('alA', 4, [0x7fa0cc, 0xa9c3e2, 0xffffff], .3, .3), peak('alB', 11, [0x7798c6, 0xa0bcde, 0xffffff], .36, .38), peak('alC', 23, [0x86a6d0, 0xb0c8e6, 0xffffff], .24, .34)]; mountains(o, 19, 860, 230, 540, pk, (x, z, w) => railD(x, z) > w * .5);
    // トンネルの口のある山：ローカル線の両はし
    const tun = []; for (const e of [0, 1]) { const u = LU.map(q => q / Math.hypot(...LU) * (e ? 1 : -1)); let s = 300; const at = s => [cx + u[0] * s, cz + u[1] * s]; let best = null; for (s = 700; s < 1650; s += 30) { const L = Math.hypot(...LU), base = [rail[e][0] - u[0] * (L / 2 - s), rail[e][1] - u[1] * (L / 2 - s)], c = [base[0] + u[0] * 120, base[1] + u[1] * 120]; if (free(c[0], c[1], 150)) { best = [base, c]; break; } } if (!best) continue; const [b, c] = best; tun.push(c); const ry = Math.atan2(u[0], u[1]), B = far.at(b[0], b[1]); put(B, pk[e], c[0], -8, c[1], { ry, s: [210, 230, 150] }); put(B, M.dome, c[0], -8, c[1], { ry, s: [120, 70, 126], c: 0xf3f8fd }); const S1 = sc.at(b[0], b[1]), q = d => [b[0] + u[0] * d, b[1] + u[1] * d]; let p = q(-6); put(S1, M.box, p[0], -1, p[1], { ry, s: [24, 17, 12], c: 0xb9c0c8 }); put(S1, M.box, p[0], 16, p[1], { ry, s: [26, 1.8, 14], c: 0xffffff }); p = q(-12.6); put(S1, M.arch, p[0], 1, p[1], { ry }); }
    // スキー場：ゆるい斜面とリフト
    { let best = null; for (let k = 0; k < 160 && !best; k++) { const a = Math.atan2(ex, ez) + (k % 2 ? 1 : -1) * (.12 + (k >> 2) * .08), d = o.span * .5 + 120 + (k % 4) * 90, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d; if (free(x, z, 200) && railD(x, z) > 60 && tun.every(q => Math.hypot(q[0] - x, q[1] - z) > 480)) best = [x, z]; }
      if (best) { const [x, z] = best, ry = Math.atan2(cx - x, cz - z), f = [Math.sin(ry), Math.cos(ry)], r = [Math.cos(ry), -Math.sin(ry)], H = 190, B = far.at(x, z), P = (u, w) => { const v = clamp(u, 0, 1); return [x + f[0] * (v * 190 - 10) + r[0] * w, H * (1 - v) ** 1.15 + 2 - Math.max(0, Math.abs(w) - 44) * 1.1 * (1 - v), z + f[1] * (v * 190 - 10) + r[1] * w]; };
        put(B, pk[2], x - f[0] * 150, -8, z - f[1] * 150, { ry, s: [250, 310, 120] });
        const p = [], c = [], ix = []; [[-150, -44, 0xe6eff9], [-44, -14, 0xffffff], [-14, 22, 0xe8f1fb], [22, 44, 0xffffff], [44, 150, 0xe6eff9]].forEach(([w0, w1, col]) => { for (let i = 0; i <= 12; i++) { const k = p.length / 3, k0 = 1; p.push(...P(i / 12, w0 * k0), ...P(i / 12, w1 * k0)); c.push(...rgb(col), ...rgb(col)); if (i) ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } }); const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(p, 3)); G.setAttribute('color', new T.Float32BufferAttribute(c, 3)); G.setIndex(ix); G.computeVertexNormals(); g.add(new T.Mesh(G, Toon.mat(0xffffff, { vertexColors: true, side: T.DoubleSide, emissive: 0x7f8a9a })));
        const pts = []; for (let i = 0; i <= 7; i++) { const q = P(i / 7, -2); put(sc.at(x, z), M.lift, q[0], q[1] - 3, q[2], { ry, s: 1.25 }); pts.push([q[0], q[1] + 13.6, q[2]]); } for (let i = 0; i < 7; i++) for (const e of [-5, 5]) beam(sc.at(x, z), pts[i].map((v, j) => v + (j === 1 ? 0 : r[j / 2] * e)), pts[i + 1].map((v, j) => v + (j === 1 ? 0 : r[j / 2] * e)), .35, .35, 0x40506a, { nl: 1 });
        for (let i = 0; i < 60; i++) { const s = R() < .5 ? -1 : 1, q = P(R(), s * (48 + R() * 60)); put(sc.at(x, z), M.fir, q[0], q[1] - 1.5, q[2], { s: 1.2 + R() * .8, ry: R() * 6, c: green[i % 4] }); }
        const cb = new Buf(); put(cb, M.chair, 0, 0, 0, {}); const cg = cb.mesh(o.mat).fill, im = new T.InstancedMesh(cg.geometry, o.mat, 20), ob = new T.Object3D(); im.frustumCulled = false; g.add(im); anim.push((tm, cam) => { im.visible = Math.hypot(cam.position.x - x, cam.position.z - z) < 1300; if (!im.visible) return; for (let i = 0; i < 20; i++) { const k = (i / 20 + tm * .008) % 1, dn = k > .5, u = (dn ? k * 2 - 1 : 1 - k * 2) * 6.999, j = u | 0, h = u - j, e = dn ? 5 : -5; ob.position.set(lerp(pts[j][0], pts[j + 1][0], h) + r[0] * e, lerp(pts[j][1], pts[j + 1][1], h), lerp(pts[j][2], pts[j + 1][2], h) + r[1] * e); ob.rotation.y = ry; ob.updateMatrix(); im.setMatrixAt(i, ob.matrix); } im.instanceMatrix.needsUpdate = true; });
        const q = P(1.08, -20); put(sc.at(x, z), M.gassho, q[0] + f[0] * 30, 0, q[2] + f[1] * 30, { ry, s: 1.8 }); } }
    for (let a = -900; a <= 900; a += 60) { const L = Math.hypot(...LU), c = [(rail[0][0] + rail[1][0]) / 2 + LU[0] / L * a + LU[1] / L * 9, (rail[0][1] + rail[1][1]) / 2 + LU[1] / L * a - LU[0] / L * 9]; if (free(c[0], c[1], 2)) put(sc.at(c[0], c[1]), M.pole, c[0], 0, c[1], { ry: Math.atan2(LU[0], LU[1]) }); }
    stationHouse(o, null, 0x8f6446, 0xf7fbff);
  },

  /* ---- 夜の大都会 ---- */
  city(o) {
    const { g, R, t, sc, far, free, near, anim, cx, cz } = o, BL = 170, RW = 26, gx = v => Math.round((v - cx) / BL), X0 = i => cx + i * BL;
    ground(o, 0xffffff, BL, 1024, (c, w) => { const K = w / BL, r = RW * K; c.fillStyle = '#3a3a6c'; c.fillRect(0, 0, w, w); // 区画のまわりが道
      for (let i = 0; i < 50; i++) { c.fillStyle = i % 2 ? 'rgba(80,80,140,.35)' : 'rgba(30,30,70,.4)'; c.fillRect(r + R() * (w - r * 2), r + R() * (w - r * 2), 20 + R() * 90, 20 + R() * 90); }
      const road = f => { c.save(); if (f) { c.translate(w, 0); c.rotate(Math.PI / 2); } for (const y of [0, w]) { c.fillStyle = '#6a6596'; c.fillRect(0, y - r / 2 - 2.6 * K, w, r + 5.2 * K); c.fillStyle = '#25244c'; c.fillRect(0, y - r / 2, w, r); } c.restore(); }; road(0); road(1); for (const x of [0, w]) for (const y of [0, w]) { c.fillStyle = '#25244c'; c.fillRect(x - r / 2, y - r / 2, r, r); }
      const mark = f => { c.save(); if (f) { c.translate(w, 0); c.rotate(Math.PI / 2); } for (const y of [0, w]) { c.fillStyle = '#ffc861'; c.fillRect(r * .5 + 40, y - 3, w - r - 80, 6); c.fillStyle = '#cfd0f2'; for (let x = r; x < w - r; x += 60) for (const e of [-.25, .25]) c.fillRect(x, y + e * r - 1.5, 30, 3); for (const e of [r * .5 + 8, w - r * .5 - 34]) for (let k = -6; k < 6; k++) c.fillRect(e, y + k * r / 13 + 2, 26, 6); } c.restore(); }; mark(0); mark(1);
      for (let i = 0; i < 6; i++) for (const s of [0, 1]) for (const e of [r * .62, w - r * .62]) { const x = r + (i + .5) * (w - 2 * r) / 6, p = s ? [x, e] : [e, x], q = c.createRadialGradient(...p, 3, ...p, 44); q.addColorStop(0, 'rgba(255,214,130,.8)'); q.addColorStop(1, 'rgba(255,190,110,0)'); c.fillStyle = q; c.fillRect(p[0] - 46, p[1] - 46, 92, 92); } });
    // 地面の絵の角が、道の交差点になるように合わせる
    const gr = g.children[g.children.length - 1]; gr.material.map.offset.set(-(5000 / BL) % 1, -(5000 / BL) % 1);
    const TI = [0xffffff, 0xcfcaff, 0x9fc4ff, 0xffc2b4, 0xe2b4f0, 0xa4dce6], RF = 0x3b3d72, i0 = gx(o.bx0 - 640), i1 = gx(o.bx1 + 640), j0 = Math.round((o.bz0 - 640 - cz) / BL), j1 = Math.round((o.bz1 + 640 - cz) / BL); let bi = 0;
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      const bx = X0(i) + BL / 2, bz = cz + j * BL + BL / 2, dn = near(bx, bz), park = R() < .045; if (dn > 760) continue; const nn = dn > 620 ? 2 : R() < .3 ? 3 : 4, C = (BL - RW - 10) / nn;
      for (let a = 0; a < nn; a++) for (let b = 0; b < nn; b++) {
        if (nn > 2 && a > 0 && a < nn - 1 && b > 0 && b < nn - 1 && R() < .7) continue; const x = bx + (a - (nn - 1) / 2) * C, z = bz + (b - (nn - 1) / 2) * C, w = C * (.62 + R() * .26), d = C * (.62 + R() * .26), B = sc.at(x, z);
        if (park) { if (free(x, z, 6)) for (let k = 0; k < 2; k++) put(B, M.broad, x + (R() - .5) * 20, 0, z + (R() - .5) * 20, { s: 1.3 + R() * .5, c: [0x3f7f8a, 0x4b6fa0, 0x5a5aa8][k] }); continue; }
        if (!free(x, z, Math.hypot(w, d) / 2)) continue; const D = near(x, z), top = 26 + clamp(D - 40, 0, 500) * .5, h = clamp(12 + R() * R() * top * 1.6 + R() * 14, 12, 230), st = R() < .55 ? 0 : 1, c = TI[Math.floor(R() * 6)]; bi++;
        if (h > 60 && R() < .6) { tower(B, x, 0, z, 0, w, h * .62, d, c, st, R, RF); tower(B, x, h * .62, z, 0, w * .7, h * .38, d * .7, c, st, R, RF); } else tower(B, x, 0, z, 0, w, h, d, c, st, R, RF);
        if (D < 420) { put(B, M.cont, x + w * .15, h, z - d * .1, { s: [w * .3, 3 + R() * 3, d * .3], c: 0x5a5c98 }); if (R() < .3) put(B, M.cyl, x - w * .25, h, z + d * .2, { s: [2, 5, 2], c: 0x7f7fc0 }); }
        if (h > 95) { put(B, M.cyl, x, h, z, { s: [.7, 22, .7], c: 0xd0d0f0, nl: 1 }); put(B, M.gbox, x, h + 21, z, { s: 2, c: 0xff4a4a }); }
        const v = R(); if (D < 340 && v < .34) { const e = R() < .5 ? 1 : -1; put(B, M['ne' + (bi % 6)], x + e * (w / 2 + 2.4), Math.min(h - 12, 6 + R() * 16), z - d * .5 + 2, { s: 1.05 }); } else if (D < 460 && v < .48 && h < 60) put(B, M['bd' + (bi % 4)], x, h + 2, z, { ry: Math.atan2(t.x[0] - x, t.z[0] - z) > 0 ? 0 : Math.PI / 2 * (bi % 2), s: w / 26 }); else if (D < 400 && v > .8) put(B, M.gbox, x, h - .8, z, { s: [w + .5, .9, d + .5], c: [0xff4f9a, 0x38e8ff, 0xffd84a, 0x8d6bff][bi % 4] });
      }
      if (dn < 420) for (let k = 0; k < 4; k++) { const x = X0(i) + RW / 2 + 1, z = cz + j * BL + 30 + k * 36; if (free(x, z, 1.5)) put(sc.at(x, z), M.lamp, x, 0, z, { det: 1, ry: Math.PI / 2 }); }
    }
    // 電波塔：骨組みだけの塔に光の輪
    { let best = null; const p = o.TP(0, 0, 0), f = [t.tx[0], t.tz[0]]; for (let k = 0; k < 200 && !best; k++) { const a = Math.atan2(f[0], f[1]) + (k % 2 ? 1 : -1) * (.16 + k * .012), d = 420 + (k % 7) * 60, x = X0(gx(p.x + Math.sin(a) * d)) + BL / 2, z = cz + Math.round((p.z + Math.cos(a) * d - cz) / BL) * BL + BL / 2; if (free(x, z, 44)) best = [x, z]; }
      if (best) { const [x, z] = best, B = far.at(x, z), W = y => 36 * Math.pow(1 - y / 300, 1.7) + 3, ys = [0, 34, 64, 92, 118, 142, 166, 190, 214], c1 = 0xff6a3a, c2 = 0xfff2e6; for (let k = 0; k < ys.length - 1; k++) { const y = ys[k], v = ys[k + 1], a = W(y), b = W(v), c = k % 2 ? c2 : c1; for (let q = 0; q < 4; q++) { const s = [[1, 1], [1, -1], [-1, -1], [-1, 1]], [u, w] = s[q], [u2, w2] = s[(q + 1) % 4]; beam(B, [x + u * a, y, z + w * a], [x + u * b, v, z + w * b], 2.6, 2.6, c); beam(B, [x + u * a, y, z + w * a], [x + u2 * b, v, z + w2 * b], 1.3, 1.3, c, { nl: 1 }); beam(B, [x + u2 * a, y, z + w2 * a], [x + u * b, v, z + w * b], 1.3, 1.3, c, { nl: 1 }); beam(B, [x + u * b, v, z + w * b], [x + u2 * b, v, z + w2 * b], 1.6, 1.6, c); } } put(B, M.box, x, 116, z, { s: [30, 11, 30], c: 0xf4ecff }); put(B, M.gbox, x, 119, z, { s: [30.6, 4, 30.6], c: 0xffe08a }); put(B, M.box, x, 206, z, { s: [15, 8, 15], c: 0xf4ecff }); put(B, M.gbox, x, 208, z, { s: [15.6, 3, 15.6], c: 0x7fe8ff }); put(B, M.trap, x, 214, z, { s: [5, 62, 5], c: c1 }); put(B, M.gbox, x, 276, z, { s: 3.4, c: 0xff4a4a }); } }
    // 高速道路：コースの外側を、道の上に通す
    const ways = []; for (const [vert, s] of [[1, 1], [1, -1], [0, 1], [0, -1]]) { const e = vert ? (s > 0 ? o.bx1 : o.bx0) : (s > 0 ? o.bz1 : o.bz0), c = vert ? cx : cz, k = c + Math.round((e + s * 130 - c) / BL) * BL; let ok = true; for (let q = -1300; q <= 1300 && ok; q += 30) ok = vert ? free(k, cz + q, 9) : free(cx + q, k, 9); if (!ok) continue; const h = 17; ways.push({ vert, k, h });
      for (let q = -1360; q < 1360; q += 40) { const p = u => vert ? [k, h, cz + u] : [cx + u, h, k], a = p(q), b = p(q + 40), B = sc.at(a[0], a[2]); beam(B, a, b, 17, 1.6, 0x7f82b8); const w = e => { const m = [...a], n = [...b]; m[vert ? 0 : 2] += e; n[vert ? 0 : 2] += e; m[1] += 1.4; n[1] += 1.4; return [m, n]; }; for (const e of [-8.2, 8.2]) { beam(B, ...w(e), .6, 1.6, 0xa9abdc); const l = w(e); l[0][1] = l[1][1] = h + 2.4; beam(B, ...l, .3, .3, 0xffb84d, { glow: 1, nl: 1 }); } put(B, M.box, a[0], 0, a[2], { s: [vert ? 5 : 3, h - 2.4, vert ? 3 : 5], c: 0x70739f }); put(B, M.box, a[0], h - 2.4, a[2], { s: [vert ? 15 : 3, 1.8, vert ? 3 : 15], c: 0x70739f }); put(B, M.lamp, a[0], h, a[2], { det: 1, ry: vert ? 0 : Math.PI / 2 }); } }
    // ゆっくり動く車の光
    const N = 260, cars = []; for (let i = 0; i < N; i++) { const w = ways.length && i % 4 === 0 ? ways[(i / 4) % ways.length] : null, v = w ? w.vert : R() < .5, d = R() < .5 ? 1 : -1; cars.push({ v, l: w ? w.k : (v ? cx : cz) + Math.round((R() - .5) * 14) * BL, y: w ? w.h + 1 : .6, a: (R() - .5) * 2600, d, e: d * (4 + (i % 2) * 4) * (w ? .8 : 1) }); }
    const cm = new T.InstancedMesh(new T.BoxGeometry(2.2, 1.5, 4.6), new T.MeshBasicMaterial({ color: 0xffffff }), N), ob = new T.Object3D(), cc = new T.Color(); cars.forEach((e, i) => cm.setColorAt(i, cc.set(e.d > 0 ? 0xfff0c0 : 0xff4438))); cm.frustumCulled = false; g.add(cm);
    anim.push(tm => { cars.forEach((e, i) => { const p = ((e.a + e.d * tm * 14 + 1300) % 2600 + 2600) % 2600 - 1300; ob.position.set(e.v ? e.l + e.e : cx + p, e.y, e.v ? cz + p : e.l + e.e); ob.rotation.y = e.v ? 0 : Math.PI / 2; ob.updateMatrix(); cm.setMatrixAt(i, ob.matrix); }); cm.instanceMatrix.needsUpdate = true; });
    stationHouse(o, null, 0xd8d4ff, 0x4a4f94);
  },

  /* ---- 銀河 ---- */
  space(o) {
    const { g, R, t, anim, sc, far, spots, cx, cz } = o;
    const ball = (r, x, y, z, cs, bands, crat) => { const tx = canvasTex(512, 256, (c, w, h) => { c.fillStyle = cs[0]; c.fillRect(0, 0, w, h); for (let i = 0; i < bands; i++) { c.fillStyle = cs[1 + i % (cs.length - 1)]; const y0 = (i + R() * .6) / bands * h, d = h / bands * (.3 + R() * .5), k = 1 + Math.floor(R() * 3), q = R() * 6; c.beginPath(); for (let a = 0; a <= w; a += 8) c.lineTo(a, y0 + Math.sin(a / w * TAU * k + q) * 5); for (let a = w; a >= 0; a -= 8) c.lineTo(a, y0 + d + Math.sin(a / w * TAU * (k + 1) + q) * 4); c.fill(); } for (let i = 0; i < (crat || 0); i++) { const x = R() * w, y = h * (.15 + R() * .7), q = 6 + R() * 20; c.fillStyle = cs[1]; c.beginPath(); c.arc(x, y, q, 0, 7); c.fill(); c.fillStyle = cs[2]; c.beginPath(); c.arc(x + 2, y + 2, q * .75, 0, 7); c.fill(); } }); const m = new T.Mesh(new T.SphereGeometry(r, 48, 32), Toon.mat(0xffffff, { map: tx, fog: false })); m.position.set(cx + x, y, cz + z); m.rotation.z = .3; g.add(m); Toon.outline(m, { w: 3, max: 30, fade: 20000, color: 0x1c1046 }); return m; };
    const a = Math.atan2(t.tx[0], t.tz[0]), at = (q, d) => [Math.sin(a + q) * d, Math.cos(a + q) * d];
    const P1 = at(-.32, 3400), P2 = at(1.5, 3000), P3 = at(3.4, 3300), P4 = at(.5, 3900); const sat = ball(560, P1[0], 900, P1[1], ['#f2b277', '#d9824f', '#ffd9a0', '#c46a45'], 13); ball(300, P2[0], 1000, P2[1], ['#74d3e4', '#e4fbff', '#48a9c9'], 9); ball(820, P3[0], -700, P3[1], ['#3a62c9', '#5fd0a8', '#e8f6ff', '#2d4fb0'], 14); ball(150, P4[0], 1300, P4[1], ['#d9d2ee', '#a79cc8', '#bfb4dc'], 0, 26);
    [[760, 860, 0xc98f62], [880, 1060, 0xf5d3a2], [1080, 1160, 0xb77fd0]].forEach(([r0, r1, c]) => { const rg = new T.Mesh(new T.RingGeometry(r0, r1, 96), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide, fog: false })); rg.position.copy(sat.position); rg.rotation.set(1.3, .28, 0); g.add(rg); });
    // 小惑星
    const V = new T.Euler(), Q = new T.Matrix4(), fr = () => { Q.makeRotationFromEuler(V.set(R() * 6, R() * 6, R() * 6)); const e = Q.elements; return [[e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]]]; };
    spots(230, 520, 16, 34).forEach((e, i) => { const k = i % 9 === 0 ? 2.1 : 1; put(sc.at(e.x, e.z), M.rock, e.x, -90 + R() * 300, e.z, { fr: fr(), s: [(5 + R() * 9) * k, (4 + R() * 8) * k, (5 + R() * 9) * k], c: [0x9c8fc4, 0x7f74ae, 0xb79ac6, 0x8fa0d8][i % 4] }); if (i % 6 === 0) for (let q = 0; q < 3; q++) put(sc.at(e.x, e.z), M.spike, e.x + (q - 1) * 5, 130 + R() * 90, e.z + 6, { fr: fr(), s: 4 + R() * 4, c: [0x59e0ff, 0xff7ad0, 0xffd35c][i % 3] }); });
    spots(9, 100, 34, 36).forEach((e, i) => put(sc.at(e.x, e.z), M.satel, e.x, 40 + R() * 150, e.z, { fr: fr(), s: 1.6 }));
    // 光の輪（線路を囲む飾り。コースの流れが見える）
    const tor = (B, c, X, Y, r, w, col, N, glow) => { for (let i = 0; i < N; i++) { const p = q => { const u = Math.cos(q) * r, v = Math.sin(q) * r; return [c[0] + X[0] * u + Y[0] * v, c[1] + X[1] * u + Y[1] * v, c[2] + X[2] * u + Y[2] * v]; }; beam(B, p(i / N * TAU), p((i + 1.04) / N * TAU), w, w, col, { glow, nl: glow }); } };
    let k = 0; for (let s = 260; s < t.length; s += 420) { if (t.loops.some(l => s > l.s0 - 330 && s < l.s1 + 420) || t.twists.some(l => s > l.s0 - 60 && s < l.s1 + 60) || t.cautions.some(l => s > l.s0 - 60 && s < l.s1 + 240)) continue; const p = o.TP(s, 0, 6), q = o.TP(s, 0, 0); tor(sc.at(p.x, p.z), [p.x, p.y, p.z], q.fr[0], q.fr[1], 40, 1.5, [0x59e0ff, 0xff7ad0, 0xffd35c][k++ % 3], 48, 1); }
    // 宇宙駅：ゆっくり回る輪
    { const b = new Buf(), X = [1, 0, 0], Y = [0, 1, 0]; tor(b, [0, 0, 0], X, Y, 92, 15, 0xe4e6ff, 32); tor(b, [0, 0, 8.2], X, Y, 92, 3, 0xffe08a, 32, 1); tor(b, [0, 0, -8.2], X, Y, 92, 3, 0x7fe8ff, 32, 1); tor(b, [0, 0, 0], X, Y, 54, 9, 0xb4bdf0, 24); for (let i = 0; i < 3; i++) { const q = i * Math.PI / 3; beam(b, [Math.cos(q) * 92, Math.sin(q) * 92, 0], [-Math.cos(q) * 92, -Math.sin(q) * 92, 0], 6, 6, 0x9fa9ec); } beam(b, [0, 0, -46], [0, 0, 46], 26, 26, 0x8f9cf0); beam(b, [0, 0, 46], [0, 0, 60], 14, 14, 0xffc94d); beam(b, [-60, 0, 40], [60, 0, 40], 26, 1.4, 0x4f7cff);
      const m = b.mesh(o.mat, { w: 2.6, max: 2, fade: 3000, color: o.th.ink }), G = new T.Group(); G.add(m.fill, m.line); let q = null; for (let e = 0; e < 40 && !q; e++) { const d = 520 + e * 40, w = at(.3 + (e % 3) * .15, d), x = t.x[0] + w[0], z = t.z[0] + w[1]; if (o.free(x, z, 100)) q = [x, z]; } if (q) { G.position.set(q[0], 150, q[1]); G.rotation.y = a + .5; g.add(G); anim.push(tm => { m.fill.rotation.z = m.line.rotation.z = tm * .05; }); } }
  },
};
const q90 = i => i * 1.3;
/* スタート駅の駅舎。線路の外側の、あいた所に建てる */
function stationHouse(o, S, wall, roof) {
  const { t, sc, free, R, name } = o, p0 = [t.x[0], t.z[0]], A = [t.tx[0], t.tz[0]]; let D = S; if (!D) { D = [A[1], -A[0]]; if ((o.mx - p0[0]) * D[0] + (o.mz - p0[1]) * D[1] > 0) D = [-D[0], -D[1]]; }
  const big = name === 'city', L = big ? 96 : 62, dep = big ? 34 : 20, h = big ? 52 : 15; let q = null; for (let a = 90; a > -200 && !q; a -= 15) for (const d of [48, 60, 75]) { const at = u => [p0[0] + A[0] * (a + u) + D[0] * d, p0[1] + A[1] * (a + u) + D[1] * d]; if ([-L / 2, -L / 4, 0, L / 4, L / 2].every(u => free(...at(u), dep / 2 + 2))) { q = at(0); break; } } if (!q) return;
  const ry = Math.atan2(D[0], D[1]), b = sc.at(q[0], q[1]), rr = ry, loc = (x, z) => [q[0] + Math.cos(rr) * x + Math.sin(rr) * z, q[1] - Math.sin(rr) * x + Math.cos(rr) * z], pt = (m, x, y, z, e) => { const w = loc(x, z); put(b, m, w[0], y, w[1], Object.assign({ ry: rr }, e)); };
  tower(b, q[0], 1, q[1], rr, L, h, dep, wall, big ? 1 : 0, R, roof); if (big) { tower(b, ...(([x, z]) => [x, h, z])(loc(-L * .2, 0)), rr, 34, 60, 26, wall, 0, R, roof); pt(M.gbox, 0, h - 1.2, 0, { s: [L + 1, 1.4, dep + 1], c: 0x38e8ff }); } else { pt(M.gable, 0, h, 0, { ry: rr + Math.PI / 2, s: [dep + 5, 8, L + 4], c: roof }); pt(M.box, 0, h - 1, 0, { s: [13, 13, dep + 3], c: wall }); pt(M.gable, 0, h + 12, 0, { s: [16, 7, dep + 6], c: roof }); }
  pt(M.clock, 0, big ? h - 10 : h + 7, -(dep / 2 + (big ? .6 : 2.2)), { s: big ? 6 : 4 }); pt(M.st0, 0, big ? h - 26 : h - .4, -(dep / 2 + (big ? .8 : 2.4)), { s: big ? 5.5 : 2.5 });
}
window.World = { build, LANE_COL };
})();
