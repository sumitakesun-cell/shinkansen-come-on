/* 画面・操作・レースの進行 */
{
'use strict';
const T = window.THREE, S = window.Sim, $ = id => document.getElementById(id);

/* ---- 診断ログ（あとから動きを確かめるための記録。秘密の情報は入れない） ---- */
const Diag = (() => {
  const K = 'shinslot.diag', t0 = performance.now(); let a = [], timer = 0;
  try { const o = JSON.parse(localStorage.getItem(K) || '[]'); if (Array.isArray(o)) a = o.filter(v => typeof v === 'string').slice(-250); } catch (e) { a = []; }
  const save = () => { timer = 0; try { localStorage.setItem(K, JSON.stringify(a.slice(-300))); } catch (e) { /* 保存できない環境でも遊べる */ } };
  return { add(k, d) { a.push(`${new Date().toLocaleString('ja-JP')} +${((performance.now() - t0) / 1000).toFixed(1)}s ${k}${d === undefined ? '' : ' ' + (typeof d === 'string' ? d : JSON.stringify(d))}`); if (a.length > 400) a = a.slice(-300); if (!timer) timer = setTimeout(save, 1500); }, text: () => a.join('\n'), flush: save };
})();
addEventListener('error', e => Diag.add('エラー', `${e.message} ${(e.filename || '').split('/').pop()}:${e.lineno}`));
addEventListener('unhandledrejection', e => Diag.add('エラー', String(e.reason)));
const fail = m => { $('err').textContent = m; $('err').hidden = false; Diag.add('起動失敗', m); };

const KEY = 'shinslot.v1';
const save = { course: 0, train: 0, level: 0, cam: 0, calm: 0, thr: 0, sfx: 80, music: 45, best: {} };
if (matchMedia('(prefers-reduced-motion:reduce)').matches) save.calm = save.cam = 1;
try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'), lim = { course: S.COURSES.length, train: Trains.LIST.length, level: 3, cam: 3, calm: 2, thr: 2, sfx: 101, music: 101 }; for (const k in lim) if (Number.isInteger(o[k]) && o[k] >= 0 && o[k] < lim[k]) save[k] = o[k]; for (const k in o.best || {}) if (Number.isFinite(o.best[k]) && o.best[k] > 0) save.best[k] = o.best[k]; } catch (e) { Diag.add('設定の読みこみ失敗'); }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 保存なしで続ける */ } };
let mode = 'menu';
const snd = (f, ...a) => { if (f === 'unlock' && mode === 'pause') return; try { return window.Sound && Sound[f] && Sound[f](...a); } catch (e) { Diag.add('音のエラー', String(e)); } };
const fmt = v => { const s = Math.round(v * 10) / 10; return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`; };

const boot = () => {
  if (!T) return fail('3Dの部品を読みこめませんでした。インターネットにつないで、もう一度開いてください。');
  let gl;
  try { gl = new T.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return fail('この端末では3Dの画面を出せませんでした。'); }
  let ratio = Math.min(devicePixelRatio || 1, 2); gl.setPixelRatio(ratio);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(55, 1, 1, 9000);
  Diag.add('起動', { 画面: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, 端末: navigator.userAgent.slice(0, 120) });
  $('view').addEventListener('webglcontextlost', e => { e.preventDefault(); Diag.add('3D画面が止まった'); if (mode === 'race' || mode === 'count') pause(); });
  $('view').addEventListener('webglcontextrestored', () => Diag.add('3D画面が戻った'));

  let world = null, track = null, race = null, trains = [], clock = 0, count = 0, held = new Set(), endT = 0, lastWarn = null, attract = 0;
  const calmNow = { yaw: null, p: new T.Vector3(), q: new T.Vector3() };

  const fx = FX.create(scene), puff = fx.puff;

  /* ---- 列車 ---- */
  const DIM = Trains.DIM || { head: 14.4, mid: 14.4 }, LEN = [DIM.head, DIM.mid, DIM.head], MID = [LEN[0] / 2, LEN[0] + LEN[1] / 2, LEN[0] + LEN[1] + LEN[2] / 2];
  const shadowG = new T.PlaneGeometry(3.7, 1), shadowM = new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: .32, depthWrite: false }); shadowG.rotateX(-Math.PI / 2);
  const mk = new T.Mesh(new T.ConeGeometry(1.15, 2, 4), new T.MeshBasicMaterial({ color: 0xffffff })); mk.rotation.x = Math.PI; const marker = new T.Group(); marker.add(mk); marker.visible = false; scene.add(marker);
  function setTrains(ids) {
    trains.forEach(tr => tr.g.removeFromParent()); fx.clear();
    trains = ids.map(id => { const b = Trains.build(id), g = new T.Group(), sh = b.cars.map((c, i) => { g.add(c); const m = new T.Mesh(shadowG, shadowM); m.scale.z = LEN[i]; g.add(m); return m; }); scene.add(g); return { id, info: Trains.LIST.find(l => l.id === id), g, cars: b.cars, sh }; });
  }
  const A = {}, B = {}, M = new T.Matrix4(), vx = new T.Vector3(), vy = new T.Vector3(), vz = new T.Vector3(), turnQ = new T.Quaternion(), axZ = new T.Vector3(0, 0, 1);
  function placeTrain(tr, s, off, c) {
    const back = c && c.out > 0 ? 1 - c.out / S.BACK_T : 1;            // 0→1 で線路へおりてくる
    if (back < 0) return flyTrain(tr);
    const drop = back < 1 ? 24 * (1 - back) * (1 - back) : 0, lean = c && c.heat > 0 && c.out <= 0 ? Math.sign(track.k[Math.floor(((c.s / track.ds) % track.n + track.n) % track.n)]) * c.heat * c.heat * .2 : 0;
    tr.cars.forEach((o, i) => {
      const m = s - MID[i], w = LEN[i] / 2 - 3.2; S.sample(track, m + w, off, A); S.sample(track, m - w, off, B);
      vz.set(A.x - B.x, A.y - B.y, A.z - B.z).normalize(); vy.set(A.ux + B.ux, A.uy + B.uy, A.uz + B.uz).normalize();
      vx.crossVectors(vy, vz).normalize(); vy.crossVectors(vz, vx); M.makeBasis(vx, vy, vz);
      o.quaternion.setFromRotationMatrix(M); o.position.set((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2).addScaledVector(vy, .2);
      const h = tr.sh[i]; h.visible = true; h.quaternion.copy(o.quaternion); h.position.copy(o.position).addScaledVector(vy, -.02);
      o.visible = true; o.position.addScaledVector(vy, drop + Math.abs(lean) * 1.5);
      if (lean) o.quaternion.multiply(turnQ.setFromAxisAngle(axZ, -lean));      // 速すぎると外側へかたむく
    });
  }

  /* ---- 脱線：外向きの力で横へ持っていかれ、進む向きを軸に錐もみしながら飛び、爆発する ---- */
  const G = 25, BOOM = 1.25, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const fv = new T.Vector3(), upV = new T.Vector3(0, 1, 0), spinQ = new T.Quaternion(), dirQ = new T.Quaternion(), axX = new T.Vector3(1, 0, 0);
  function launch(tr, c) {
    S.sample(track, c.at.s, S.laneOffset(c.lane), A); const v = c.at.v, d = -c.at.dir, side = S.clamp(v * v / 240, 24, 36);      // d＝外側（右が＋）。速いほど強く横へ
    tr.fly = tr.cars.map((o, i) => ({ p: o.position.clone(), c: o.position.clone(), o: o.position.clone(), q0: o.quaternion.clone(), q: o.quaternion.clone(), t: -i * .07, th: 0, d, boom: 0, a: new T.Vector3(A.rx, 0, A.rz).multiplyScalar(d * side * 1.15),
      v: new T.Vector3(A.tx * v * .66 + A.rx * d * side * .3, 26 - i, A.tz * v * .66 + A.rz * d * side * .3) }));
    tr.sh.forEach(h => h.visible = false);
    for (let i = 0; i < 7; i++) puff(tr.cars[i % 3].position, 'smoke', 6, 9);
  }
  function stepFly(tr, dt) {
    const y0 = world.fallY, kind = world.splash || 'smoke';
    tr.fly.forEach((f, i) => {
      f.t += dt; if (f.boom) return;
      const go = S.smooth((f.t + .1) / .3), k = S.smooth(f.t / .5);
      f.v.y -= G * dt * go; f.v.addScaledVector(f.a, dt); f.c.addScaledVector(f.v, dt);
      f.th += f.d * dt * (3 + 9.5 * k);                                             // 上が外側へたおれる向きに回りつづける
      // 機体の向き：はじめの向きから、飛んでいく向きへ。そこから少しだけ首をふって、らせんを描く
      fv.copy(f.v).normalize(); vx.crossVectors(upV, fv).normalize(); vy.crossVectors(fv, vx); M.makeBasis(vx, vy, fv); dirQ.setFromRotationMatrix(M);
      f.q.copy(f.q0).slerp(dirQ, k).multiply(spinQ.setFromAxisAngle(axZ, f.th)).multiply(spinQ.setFromAxisAngle(axX, .34 * k));
      const a = f.th - f.d * i * .8, R = 3.4 * k; f.p.copy(f.c).addScaledVector(vx, Math.sin(a) * -R).addScaledVector(vy, (1 - Math.cos(a)) * R * .8);
      if (f.t > 0 && f.t % .09 < dt) puff(f.p, 'smoke', 2.6, 2);
      if (f.t >= BOOM + i * .17 || (y0 !== null && y0 !== undefined && f.c.y < y0 + 3)) {
        f.boom = 1; tr.cars[i].visible = false; fx.boom(f.p, f.v, tr.info, i === 0); if (tr.me || i === 0) snd('play', 'boom');
        if (i === 0 && tr.me) Diag.add('爆発', { 線路からの横: Math.round(Math.hypot(f.p.x - f.o.x, f.p.z - f.o.z)), 秒: +f.t.toFixed(2) });
      }
    });
  }
  function flyTrain(tr) { if (tr.fly) tr.cars.forEach((o, i) => { const f = tr.fly[i]; o.position.copy(f.p); o.quaternion.copy(f.q); o.visible = !f.boom; }); }

  /* ---- 火花 ---- */
  const SN = 140, sp = { p: new Float32Array(SN * 3), v: new Float32Array(SN * 3), l: new Float32Array(SN), i: 0 };
  sp.p.fill(-9999); const sG = new T.BufferGeometry(); sG.setAttribute('position', new T.BufferAttribute(sp.p, 3));
  const sparks = new T.Points(sG, new T.PointsMaterial({ color: 0xffc23a, size: .9, transparent: true, depthWrite: false })); sparks.frustumCulled = false; scene.add(sparks);
  function spark(s, off, v, n) { for (let k = 0; k < n; k++) { const i = sp.i = (sp.i + 1) % SN; S.sample(track, s - Math.random() * 40, off + (Math.random() - .5) * 2.4, A); const w = v * .55; sp.p.set([A.x + A.ux * .4, A.y + A.uy * .4, A.z + A.uz * .4], i * 3); sp.v.set([A.tx * w + (Math.random() - .5) * 14 + A.ux * 9, A.ty * w + Math.random() * 10 + A.uy * 6, A.tz * w + (Math.random() - .5) * 14 + A.uz * 9], i * 3); sp.l[i] = .3 + Math.random() * .4; } }
  function stepSparks(dt) { for (let i = 0; i < SN; i++) { if (sp.l[i] <= 0) continue; sp.l[i] -= dt; if (sp.l[i] <= 0) { sp.p[i * 3 + 1] = -9999; continue; } sp.v[i * 3 + 1] -= 34 * dt; for (let e = 0; e < 3; e++) sp.p[i * 3 + e] += sp.v[i * 3 + e] * dt; } sG.attributes.position.needsUpdate = true; }

  /* ---- コースの読みこみ ---- */
  const cache = [];
  const getTrack = i => cache[i] || (cache[i] = S.buildTrack(S.COURSES[i]));
  let loaded = -1;
  function loadCourse(i) {
    if (loaded === i) return;
    const t0 = performance.now(); if (world) { scene.remove(world.group); world.dispose(); }
    track = getTrack(i); world = World.build(track); scene.add(world.group); scene.fog = world.fog; Trains.setNight(world.night); loaded = i; miniBase = null;
    Diag.add('コース読みこみ', { コース: track.course.name, 長さ: Math.round(track.length), ms: Math.round(performance.now() - t0) });
  }

  /* ---- メニュー ---- */
  const radio = (box, names, get, set) => { const el = $(box); el.setAttribute('role', 'radiogroup'); el.innerHTML = names.map(n => `<button role="radio">${n}</button>`).join(''); const paint = () => [...el.children].forEach((b, i) => { b.setAttribute('aria-checked', i === get()); }); [...el.children].forEach((b, i) => b.onclick = () => { snd('unlock'); snd('play', 'click'); set(i); store(); paint(); }); paint(); return paint; };
  const mapPath = (t, w, h, pad) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < t.n; i++) { a = Math.min(a, -t.x[i]); b = Math.max(b, -t.x[i]); c = Math.min(c, -t.z[i]); d = Math.max(d, -t.z[i]); } const k = Math.min((w - pad * 2) / (b - a), (h - pad * 2) / (d - c)); return i => [w / 2 + (-t.x[i] - (a + b) / 2) * k, h / 2 + (-t.z[i] - (c + d) / 2) * k]; };
  function paintCourse() {
    const c = S.COURSES[save.course], t = getTrack(save.course), f = mapPath(t, 120, 84, 9); let d = '';
    for (let i = 0; i < t.n; i += 8) { const p = f(i); d += (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }
    let hot = ''; t.cautions.forEach(q => { for (let i = Math.floor(q.s0 / t.ds), k = 0; i < q.s1 / t.ds; i += 6, k++) { const p = f(i % t.n); hot += (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); } });
    const p0 = f(0); $('cMap').innerHTML = `<path d="${d}Z" fill="none" stroke="#1450a8" stroke-width="4" stroke-linejoin="round"/><path d="${hot}" fill="none" stroke="#e0382f" stroke-width="4"/><circle cx="${p0[0]}" cy="${p0[1]}" r="4.5" fill="#ffd21f" stroke="#10233f" stroke-width="2"/>`;
    $('cName').textContent = c.name; $('cNote').textContent = c.note;
    const b = save.best[c.id + save.level]; $('cInfo').textContent = `${c.level}・1周${(t.length / 1000).toFixed(1)}km×${c.laps}周` + (typeof b === 'number' ? `・自己ベスト ${fmt(b)}` : '');
  }
  function paintTrain() { const t = Trains.LIST[save.train]; [...$('swatches').children].forEach((b, i) => b.setAttribute('aria-checked', i === save.train)); $('trName').textContent = t.name; $('trDesc').textContent = t.desc; }
  const paintStations = radio('stations', ['みなと湾岸', '雪山', '大都会', '銀河'], () => save.course, i => { save.course = i; paintCourse(); setTimeout(() => { if (mode === 'menu') { loadCourse(save.course); showMenuTrain(); } }, 30); });
  const paintLevels = radio('levels', S.LEVELS.map(l => l.name), () => save.level, i => { save.level = i; paintCourse(); });
  const paintCam = radio('setCam', S.CAMS.map(c => c.name), () => save.cam, i => { save.cam = i; });
  const applyCalm = () => { $('shade').style.opacity = save.calm && mode !== 'menu' ? 1 : 0; };
  radio('setCalm', ['ふつう', 'しっかり'], () => save.calm, i => { save.calm = i; if (i && !save.cam) { save.cam = 1; paintCam(); } applyCalm(); });
  radio('setThr', ['押すと加速', 'いつも全開'], () => save.thr, i => { save.thr = i; paintPedal(); });
  const vol = () => snd('setVolume', { sfx: save.sfx / 100, music: save.music / 100 });
  [['volS', 'sfx'], ['volM', 'music']].forEach(([id, k]) => { $(id).value = save[k]; $(id).oninput = e => { save[k] = +e.target.value; vol(); store(); }; });
  function showMenuTrain() { setTrains([Trains.LIST[save.train].id]); marker.visible = false; }
  function turn(d) { snd('unlock'); snd('play', 'click'); save.train = (save.train + d + Trains.LIST.length) % Trains.LIST.length; store(); paintTrain(); showMenuTrain(); }
  $('swatches').innerHTML = Trains.LIST.map(t => `<button role="radio" aria-label="${t.name}：${t.desc}"><i style="background:linear-gradient(${t.main} 0 58%,${t.sub} 58%)"></i></button>`).join('');
  [...$('swatches').children].forEach((b, i) => b.onclick = () => turn(i - save.train));
  $('trPrev').onclick = () => turn(-1); $('trNext').onclick = () => turn(1);

  function toMenu() {
    mode = 'menu'; race = null; held.clear(); $('hud').hidden = true; $('menu').hidden = false; ['pause', 'result', 'settings'].forEach(d => $(d).open && $(d).close());
    snd('engineStop'); snd('music', null); applyCalm(); paintStations(); paintLevels(); paintCourse(); paintTrain(); loadCourse(save.course); showMenuTrain(); attract = 0;
  }

  /* ---- レースの始まりと終わり ---- */
  function startRace() {
    snd('unlock'); vol(); loadCourse(save.course);
    const lane = Math.random() < .5 ? 1 : 2, others = Trains.LIST.map((l, i) => i).filter(i => i !== save.train).sort(() => Math.random() - .5), seed = (Math.random() * 1e9) | 0;
    race = S.createRace({ track, laps: track.course.laps, level: save.level, lane, seed });
    setTrains(race.cars.map(c => Trains.LIST[c.me ? save.train : others.pop()].id)); trains[lane].me = true; lag = lagV = 0; rev.v = rev.p = rev.t = 0; rev.g = 9; rev.on = rev.log = false; $('revT').className = ''; look.set(0, 0, 0); lookTo.set(0, 0, 0); lim.v = 500; lim.r = 0;
    race.cars.forEach((c, i) => c.name = trains[i].info.name);
    cam.clearViewOffset(); mode = 'count'; count = 3.6; endT = 0; lastWarn = null; held.clear(); calmNow.yaw = null; fps.n = fps.t = 0;
    $('menu').hidden = true; $('hud').hidden = false; $('warn').className = ''; $('big').textContent = ''; $('big').className = ''; bigT = 0; $('danger').style.opacity = 0; $('toast').className = '';
    marker.visible = true; applyCalm(); paintPedal(); snd('music', save.course);
    if (document.activeElement) document.activeElement.blur();
    Diag.add('レース開始', { コース: track.course.name, 強さ: S.LEVELS[save.level].name, レーン: lane + 1, 車両: trains[lane].info.name, seed, カメラ: S.CAMS[save.cam].name, 酔い: save.calm, 全開: save.thr });
  }
  let old, rec;                       // 前の自己ベストと、更新したかどうか
  function keepBest() { const t = race.me.finish, id = track.course.id + save.level; old = save.best[id]; rec = typeof old !== 'number' || t < old; if (rec) { save.best[id] = t; store(); } }
  function showResult() {
    const list = S.results(race), my = list.findIndex(r => r.car.me) + 1, t = race.me.finish;
    $('rTitle').textContent = my === 1 ? '1位でゴール！' : `${my}位でゴール`;
    $('rSub').textContent = `${track.course.name}・${S.LEVELS[save.level].name}${rec ? '・自己ベスト更新' : `・自己ベスト ${fmt(old)}`}`;
    $('rList').replaceChildren(...list.map((r, i) => { const li = document.createElement('li'), a = document.createElement('span'), dot = document.createElement('i'), n = document.createElement('span'), tm = document.createElement('span'); a.textContent = `${i + 1}位`; dot.style.background = trains[r.car.lane].info.main; n.textContent = r.car.name + (r.car.me ? '（あなた）' : ''); tm.textContent = (r.est ? '約' : '') + fmt(r.time); li.append(a, dot, n, tm); if (r.car.me) li.className = 'me'; return li; }));
    stick(); held.clear(); mode = 'result'; $('result').showModal(); snd('engineStop');
    Diag.add('ゴール', { 順位: my, タイム: +t.toFixed(2), 周: race.me.lapT.map(v => +v.toFixed(2)), 脱線: race.me.derails, 最高: Math.round(race.me.top * 3.6), 全員: list.map(r => `${r.car.name}${r.est ? '約' : ''}${r.time.toFixed(1)}`) });
  }
  let before = 'race'; const stuck = new Set(), stick = () => held.forEach(k => typeof k === 'string' && stuck.add(k));   // 押したままのキーで、出てきたボタンを押さないように
  function pause() { if (mode !== 'race' && mode !== 'count') return; before = mode; mode = 'pause'; stick(); held.clear(); paintPedal(); snd('engineStop'); snd('suspend'); if (!$('pause').open) $('pause').showModal(); Diag.add('ひと休み', race ? { t: +race.time.toFixed(1) } : ''); }
  function resume() { if (mode !== 'pause') return; $('pause').close(); mode = before; snd('resume'); last = performance.now(); }

  $('start').onclick = startRace; $('resume').onclick = resume;
  $('retry').onclick = () => { $('pause').close(); snd('resume'); startRace(); }; $('quit').onclick = () => { snd('resume'); toMenu(); };
  $('again').onclick = () => { $('result').close(); startRace(); }; $('home').onclick = toMenu;
  $('nextC').onclick = () => { $('result').close(); save.course = (save.course + 1) % S.COURSES.length; store(); startRace(); };
  const openSet = () => { snd('unlock'); $('log').value = Diag.text(); $('settings').showModal(); };
  $('openSet').onclick = openSet; $('toSet').onclick = openSet; $('closeSet').onclick = () => $('settings').close();
  $('copyLog').onclick = async () => { try { await navigator.clipboard.writeText($('log').value); $('copyLog').textContent = 'コピーしました'; } catch (e) { $('log').focus(); $('log').select(); $('copyLog').textContent = '文字を選びました。長押しでコピーしてください'; } setTimeout(() => $('copyLog').textContent = 'ログをコピー', 2500); };
  $('pause').addEventListener('cancel', e => { e.preventDefault(); resume(); }); $('result').addEventListener('cancel', e => { e.preventDefault(); toMenu(); });
  const nextCam = () => { save.cam = (save.cam + 1) % 3; store(); paintCam(); toast('カメラ：' + S.CAMS[save.cam].name); };
  // もう一方の指でアクセルを押したままでも効くように、触れた瞬間に反応する
  [['camBtn', nextCam], ['pauseBtn', pause]].forEach(([id, f]) => { $(id).addEventListener('pointerdown', e => { e.preventDefault(); f(); }); $(id).onclick = e => { if (e.detail === 0) f(); e.currentTarget.blur(); }; });

  /* ---- 操作：画面のどこでも押せる ---- */
  const racing = () => mode === 'race' || mode === 'count';
  function paintPedal() { const on = held.size > 0; $('pedal').className = save.thr ? (on ? 'on ease' : 'ease') : on ? 'on' : ''; $('pedalT').textContent = save.thr ? 'ゆるめる' : 'アクセル'; $('pedalS').textContent = save.thr ? 'ふだんは全開' : '画面のどこでも押せる'; }
  addEventListener('pointerdown', e => { if (!racing() || e.target.closest('button,dialog')) return; e.preventDefault(); window.focus(); held.add(e.pointerId); snd('unlock'); paintPedal(); }, { passive: false });
  const up = e => { if (racing()) snd('unlock'); if (held.delete(e.pointerId)) paintPedal(); };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('contextmenu', e => { if (!e.target.closest('textarea')) e.preventDefault(); });
  document.addEventListener('touchmove', e => { if (racing()) e.preventDefault(); }, { passive: false });
  const DRIVE = ['Space', 'ArrowUp', 'KeyW', 'Enter'];
  for (const k of ['keydown', 'keyup']) addEventListener(k, e => { if (stuck.has(e.code)) { e.preventDefault(); if (k === 'keyup') { stuck.delete(e.code); held.delete(e.code); } e.stopImmediatePropagation(); } }, true);
  addEventListener('keydown', e => {
    if (!racing()) return;
    if (DRIVE.includes(e.code)) { e.preventDefault(); held.add(e.code); snd('unlock'); paintPedal(); }
    else if (e.repeat) return; else if (e.code === 'KeyC') nextCam(); else if (e.code === 'KeyP' || e.code === 'Escape') { e.preventDefault(); pause(); }
  });
  addEventListener('keyup', e => { if (held.delete(e.code)) paintPedal(); });
  addEventListener('blur', () => { held.clear(); stuck.clear(); paintPedal(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); snd('suspend'); Diag.flush(); } else if (mode !== 'pause') snd('resume'); });

  /* ---- 表示 ---- */
  let toastT = 0; const toast = (m, s = 1.6) => { if (bigT > 0) return; $('toast').textContent = m; $('toast').className = 'on'; toastT = s; };
  const txt = {}; const put = (id, v) => { if (txt[id] !== v) { txt[id] = v; $(id).textContent = v; } };
  let miniBase = null; const mini = $('mini').getContext('2d');
  function drawMini() {
    if (!miniBase) { const c = document.createElement('canvas'); c.width = c.height = 220; const x = c.getContext('2d'), f = mapPath(track, 220, 220, 16); const ln = (a, b) => { x.beginPath(); for (let i = a; i <= b; i += 5) { const p = f(i % track.n); i === a ? x.moveTo(...p) : x.lineTo(...p); } x.stroke(); }; x.lineJoin = x.lineCap = 'round'; x.lineWidth = 13; x.strokeStyle = 'rgba(8,20,48,.6)'; ln(0, track.n + 4); x.lineWidth = 6; x.strokeStyle = '#fff'; ln(0, track.n + 4); x.strokeStyle = '#ff6a55'; track.cautions.forEach(q => ln(Math.round(q.s0 / track.ds), Math.round(q.s1 / track.ds))); x.strokeStyle = '#19d3ff'; track.boosts.forEach(q => ln(Math.round(q.s0 / track.ds) - 12, Math.round(q.s1 / track.ds) + 12)); miniBase = { c, f }; }
    mini.clearRect(0, 0, 220, 220); mini.drawImage(miniBase.c, 0, 0);
    race.cars.slice().sort((a, b) => a.me - b.me).forEach(c => { const p = miniBase.f(Math.floor((c.s % track.length) / track.ds) % track.n); mini.beginPath(); mini.arc(p[0], p[1], c.me ? 12 : 8, 0, 7); mini.fillStyle = trains[c.lane].info.main; mini.fill(); mini.lineWidth = c.me ? 5 : 2; mini.strokeStyle = c.me ? '#ffd21f' : '#10233f'; mini.stroke(); });
  }
  /* 速度計。急カーブが近づくと、赤い範囲が制限速度まで下がってくる */
  const limitOf = c => Math.round(c.v * .36) * 10, lim = { v: 500, on: null }, ang = k => 150 + Math.min(500, k) / 500 * 240, pol = (a, r) => [100 + Math.cos(a * Math.PI / 180) * r, 100 + Math.sin(a * Math.PI / 180) * r].map(v => v.toFixed(1)).join(' ');
  const arc = (a, b, r) => `M${pol(ang(a), r)}A${r} ${r} 0 ${ang(b) - ang(a) > 180 ? 1 : 0} 1 ${pol(ang(b), r)}`;
  { let h = ''; for (let k = 0; k <= 500; k += 25) h += `<path d="M${pol(ang(k), 88)}L${pol(ang(k), k % 100 ? 81 : 78)}" class="${k % 100 ? 'tk' : 'tk big'}"/>`; for (let k = 100; k <= 400; k += 100) { const p = pol(ang(k), 63).split(' '); h += `<text x="${p[0]}" y="${+p[1] + 4}">${k}</text>`; } $('ticks').innerHTML = h; $('heatBack').setAttribute('d', arc(0, 500, 42)); }
  /* スタート前のふかし。速さや順位には影響しない見た目と音だけ */
  const rev = { v: 0, p: 0, t: 0, n: 0, g: 9, log: false, on: false };
  function stepRev(dt, thr) {
    const on = mode === 'count' && thr > 0, me = trains[race.me.lane];
    if (on) {
      if (!rev.on) { rev.t = Math.max(0, .28 - rev.g); if (!rev.log) { rev.log = true; Diag.add('ふかす', { 残り: +count.toFixed(1) }); } }   // 連打しても、音と煙は0.28秒より細かくしない
      if (rev.t <= 0) {                                    // 0.6秒ごとに「ブォン」
        rev.t += .6; rev.g = 0; rev.p = 1; snd('play', 'rev');
        const off = S.laneOffset(race.me.lane); for (const i of [0, 1, 2]) for (const e of [-1, 1]) { S.sample(track, race.me.s - MID[i] - LEN[i] * .3, off + e * 1.7, A); vy.set(A.x + A.ux * .6, A.y + A.uy * .6, A.z + A.uz * .6); fx.puff(vy, 'smoke', 4.6, 6); fx.puff(vy, 'smoke', 3.4, 10); spark(race.me.s - MID[i] - LEN[i] * .3, off + e * 1.2, 11, 3); }
        const tl = me.cars[2]; vy.set(0, 1.8, -LEN[2] / 2 - 1).applyQuaternion(tl.quaternion).add(tl.position); for (let i = 0; i < 4; i++) fx.puff(vy, i % 2 ? 'fire' : 'smoke', i % 2 ? 3 : 5, 9); vz.set(0, 2, 0); fx.burst(vy, vz);
        const w = $('revT'); w.className = ''; void w.offsetWidth; w.style.setProperty('--r', (rev.n++ % 2 ? 5 : -9) + 'deg'); w.className = 'on';
      }
      rev.t -= dt;
    }
    rev.on = on; rev.g += dt; rev.p *= Math.exp(-dt * 4.2); rev.v += ((on ? .42 + .58 * rev.p : 0) - rev.v) * (1 - Math.exp(-dt * (on ? 16 : 4)));
    if (rev.v < .01) { rev.v = 0; return; }
    if (!still) me.cars.forEach((o, i) => { o.position.y += Math.sin(clock * 74 + i) * .035 * rev.v; if (!i) o.rotateX(-.014 * rev.v); });   // 車体がふるえ、鼻先が少し持ち上がる
  }
  function gauge(m, dt) {
    const rv = mode === 'count' && rev.v > .05, k = m.v * 3.6, q = S.nextCaution(track, m.s), near = q && q.d < 480 && m.out <= 0 && !m.finish, L = near ? limitOf(q.c) : 0, to = near ? L : 500, bo = m.boost > 0 || m.v > S.VMAX * 1.12; put('kmh', String(Math.round(k)));
    lim.v += (to - lim.v) * (1 - Math.exp(-dt * 6)); if (Math.abs(to - lim.v) < .5) lim.v = to;
    const z = lim.v.toFixed(0); if (txt.z !== z) { txt.z = z; $('zone').setAttribute('d', +z < 498 ? arc(+z, 500, 81) : ''); }
    $('needle').style.transform = `rotate(${(ang(rv ? rev.v * 330 + Math.sin(clock * 60) * 5 : k) - 150).toFixed(1)}deg)`;
    const ht = m.out > 0 ? 100 : Math.round(m.heat * 100); if (txt.h !== ht) { txt.h = ht; $('heat').setAttribute('d', ht > 0 ? arc(0, ht * 5, 42) : ''); }
    put('limit', near ? `制限 ${L}` : bo ? '加速中' : rv ? 'ふかし中' : 'km/h');
    const over = near ? S.clamp((k - L - 6) / 55, 0, 1) : 0, hot = over > .04 && q.d < (m.v * m.v - q.c.v * q.c.v) / 66 + m.v * 1.25, c = (near ? 'near' : bo ? 'boost' : rv ? 'rev' : '') + (hot ? ' over' : ''); if (txt.gc !== c) { txt.gc = c; $('dash').className = c; }
    const red = m.out > 0 ? 0 : hot ? Math.min(1, .35 + over * .5 + m.heat * .4) : 0; lim.r = (lim.r || 0) + (red - (lim.r || 0)) * (1 - Math.exp(-dt * 7)); $('danger').style.opacity = lim.r.toFixed(2);
  }
  let hudT = 0, bigT = 0;
  function hud(dt) {
    const m = race.me; put('rk', String(m.rank)); put('lapNo', m.lap >= race.laps ? 'さいごの周' : `${m.lap} / ${race.laps} 周`); put('time', fmt(m.finish || race.time)); gauge(m, dt);
        // 注意の知らせ：今の速さのままだと脱線する時だけ、ゆるめて間に合う所で出す
    const q = S.nextCaution(track, m.s); let w = '', cls = '';
    if (mode === 'race' && m.out <= 0 && !m.finish && q) {
      const need = (m.v * m.v - q.c.v * q.c.v) / 66 + m.v * 1.25;
      if (m.heat > .4) { w = '脱線する！ ゆるめて！'; cls = 'on hot'; }
      else if (m.v > q.c.v * 1.03 && q.d < need) { w = `${q.c.dir > 0 ? '右' : '左'}に急カーブ ${limitOf(q.c)}まで落とす`; cls = 'on'; if (lastWarn !== q.c) { lastWarn = q.c; snd('play', 'warn'); } }
      else if (q.c !== lastWarn || q.d > 260) lastWarn = null;
    }
    if (w) put('warn', w); if (txt.wc !== cls) { txt.wc = cls; $('warn').className = cls; }
    if (bigT > 0 && (bigT -= dt) <= 0) { $('big').textContent = ''; $('big').className = ''; }
    if (toastT > 0 && (toastT -= dt) <= 0) $('toast').className = '';
    if ((hudT += dt) > .06) { hudT = 0; drawMini(); }
  }
  function events() {
    for (const e of race.events) {
      if (e.car.me) {
        if (e.type === 'lap') { const l = e.car.lap === race.laps; snd('play', l ? 'final' : 'lap'); toast(`${l ? 'さいごの周！' : '1周'} ${fmt(e.car.lapT[e.car.lapT.length - 1])}`, 2.2); Diag.add('周', { 周: e.car.lap - 1, 秒: +e.car.lapT[e.car.lapT.length - 1].toFixed(2), 順位: e.car.rank }); }
        if (e.type === 'rank' && race.time > 4 && e.to < e.from) { snd('play', 'pass'); toast(`${e.to}位に上がった！`); }
        if (e.type === 'spark') snd('play', 'spark');
        if (e.type === 'derail') { snd('play', 'derail'); $('big').textContent = '脱線！'; $('big').className = 'bad'; bigT = 1.15; toastT = 0; $('toast').className = ''; Diag.add('脱線', { 位置: Math.round(e.car.s % track.length), 時速: Math.round(e.car.at.v * 3.6), 制限: limitOf(S.nextCaution(track, e.car.at.s).c) }); }
        if (e.type === 'boost') { snd('play', 'boost'); if (bigT <= 0 && mode === 'race') { $('big').textContent = '加速！'; $('big').className = 'go'; bigT = .8; } Diag.add('加速', { 位置: Math.round(e.car.s % track.length), 時速: Math.round(e.car.v * 3.6) }); }
        if (e.type === 'back') snd('play', 'back');
        if (e.type === 'finish') { keepBest(); snd('play', 'finish'); bigT = 0; $('big').className = ''; $('big').textContent = 'ゴール！'; endT = 2.6; }
      }
      if (e.type === 'boost') { S.sample(track, e.car.s, S.laneOffset(e.car.lane), A); fx.burst(vz.set(A.x + A.ux * 2, A.y + A.uy * 2, A.z + A.uz * 2), vx.set(A.tx, A.ty, A.tz).multiplyScalar(e.car.v * 1.15)); }
      if (e.type === 'derail') { spark(e.car.at.s, S.laneOffset(e.car.lane), e.car.at.v, 60); launch(trains[e.car.lane], e.car); if (!e.car.me && mode === 'race' && Math.abs(e.car.s - race.me.s) < 500) toast(`${e.car.name}が脱線！`); }
    }
    race.events.length = 0;
  }

  /* ---- カメラ：かたむけない・ゆらさない・広がらせない ---- */
  const cp = new T.Vector3(), cq = new T.Vector3(), look = new T.Vector3(), lookTo = new T.Vector3();   // look：吹っ飛んだ列車へ少しだけ目を向ける量（横, たて）
  let lag = 0, lagV = 0;
  function raceCam(dt) {
    // 加速すると列車が前へ飛び出して見えるように、カメラが少しだけおくれてついていく（向きも画角も変えない）
    const lt = race.me.boost > 0 && race.me.out <= 0 && !race.me.finish ? (still || save.calm ? 7 : 17) : 0; lagV += (lt - lagV) * (1 - Math.exp(-dt / .3)); lag += (lagV - lag) * (1 - Math.exp(-dt / .3));
    const c = track.cams[save.cam], s = race.me.s - lag, g = e => S.lerpAt(track, e, s);
    cp.set(g(c.p[0]), g(c.p[1]), g(c.p[2])); cq.set(g(c.q[0]), g(c.q[1]), g(c.q[2]));
    if (save.calm) {                                   // 向きだけを、さらにゆっくり追いかける
      const dx = cq.x - cp.x, dy = cq.y - cp.y, dz = cq.z - cp.z, r = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), pit = Math.atan2(dy, r), k = 1 - Math.exp(-dt / (save.cam ? .3 : .12));
      if (calmNow.yaw === null) { calmNow.yaw = yaw; calmNow.pit = pit; } else { const d = Math.atan2(Math.sin(yaw - calmNow.yaw), Math.cos(yaw - calmNow.yaw)); calmNow.yaw += d * k; calmNow.pit += (pit - calmNow.pit) * k; }
      cq.set(cp.x + Math.sin(calmNow.yaw) * r, cp.y + Math.tan(calmNow.pit) * r, cp.z + Math.cos(calmNow.yaw) * r);
    } else calmNow.yaw = null;
    { const m = race.me, fl = trains[m.lane].fly, on = m.out > S.BACK_T && fl; let ty = 0, tp = 0; const dx = cq.x - cp.x, dy = cq.y - cp.y, dz = cq.z - cp.z, r = Math.hypot(dx, dz), y0 = Math.atan2(dx, dz), p0 = Math.atan2(dy, r);
      if (on) { const f = fl[0].p, ex = f.x - cp.x, ez = f.z - cp.z, d = Math.atan2(ex, ez) - y0, g2 = still || save.calm ? .5 : 1; ty = S.clamp(Math.atan2(Math.sin(d), Math.cos(d)) * .95, -.7, .7) * g2; tp = S.clamp((Math.atan2(f.y - cp.y, Math.hypot(ex, ez)) - p0) * .7, -.22, .2) * g2; }
      const k = 1 - Math.exp(-dt / .27); lookTo.x += (ty - lookTo.x) * k; lookTo.y += (tp - lookTo.y) * k; look.x += (lookTo.x - look.x) * k; look.y += (lookTo.y - look.y) * k;   // 二段がけで、動き出しもやわらかく
      if (Math.abs(look.x) + Math.abs(look.y) > 1e-4) cq.set(cp.x + Math.sin(y0 + look.x) * r, cp.y + Math.tan(p0 + look.y) * r, cp.z + Math.cos(y0 + look.x) * r); }
    cam.position.copy(cp); cam.up.set(0, 1, 0); cam.lookAt(cq);
  }
  function menuCam() {
    const s = [330, 300, 330, track.loops[1] ? track.loops[1].s0 - 110 : 300][save.course]; placeTrain(trains[0], s, 0, null); const a = attract * .16 + .55, wide = innerWidth > innerHeight && innerHeight < 521, r = innerWidth < innerHeight ? 54 : 37;
    S.sample(track, s - 17, 0, A); const h = Math.atan2(A.tx, A.tz), b = h + Math.sin(a) * .95 + (Math.sin(a) >= 0 ? .1 : -.1);
    cam.position.set(A.x + Math.sin(b) * r, A.y + 10, A.z + Math.cos(b) * r); cam.up.set(0, 1, 0); cam.lookAt(A.x, A.y - (innerWidth < innerHeight ? 5 : 3.4), A.z);
    if (wide) cam.setViewOffset(innerWidth, innerHeight, innerWidth * .24, 0, innerWidth, innerHeight); else cam.clearViewOffset();
  }
  function resize() { const w = innerWidth, h = innerHeight; gl.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? (w / h < .52 ? 74 : 68) : 50; cam.updateProjectionMatrix(); Toon.size(cam, h); }
  addEventListener('resize', resize); resize();

  /* ---- 毎フレーム ---- */
  const fps = { n: 0, t: 0, low: 0 }; let last = performance.now();
  function tick(dt) {
    clock += dt;
    if (mode === 'menu') { attract += dt; menuCam(); }
    else if (race) {
      if (mode === 'count') { const a = Math.ceil(count); count -= dt; const b = Math.ceil(count); if (b !== a && b >= 1 && b <= 3) snd('play', 'count'); if (count <= 0) { mode = 'race'; $('big').textContent = '出発！'; snd('play', 'go'); } else $('big').textContent = b <= 3 ? String(b) : ''; }
      else if (mode === 'race' && race.time > .9 && !endT && bigT <= 0 && $('big').textContent) $('big').textContent = '';
      const thr = save.thr ? (held.size ? 0 : 1) : held.size ? 1 : 0;
      if (mode === 'race' || mode === 'result') { const n = Math.max(1, Math.ceil(dt / (1 / 90))); for (let i = 0; i < n; i++) race.step(dt / n, thr); events(); if (endT > 0 && mode === 'race' && (endT -= dt) <= 0) { $('big').textContent = ''; showResult(); } }
      if (mode !== 'pause') {
        race.cars.forEach((c, i) => { if (c.out > S.BACK_T && trains[i].fly) stepFly(trains[i], dt); placeTrain(trains[i], c.s, S.laneOffset(c.lane), c); if (c.heat > .45 && c.out <= 0 && Math.random() < dt * 60) spark(c.s, S.laneOffset(c.lane), c.v, 2); });
        stepRev(dt, thr);
        const me = trains[race.me.lane], hd = me.cars[0]; marker.position.copy(hd.position).add(vy.set(0, 1, 0).applyQuaternion(hd.quaternion).multiplyScalar(6.6)); marker.rotation.y = clock * 2;
        marker.visible = race.me.out <= 0; stepSparks(dt); raceCam(dt); cam.updateMatrixWorld(); hud(dt);
        race.cars.forEach((c, i) => fx.jet(i, trains[i].cars[2], LEN[2] / 2 - .6, c.boost > 0 || c.me && rev.v > .62, dt)); race.cars.forEach((c, i) => fx.trail(i, track, c.s - S.TRAIN_LEN + 3, S.laneOffset(c.lane), c.v, c.boost > 0, c.out <= 0, dt)); fx.nose(me.cars[0], LEN[0], dt); fx.step(dt, cam, world.fallY, world.splash || 'smoke');
        fx.speed(dt, { on: mode === 'race' && race.me.out <= 0, boost: race.me.boost > 0, v: race.me.v, s: race.me.s, track, cam, theme: track.course.theme, soft: still ? .35 : save.calm ? .5 : 1 });
        if (mode !== 'result') snd('engine', mode === 'count' ? rev.v * .36 : race.me.v / S.VMAX, mode === 'count' ? rev.v : race.me.thr, race.me.out > 0 ? 0 : race.me.heat);
      }
    }
    world.update(clock, cam);
  }
  function frame(now) {
    requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; const dt = Math.min(.05, Math.max(0, raw));
    tick(dt); gl.render(scene, cam);
    if (mode === 'race' && raw < .5) {                 // 重い端末では、画面のこまかさを下げる
      fps.n++; fps.t += raw; if (fps.t > 4) { const f = fps.n / fps.t; Diag.add('速さ', { fps: +f.toFixed(1), 描画: gl.info.render.calls, 三角形: gl.info.render.triangles, 細かさ: ratio, s: Math.round(race.me.s), 時速: Math.round(race.me.v * 3.6), 順位: race.me.rank }); 
        const set = r => { ratio = r; gl.setPixelRatio(r); resize(); Diag.add('細かさを変えた', r.toFixed(2)); };
        if (fps.from) { if (f < fps.was * 1.12) { set(fps.from); fps.lock = 1; } fps.from = 0; }     // 下げても速くならないなら元に戻す（省電力などで30コマに抑えられている時）
        else if (f < 44 && ratio > 1 && !fps.lock) { fps.from = ratio; fps.was = f; set(Math.max(1, ratio - .5)); }
         fps.n = fps.t = 0; }
    }
  }
  toMenu(); requestAnimationFrame(frame);
  // テスト用の入口（画面からは使わない）
  window.Game = { get race() { return race; }, get mode() { return mode; }, get track() { return track; }, save, held, cam, gl, scene, fx, tick, get trains() { return trains; }, startRace, toMenu, loadCourse, Diag, render: () => gl.render(scene, cam) };
};
try { boot(); } catch (e) { fail('はじめる準備でつまずきました：' + e.message); throw e; }
}
