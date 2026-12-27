// 音（すべてWeb Audioで合成）。window.Sound を公開する
(function () {
  'use strict';

  let ctx = null, dead = false, paused = false, unlockAt = -1e9;
  let sfxBus, musBus, noiseBuf, echo, eng = null;
  const vol = { sfx: 1, music: 1 };
  const clamp01 = v => { v = +v; return v > 0 ? Math.min(1, v) : 0; }; // NaNも0になる
  const ms = () => Date.now();
  // 失敗しても絶対にゲームを止めない
  const safe = f => function () { try { return f.apply(null, arguments); } catch (e) { return undefined; } };

  // ---- 準備 ----
  function init() {
    if (ctx || dead) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { dead = true; return; }
    try {
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor(), out = ctx.createGain();
      comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 8; comp.attack.value = .004; comp.release.value = .22;
      out.gain.value = .72;
      comp.connect(out); out.connect(ctx.destination);
      sfxBus = gain(vol.sfx, comp); musBus = gain(vol.music * MUSIC, comp);
      // ノイズ（2秒をくり返す）
      const n = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); let seed = 12345;
      for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = seed / 0x3fffffff - 1; }
      // 曲用のやまびこ
      echo = ctx.createDelay(1); echo.delayTime.value = .34;
      const fb = gain(.32, echo), wet = gain(.35, musBus); echo.connect(fb); echo.connect(wet);
    } catch (e) { ctx = null; dead = true; }
  }
  const MUSIC = .42;
  function gain(v, to) { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  function filt(type, f, q, to) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; }
  const running = () => ctx && !paused && ctx.state === 'running';
  // unlock直後は再開が終わる前でも鳴らす予約をしてよい
  const canPlay = () => running() || (ctx && !paused && ms() - unlockAt < 400);
  function wake() { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } }

  function unlock() {
    const first = !ctx;
    init(); if (!ctx) return;
    paused = false;
    if (first || ctx.state !== 'running') {
      unlockAt = ms(); wake();
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
    }
    if (song == null && wantSong != null) startSong(wantSong);
  }

  // ---- 走行音 ----
  function makeEngine() {
    const g = gain(0, sfxBus), e = { g, last: 0 };
    const osc = (type, f, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
    const noise = (to, rate) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(); };
    // モーターのうなり（少しずらした2音）
    e.motG = gain(0, g); e.motF = filt('lowpass', 400, .6, e.motG);
    e.m1 = osc('triangle', 60, e.motF); e.m2 = osc('sawtooth', 60, gain(.22, e.motF)); e.m2.detune.value = 7;
    // インバータの「ウィーン」
    e.invG = gain(0, g); e.invF = filt('bandpass', 700, 1.4, e.invG); e.inv = osc('square', 400, e.invF);
    // 風
    e.winG = gain(0, g); e.winF = filt('lowpass', 300, .3, e.winG); noise(e.winF, 1);
    // 転がり音
    e.rolG = gain(0, g); e.rolF = filt('bandpass', 90, .8, e.rolG); noise(e.rolF, .5);
    // 車輪のきしみ（ゆらぎつき）
    e.sqG = gain(0, g); e.sq1 = filt('bandpass', 1900, 16, e.sqG); e.sq2 = filt('bandpass', 2750, 20, gain(.6, e.sqG)); noise(e.sq1, .93); noise(e.sq2, .81);
    const wob = gain(70); osc('sine', 5.3, wob); wob.connect(e.sq1.frequency); wob.connect(e.sq2.frequency);
    return e;
  }
  // 速度→インバータ音の高さ。段が切りかわるたびに音が下がってまた上がる
  function invFreq(v) {
    if (v < .1) return 380;
    const step = [[.1, 21], [.2, 13], [.33, 8.5], [.5, 5.6], [.72, 4.1]];
    let r = step[0][1]; for (const s of step) if (v >= s[0]) r = s[1];
    return 170 * r * v + 40;
  }
  function engine(speed01, throttle01, load01) {
    if (!running()) return;
    const n = ms(); if (!eng) eng = makeEngine();
    if (n - eng.last < 30) return; // 予約をためすぎない
    eng.last = n;
    const v = clamp01(speed01), a = clamp01(throttle01), l = clamp01(load01), t = ctx.currentTime;
    const set = (p, x, tau) => p.setTargetAtTime(x, t, tau || .09);
    const f = 48 + 250 * Math.pow(v, .85), move = Math.min(1, v * 12);
    set(eng.g.gain, .62, .1);
    set(eng.m1.frequency, f); set(eng.m2.frequency, f * 2);
    set(eng.motF.frequency, 260 + 700 * v); set(eng.motG.gain, (.05 + .07 * a) * (.25 + .75 * move) * (1 - .35 * v));
    const iv = invFreq(v);
    set(eng.inv.frequency, iv, .035); set(eng.invF.frequency, iv * 1.1 + 120, .05);
    set(eng.invG.gain, move * (.012 + .03 * a) * (1 - .72 * v), .12);
    set(eng.winF.frequency, 260 + 1150 * v * v); set(eng.winG.gain, .17 * Math.pow(v, 1.7));
    set(eng.rolF.frequency, 75 + 95 * v); set(eng.rolG.gain, .34 * Math.pow(v, .9));
    const q = Math.max(0, (l - .68) / .32) * Math.min(1, v * 2.5);
    set(eng.sqG.gain, .62 * q * q, .12); set(eng.sq1.frequency, 1750 + 450 * l, .2);
  }
  function engineStop() { if (eng && ctx) { eng.g.gain.setTargetAtTime(0, ctx.currentTime, .12); eng.last = 0; } }

  // ---- 部品の音 ----
  // 1つの音。o: type, v音量, f2終わりの高さ, a立ち上がり, lp高音カット, hold(伸ばす)
  function tone(to, t, f, dur, o) {
    const s = ctx.createOscillator(), g = ctx.createGain(), a = o.a || .005, v = o.v || .1;
    s.type = o.type || 'sine'; s.frequency.setValueAtTime(f, t);
    if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
    if (o.det) s.detune.value = o.det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a);
    if (o.hold) g.gain.setValueAtTime(v, t + Math.max(a, dur * o.hold));
    g.gain.exponentialRampToValueAtTime(.0004, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .02);
    s.connect(o.lp ? filt('lowpass', o.lp, .5, g) : g); g.connect(to);
    s.start(t); s.stop(t + dur + .04);
    return g;
  }
  function hiss(to, t, dur, o) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), b = filt(o.ft || 'bandpass', o.f, o.q || 1, g), a = o.a || .004;
    s.buffer = noiseBuf; s.loop = true;
    if (o.f2) { b.frequency.setValueAtTime(o.f, t); b.frequency.exponentialRampToValueAtTime(o.f2, t + dur); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v, t + a);
    g.gain.exponentialRampToValueAtTime(.0004, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .02);
    s.connect(b); g.connect(to); s.start(t, Math.random() * 1.5); s.stop(t + dur + .04);
  }
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  // ---- 効果音 ----
  const FX = {
    count(o, t) { tone(o, t, 587, .26, { v: .22, type: 'triangle' }); tone(o, t, 1174, .14, { v: .05 }); },
    go(o, t) { for (const m of [74, 78, 81, 86]) tone(o, t, hz(m), .75, { v: .1, type: 'triangle', hold: .3 }); hiss(o, t, .4, { v: .05, f: 1500, f2: 5000 }); },
    warn(o, t) { tone(o, t, 784, .16, { v: .2, a: .015 }); tone(o, t + .15, 622, .24, { v: .2, a: .015 }); },
    spark(o, t) { for (let i = 0; i < 4; i++) hiss(o, t + i * .035 + Math.random() * .02, .07, { v: .5, f: 3200 + Math.random() * 2200, q: 3 }); hiss(o, t, .22, { v: .3, f: 2400, f2: 1300, q: 5 }); },
    derail(o, t) {
      hiss(o, t, .75, { v: .4, ft: 'lowpass', f: 2600, f2: 180 });
      tone(o, t, 150, .5, { v: .38, f2: 38 });
      for (const [d, f] of [[.06, 410], [.2, 330], [.36, 275]]) { tone(o, t + d, f, .22, { v: .08, type: 'square', lp: 1300 }); tone(o, t + d, f * 2.76, .16, { v: .035 }); }
      tone(o, t + .3, 1250, 1.5, { v: .09, type: 'sine', f2: 260, a: .08 });  // ひゅーっと落ちる音
    },
    splash(o, t) { hiss(o, t, 1.1, { v: .5, ft: 'lowpass', f: 3800, f2: 300, a: .01 }); hiss(o, t + .12, .8, { v: .22, f: 2600, f2: 900, q: .7, a: .08 }); tone(o, t, 120, .4, { v: .3, f2: 40 }); },
    land(o, t) { tone(o, t, 95, .5, { v: .45, f2: 32 }); hiss(o, t, .5, { v: .4, ft: 'lowpass', f: 900, f2: 120 }); },
    boom(o, t) { tone(o, t, 110, .9, { v: .6, f2: 26 }); hiss(o, t, 1.3, { v: .6, ft: 'lowpass', f: 3200, f2: 90, a: .006 }); hiss(o, t + .03, .3, { v: .3, f: 1800, f2: 500, q: .7 }); for (let i = 0; i < 5; i++) hiss(o, t + .3 + i * .13 + Math.random() * .06, .1, { v: .1, f: 1500 + Math.random() * 2000, q: 3 }); },
    boost(o, t) { hiss(o, t, 1.2, { v: .5, f: 500, f2: 4200, q: .9, a: .07 }); tone(o, t, 180, .8, { v: .16, f2: 980, type: 'sawtooth', lp: 2200, a: .02 }); [79, 86, 91].forEach((m, i) => tone(o, t + i * .06, hz(m), .3, { v: .09, type: 'triangle' })); },
    rev(o, t) { tone(o, t, 62, .5, { v: .3, f2: 118, type: 'sawtooth', lp: 620, a: .03, hold: .35 }); tone(o, t, 124, .42, { v: .1, f2: 262, type: 'square', lp: 900, a: .03 }); hiss(o, t, .34, { v: .22, f: 420, f2: 1500, q: .8, a: .03 }); },
    back(o, t) { [67, 72, 79].forEach((m, i) => tone(o, t + i * .07, hz(m), .3, { v: .12, type: 'triangle' })); },
    lap(o, t) { [79, 84, 88].forEach((m, i) => { tone(o, t + i * .085, hz(m), .4, { v: .12, type: 'triangle' }); tone(o, t + i * .085, hz(m + 12), .2, { v: .03 }); }); },
    final(o, t) { [76, 76, 76, 83, 88].forEach((m, i) => { const at = t + [0, .11, .22, .36, .5][i], d = i > 3 ? .6 : .16; tone(o, at, hz(m), d, { v: .12, type: 'triangle' }); tone(o, at, hz(m - 12), d, { v: .05, type: 'sawtooth', lp: 1800 }); }); },
    pass(o, t) { hiss(o, t, .42, { v: .45, f: 500, f2: 2600, q: 1.1, a: .16 }); tone(o, t + .05, 523, .22, { v: .1, f2: 1046, type: 'triangle' }); },
    finish(o, t) {
      // [開始, 長さ, 和音]
      const L = [[0, .15, [67, 72]], [.16, .15, [67, 72]], [.32, .3, [72, 76]], [.64, .15, [71, 74]], [.8, .15, [72, 76]], [.96, .34, [74, 79]], [1.32, .16, [77, 81]], [1.5, 1.7, [72, 76, 79, 84]]];
      for (const [s, d, ch] of L) for (const m of ch) {
        tone(o, t + s, hz(m), d, { v: .06, type: 'sawtooth', lp: 2400, a: .015, hold: .6 }); tone(o, t + s, hz(m), d, { v: .06, type: 'triangle', a: .01, hold: .6 });
      }
      [[0, 48], [.32, 48], [.64, 43], [.96, 43], [1.32, 41], [1.5, 36]].forEach(([s, m], i) => tone(o, t + s, hz(m), i > 4 ? 1.6 : .28, { v: .16, type: 'triangle' }));
      for (let i = 0; i < 9; i++) tone(o, t + 1.55 + i * .09, hz(84 + [0, 4, 7, 12, 16, 19, 24, 19, 24][i]), .4, { v: .035 });
      hiss(o, t + 1.5, 1.1, { v: .07, ft: 'highpass', f: 5000 });
    },
    click(o, t) { tone(o, t, 880, .06, { v: .11, f2: 1320, type: 'triangle' }); }
  };
  const lastPlay = {}, GAP = { spark: 90, warn: 250, pass: 250 };
  function play(name) {
    if (!Object.prototype.hasOwnProperty.call(FX, name) || !canPlay()) return;
    const n = ms(); if (n - (lastPlay[name] || 0) < (GAP[name] || 40)) return; // 連打で音がつぶれないように
    lastPlay[name] = n; FX[name](sfxBus, ctx.currentTime + .005);
  }

  // ---- 曲（すべてオリジナル） ----
  // mel は1小節8こ（8分音符）、0は休み。chords は [低音, 和音...]
  const SONGS = [
    { // 港の昼
      bpm: 116,
      ch: [[48, 64, 67, 72], [45, 64, 69, 72], [41, 65, 69, 72], [43, 62, 67, 71], [48, 64, 67, 72], [40, 64, 67, 71], [41, 65, 69, 72], [43, 62, 65, 71]],
      mel: [[76, 0, 79, 0, 81, 79, 76, 0], [72, 0, 76, 0, 74, 72, 69, 0], [69, 0, 72, 77, 0, 76, 72, 0], [74, 0, 0, 76, 74, 0, 71, 0], [76, 0, 79, 0, 84, 0, 79, 0], [83, 0, 79, 0, 76, 0, 74, 76], [77, 0, 81, 0, 79, 77, 74, 0], [71, 0, 74, 0, 72, 0, 0, 0]],
      step(o, t, i, bar, c, m, d) {
        if (i % 2 === 0) {
          const e = i / 2;
          if (m[e]) { tone(o, t, hz(m[e]), .34, { v: .15, type: 'triangle' }); tone(o, t, hz(m[e]), .16, { v: .035, type: 'square', lp: 2200 }); }
          if (e % 4 === 0) tone(o, t, hz(c[0]), .34, { v: .24, type: 'triangle' });
          if (e % 4 === 3) tone(o, t, hz(c[0] + 7), .2, { v: .16, type: 'triangle' });
          if (e % 2 === 1) for (let k = 1; k < 4; k++) tone(o, t, hz(c[k]), .14, { v: .045, type: 'triangle' });
          hiss(o, t, .05, { v: e % 2 ? .05 : .025, ft: 'highpass', f: 6500 });
          if (e % 4 === 0) kick(o, t, .2);
          if (e % 4 === 2) hiss(o, t, .11, { v: .07, f: 1900, q: .8 });
        }
      }
    },
    { // 雪山
      bpm: 92,
      ch: [[43, 67, 71, 74], [42, 66, 69, 74], [40, 64, 67, 71], [48, 64, 67, 72], [43, 67, 71, 74], [47, 66, 71, 74], [48, 64, 67, 72], [50, 66, 69, 74]],
      mel: [[83, 0, 0, 81, 79, 0, 0, 0], [81, 0, 0, 0, 78, 0, 74, 0], [79, 0, 0, 78, 76, 0, 0, 0], [76, 0, 79, 0, 84, 0, 0, 0], [86, 0, 0, 83, 79, 0, 0, 0], [78, 0, 81, 0, 83, 0, 0, 0], [84, 0, 83, 0, 79, 0, 76, 0], [78, 0, 0, 0, 81, 0, 0, 0]],
      step(o, t, i, bar, c, m, d) {
        const a = c[1 + [0, 1, 2, 1][i % 4]] + (i % 8 > 3 ? 24 : 12);
        bell(o, t, a, .05, .3);
        if (i % 2 === 0 && m[i / 2]) bell(o, t, m[i / 2], .15, .95, true);
        if (i === 0) { tone(o, t, hz(c[0]), d * 15, { v: .2, type: 'triangle', a: .03 }); for (let k = 1; k < 4; k++) tone(o, t, hz(c[k]), d * 17, { v: .035, type: 'triangle', a: .35, hold: .6 }); }
        if (i % 4 === 2) hiss(o, t, .07, { v: .03, ft: 'highpass', f: 7500 }); // 鈴
      }
    },
    { // 夜の都会
      bpm: 112,
      ch: [[45, 60, 64, 69], [41, 60, 65, 69], [48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69], [38, 62, 65, 69], [40, 59, 64, 68]],
      mel: [[76, 0, 0, 74, 0, 72, 0, 69], [0, 0, 72, 0, 77, 0, 76, 0], [79, 0, 0, 76, 0, 74, 0, 72], [0, 0, 74, 0, 71, 0, 67, 0], [76, 0, 0, 74, 0, 72, 0, 81], [0, 0, 79, 0, 77, 0, 72, 0], [74, 0, 77, 0, 81, 0, 79, 77], [76, 0, 0, 0, 80, 0, 0, 0]],
      step(o, t, i, bar, c, m, d) {
        if (i % 2 === 0) {
          tone(o, t, hz(c[0] + (i % 8 === 6 ? 12 : 0)), .2, { v: .15, type: 'sawtooth', lp: 480 });
          const e = i / 2;
          if (m[e]) { const g = tone(o, t, hz(m[e]), .4, { v: .07, type: 'square', lp: 1500, a: .01 }); g.connect(echo); tone(o, t, hz(m[e]), .4, { v: .06, type: 'sawtooth', lp: 1300, det: 9 }); }
        }
        if (i === 0) for (let k = 1; k < 4; k++) tone(o, t, hz(c[k]), d * 16, { v: .04, type: 'sawtooth', lp: 750, a: .12, hold: .7, det: k * 4 - 8 });
        if (i % 4 === 0) kick(o, t, .28);
        if (i % 8 === 4) hiss(o, t, .16, { v: .1, f: 1600, q: .6 });
        if (i % 4 === 2) hiss(o, t, .05, { v: .05, ft: 'highpass', f: 7000 });
      }
    },
    { // 宇宙
      bpm: 72,
      ch: [[38, 62, 66, 69, 73], [35, 62, 66, 69, 74], [43, 62, 66, 71, 74], [45, 62, 64, 69, 76]],
      mel: [[81, 0, 0, 0, 85, 0, 0, 0], [0, 0, 78, 0, 0, 0, 0, 0], [83, 0, 0, 0, 0, 86, 0, 0], [0, 0, 88, 0, 0, 0, 81, 0]],
      step(o, t, i, bar, c, m, d) {
        if (i === 0) {
          tone(o, t, hz(c[0]), d * 17, { v: .12, a: .5, hold: .6 }); tone(o, t, hz(c[0] + 12), d * 17, { v: .05, type: 'triangle', a: .6, hold: .6 });
          for (let k = 1; k < 5; k++) for (const x of [-6, 6]) tone(o, t, hz(c[k]), d * 19, { v: .035, type: 'triangle', a: 1, hold: .6, det: x });
        }
        if (i % 2 === 0 && m[i / 2]) bell(o, t, m[i / 2], .1, 1.4, true);
        if (i % 4 === 2) tone(o, t, hz(c[1 + (i >> 2)] + 12), .5, { v: .035, a: .03 }).connect(echo);
      }
    }
  ];
  function kick(o, t, v) { tone(o, t, 125, .16, { v, f2: 45 }); }
  function bell(o, t, m, v, dur, far) {
    const g = tone(o, t, hz(m), dur, { v }), h = tone(o, t, hz(m) * 2.99, dur * .4, { v: v * .22 });
    if (far) { g.connect(echo); h.connect(echo); }
  }

  let song = null, wantSong = null, songOut = null, stepNo = 0, nextT = 0, timer = null;
  function tick() {
    if (song == null || !running()) return;
    const S = SONGS[song], d = 60 / S.bpm / 4, now = ctx.currentTime;
    // 遅れた分は鳴らさずに飛ばす（裏から戻ったとき一気に鳴らない）
    if (nextT < now) { const k = Math.ceil((now + .04 - nextT) / d); stepNo += k; nextT += k * d; }
    while (nextT < now + .22) {
      const i = stepNo % 16, bar = Math.floor(stepNo / 16) % S.ch.length;
      S.step(songOut, nextT, i, bar, S.ch[bar], S.mel[bar], d);
      stepNo++; nextT += d;
    }
  }
  function stopSong() {
    if (timer) clearInterval(timer); timer = null;
    if (songOut) { const g = songOut; g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, .12); setTimeout(() => { try { g.disconnect(); } catch (e) { /* 何もしない */ } }, 1500); }
    songOut = null; song = null;
  }
  function startSong(n) {
    stopSong(); song = n; songOut = gain(1, musBus); stepNo = 0; nextT = ctx.currentTime + .08;
    timer = setInterval(safe(tick), 50);
  }
  function music(n) {
    n = n == null || !SONGS[n] ? null : +n;
    wantSong = n; if (!ctx || n === song) return;
    if (n == null) stopSong(); else startSong(n);
  }

  // ---- 音量・休止 ----
  function setVolume(o) {
    if (!o) return;
    if (o.sfx != null) vol.sfx = clamp01(o.sfx);
    if (o.music != null) vol.music = clamp01(o.music);
    if (!ctx) return;
    sfxBus.gain.setTargetAtTime(vol.sfx, ctx.currentTime, .03);
    musBus.gain.setTargetAtTime(vol.music * MUSIC, ctx.currentTime, .03);
  }
  function suspend() { paused = true; if (ctx && ctx.state === 'running') { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); } }
  function resume() { paused = false; wake(); }

  window.Sound = {
    unlock: safe(unlock), engine: safe(engine), engineStop: safe(engineStop), play: safe(play),
    music: safe(music), setVolume: safe(setVolume), suspend: safe(suspend), resume: safe(resume)
  };
})();
