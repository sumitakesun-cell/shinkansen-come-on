/* コースの形とレースの計算だけを受け持つ（画面には触らない。Node でもテストできる） */
(function (root) {
'use strict';
const TAU = Math.PI * 2, DEG = Math.PI / 180;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const smoother = t => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

const LANES = 4, LANE_W = 4.7, TRAIN_LEN = 51, DS = 2;
const VMAX = 100;          // 100m/秒 = 時速360km
const BOOST_V = 139, BOOST_T = .9, PAD = 70;   // 加速ゾーン：時速500kmまで、抜けたあとも続く秒数、長さ
const OUT_T = 3.6, BACK_T = .7;   // 吹っ飛んでから走り出すまでの秒数と、最後に線路へ戻ってくる時間
const GRIP = 48;           // カーブのふんばり。安全な速さ = √(GRIP×半径)
const laneOffset = i => (i - (LANES - 1) / 2) * LANE_W;

/* ---- コースの部品 ----
   S(長さ,{y,twist,adj}) 直線。adj:true は輪が閉じるように長さを自動で調整してよい所
   C(角度,半径,{y,bank}) カーブ。＋が右、−が左
   L(半径,ずれ)          たての一回転ループ。y は「終わりの高さ」 */
const S = (len, o) => Object.assign({ k: 'S', len }, o);
const C = (deg, r, o) => Object.assign({ k: 'C', deg, r }, o);
const L = (r, shift, o) => Object.assign({ k: 'L', r, shift: shift || 27 }, o);

const COURSES = [
  { id: 'minato2', name: 'みなと湾岸線', level: 'はじめての人向け', theme: 'sea', laps: 3,
    note: '海の上のループと、落ちたら海の急カーブ',
    segs: [S(420, { adj: 1 }), C(70, 260), S(240, { adj: 1 }), L(52, 27), S(330, { adj: 1 }), C(170, 210, { y: 40, bank: 34 }),
      S(430, { adj: 1, y: 44 }), C(-120, 112, { y: 40, bank: 20 }), S(260, { adj: 1, y: 22 }), C(-120, 125, { y: 10, bank: 20 }), S(200, { adj: 1 })] },
  { id: 'yuki2', name: '雪山スパイラル線', level: 'ふつう', theme: 'snow', laps: 3,
    note: 'らせんで山をのぼり、山の上の急カーブへ',
    segs: [S(360, { adj: 1 }), C(-80, 230, { y: 14 }), S(200, { adj: 1 }), C(440, 210, { y: 84, bank: 32 }), S(330, { adj: 1, y: 92 }),
      C(90, 108, { y: 88, bank: 18 }), S(420, { adj: 1, y: 14 }), L(56, 27), S(220, { adj: 1 }), C(120, 116, { bank: 20 }), S(200, { adj: 1, y: 10 }), C(150, 220, { bank: 32 })] },
  { id: 'yoru2', name: '夜の大都会線', level: 'ふつう', theme: 'city', laps: 3,
    note: '二連ループとひねり、ビル街の急カーブ',
    segs: [S(380, { adj: 1 }), C(90, 210), S(260, { adj: 1, y: 14 }), L(50, 27), S(70), L(50, 27), S(260, { adj: 1 }), C(100, 112, { bank: 18 }),
      S(300, { adj: 1, y: 46 }), C(80, 210, { y: 50 }), S(480, { adj: 1, twist: 1, y: 50 }), C(-100, 210, { bank: 30 }), S(220, { adj: 1, y: 30 }), C(-80, 100, { y: 18, bank: 18 }), S(240, { adj: 1, y: 10 }), C(-90, 210)] },
  { id: 'sora2', name: 'そらの銀河線', level: 'むずかしい', theme: 'space', laps: 2,
    note: '壁のような大カーブと急降下。落ちると宇宙へ',
    segs: [S(420, { adj: 1 }), C(180, 270, { y: 40, bank: 62 }), S(420, { adj: 1, twist: 1, y: 40 }), C(-90, 112, { y: 44, bank: 20 }), S(260, { adj: 1, y: 60 }), L(62, 28), S(360, { adj: 1, y: 100 }),
      C(-180, 240, { y: 110, bank: 55 }), S(560, { adj: 1, y: 12 }), C(100, 107, { bank: 20 }), S(260, { adj: 1 }), L(50, -27), S(260, { adj: 1 }), C(-160, 210, { y: 76, bank: 45 }), S(420, { adj: 1, twist: -1, y: 76 }), C(150, 210, { y: 10, bank: 40 })] },
];
const START_Y = 10;

/* 部品をつないで点の列にする */
function layout(segs) {
  const P = [];               // {x,y,z, ux,uy,uz, k(右＋の曲がり), seg}
  let x = 0, y = START_Y, z = 0, h = 0;
  const loops = [], twists = [], ends = [];
  segs.forEach((g, gi) => {
    const y0 = y, y1 = g.y === undefined ? y : g.y, start = P.length;
    if (g.k === 'L') {
      const ramp = g.r * 1.1, len = TAU * g.r + ramp, n = Math.ceil(len / DS), d = len / n;
      const fx = Math.sin(h), fz = Math.cos(h), rx = -fz, rz = fx;
      const x0 = x, z0 = z; let phi = 0, a = 0, b = 0;
      for (let i = 0; i < n; i++) {
        const s = i * d, u = s / len;
        P.push(pt(x0 + fx * a + rx * g.shift * smooth(u), y0 + b, z0 + fz * a + rz * g.shift * smooth(u),
          -fx * Math.sin(phi), Math.cos(phi), -fz * Math.sin(phi), 0, gi));
        const kk = Math.min(1, s / ramp + .5 * d / ramp, (len - s) / ramp - .5 * d / ramp) / g.r;
        const pm = phi + kk * d / 2; phi += kk * d;
        a += Math.cos(pm) * d; b += Math.sin(pm) * d;
      }
      x = x0 + fx * a + rx * g.shift; z = z0 + fz * a + rz * g.shift;
      loops.push({ i0: start, i1: P.length, x0, z0, x1: x, z1: z, y: y0, r: g.r, fx, fz, rx, rz, shift: g.shift });
      ends.push([x, z]); return;
    }
    let len = g.len, ramp = 0, sign = 0, bank = 0;
    if (g.k === 'C') {
      const arc = Math.abs(g.deg) * DEG * g.r; ramp = Math.min(110, arc * .45); len = arc + ramp;
      sign = Math.sign(g.deg); bank = (g.bank === undefined ? 24 : g.bank) * DEG * sign;
    }
    const n = Math.max(1, Math.round(len / DS)), d = len / n;
    for (let i = 0; i < n; i++) {
      const s = i * d, u = s / len;
      const prof = ramp ? smooth(Math.min(1, s / ramp, (len - s) / ramp)) : 0;
      const k = prof * sign / (g.r || 1);
      const roll = g.twist ? smoother(clamp((u - .12) / .76, 0, 1)) * TAU * g.twist : bank * prof;
      const rx = -Math.cos(h), rz = Math.sin(h);
      P.push(pt(x, y0 + (y1 - y0) * smoother(u), z, rx * Math.sin(roll), Math.cos(roll), rz * Math.sin(roll), k, gi));
      const um = (s + d / 2), km = ramp ? smooth(Math.min(1, um / ramp, (len - um) / ramp)) * sign / g.r : 0;
      const hm = h - km * d / 2; h -= km * d;
      x += Math.sin(hm) * d; z += Math.cos(hm) * d;
    }
    y = y1;
    if (g.twist) twists.push({ i0: start, i1: P.length });
    ends.push([x, z]);
  });
  return { P, loops, twists, x, y, z, h };
}
function pt(x, y, z, ux, uy, uz, k, seg) { return { x, y, z, ux, uy, uz, k, seg }; }

/* 直線の長さを少しずつ変えて、始まりと終わりをぴったり合わせる */
function close(segs) {
  segs = segs.map(g => Object.assign({}, g));
  const end = layout(segs);
  let h = 0; const adj = [];
  let yy = START_Y;              // 坂がきつくなりすぎない長さを下限にする
  segs.forEach((g, i) => {
    const y1 = g.y === undefined ? yy : g.y, near = k => segs[i + k] && segs[i + k].k === 'L';
    if (g.k === 'C') h -= g.deg * DEG;
    if (g.adj) adj.push({ g, dx: Math.sin(h), dz: Math.cos(h), min: Math.max(150, g.twist ? 420 : 0, near(-1) ? 430 : near(1) ? 300 : 0,   // ループの前後はカメラが動くので、まっすぐを長めに
      Math.abs(y1 - yy) * 5.6) });
    yy = y1;
  });
  let ex = end.x, ez = end.z;
  let act = adj;
  for (let it = 0; it < 12; it++) {
    let a = 0, b = 0, c = 0;
    act.forEach(o => { a += o.dx * o.dx; b += o.dx * o.dz; c += o.dz * o.dz; });
    const det = a * c - b * b, lx = -(c * ex - b * ez) / det, lz = -(a * ez - b * ex) / det;
    act.forEach(o => { const w = o.dx * lx + o.dz * lz; o.g.len += w; ex += o.dx * w; ez += o.dz * w; });
    const bad = act.filter(o => o.g.len < o.min - .01);
    if (!bad.length) break;
    bad.forEach(o => { const w = o.min - o.g.len; o.g.len = o.min; ex += o.dx * w; ez += o.dz * w; });
    act = act.filter(o => !bad.includes(o));
  }
  return segs;
}

function gauss(src, n, sigma) {           // 輪になった配列をなめらかにする
  const r = Math.ceil(sigma * 2.6), w = []; let t = 0;
  for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * sigma * sigma)); w.push(v); t += v; }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let a = 0; for (let j = -r; j <= r; j++) a += src[((i + j) % n + n) % n] * w[j + r]; out[i] = a / t; }
  return out;
}

