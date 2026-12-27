// 使い方: node tests/check.js  コースの形・カメラ・レースの釣り合いを確かめる
const S = require('../sim.js'); let bad = 0;
const ng = m => { bad++; console.log('  ✗ ' + m); };
const only = process.argv[2]; // コース番号を付けると、そのコースだけ調べる
for (const c of S.COURSES.filter((_, i) => only === undefined || i === +only)) {
  const t = S.buildTrack(c), n = t.n;
  console.log(`\n■ ${c.name} 1周${t.length.toFixed(0)}m  閉じ誤差${t.gap.toFixed(3)}  直線[${t.segs.filter(g => g.adj).map(g => g.len.toFixed(0))}]`);
  console.log('  注意カーブ', t.cautions.map(q => `${q.s0.toFixed(0)}-${q.s1.toFixed(0)}(${(q.v * 3.6).toFixed(0)}km/h)`).join(' '));
  console.log('  加速ゾーン', t.boosts.map(b => b.s0.toFixed(0)).join(' ')); if (t.boosts.length < 2) ng('加速ゾーンが少ない');
  if (t.gap > .5) ng('輪が閉じていない');
  // 線路どうしの重なり
  let cross = 0, minD = 1e9, w = 0, hit = {};
  for (let i = 0; i < n; i += 3) for (let j = i + 40; j < n; j += 3) {
    if (n - (j - i) < 40) continue;
    const dx = t.x[i] - t.x[j], dy = t.y[i] - t.y[j], dz = t.z[i] - t.z[j], h = Math.hypot(dx, dz);
    if (h > 25) continue;
    const need = 21; // 面どうしの近さ：法線方向の差で見る
    const nd = Math.abs(dx * t.ux[i] + dy * t.uy[i] + dz * t.uz[i]), ld = Math.abs(dx * t.rx[i] + dy * t.ry[i] + dz * t.rz[i]);
    const d3 = Math.hypot(dx, dy, dz);
    if (d3 < 24 && nd < 9 && ld < need) hit[Math.floor(i * t.ds / 60) * 60 + '/' + Math.floor(j * t.ds / 60) * 60] = [nd.toFixed(1), ld.toFixed(1), d3.toFixed(1)];
    if (h < 3 && Math.abs(dy) > 12) cross++;
  }
  if (Object.keys(hit).length) ng('線路が重なる ' + JSON.stringify(hit));
  console.log('  立体交差の点', cross, ' 高さ', Math.min(...t.y).toFixed(0), '〜', Math.max(...t.y).toFixed(0));
  let maxS = 0; for (let i = 0; i < n; i++) if (Math.abs(t.uy[i]) > .5 && !t.loops.some(o => i * t.ds >= o.s0 && i * t.ds <= o.s1)) maxS = Math.max(maxS, Math.abs(t.ty[i]));
  console.log('  いちばん急な坂', (maxS * 100).toFixed(0) + '%');
  t.cams.forEach((cm, ci) => {
    let yaw = 0, pit = 0, near = 1e9, ns = 0, pv = null, pacc = 0, dmax = 0, off = 0, offS = 0, spd = 0, pp = null;
    for (let i = 0; i < n; i++) {
      const p = cm.p.map(a => a[i]), q = cm.q.map(a => a[i]), dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
      const Y = Math.atan2(dx, dz), X = Math.atan2(dy, Math.hypot(dx, dz));
      if (pv) { let d = Y - pv[0]; d = Math.atan2(Math.sin(d), Math.cos(d)); const dt = t.ds / Math.min(S.VMAX, t.vsafe[i] * 1.12); if (Math.abs(d) / dt > yaw) { yaw = Math.abs(d) / dt; pacc = i * t.ds; } pit = Math.max(pit, Math.abs(X - pv[1]) / dt); }
      { const m = (i - Math.round(8 / t.ds) + n) % n; let d = Math.atan2(t.x[m] - p[0], t.z[m] - p[2]) - Y; d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 57.3; if (d > off) { off = d; offS = i * t.ds; } }
      if (pp) spd = Math.max(spd, Math.hypot(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]) / t.ds); pp = p;
      pv = [Y, X]; dmax = Math.max(dmax, Math.hypot(p[0] - t.x[i], p[1] - t.y[i], p[2] - t.z[i]));
      for (let j = 0; j < n; j += 2) { const ex = p[0] - t.x[j], ey = p[1] - t.y[j], ez = p[2] - t.z[j], e = Math.hypot(ex, ey, ez); if (e < 30) { const nd = Math.abs(ex * t.ux[j] + ey * t.uy[j] + ez * t.uz[j]), ld = Math.abs(ex * t.rx[j] + ey * t.ry[j] + ez * t.rz[j]); const m = Math.max(nd, ld - 11); if (m < near) { near = m; ns = i * t.ds; } } }
    }
    console.log(`  カメラ${S.CAMS[ci].name}: 横まわり最大${(yaw * 57.3).toFixed(0)}°/秒@${pacc.toFixed(0)} たて${(pit * 57.3).toFixed(0)}°/秒 移動は列車の${spd.toFixed(1)}倍 線路との最小すき間${near.toFixed(1)}@${ns.toFixed(0)} 列車までの最大距離${dmax.toFixed(0)} 先頭車の横ずれ最大${off.toFixed(0)}°@${offS.toFixed(0)}`);
    if (spd > 2.2) ng('カメラの追いかけが速すぎる'); if (off > 17) ng('列車が画面の横へ外れる'); if (near < 5) ng('@'+ns.toFixed(0)+'カメラが線路に近すぎる'); if (yaw * 57.3 > 50) ng('カメラの横まわりが速すぎる');
  });
  // レース：いろいろな走り方
  const pol = {
    'ずっと全開': () => 1,
    '上手(注意カーブ前でゆるめる)': (r) => { const m = r.me, q = S.nextCaution(t, m.s); if (m.heat > .55) return 0; return q && m.v > Math.sqrt((q.c.v * 1.05) ** 2 + 60 * q.d) ? 0 : 1; },
    'ふつう(おそめに反応)': (r) => { const m = r.me; m._l = m._l || 0; if (m.heat > .5) m._l = .5; if (m._l > 0) { m._l -= 1 / 60; return 0; } return 1; },
  };
  for (const k in pol) for (let lv = 0; lv < 3; lv++) {
    const rk = []; let T = 0, D = 0, E = 0;
    for (let sd = 1; sd <= 12; sd++) { const r = S.createRace({ track: t, laps: c.laps, level: lv, lane: sd % 4, seed: sd * 77 }); let g = 0; while (!r.done && g++ < 60 * 400) { r.step(1 / 60, pol[k](r)); r.events.length = 0; } if (!r.done) ng('ゴールできない'); rk.push(S.results(r).findIndex(q => q.car.me) + 1); T += r.me.finish; D += r.me.derails; E += r.cars.reduce((a, q) => a + (q.me ? 0 : q.derails), 0); }
    console.log(`  ${k} / ${S.LEVELS[lv].name}: 順位${rk.join('')} 平均${(T / 12).toFixed(1)}秒 脱線${(D / 12).toFixed(1)} 相手の脱線${(E / 12).toFixed(1)}`);
  }
}
console.log(bad ? `\n問題 ${bad} 件` : '\nすべてOK'); process.exitCode = bad ? 1 : 0;
