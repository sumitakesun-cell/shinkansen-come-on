// 車両モデル。名前は架空、形と塗り分けは実在の新幹線を参考にしたアニメ調。window.Trains を公開する
// 使う道具：THREE と toon.js（段つきの塗りと輪郭線）
(function () {
  'use strict';

  // ---- 車体の基本寸法（単位m。レール面が y=0、先頭の鼻は +Z） ----
  const HEAD = 18, MID = 15, HOOD = .26;              // 長さ（ほろを含む）と、ほろの出っぱり
  const TIP = HEAD / 2, BACK = -HEAD / 2 + HOOD, END = MID / 2 - HOOD;
  const BODY = { w: 1.65, cy: 1.75, top: 3.6, bot: .3, nu: 3, nd: 5 }; // 胴体の断面の標準
  const GLASS = '#141c2b', SHINE = '#86b7dc', INK = '#1a2136', DARK = '#2b303a';
  const LW = .042;                                    // 内側の線の太さの半分

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const smax = (a, b, k) => { if (k < 1e-4) return Math.max(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k / 4; };
  const round = (x, p) => x >= 1 ? 1 : Math.pow(1 - Math.pow(1 - Math.max(0, x), p), 1 / p); // 先端の丸み（0で0、1で1）
  // 点をなめらかに結ぶ曲線（行きすぎない3次補間）。C(位置,値, 位置,値, …)。外側は端の値のまま
  function C(...a) {
    const X = [], Y = []; for (let i = 0; i < a.length; i += 2) { X.push(a[i]); Y.push(a[i + 1]); }
    const n = X.length, D = [], S = []; for (let i = 0; i < n - 1; i++) D.push((Y[i + 1] - Y[i]) / (X[i + 1] - X[i]));
    for (let i = 0; i < n; i++) S.push(i === 0 ? D[0] : i === n - 1 ? 0 : D[i - 1] * D[i] <= 0 ? 0 : 2 * D[i - 1] * D[i] / (D[i - 1] + D[i]));
    return t => {
      if (t <= X[0]) return Y[0]; if (t >= X[n - 1]) return Y[n - 1];
      let i = 0; while (t > X[i + 1]) i++;
      const h = X[i + 1] - X[i], u = (t - X[i]) / h, u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * Y[i] + (u3 - 2 * u2 + u) * h * S[i] + (3 * u2 - 2 * u3) * Y[i + 1] + (u3 - u2) * h * S[i + 1];
    };
  }
  const val = (f, p) => typeof f === 'function' ? f(p.t) : f;

  // ---- 塗り分けの部品。p.t＝鼻先からの長さ(m)、p.y＝高さ、p.ax＝中心からの横幅、p.x＝左右 ----
  // f がすべて正の所をぬる。ink を付けると、ふちに一定の太さの線が入る
  const fill = (c, f, ink, b) => ({ c, f, ink: ink == null ? LW : ink, b });
  const band = (c, lo, hi, more, ink) => fill(c, [p => p.y - val(lo, p), p => val(hi, p) - p.y].concat(more || []), ink);
  const above = (c, lo, more, ink) => fill(c, [p => p.y - val(lo, p)].concat(more || []), ink);
  const line = (g, more, w, c) => ({ c: c || INK, line: g, w: w || LW * .6, f: more || [] });
  const lamp = f => fill('#ffffff', f, .05, 'lamp');
  // 運転席の窓：ななめの光・柱・ガラス・ふちの順
  const cab = (f, o) => {
    o = o || {}; const r = [];
    for (const x of o.pillar || []) r.push({ c: o.pc || INK, line: x, w: o.pw || .035, f });
    const g = p => p.x * .8 - (p.t - o.at) * .75;
    r.push({ c: SHINE, f: f.concat([p => g(p) - .1, p => .36 - g(p)]), ink: 0 }, { c: SHINE, f: f.concat([p => g(p) - .46, p => .55 - g(p)]), ink: 0 });
    r.push(fill(GLASS, f, .06)); return r;
  };

  // ---- 8編成の形と色 ----
  // sec の曲線は鼻先からの長さ t(m) に対する値。
  //   w=半幅 top=両肩の高さ bot=下端 cy=いちばん太い高さ ty=鼻先の高さ r=先端の丸みの長さ
  //   ht/hw=中央の盛り上がり（運転席）の高さと半幅  fx/fw/fh=両わきのふくらみの位置・幅・高さ
  const DEF = {
    marukaze: {
      name: 'まるかぜ', desc: 'まる鼻に丸い目。アイボリーに青', main: '#1b4c9c', sub: '#f6efdc',
      L: 4.6, rings: 18, base: '#f8f0da', roof: '#dcd8ca', unit: '#cfccc0', skirt: '#1b4c9c', skirtY: .86, open: true, panto: 'diamond', ac: 5,
      body: { w: 1.65, top: 3.66, cy: 1.75, nu: 2.7 }, win: { p: 1.32, w: .98, y0: 2.03, y1: 2.66 }, bogie: 4.6,
      sec: {
        ty: 1.55, r: 1.5, rp: 2.05, w: C(0, 1.02, .5, 1.2, 1.2, 1.42, 2.4, 1.6, 4.6, 1.65), cy: C(0, 1.55, 3, 1.75),
        top: C(0, 2.02, .5, 2.3, 1.1, 2.55, 1.7, 2.86, 2.5, 3.28, 3.5, 3.58, 4.6, 3.66), bot: C(0, .62, .8, .42, 2, .3),
        nu: C(0, 2, 1.6, 2.15, 4.6, 2.7), nd: C(0, 2.2, 1.5, 3, 4, 5)
      },
      rules: [
        fill('#fdf8ea', [p => .8 - p.t, p => .47 - Math.hypot(p.x, p.y - 1.6)]), // 鼻先の丸いカバー
        ...cab([p => p.t - 1.42 + .12 * p.ax, p => 2.72 - p.t, p => p.y - 2.5 - .1 * p.ax, p => 1.3 - p.ax, p => 3.24 - p.y], { at: 1.9, pillar: [p => p.x, p => p.ax - .98], pc: '#dfe3e6', pw: .045 }),
        band('#1b4c9c', C(0, 1.18, .8, 1.3, 2.6, 1.86, 3.6, 1.9), C(0, 1.86, .7, 1.98, 1.8, 2.14, 2.8, 2.3, 4.2, 2.8))
      ],
      extra: k => { for (const s of [1, -1]) k.eye(s * .93, 1.72, .2); }
    },
    aonagi: {
      name: 'もりかぜ', desc: '長いくちばし。深緑と白にピンク', main: '#00805f', sub: '#ef5f9c',
      L: 10.2, rings: 25, base: '#f8f9fa', roof: '#00805f', unit: '#0a8d6a', skirt: '#a9b1b9', panto: 'wall', wall: '#00765a',
      body: { nu: 3.2 }, win: { p: .8, w: .42, y0: 2.05, y1: 2.6 }, bogie: 5.6,
      sec: {
        ty: .82, r: 1.1, w: C(0, .8, 1, 1.2, 2.6, 1.42, 4.6, 1.56, 7, 1.63, 10.2, 1.65), cy: C(0, .82, 3, 1.02, 7, 1.5, 10.2, 1.75),
        top: C(0, 1.06, 1.2, 1.2, 3, 1.4, 5, 1.72, 7, 2.35, 8.8, 3.2, 10.2, 3.6), bot: C(0, .5, 1, .3),
        ht: C(0, 1.12, 1.4, 1.42, 3.2, 1.76, 4.7, 2.14, 5.7, 2.68, 6.6, 3.12, 7.8, 3.45, 9.4, 3.6), hw: C(0, .5, 3, .72, 5, .92, 7, 1.2, 9, 1.5), hm: 2.3,
        nu: C(0, 2.6, 5, 3, 10.2, 3.2), nd: C(0, 3, 5, 5), fx: C(0, .8, 3, 1.12, 6, 1.24), fw: .34, fh: C(0, 0, 1.2, .1, 3.2, .3, 5.2, .32, 7.4, 0)
      },
      rules: [
        ...cab([p => p.t - 4.5 - .5 * p.ax, p => 6.05 + .55 * p.ax - p.t, p => .92 + .06 * (p.t - 4.6) - p.ax], { at: 5.2, pillar: [p => p.ax - .62], pc: '#0b5f49' }),
        lamp([p => p.t - 1.9, p => 3.5 - p.t, p => p.ax - (.83 + .1 * (p.t - 1.9)), p => p.y - (1.2 + .08 * (p.t - 1.9))]),
        band('#ef5f9c', C(0, .78, 2, .95, 5, 1.2, 8, 1.6, 10, 1.66), C(0, .86, 2, 1.06, 5, 1.35, 8, 1.78, 10, 1.86)),
        above('#00805f', C(0, .8, 2, 1, 5, 1.27, 8, 1.69, 10, 1.76), [], 0)
      ]
    },
    wakaba: {
      name: 'しろなみ', desc: '翼のような両わき。白に青い二本線', main: '#2f9bff', sub: '#ffffff',
      L: 7.4, rings: 24, base: '#fbfcfe', roof: '#e6ebf0', unit: '#ccd4dc', skirt: '#8f99a5', panto: 'wall', wall: '#dfe5ea',
      body: { nu: 3.2 }, win: { p: .86, w: .48, y0: 2.06, y1: 2.62 }, bogie: 4.9,
      sec: {
        ty: .92, r: .75, w: C(0, 1.12, .8, 1.38, 2, 1.54, 4, 1.63, 7.4, 1.65), cy: C(0, .92, 2, 1.15, 5, 1.6, 7.4, 1.75),
        top: C(0, 1.18, 1, 1.36, 2.4, 1.62, 3.8, 2.1, 5.2, 2.85, 6.6, 3.5, 7.4, 3.6), bot: C(0, .5, .8, .3),
        ht: C(0, 1.24, 1, 1.6, 2.2, 1.96, 3.1, 2.34, 4.1, 2.93, 5, 3.32, 6.2, 3.57), hw: C(0, .6, 2, .78, 4, 1.08, 6, 1.4), hm: 2.5,
        nu: C(0, 3, 7.4, 3.2), nd: C(0, 3.6, 3, 5), fx: C(0, 1.0, 2, 1.2, 5, 1.32), fw: .3, fh: C(0, .02, 1, .2, 2.4, .46, 3.8, .42, 5.6, 0)
      },
      rules: [
        ...cab([p => p.t - 2.9 - .28 * p.ax, p => 4.35 + .45 * p.ax - p.t, p => .97 + .1 * (p.t - 3) - p.ax], { at: 3.6, pillar: [p => p.ax - .66], pc: '#c9d2da' }),
        lamp([p => p.t - .85 - .2 * (1.3 - p.ax), p => 2.3 - p.t, p => p.ax - (.86 + .1 * (p.t - .8)), p => p.y - (1.2 + .16 * (p.t - .8))]),
        line(p => p.ax - (.72 + .12 * p.t), [p => p.t - .9, p => 3.0 - p.t], .02, '#8ea2ba'),
        band('#1c5fc4', C(1.5, 1.1, 3, 1.28, 5.5, 1.5), C(1.5, 1.16, 3, 1.5, 5.5, 1.8), [p => p.t - 1.5]),
        band('#1c5fc4', C(1.5, .96, 3, 1.08, 5.5, 1.28), C(1.5, 1.0, 3, 1.18, 5.5, 1.4), [p => p.t - 2.2], 0)
      ]
    },
    mimawari: {
      name: 'みまわり号', desc: 'かものはし顔。黄色に青帯の点検車', main: '#ffc80a', sub: '#1b4c9c',
      L: 6.2, rings: 23, base: '#ffcb14', roof: '#f7bd00', unit: '#e6ae00', skirt: '#7f868f', inspect: true, open: true, panto: 'wall', wall: '#f2b800',
      win: { p: 1.55, w: .5, y0: 2.08, y1: 2.64 }, bogie: 4.3,
      sec: {
        ty: 1.0, r: .6, w: C(0, 1.2, .7, 1.4, 1.8, 1.54, 3.6, 1.63, 6.2, 1.65), cy: C(0, 1, 2, 1.3, 5, 1.7, 6.2, 1.75),
        top: C(0, 1.42, .8, 1.56, 1.8, 1.72, 2.8, 2.05, 4, 2.7, 5.2, 3.4, 6.2, 3.6), bot: C(0, .5, .7, .3),
        ht: C(0, 1.42, .8, 1.6, 1.7, 1.82, 2.3, 2.14, 3.1, 2.76, 4, 3.24, 5.2, 3.56), hw: C(0, .8, 1.8, .95, 3.4, 1.2, 5, 1.45), hm: 3,
        nu: C(0, 3.4, 6.2, 3), nd: C(0, 4, 3, 5), fx: C(0, 1.0, 2, 1.22), fw: .3, fh: C(0, 0, .8, .1, 1.9, .3, 3, .26, 4.6, 0)
      },
      rules: [
        ...cab([p => p.t - 2.2 - .12 * p.ax, p => 3.55 + .4 * p.ax - p.t, p => 1.1 + .06 * (p.t - 2.2) - p.ax], { at: 2.9, pillar: [p => p.ax - .7], pc: '#d9a400' }),
        lamp([p => p.t - .95 - .3 * (1.3 - p.ax), p => 2.0 - p.t, p => p.ax - .82, p => p.y - (1.46 + .1 * (p.t - .9))]),
        fill('#2a3140', [p => p.t - 1.55, p => 1.95 - p.t, p => .24 - p.ax, p => p.y - 1.3], .035), // 前を見るカメラの窓
        band('#1b4c9c', C(1.4, 1.16, 3, 1.38, 4.6, 1.48), C(1.4, 1.3, 3, 1.68, 4.6, 1.84), [p => p.t - 1.4]),
        band('#1b4c9c', C(1.4, .98, 3, 1.14, 4.6, 1.25), C(1.4, 1.05, 3, 1.25, 4.6, 1.37), [p => p.t - 1.8], 0)
      ]
    },
    sumire: {
      name: 'あかねぼし', desc: 'ほそい矢じり鼻。茜色と白に銀の線', main: '#d3162f', sub: '#f7f8f8',
      L: 10, rings: 25, base: '#f8f9fa', roof: '#d3162f', unit: '#bb1229', skirt: '#a9b1b9', crease: 24, panto: 'wall', wall: '#c2132b',
      body: { w: 1.5, nu: 3.1 }, win: { p: .82, w: .44, y0: 1.98, y1: 2.52 }, bogie: 5.8,
      sec: {
        ty: .84, r: .9, w: C(0, .42, 1, .74, 3, 1.08, 5.4, 1.36, 8, 1.48, 10, 1.5), cy: C(0, .84, 4, 1.1, 8, 1.6, 10, 1.75),
        top: C(0, 1.0, 1.5, 1.2, 3.5, 1.45, 5.4, 1.85, 7.2, 2.6, 8.8, 3.36, 10, 3.6), bot: C(0, .5, 1, .3),
        ht: C(0, 1.06, 1.4, 1.4, 3.4, 1.76, 4.9, 2.12, 5.9, 2.66, 6.9, 3.16, 8, 3.46, 9.4, 3.6), hw: C(0, .3, 3, .5, 5, .74, 7, 1.02, 9, 1.35), hm: 1.8,
        nu: C(0, 1.5, 5, 1.7, 8, 2.6, 10, 3.1), nd: C(0, 2, 5, 3, 8, 5), fx: C(0, .5, 3.5, .84, 6, 1.12), fw: .26, fh: C(0, 0, 2, .06, 4, .26, 5.6, .3, 7.4, 0)
      },
      rules: [
        ...cab([p => p.t - 4.7 - .75 * p.ax, p => 6.35 + .65 * p.ax - p.t, p => .71 + .08 * (p.t - 4.8) - p.ax], { at: 5.5, pillar: [p => p.ax - .5], pc: '#8f0f20' }),
        lamp([p => p.t - 2.9, p => 4.5 - p.t, p => p.ax - (.66 + .09 * (p.t - 2.9)), p => (.88 + .09 * (p.t - 2.9)) - p.ax, p => p.y - 1.2]),
        band('#b4bcc6', C(0, .84, 2, 1.05, 4, 1.24, 6, 1.7, 8, 2.52, 9.4, 2.72), C(0, .9, 2, 1.12, 4, 1.34, 6, 1.84, 8, 2.66, 9.4, 2.86)),
        above('#d3162f', C(0, .86, 2, 1.08, 4, 1.29, 6, 1.77, 8, 2.6, 9.4, 2.8), [], 0),
        band('#b4bcc6', 1.5, 1.62, [p => p.t - 8 - 2 * (p.y - 1.5)], 0)
      ]
    },
    momotsuki: {
      name: 'ぎんつき', desc: 'ジェット機の鼻。銀ねずに青い帯', main: '#8fa3bd', sub: '#1f4da0',
      L: 10, rings: 25, base: '#ccd3dc', roof: '#8c99ad', unit: '#7a889e', skirt: '#6e7889', open: true, panto: 'wing',
      body: { w: 1.65, top: 3.62, cy: 1.85, nu: 2.25, nd: 3 }, win: { p: .84, w: .46, y0: 2.12, y1: 2.64 }, bogie: 6,
      sec: {
        ty: 1.36, r: .42, rp: 1.7, w: C(0, .16, .5, .42, 1.5, .78, 3, 1.12, 5, 1.42, 7.5, 1.61, 10, 1.65), cy: C(0, 1.36, 3, 1.56, 7, 1.8, 10, 1.85),
        top: C(0, 1.5, .5, 1.74, 1.5, 2.06, 3, 2.42, 4.6, 2.76, 6.4, 3.16, 8.2, 3.5, 10, 3.62), bot: C(0, 1.24, .5, .98, 1.5, .72, 3, .46, 5, .32, 7, .3),
        ht: C(0, 1.3, 3, 2.1, 4, 2.62, 4.8, 3.02, 5.8, 3.36, 7, 3.54, 9, 3.6), hw: C(3, .3, 4, .62, 5.4, .9, 7.5, 1.1), hm: 2, k: .06,
        nu: C(0, 2, 10, 2.25), nd: C(0, 2, 4, 2.2, 8, 3)
      },
      rules: [
        ...cab([p => p.t - 3.72 - .62 * p.ax * p.ax, p => 5.4 + .4 * p.ax - p.t, p => .74 + .06 * (p.t - 3.7) - p.ax], { at: 4.6, pillar: [p => p.ax - .56], pc: '#5d6c84' }),
        lamp([p => p.t - 1.7, p => 3.0 - p.t, p => p.y - (1.64 + .06 * (p.t - 1.7)), p => (1.8 + .2 * (p.t - 1.7)) - p.y]),
        band('#1f4da0', C(2, 1.5, 5, 1.6, 8, 1.62), C(2, 1.56, 5, 1.8, 8, 1.92), [p => p.t - 2.2]),
        band('#66768f', C(5.5, 2.1, 8, 1.92), C(5.5, 2.3, 7, 2.72, 9, 2.84), [p => p.t - 5.6]),
        above('#8c99ad', C(3, 2.5, 5, 2.72, 7, 3.02, 10, 3.16), [p => p.t - 3.1])
      ]
    },
    soranagi: {
      name: 'そらなぎ', desc: 'ひと流れの顔。白に空色と銅の線', main: '#c9834a', sub: '#4f9fd6',
      L: 6.4, rings: 23, base: '#fbf6e8', roof: '#3f93d0', unit: '#58a5dc', skirt: '#98a0a8', panto: 'wall', wall: '#3f93d0',
      body: { nu: 3 }, win: { p: .84, w: .46, y0: 2.08, y1: 2.64 }, bogie: 4.5,
      sec: {
        ty: .98, r: .95, w: C(0, .92, .9, 1.26, 2.2, 1.5, 4, 1.62, 6.4, 1.65), cy: C(0, .98, 2, 1.25, 5, 1.7, 6.4, 1.75),
        top: C(0, 1.2, .8, 1.48, 2, 1.84, 3.2, 2.36, 4.4, 2.98, 5.6, 3.5, 6.4, 3.6), bot: C(0, .5, .8, .3),
        ht: C(0, 1.26, .7, 1.64, 1.8, 2.12, 2.9, 2.6, 4, 3.08, 5, 3.42, 6.2, 3.59), hw: C(0, .55, 1.8, .85, 3.6, 1.15, 5.4, 1.45), hm: 2.2,
        nu: C(0, 2.3, 3, 2.6, 6.4, 3), nd: C(0, 3, 3, 5), fx: C(0, .9, 2, 1.15), fw: .28, fh: C(0, 0, 1, .1, 2.2, .22, 3.4, .16, 4.8, 0)
      },
      rules: [
        ...cab([p => p.t - 2.6 - .3 * p.ax, p => 4.05 + .45 * p.ax - p.t, p => .97 + .1 * (p.t - 2.6) - p.ax], { at: 3.2, pillar: [p => p.ax - .64], pc: '#2f79b2' }),
        lamp([p => p.t - .85 - .35 * (1.2 - p.ax), p => 2.2 - p.t, p => p.ax - (.7 + .16 * (p.t - .8)), p => p.y - (1.3 + .17 * (p.t - .8))]),
        band('#c47a3e', C(.8, 1.12, 2.5, 1.42, 5, 1.72), C(.8, 1.17, 2.5, 1.55, 5, 1.88), [p => p.t - 1.0], 0),
        band('#1d4d92', C(.8, 1.0, 2.5, 1.2, 5, 1.44), C(.8, 1.12, 2.5, 1.42, 5, 1.72), [p => p.t - 1.0]),
        above('#3f93d0', C(3, 2.5, 3.6, 2.62, 4.6, 2.8, 6, 3.02), [p => p.t - 3.05])
      ]
    },
    fujikaze: {
      name: 'ふじかぜ', desc: 'きりっと短い矢じり鼻。紫に紅花色', main: '#7a3fb0', sub: '#ffc21a',
      L: 7.2, rings: 23, base: '#faf8f1', roof: '#552d8a', unit: '#6a3aa6', skirt: '#a3a9b2', crease: 24, panto: 'wall', wall: '#552d8a', twin: true,
      body: { w: 1.5, nu: 3.1 }, win: { p: .82, w: .44, y0: 2.04, y1: 2.58 }, bogie: 4.9,
      sec: {
        ty: .9, r: .7, w: C(0, .62, .8, .94, 2.2, 1.24, 4, 1.43, 7.2, 1.5), cy: C(0, .9, 3, 1.25, 6, 1.7, 7.2, 1.75),
        top: C(0, 1.1, 1, 1.34, 2.4, 1.66, 3.6, 2.05, 5, 2.8, 6.4, 3.48, 7.2, 3.6), bot: C(0, .5, .8, .3),
        ht: C(0, 1.18, .9, 1.58, 2.2, 1.98, 3.1, 2.34, 4, 2.88, 5, 3.32, 6.2, 3.57), hw: C(0, .4, 2, .62, 4, .92, 6, 1.28), hm: 1.8,
        nu: C(0, 1.6, 3, 1.9, 5.5, 2.7, 7.2, 3.1), nd: C(0, 2.4, 4, 4, 6, 5), fx: C(0, .66, 2.4, 1.0, 4.4, 1.16), fw: .25, fh: C(0, 0, 1.2, .1, 2.6, .3, 3.8, .28, 5.2, 0)
      },
      rules: [
        ...cab([p => p.t - 2.9 - .55 * p.ax, p => 4.45 + .55 * p.ax - p.t, p => .77 + .09 * (p.t - 2.9) - p.ax], { at: 3.6, pillar: [p => p.ax - .52], pc: '#38205c' }),
        lamp([p => p.t - 1.35, p => 2.65 - p.t, p => p.ax - (.74 + .14 * (p.t - 1.35)), p => (.96 + .14 * (p.t - 1.35)) - p.ax, p => p.y - 1.3]),
        band('#ffc21a', C(0, .92, 1.5, 1.14, 3, 1.36, 5, 1.62), C(0, .99, 1.5, 1.25, 3, 1.52, 5, 1.84)),
        band('#f08a1e', C(1, .98, 3, 1.26, 5, 1.52), C(1, 1.06, 3, 1.36, 5, 1.62), [p => p.t - 1.6], 0),
        band('#e04a2c', C(1, .94, 3, 1.18, 5, 1.42), C(1, .98, 3, 1.26, 5, 1.52), [p => p.t - 2.2]),
        above('#552d8a', C(0, .96, 1.5, 1.2, 3, 1.5, 4.4, 2.2, 5.6, 2.7, 6.6, 2.86))
      ]
    }
  };
  const IDS = Object.keys(DEF);

  // ---- 断面 ----
  function shape(o) {
    const hu = Math.max(o.top - o.cy, 1e-4), hd = Math.max(o.cy - o.bot, 1e-4), w = Math.max(o.w, 1e-4);
    return phi => {
      const c = Math.cos(phi), s = Math.sin(phi), n = s >= 0 ? o.nu : o.nd;
      const r = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n), x = w * c * r; let y = o.cy + (s >= 0 ? hu : hd) * s * r;
      if (s > 0 && o.fh > .001) { const e = (Math.abs(x) - o.fx) / o.fw; y += o.fh * Math.exp(-e * e) * smooth(0, .5, (y - o.cy) / hu); } // 両わきのふくらみ
      if (s > 0 && o.ht > o.cy) { // 運転席の盛り上がり
        const u = Math.abs(x) / o.hw, yc = u < 1 ? o.cy + (o.ht - o.cy) * Math.pow(1 - Math.pow(u, o.hm), .8) : o.cy;
        y = smax(y, yc, Math.min(o.k, hu * .5));
      }
      return [x, y];
    };
  }
  function secOf(d, t) { // 鼻先から t(m) の断面
    const s = d.sec, b = d.body; if (!s || t >= d.L) return b;
    const g = (f, z) => typeof f === 'function' ? f(t) : f == null ? z : f, R = round(t / s.r, s.rp || 2.3), ty = s.ty;
    return {
      w: g(s.w) * R, cy: g(s.cy), top: ty + (Math.max(g(s.top), g(s.cy) + .02) - ty) * R, bot: ty + (g(s.bot) - ty) * R, nu: g(s.nu), nd: g(s.nd),
      ht: s.ht ? ty + (g(s.ht) - ty) * R : 0, hw: s.hw ? Math.max(1e-3, g(s.hw) * Math.min(1, R * 1.1)) : 1, hm: s.hm || 2.4, k: (s.k || .14) * smooth(d.L, d.L - 1.2, t),
      fx: g(s.fx, 1), fw: g(s.fw, 1), fh: g(s.fh, 0) * R
    };
  }

  // 角度の分け方（胴体の断面でほぼ等間隔になるように）
  const PHI = (function () {
    const f = shape(BODY), quarter = (a, b, n) => {
      const M = 300, len = [0]; let q = f(a);
      for (let i = 1; i <= M; i++) { const r = f(a + (b - a) * i / M); len.push(len[i - 1] + Math.hypot(r[0] - q[0], r[1] - q[1])); q = r; }
      const out = []; let k = 0;
      for (let i = 0; i < n; i++) { const t = len[M] * i / n; while (len[k + 1] < t) k++; out.push(a + (b - a) * (k + (t - len[k]) / (len[k + 1] - len[k])) / M); }
      return out;
    };
    const H = Math.PI / 2;
    return [].concat(quarter(-H, 0, 4), quarter(0, H, 12), quarter(H, 2 * H, 12), quarter(2 * H, 3 * H, 4));
  })();

  // ---- 三角形をためる入れ物 ----
  function Builder(d) {
    const B = { body: { p: [], n: [], c: [] }, glass: { p: [], n: [], c: [] }, lamp: { p: [], n: [], c: [] } }, Z = d.body;
    const cols = {}, col = h => cols[h] || (cols[h] = new THREE.Color(h));
    // 三角形を1枚。裏返りは法線を見て自動で直す
    function tri(b, h, a, c, e) {
      const ux = c.x - a.x, uy = c.y - a.y, uz = c.z - a.z, vx = e.x - a.x, vy = e.y - a.y, vz = e.z - a.z;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-12) return;
      const flip = nx * (a.n[0] + c.n[0] + e.n[0]) + ny * (a.n[1] + c.n[1] + e.n[1]) + nz * (a.n[2] + c.n[2] + e.n[2]) < 0;
      const k = col(h), t = B[b];
      for (const v of flip ? [a, e, c] : [a, c, e]) { t.p.push(v.x, v.y, v.z); t.n.push(v.n[0], v.n[1], v.n[2]); t.c.push(k.r, k.g, k.b); }
    }
    const poly = (b, h, vs) => { for (let i = 1; i < vs.length - 1; i++) tri(b, h, vs[0], vs[i], vs[i + 1]); };
    const V = (x, y, z, n) => ({ x, y, z, n });
    const flat = (b, h, pts, n) => poly(b, h, pts.map(p => V(p[0], p[1], p[2], n)));
    // 上がすぼまる箱（底面なし）
    function box(b, h, x, y0, y1, z, sx, sz, tx, tz, bottom) {
      tx = tx == null ? 1 : tx; tz = tz == null ? 1 : tz;
      const a = sx / 2, c = sz / 2, A = a * tx, D = c * tz, dy = y1 - y0;
      const q = (u, v, up) => [x + u * (up ? A : a), up ? y1 : y0, z + v * (up ? D : c)];
      const nl = (nx, ny, nz) => { const l = Math.hypot(nx, ny, nz); return [nx / l, ny / l, nz / l]; };
      flat(b, h, [q(-1, -1, 1), q(1, -1, 1), q(1, 1, 1), q(-1, 1, 1)], [0, 1, 0]);
      for (const s of [1, -1]) {
        flat(b, h, [q(s, -1, 0), q(s, 1, 0), q(s, 1, 1), q(s, -1, 1)], nl(s * dy, a - A, 0));
        flat(b, h, [q(-1, s, 0), q(1, s, 0), q(1, s, 1), q(-1, s, 1)], nl(0, c - D, s * dy));
      }
      if (bottom) flat(b, h, [q(-1, -1, 0), q(1, -1, 0), q(1, 1, 0), q(-1, 1, 0)], [0, -1, 0]);
    }
    // 2点をむすぶ細い棒（パンタグラフ用、x方向に幅をもつ）
    function bar(h, x, w, y0, z0, y1, z1, t) {
      const l = Math.hypot(y1 - y0, z1 - z0), ny = (z1 - z0) / l, nz = -(y1 - y0) / l;
      for (const s of [1, -1]) {
        flat('body', h, [[x - w, y0 + s * ny * t, z0 + s * nz * t], [x + w, y0 + s * ny * t, z0 + s * nz * t], [x + w, y1 + s * ny * t, z1 + s * nz * t], [x - w, y1 + s * ny * t, z1 + s * nz * t]], [0, s * ny, s * nz]);
        flat('body', h, [[x + s * w, y0 + ny * t, z0 + nz * t], [x + s * w, y0 - ny * t, z0 - nz * t], [x + s * w, y1 - ny * t, z1 - nz * t], [x + s * w, y1 + ny * t, z1 + nz * t]], [s, 0, 0]);
      }
    }
    // 胴体の側面の点（高さ y、面から off だけ浮かせる）
    function side(sd, y, off) {
      const up = y >= Z.cy, hh = up ? Z.top - Z.cy : Z.cy - Z.bot, u = Math.min(.999, Math.abs(y - Z.cy) / hh), n = up ? Z.nu : Z.nd, x = Z.w * Math.pow(1 - Math.pow(u, n), 1 / n);
      let nx = Math.pow(x / Z.w, n - 1) / Z.w, ny = Math.pow(u, n - 1) / (up ? hh : -hh); const l = Math.hypot(nx, ny); nx /= l; ny /= l;
      return [sd * (x + nx * off), y + ny * off, [sd * nx, ny, 0]];
    }
    // 側面にそった板（窓・ドア）。sk＝上へいくほど z をずらす量（光のすじ用）
    function panel(b, h, sd, z0, z1, y0, y1, off, sk) {
      const N = Math.max(1, Math.round((y1 - y0) / .55)); sk = sk || 0;
      for (let i = 0; i < N; i++) {
        const a = side(sd, lerp(y0, y1, i / N), off), c = side(sd, lerp(y0, y1, (i + 1) / N), off), e = sk * i / N, g = sk * (i + 1) / N;
        poly(b, h, [V(a[0], a[1], z0 + e, a[2]), V(a[0], a[1], z1 + e, a[2]), V(c[0], c[1], z1 + g, c[2]), V(c[0], c[1], z0 + g, c[2])]);
      }
    }
    // 面にそった傾きの大きさ（線の太さをどこでも同じにするため）
    function slope(f, v, info) {
      const h = .004, at = (x, y, z) => f(info({ x, y, z })), o = at(v.x, v.y, v.z), g = [(at(v.x + h, v.y, v.z) - o) / h, (at(v.x, v.y + h, v.z) - o) / h, (at(v.x, v.y, v.z + h) - o) / h];
      const k = g[0] * v.n[0] + g[1] * v.n[1] + g[2] * v.n[2]; return Math.hypot(g[0] - k * v.n[0], g[1] - k * v.n[1], g[2] - k * v.n[2]);
    }
    // 条件の線で面を切り分けて色をぬる（くっきりした塗り分け）
    function paint(vs, rules, i, base) {
      for (; i < rules.length; i++) {
        const r = rules[i]; let ins = vs, hit = true; const outs = [];
        for (const f of r.f) {
          const e = ins.map(v => { const q = v.q || (v.q = rules.info(v)); let a = f.g ? f.sg * f.g(q) : f(q); if (f.g && a < .5 && a > -1.5) a += f.w * slope(f.g, v, rules.info); return Math.abs(a) < 1e-3 ? 0 : a; });
          if (e.every(a => a <= 0)) { hit = false; break; }
          if (e.every(a => a >= 0)) continue;
          const A = [], D = [];
          for (let k = 0; k < ins.length; k++) {
            const a = ins[k], b = ins[(k + 1) % ins.length], da = e[k], db = e[(k + 1) % ins.length];
            if (da >= 0) A.push(a); if (da <= 0) D.push(a);
            if (da * db < 0) {
              const t = da / (da - db), m = V(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t), [0, 1, 2].map(u => lerp(a.n[u], b.n[u], t)));
              A.push(m); D.push(m);
            }
          }
          if (D.length > 2) outs.push(D);
          ins = A;
        }
        if (!hit) continue;
        poly(r.b || 'body', r.c, ins);
        for (const o of outs) paint(o, rules, i + 1, base);
        return;
      }
      poly('body', base, vs);
    }
    // 断面をつないで胴体を作る。crease より鋭い折れ目は角として残す
    function loft(zs, secAt, rules, base, crease) {
      const n = PHI.length, P = zs.map(z => { const f = shape(secAt(z)); return PHI.map(a => { const q = f(a); return [q[0], q[1], z]; }); });
      const F = [], cc = Math.cos((crease || 50) * Math.PI / 180);
      for (let i = 0; i < zs.length - 1; i++) {
        F.push(PHI.map((_, j) => {
          const a = P[i][j], b = P[i][(j + 1) % n], c = P[i + 1][(j + 1) % n], e = P[i + 1][j];
          const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [e[0] - b[0], e[1] - b[1], e[2] - b[2]];
          const N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(N[0], N[1], N[2]) || 1;
          return N.map(q => q / l);
        }));
      }
      const corner = (i, j, me) => {
        const s = [0, 0, 0];
        for (const a of [i - 1, i]) for (const b of [(j + n - 1) % n, j]) {
          const f = F[a] && F[a][b];
          if (f && f[0] * me[0] + f[1] * me[1] + f[2] * me[2] > cc) { s[0] += f[0]; s[1] += f[1]; s[2] += f[2]; }
        }
        const l = Math.hypot(s[0], s[1], s[2]) || 1; return [s[0] / l, s[1] / l, s[2] / l];
      };
      for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < n; j++) {
        const k = (j + 1) % n, me = F[i][j];
        const mk = (a, b) => V(P[a][b][0], P[a][b][1], P[a][b][2], corner(a, b, me));
        paint([mk(i, j), mk(i, k), mk(i + 1, k), mk(i + 1, j)], rules, 0, base);
      }
      return P;
    }
    const cap = (h, ring, dir) => flat('body', h, ring, [0, 0, dir]);
    // 円柱（x 向き）。車輪に使う
    function wheel(x, y, z, R, w, rim, face) {
      const n = 8, sg = Math.sign(x), pt = i => { const a = (i + .5) * 2 * Math.PI / n; return [Math.cos(a), Math.sin(a)]; }, a0 = [], a1 = [];
      for (let i = 0; i < n; i++) { const q = pt(i); a0.push([x + sg * w / 2, y + q[1] * R, z + q[0] * R]); a1.push([x + sg * (w / 2 + .012), y + q[1] * R * .6, z + q[0] * R * .6]); }
      flat('body', rim, a0, [sg, 0, 0]); flat('body', rim, a0.map(q => [q[0] - sg * w, q[1], q[2]]), [-sg, 0, 0]); flat('body', face, a1, [sg, 0, 0]);
      for (let i = 0; i < n; i++) { const p = pt(i), q = pt(i + 1), na = [0, p[1], p[0]], nb = [0, q[1], q[0]], X = x + w / 2, Y = x - w / 2; poly('body', rim, [V(X, y + R * p[1], z + R * p[0], na), V(Y, y + R * p[1], z + R * p[0], na), V(Y, y + R * q[1], z + R * q[0], nb), V(X, y + R * q[1], z + R * q[0], nb)]); }
    }
    function mesh(b, mat) {
      const t = B[b]; if (!t.p.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(t.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(t.n, 3));
      if (b !== 'lamp') g.setAttribute('color', new THREE.Float32BufferAttribute(t.c, 3));
      g.computeBoundingSphere();
      return { g, mat };
    }
    return { V, poly, flat, box, bar, panel, loft, cap, wheel, mesh };
  }

  // ---- 車体の共通部品 ----
  // 連結部のほろ
  function gangway(k, dir, half, d) {
    const z0 = dir * (half - HOOD), z1 = dir * half, b = d.body, f = shape(b), ring = PHI.filter((_, i) => i % 2 === 0).map(a => { const q = f(a); return [q[0] * .93, b.cy + (q[1] - b.cy) * .93]; }), n = ring.length;
    k.flat('body', '#1d2129', ring.map(q => [q[0], q[1], z1]), [0, 0, dir]);
    for (let i = 0; i < n; i++) { const p = ring[i], q = ring[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); k.flat('body', '#4a5260', [[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]], [(q[1] - p[1]) / l, (p[0] - q[0]) / l, 0]); }
  }
  // ドア：枠の線・小窓・取っ手
  function door(k, z, w, glass) {
    const y0 = .86, y1 = 2.86, e = .05;
    for (const s of [1, -1]) {
      for (const q of [-w / 2, w / 2 - e]) k.panel('body', INK, s, z + q, z + q + e, y0, y1, .022);
      k.panel('body', INK, s, z - w / 2, z + w / 2, y1 - e, y1, .022); k.panel('body', INK, s, z - w / 2, z + w / 2, y0, y0 + e, .022);
      if (glass) { k.panel('body', INK, s, z - .22, z + .22, 1.94, 2.62, .022); k.panel('glass', GLASS, s, z - .17, z + .17, 1.99, 2.57, .04); }
    }
  }
  function windows(k, a, b, o) {
    const n = Math.floor((b - a) / o.p), st = o.p, z0 = (a + b - n * st) / 2, h = o.w / 2, m = .045;
    for (let i = 0; i < n; i++) for (const s of [1, -1]) {
      const z = z0 + st * (i + .5);
      k.panel('body', INK, s, z - h - m, z + h + m, o.y0 - m, o.y1 + m, .022);
      k.panel('glass', GLASS, s, z - h, z + h, o.y0, o.y1, .04);
      const sk = Math.min(.24, o.w * .4), q = s > 0 ? -1 : 1, w = o.w * .22, c = z - q * sk / 2 + q * o.w * .06; // ななめの光
      k.panel('glass', SHINE, s, c - w / 2, c + w / 2, o.y0 + .01, o.y1 - .01, .052, q * sk);
    }
  }
  // 屋根の冷房カバー（0番代の古い形だけ、小さな箱が並ぶ）
  function aircon(k, a, b, n, d) {
    const T = d.body.top; for (let i = 0; i < n; i++) k.box('body', d.unit, 0, T - .2, T + .12, lerp(a, b, (i + .5) / n), 1.35, (b - a) / n * .62, .84, .84);
  }
  // 屋根のつなぎ目のカバーと高圧線
  function roofLine(k, a, b, d) {
    const T = d.body.top;
    k.box('body', d.unit, 0, T - .1, T + .07, (a + b) / 2, .34, b - a, .8, .99);
  }
  function pantograph(k, z, d) {
    const T = d.body.top, W = d.body.w, h = '#566070';
    k.box('body', d.unit, 0, T - .2, T + .07, z, 1.9, 4.2, .86, .9);
    if (d.panto !== 'diamond') for (const s of [1, -1]) k.box('body', d.wall || d.unit, s * (W - .42), T - .5, T + (d.panto === 'wing' ? .3 : .46), z, .16, d.panto === 'wing' ? 2.6 : 4.4, .7, .66); // 遮音板
    for (const s of [1, -1]) k.box('body', '#f0f2f4', s * .42, T, T + .2, z - .35, .2, .22, .7, .7); // がいし
    if (d.panto === 'diamond') { // ひし形
      for (const s of [1, -1]) { k.bar(h, 0, .05, T + .12, z + s * .3, T + .42, z + s * 1.0, .035); k.bar(h, 0, .05, T + .42, z + s * 1.0, T + .74, z + s * .12, .03); }
      k.box('body', DARK, 0, T + .72, T + .8, z, 1.7, .4, .94, .8, true);
    } else if (d.panto === 'wing') { // 太い1本柱と翼の形の舟
      k.box('body', '#7d899c', 0, T, T + .56, z, .26, .7, .8, .6); k.box('body', DARK, 0, T + .54, T + .66, z, 1.7, .42, .9, .5, true);
    } else { // くの字の1本うで
      k.box('body', '#7d8796', 0, T, T + .2, z - .5, .5, .6, .8, .8);
      k.bar(h, 0, .07, T + .14, z - .5, T + .36, z + .85, .045); k.bar(h, 0, .055, T + .36, z + .85, T + .72, z - .15, .035);
      k.box('body', DARK, 0, T + .7, T + .78, z - .15, 1.7, .26, .92, .7, true);
    }
  }

  // 台車（zs）のまわりと、すそ・屋根をふくめた塗り分け表を作る
  function bodyRules(d, zs, tip) {
    const src = [], sk = d.skirtY || .56;
    for (const zb of zs) {
      const cut = [p => 1.45 - .5 * (p.y - .3) - Math.abs(p.z - zb), p => .98 - p.y];
      if (d.open) src.push(fill('#262b35', cut, LW)); // 台車が見える形
      else src.push(line(p => Math.abs(p.z - zb) - 1.5, [p => .92 - p.y]), line(p => p.y - .92, [p => 1.5 - Math.abs(p.z - zb)])); // 台車カバーの線
    }
    src.push(fill(d.skirt, [p => sk - p.y]));
    src.push(...d.rules);
    const T = d.body.top, W = d.body.w; // 屋根（鼻の手前まで）
    src.push(fill(d.roof, [p => p.t - d.L - .3, p => p.y - (T - .5), p => W * .8 - p.ax]));
    const out = [], fat = (g, w, sg) => { const f = () => 0; f.g = g; f.w = w; f.sg = sg || 1; return f; };
    for (const r of src) {
      if (r.b === 'lamp') out.push({ c: r.c, b: r.b, f: r.f.map(f => fat(f, -.06)) }, { c: '#8fa6c0', f: r.f });
      else if (r.line) { out.push({ c: r.c, f: [fat(r.line, r.w), fat(r.line, r.w, -1)].concat(r.f) }); continue; }
      else out.push({ c: r.c, b: r.b, f: r.f });
      if (r.ink) out.push({ c: INK, f: r.f.map(f => fat(f, r.ink * 1.6)) });
    }
    out.info = v => ({ x: v.x, ax: Math.abs(v.x), y: v.y, z: v.z, t: tip - v.z });
    return out;
  }
  function wheels(k, zs, d, half) {
    for (const z of zs) {
      const o = half ? d.body : secOf(d, Math.max(.5, TIP - z - 1)), w = o.w * Math.pow(1 - Math.pow((o.cy - .62) / (o.cy - o.bot), o.nd), 1 / o.nd);
      for (const dz of [-.78, .78]) for (const s of [1, -1]) k.wheel(s * (d.open ? w - .1 : w - .4), .43, z + dz, .43, .26, '#3a404b', '#8b949f');
      k.box('body', '#30353f', 0, .16, .5, z, 1.7, 2.2, 1, 1, true);
    }
  }

  // 先頭車（鼻は +Z）
  function buildHead(d) {
    const k = Builder(d), z0 = TIP - d.L, zs = [BACK, z0], bz = [-5.9, TIP - d.bogie];
    for (let i = d.rings - 1; i >= 0; i--) zs.push(TIP - d.L * Math.pow(i / d.rings, 1.6));
    const P = k.loft(zs, z => secOf(d, TIP - z), bodyRules(d, bz, TIP), d.base, d.crease);
    k.cap(DARK, P[0], -1); gangway(k, -1, HEAD / 2, d); wheels(k, bz, d);
    door(k, -7.9, .84, true); door(k, z0 - .42, .62, true); if (d.twin) door(k, z0 - 1.3, .84, true);
    windows(k, -7.4, z0 - (d.twin ? 1.8 : .85), d.win);
    if (d.ac) aircon(k, -8.2, z0 - .2, 5, d); else roofLine(k, -8.4, z0 - .6, d);
    const T = d.body.top;
    k.box('body', DARK, 0, T - .05, T + .24, z0 - .3, .1, .55, .6, .4); // アンテナ
    if (d.inspect) { // 点検車の屋根のカメラと黄色い回転灯
      const z = z0 - 1.5;
      k.box('body', '#e6ae00', 0, T - .15, T + .2, z, 1.5, 1.3, .8, .8); k.box('body', '#2f3a4a', 0, T + .18, T + .42, z, 1.0, .8, .8, .7);
      for (const s of [1, -1]) k.box('body', '#ff7a1a', s * .85, T - .25, T + .2, z + 1.1, .28, .28, .7, .7);
    }
    if (d.extra) d.extra({
      // 丸い目（前を向いた筒の前照灯）。横 x、高さ y、半径 r
      eye(x, y, r) {
        let t = .02; for (; t < 3; t += .02) { const o = secOf(d, t); if (Math.pow(Math.abs(x) / o.w, 2.1) + Math.pow(Math.abs(y - o.cy) / ((y > o.cy ? o.top : o.bot) - o.cy || 1) * Math.sign((y > o.cy ? o.top : o.bot) - o.cy), 2.1) <= 1) break; }
        const z = TIP - t, n = 16, sg = Math.sign(x), N = [sg * .3, 0, .954], X = [.954, 0, -sg * .3];
        const ring = (R, off) => { const o = []; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, c = Math.cos(a) * R, s = Math.sin(a) * R * 1.05; o.push([x + X[0] * c + N[0] * off, y + s, z + X[2] * c + N[2] * off]); } return o; };
        const tube = (h, R0, z0, R1, z1) => { const a = ring(R0, z0), b = ring(R1, z1); for (let i = 0; i < n; i++) { const j = (i + 1) % n, w = (i + .5) / n * 2 * Math.PI; k.flat('body', h, [a[i], a[j], b[j], b[i]], [X[0] * Math.cos(w), Math.sin(w), X[2] * Math.cos(w)]); } };
        tube('#fdf8ea', r * 1.5, -.7, r * 1.42, .2); k.flat('body', INK, ring(r * 1.42, .2), N); k.flat('body', '#c3cad2', ring(r * 1.22, .212), N); k.flat('lamp', '#ffffff', ring(r * .95, .23), N);
      }
    });
    return k;
  }
  function buildMid(d) {
    const k = Builder(d), bz = [-4.9, 4.9], P = k.loft([-END, END], () => d.body, bodyRules(d, bz, 1e3), d.base, d.crease);
    k.cap(DARK, P[0], -1); k.cap(DARK, P[1], 1); gangway(k, 1, MID / 2, d); gangway(k, -1, MID / 2, d); wheels(k, bz, d, true);
    door(k, -6.5, .84, true); door(k, 6.5, .84, true); windows(k, -5.95, 5.95, d.win);
    if (d.ac) { aircon(k, -7, -2.3, 3, d); aircon(k, 2.3, 7, 3, d); } else { roofLine(k, -6.9, -2.3, d); roofLine(k, 2.3, 6.9, d); }
    pantograph(k, 0, d);
    if (d.inspect) { const T = d.body.top; k.box('body', '#e6ae00', 0, T - .15, T + .22, -4.6, 1.5, 1.7, .78, .8); k.box('body', '#2f3a4a', 0, T + .2, T + .46, -4.6, 1, 1, .8, .7); } // 観測ドーム
    return k;
  }

  // ---- マテリアル（全編成で共有） ----
  let M = null, night = false;
  function mats() {
    if (!M) {
      M = {
        body: Toon.mat('#ffffff', { vertexColors: true }),
        glass: Toon.mat('#ffffff', { vertexColors: true, emissive: '#ffd98a', emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
        head: Toon.mat('#f4f8ff', { emissive: '#fff3d0', emissiveIntensity: .35 }),
        tail: Toon.mat('#c01010', { emissive: '#ff1a10', emissiveIntensity: .55 })
      };
      apply();
    }
    return M;
  }
  function apply() {
    if (!M) return;
    M.glass.emissiveIntensity = night ? .95 : 0;
    M.head.emissiveIntensity = night ? 1.6 : .35;
    M.tail.emissiveIntensity = night ? 1.7 : .55;
  }

  // ---- 組み立て（形は1回だけ作って使いまわす） ----
  const cache = {};
  function parts(id) {
    if (cache[id]) return cache[id];
    const d = DEF[id], m = mats();
    d.body = Object.assign({}, BODY, d.body);
    const h = buildHead(d), c = buildMid(d);
    const H = [h.mesh('body', m.body), h.mesh('glass', m.glass), h.mesh('lamp', m.head)].filter(Boolean);
    const R = H.map(e => ({ g: e.g.clone().rotateY(Math.PI), mat: e.mat === m.head ? m.tail : e.mat }));
    return (cache[id] = [H, [c.mesh('body', m.body), c.mesh('glass', m.glass)].filter(Boolean), R]);
  }

  window.Trains = {
    DIM: { head: HEAD, mid: MID },
    LIST: IDS.map(id => ({ id, name: DEF[id].name, desc: DEF[id].desc, main: DEF[id].main, sub: DEF[id].sub })),
    build(id) {
      if (!DEF[id]) id = IDS[0];
      return {
        cars: parts(id).map((ps, i) => {
          const g = new THREE.Group(); g.name = id + '-' + ['head', 'mid', 'tail'][i];
          for (const e of ps) { const b = new THREE.Mesh(e.g, e.mat); g.add(b); if (e.mat === M.body) Toon.outline(b, { w: 3.5, max: .16 }); }
          return g;
        })
      };
    },
    setNight(b) { night = !!b; apply(); }
  };
})();