const CAMS = [
  { name: 'うしろ', back: 78, up: 19, ahead: 40, lookUp: 3 },
  { name: 'たかめ', back: 102, up: 40, ahead: 30, lookUp: 0 },
  { name: 'ひろめ', back: 135, up: 66, ahead: 20, lookUp: 0 },
];

function buildTrack(course) {
  const segs = close(course.segs), lay = layout(segs), P = lay.P;
  // 等間隔に並べ直す
  const m = P.length, cum = [0];
  const last = pt(P[0].x, P[0].y, P[0].z, P[0].ux, P[0].uy, P[0].uz, P[0].k, P[0].seg);
  const Q = P.concat([last]);
  for (let i = 1; i <= m; i++) cum.push(cum[i - 1] + Math.hypot(Q[i].x - Q[i - 1].x, Q[i].y - Q[i - 1].y, Q[i].z - Q[i - 1].z));
  const length = cum[m], n = Math.round(length / DS), ds = length / n;
  const A = () => new Float32Array(n);
  const t = { course, segs, n, ds, length, gap: Math.hypot(lay.x, lay.z), x: A(), y: A(), z: A(), tx: A(), ty: A(), tz: A(), ux: A(), uy: A(), uz: A(), rx: A(), ry: A(), rz: A(), k: A(), vsafe: A(), seg: new Int16Array(n), loops: [], twists: [], cautions: [] };
  const mapI = new Int32Array(m + 1); let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * ds; while (cum[j + 1] < s) j++;
    const f = (s - cum[j]) / (cum[j + 1] - cum[j] || 1), a = Q[j], b = Q[j + 1];
    for (const c of ['x', 'y', 'z', 'ux', 'uy', 'uz', 'k']) t[c][i] = a[c] + (b[c] - a[c]) * f;
    t.seg[i] = a.seg;
  }
  for (let i = 0, q = 0; i <= m; i++) { while (q < n - 1 && q * ds < cum[i]) q++; mapI[i] = q; }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    let tx = t.x[b] - t.x[a], ty = t.y[b] - t.y[a], tz = t.z[b] - t.z[a], l = Math.hypot(tx, ty, tz);
    tx /= l; ty /= l; tz /= l;
    let ux = t.ux[i], uy = t.uy[i], uz = t.uz[i]; const d = ux * tx + uy * ty + uz * tz;
    ux -= d * tx; uy -= d * ty; uz -= d * tz; l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
    t.tx[i] = tx; t.ty[i] = ty; t.tz[i] = tz; t.ux[i] = ux; t.uy[i] = uy; t.uz[i] = uz;
    t.rx[i] = ty * uz - tz * uy; t.ry[i] = tz * ux - tx * uz; t.rz[i] = tx * uy - ty * ux;
    t.vsafe[i] = Math.min(400, Math.sqrt(GRIP / Math.max(1e-6, Math.abs(t.k[i]))));
  }
  t.loops = lay.loops.map(o => Object.assign({}, o, { s0: mapI[o.i0] * ds, s1: mapI[Math.min(o.i1, m)] * ds }));
  t.twists = lay.twists.map(o => ({ s0: mapI[o.i0] * ds, s1: mapI[Math.min(o.i1, m)] * ds }));
  // 注意カーブ（全開のままだと危ない所）
  let c0 = -1;
  for (let i = 0; i <= n; i++) {
    const hot = i < n && t.vsafe[i] < VMAX * .97;
    if (hot && c0 < 0) c0 = i;
    if (!hot && c0 >= 0) {
      let v = 999; for (let q = c0; q < i; q++) v = Math.min(v, t.vsafe[q]);
      t.cautions.push({ s0: c0 * ds, s1: i * ds, v, dir: Math.sign(t.k[(c0 + i) >> 1]) }); c0 = -1;
    }
  }
  t.cams = CAMS.map(c => cameraPath(t, c));
  t.boosts = findBoosts(t);
  return t;
}

