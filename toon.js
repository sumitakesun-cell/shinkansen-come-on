/* アニメ調の見た目の道具。段つきの塗り（mat）と、太めの輪郭線（outline） */
(function () {
'use strict';
const T = window.THREE; if (!T) return;
const ramp = (() => { const d = new Uint8Array([118, 190, 255, 255]), t = new T.DataTexture(d, 4, 1, T.RedFormat); t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true; return t; })();
/* 影が3段になる塗り。o は MeshToonMaterial の設定（map, vertexColors, emissive など） */
const mat = (color, o) => new T.MeshToonMaterial(Object.assign({ color, gradientMap: ramp }, o));

const uni = { px: { value: .002 }, ink: { value: 1 } };        // px＝1mはなれた所での1ドットの大きさ
function size(cam, h) { uni.px.value = 2 * Math.tan(cam.fov * Math.PI / 360) / h; }

const cache = {};
function lineMat(o) {
  const key = [o.w, o.color, o.max, o.fade].join(); if (cache[key]) return cache[key];
  const m = new T.ShaderMaterial({ side: T.BackSide, fog: true,
    uniforms: Object.assign(T.UniformsUtils.clone(T.UniformsLib.fog), { w: { value: o.w }, mx: { value: o.max }, fade: { value: o.fade }, col: { value: new T.Color(o.color) } }),
    vertexShader: `attribute vec3 aN; uniform float w, mx, fade, px;
#include <common>
#include <fog_pars_vertex>
void main(){ vec4 p = vec4(position, 1.); vec3 n = aN;
#ifdef USE_INSTANCING
 mat3 im = mat3(instanceMatrix); n /= vec3(dot(im[0],im[0]), dot(im[1],im[1]), dot(im[2],im[2])); n = im * n; p = instanceMatrix * p;
#endif
 vec4 mvPosition = modelViewMatrix * p; float d = max(1., -mvPosition.z);
 float t = min(mx, w * px * d * mix(1., .3, smoothstep(fade * .25, fade, d)));
 mvPosition.xyz += normalize(normalMatrix * n) * t; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform vec3 col;
#include <common>
#include <fog_pars_fragment>
void main(){ gl_FragColor = vec4(col, 1.);
#include <colorspace_fragment>
#include <fog_fragment>
}` });
  m.uniforms.px = uni.px; m.userData.shared = true; return cache[key] = m;
}
/* 同じ場所にある頂点の向きをならす（角で線が切れないように） */
function smoothNormals(g) {
  if (g.attributes.aN) return; const p = g.attributes.position, n = g.attributes.normal, map = new Map(), out = new Float32Array(p.count * 3), keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 500) + ',' + Math.round(p.getY(i) * 500) + ',' + Math.round(p.getZ(i) * 500); keys.push(k);
    let e = map.get(k); if (!e) map.set(k, e = { s: [0, 0, 0], u: [] });
    const v = [n.getX(i), n.getY(i), n.getZ(i)]; if (e.u.some(q => q[0] * v[0] + q[1] * v[1] + q[2] * v[2] > .995)) continue;
    e.u.push(v); e.s[0] += v[0]; e.s[1] += v[1]; e.s[2] += v[2];
  }
  for (let i = 0; i < p.count; i++) { const s = map.get(keys[i]).s, l = Math.hypot(s[0], s[1], s[2]) || 1; out.set([s[0] / l, s[1] / l, s[2] / l], i * 3); }
  g.setAttribute('aN', new T.BufferAttribute(out, 3));
}
/* 輪郭線を付ける。mesh は Mesh か InstancedMesh（閉じた形むき。板には効かない）。
   w＝太さ（ドット）, max＝太さの上限（m）, fade＝この距離で細くなる（m）, color＝線の色 */
function outline(mesh, o) {
  o = Object.assign({ w: 3, max: .5, fade: 900, color: 0x141a2c }, o); smoothNormals(mesh.geometry);
  const m = lineMat(o); let l;
  if (mesh.isInstancedMesh) { l = new T.InstancedMesh(mesh.geometry, m, mesh.count); l.instanceMatrix = mesh.instanceMatrix; l.boundingSphere = mesh.boundingSphere; l.frustumCulled = mesh.frustumCulled; }
  else l = new T.Mesh(mesh.geometry, m);
  l.userData.line = true; l.raycast = () => {}; mesh.add(l); return l;
}
window.Toon = { ramp, mat, outline, size };
})();