/* 加速ゾーンを置く所をさがす。時速500kmでも、カメラが急に回らず、カーブで飛び出さない所だけ */
function findBoosts(t) {
  const n = t.n, ds = t.ds, at = s => ((Math.round(s / ds) % n) + n) % n, dirs = t.cams.map(c => {
    const yaw = new Float32Array(n), pit = new Float32Array(n);
    for (let i = 0; i < n; i++) { const dx = c.q[0][i] - c.p[0][i], dy = c.q[1][i] - c.p[1][i], dz = c.q[2][i] - c.p[2][i]; yaw[i] = Math.atan2(dx, dz); pit[i] = Math.atan2(dy, Math.hypot(dx, dz)); }
    return { yaw, pit };
  });
  const speedAt = d => d < 30 ? 118 : d < 215 ? BOOST_V : Math.max(103, BOOST_V - (d - 215) * .19);
  const inside = (s, l, a, b) => l.some(o => { let d = s - o.s0; d = ((d % t.length) + t.length) % t.length; if (d > t.length - a) d -= t.length; return d > -a && d < o.s1 - o.s0 + b; });
  const cost = s0 => {
    if (s0 < 170 || s0 > t.length - 170) return 9;                       // 駅の前後には置かない
    for (let d = -20; d <= PAD + 20; d += 10) if (inside(s0 + d, t.loops, 0, 0) || t.uy[at(s0 + d)] < .97) return 9;
    let m = 0;
    for (let d = 0; d < 410; d += ds * 2) {
      const i = at(s0 + d), j = (i + 2) % n, v = speedAt(d);
      m = Math.max(m, (v / t.vsafe[i]) ** 2 / .8);
      for (const c of dirs) { let y = c.yaw[j] - c.yaw[i]; y = Math.atan2(Math.sin(y), Math.cos(y)); m = Math.max(m, Math.abs(y) / DEG * v / (2 * ds) / 42, Math.abs(c.pit[j] - c.pit[i]) / DEG * v / (2 * ds) / 21); }
      if (m > 1) return 9;
    }
    const q = nextCaution(t, s0); if (q.d < 460) return 9;               // 急カーブまでに、ゆるめて間に合う
    return m;
  };
  const list = []; for (let s = 0; s < t.length; s += 10) { const c = cost(s); if (c <= 1) list.push({ s, c }); }
  const out = []; list.sort((a, b) => a.c - b.c);
  for (const o of list) { if (out.length >= 3) break; if (out.every(q => { const d = Math.abs(q.s0 - o.s); return Math.min(d, t.length - d) > 900; })) out.push({ s0: o.s, s1: o.s + PAD }); }
  return out.sort((a, b) => a.s0 - b.s0);
}

/* 酔いにくいカメラの通り道。先に全部計算して、なめらかにしておく。
   ループの間は中に入らず、うしろの少し離れた所から水平のまま見る。 */
function cameraPath(t, c) {
  const n = t.n, ds = t.ds, raw = Array.from({ length: 6 }, () => new Float32Array(n));
  const at = s => { const i = Math.round(s / ds); return ((i % n) + n) % n; };
  const flat = i => {             // ループの中の点は、入口と出口を結ぶ線におきかえる
    const s = i * ds;
    for (const o of t.loops) if (s >= o.s0 && s < o.s1) { const u = (s - o.s0) / (o.s1 - o.s0); return [o.x0 + (o.x1 - o.x0) * u, o.y, o.z0 + (o.z1 - o.z0) * u]; }
    return [t.x[i], t.y[i], t.z[i]];
  };
  const IN = 240, OUT = 300, GL = 80;
  // 上に別の線路がある所では、ぶつからないように低い位置へ下りておく
  const low = new Float32Array(n), base = CAMS[0];
  if (c !== base) {
    const mark = new Float32Array(n);
    for (let i = 0; i < n; i += 4) for (let j = 0; j < n; j += 6) {
      const dy = t.y[j] - t.y[i];
      if (dy < 18 || dy > c.up + 24 || Math.abs(t.x[j] - t.x[i]) > 34 || Math.abs(t.z[j] - t.z[i]) > 34) continue;
      if (t.loops.some(o => j * ds >= o.s0 && j * ds <= o.s1)) continue;
      mark[i] = 1; break;
    }
    for (let i = 0; i < n; i++) if (mark[i]) for (let d = -240; d <= 380; d += ds) { const k = at(i * ds + d); low[k] = Math.max(low[k], smoother(d < 0 ? 1 + d / 240 : d < 140 ? 1 : 1 - (d - 140) / 240)); }
  }
  for (let i = 0; i < n; i++) {
    const s = i * ds, l = low[i], a = flat(at(s - c.back - (base.back - c.back) * l)), b = flat(at(s + c.ahead));
    const p = [a[0], a[1] + c.up + (base.up - c.up) * l, a[2]], q = [b[0], b[1] + c.lookUp, b[2]];
    let W = 0, sw = 0, SX = 0, SZ = 0, K = 0; const lp = [0, 0, 0], lq = [0, 0, 0];
    for (const o of t.loops) {
      let d = 0;
      if (s < o.s0) d = s - o.s0; else if (s > o.s1) d = s - o.s1;
      if (d < -t.length / 2) d += t.length; if (d > t.length / 2) d -= t.length;
      // 横へよける量。輪の横を通りすぎるまで外側にいる
      const sd = (d <= 0 ? smoother(1 + d / IN) : 1 - smoother((d - 120) / 340)) * 70 * Math.sign(o.shift);
      if (Math.abs(sd) > Math.hypot(SX, SZ)) { SX = o.rx * sd; SZ = o.rz * sd; }
      K = Math.max(K, Math.abs(sd) / 70 * smoother(Math.abs(d) / 70));
      const w = d <= 0 ? smoother(1 + d / IN) : smoother(1 - d / OUT);
      if (w <= 0) continue;
      const B = 95 + o.r * .9 + c.back * .15, cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
      const inL = s >= o.s0 && s <= o.s1, tx = inL ? t.x[i] : cx, ty = inL ? t.y[i] : o.y, tz = inL ? t.z[i] : cz;
      const u = d < 0 ? 0 : d > 0 ? 1 : (s - o.s0) / (o.s1 - o.s0), lx = o.shift * u,
      F = B - GL * smooth(u);   // ループの間も少しずつ前へ進み、出口であわてて追いかけない
      const P = [o.x0 - o.fx * F + o.rx * lx, o.y + 22 + c.up * .5, o.z0 - o.fz * F + o.rz * lx];
      const cy = o.y + o.r * .8, Q = [cx + (tx - cx) * .3, cy + (ty - cy) * .15, cz + (tz - cz) * .3];
      for (let e = 0; e < 3; e++) { lp[e] += P[e] * w; lq[e] += Q[e] * w; }
      sw += w; W = Math.max(W, w);
    }
    if (W > 0) for (let e = 0; e < 3; e++) { p[e] += (lp[e] / sw - p[e]) * W; q[e] += (lq[e] / sw - q[e]) * W; }
    p[0] += SX; p[2] += SZ;
    // 横から見ている間は、列車のまん中へ目を向ける
    const mid = at(s - 18), kk = Math.min(1, K * 1.6) * .85; q[0] += (t.x[mid] - q[0]) * kk; q[1] += (t.y[mid] + 6 - q[1]) * kk * .6; q[2] += (t.z[mid] - q[2]) * kk;
    // 急カーブでは、列車が画面の横へ外れないように目を寄せる
    const cn = nextCaution(t, s - 40), cw = cn ? smoother(1 - (cn.d - 20) / 130) * .45 : 0; for (let e = 0; e < 3; e += 2) q[e] += ((e ? t.z : t.x)[at(s - 20)] - q[e]) * cw;
    for (let e = 0; e < 3; e++) { raw[e][i] = p[e]; raw[e + 3][i] = q[e]; }
  }
  const sg = 36 / ds;
  return { p: [0, 1, 2].map(e => gauss(raw[e], n, sg)), q: [3, 4, 5].map(e => gauss(raw[e], n, sg)) };
}

const lerpAt = (t, arr, s) => { const f = ((s / t.ds) % t.n + t.n) % t.n, i = f | 0, j = (i + 1) % t.n; return arr[i] + (arr[j] - arr[i]) * (f - i); };

/* 線路の上の1点。off は横のずれ（右が＋） */
function sample(t, s, off, o) {
  const f = ((s / t.ds) % t.n + t.n) % t.n, i = Math.min(t.n - 1, f | 0), j = (i + 1) % t.n, g = f - i;
  const L = a => a[i] + (a[j] - a[i]) * g;
  o.rx = L(t.rx); o.ry = L(t.ry); o.rz = L(t.rz);
  o.x = L(t.x) + o.rx * off; o.y = L(t.y) + o.ry * off; o.z = L(t.z) + o.rz * off;
  o.tx = L(t.tx); o.ty = L(t.ty); o.tz = L(t.tz); o.ux = L(t.ux); o.uy = L(t.uy); o.uz = L(t.uz);
  return o;
}

/* ---- レース ---- */
const LEVELS = [
  { name: 'やさしい', power: [.935, .955, .968], corner: .93, band: .05, slip: .10, bold: .05, grace: .55 },
  { name: 'ふつう', power: [.966, .98, .99], corner: .98, band: .035, slip: .06, bold: .03, grace: .8 },
  { name: 'つよい', power: [.98, .988, .996], corner: 1.01, band: .014, slip: .02, bold: .012, grace: 1 },
];
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function createRace(o) {
  const t = o.track, rand = rng(o.seed || 1), lv = LEVELS[o.level], pw = lv.power.slice();
  for (let i = pw.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pw[i], pw[j]] = [pw[j], pw[i]]; }
  const R = { track: t, laps: o.laps, goal: o.laps * t.length, time: 0, events: [], cars: [], done: false };
  let c = 0;
  for (let i = 0; i < LANES; i++) {
    const me = i === o.lane;
    R.cars.push({ lane: i, me, s: 0, v: 0, heat: 0, out: 0, safe: 0, lap: 1, rank: i + 1, finish: 0, power: me ? 1 : pw[c++], thr: 0, load: 0, lapT: [], lapStart: 0, derails: 0, top: 0, lazy: 0, boost: 0, near: null, brave: false });
  }
  R.me = R.cars[o.lane];
  R.step = (dt, throttle) => step(R, dt, throttle, lv, rand);
  return R;
}
/* CPUの考え方：少し先のカーブを見て、間に合うように力を抜く */
function brain(R, c, lv, rand, dt) {
  const t = R.track;
  if (c.lazy > 0) { c.lazy -= dt; return 0; }
  if (rand() < lv.slip * dt) c.lazy = .25 + rand() * .35;
  // 急カーブに近づくたびに、たまに減速し忘れる（吹っ飛ぶ）
  const q = nextCaution(t, c.s), nw = q && q.d < 220 ? q.c : null;
  if (nw !== c.near) { c.near = nw; c.brave = !!nw && !c.finish && R.time > 8 && rand() < lv.bold; }
  if (c.brave) return 1;
  if (c.heat > .5) return 0;
  for (let d = 0, far = c.v > 104 ? 300 : 130; d <= far; d += 10) {
    const i = Math.floor((((c.s + d) / t.ds) % t.n + t.n) % t.n), vs = t.vsafe[i] * lv.corner;
    if (vs < 130 && c.v > Math.sqrt(vs * vs + 2 * 30 * d)) return 0;
  }
  return 1;
}
function step(R, dt, throttle, lv, rand) {
  const t = R.track; R.time += dt;
  for (const c of R.cars) {
    const i = Math.floor(((c.s / t.ds) % t.n + t.n) % t.n);
    let thr = c.me && !c.finish ? clamp(throttle, 0, 1) : brain(R, c, lv, rand, dt);
    let vm = VMAX * 1.02 * c.power;
    if (!c.me) vm *= 1 + clamp((R.me.s - c.s) / 170, -1, 1) * lv.band;     // 離れすぎないように少しだけ調整
    if (c.finish) { thr = thr ? .7 : 0; vm *= .8; }
    if (c.out > 0) { c.out -= dt; thr = 0; if (c.out <= 0) { c.out = 0; c.v = 0; c.heat = 0; c.safe = 1.5; c.brave = false; R.events.push({ type: 'back', car: c }); } }
    if (c.safe > 0) c.safe -= dt;
    const slope = t.ty[i];
    // 加速ゾーン：アクセルを入れて通ると、一気に時速500kmへ。ゆるめるとすぐ終わる
    if (c.boost > 0) c.boost = thr > 0 ? c.boost - dt : 0;
    if (thr > 0 && c.out <= 0 && !c.finish) { const p = c.s % t.length; for (const b of t.boosts) if (p >= b.s0 && p < b.s1) { const z = c.lap + ':' + b.s0; if (c.zone !== z) R.events.push({ type: 'boost', car: c }); c.zone = z; c.boost = BOOST_T; } }
    let a = thr ? (c.v > vm ? -4 - (c.v - vm) * .9 : 40 * thr * (1 - c.v / vm)) : -(26 + c.v * .08);
    if (c.boost > 0) a = Math.max(a, Math.min(95, (BOOST_V * (.97 + .03 * c.power) - c.v) * 3.4));
    a -= 14 * slope;
    if (c.out > 0) { a = -130; c.boost = 0; }                                                  // 線路の上の位置は、すぐに止まる（カメラもそっと止まる）
    if (c.heat > .45) a -= (c.heat - .45) * 14;                               // すべると少しおそくなる
    c.v += a * dt;
    // 逆走はしない。坂とループの途中では最低の速さを保つ
    const floor = c.out > 0 ? 0 : t.uy[i] < .6 || slope > .12 ? 32 : 0;
    if (c.v < floor) c.v = Math.min(floor, c.v + 60 * dt);
    if (c.v < 0) c.v = 0;
    c.thr = thr; c.top = Math.max(c.top, c.v);
    c.load = (c.v / t.vsafe[i]) ** 2;
    if (c.out <= 0) {
      if (c.load > 1 && c.safe <= 0) {
        const h0 = c.heat; c.heat += (c.load - 1) * 1.9 * (c.me ? lv.grace : 1) * dt;
        if (h0 < .45 && c.heat >= .45) R.events.push({ type: 'spark', car: c });
        if (c.heat >= 1) { c.heat = 1; c.out = OUT_T; c.derails++; c.at = { s: c.s, v: c.v, dir: Math.sign(t.k[i]) || 1 }; R.events.push({ type: 'derail', car: c }); }
      } else c.heat = Math.max(0, c.heat - .6 * dt);
    }
    const s0 = c.s; c.s += c.v * dt;
    if (!c.finish && Math.floor(c.s / t.length) > Math.floor(s0 / t.length)) {
      const over = (c.s % t.length) / Math.max(1, c.v), now = R.time - over;
      c.lapT.push(now - c.lapStart); c.lapStart = now;
      if (c.s >= R.goal) { c.finish = now; R.events.push({ type: 'finish', car: c }); }
      else { c.lap++; R.events.push({ type: 'lap', car: c }); }
    }
  }
  const order = R.cars.slice().sort((a, b) => a.finish && b.finish ? a.finish - b.finish : a.finish ? -1 : b.finish ? 1 : b.s - a.s || a.rank - b.rank);
  order.forEach((c, i) => { if (c.me && c.rank !== i + 1 && !c.finish) R.events.push({ type: 'rank', car: c, from: c.rank, to: i + 1 }); c.rank = i + 1; });
  R.order = order; R.done = !!R.me.finish;
}
/* 自分がゴールしたとき、まだ走っている編成のタイムを見積もる */
function results(R) {
  return R.cars.map(c => ({ car: c, time: c.finish || R.time + (R.goal - c.s) / Math.max(40, (c.s / Math.max(1, R.time))), est: !c.finish }))
    .sort((a, b) => a.time - b.time);
}
/* 次の注意カーブまでの距離（中にいるときは0） */
function nextCaution(t, s) {
  const p = ((s % t.length) + t.length) % t.length; let best = null, bd = 1e9;
  for (const c of t.cautions) { let d = c.s0 - p; if (p >= c.s0 && p < c.s1) d = 0; else if (d < 0) d += t.length; if (d < bd) { bd = d; best = c; } }
  return best && { c: best, d: bd };
}
const api = { COURSES, LEVELS, CAMS, LANES, LANE_W, TRAIN_LEN, OUT_T, BACK_T, BOOST_V, VMAX, GRIP, laneOffset, buildTrack, sample, lerpAt, createRace, results, nextCaution, clamp, smooth, smoother };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
