// The forest. Every tree is drawn from one painted sheet: close by as whorls of snow-laden branches, further off as a
// single picture that turns to the camera. The sheet holds masks, not colours (how much snow, how much light, wood or
// needles), so the same trees stand in snow in winter and green in spring.
import * as THREE from 'three';
import { AIR_GLSL, SNOW_GLSL, airUniforms, world } from '../surface';
import { rng } from './geo';

export interface TreeSpot { x: number; y: number; z: number; h: number; kind: 0 | 1; seed: number }

// ---------- the painted sheet ----------
const S = 1024;
/** Where things are on the sheet (x, y, w, h in pixels from the top left): four spruces, two branches, two birches. */
const CELLS = { spruce: [[0, 0], [256, 0], [512, 0], [768, 0]], branch: [[0, 512], [0, 768]], birch: [[512, 512], [768, 512]] } as const;

function paintSheet(): THREE.DataTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.lineCap = 'round'; g.lineJoin = 'round';
  const r = rng(4711);
  // red: snow, green: light, blue: wood
  const ink = (snow: number, light: number, wood = 0) => `rgb(${Math.round(snow * 255)},${Math.round(light * 255)},${Math.round(wood * 255)})`;
  const cell = (x: number, y: number, w: number, h: number, paint: () => void) => { g.save(); g.beginPath(); g.rect(x + 2, y + 2, w - 4, h - 4); g.clip(); g.translate(x, y); paint(); g.restore(); };

  // a spruce from the side: whorl upon whorl from the foot to the tip, each branch hanging under its snow
  const spruce = (lean: number, full: number, load: number) => {
    const top = 14, foot = 486, cx = 128;
    g.strokeStyle = ink(0, 0.34, 1); g.lineWidth = 7;
    g.beginPath(); g.moveTo(cx, 509); g.lineTo(cx, foot - 60); g.stroke();
    g.lineWidth = 2.4; g.beginPath(); g.moveTo(cx, 130); g.lineTo(cx, top); g.stroke();
    const whorls = 34;
    for (let w = 0; w <= whorls; w++) {
      const t = w / whorls;                              // 0 at the foot, 1 at the tip
      const y0 = foot - (foot - top - 6) * Math.pow(t, 0.93);
      const reach = (108 * full * Math.pow(1 - t, 0.82) + 4) * (0.8 + r() * 0.28);
      const n = 5 + Math.round((1 - t) * 6);
      for (let k = 0; k < n; k++) {
        const az = ((k + r()) / n) * Math.PI, side = Math.cos(az), front = Math.sin(az);
        const L = reach * (0.75 + r() * 0.35);
        const ex = cx + side * L + lean * t * 6, sag = L * (0.34 + 0.22 * (1 - t)) + front * L * 0.22;
        const y = y0 + (r() - 0.5) * 7, ey = y + sag, mx = cx + side * L * 0.55, my = y + sag * 0.22;
        const lit = 0.38 + 0.4 * front + 0.1 * r();
        const at = (u: number): [number, number] => [(1 - u) * (1 - u) * cx + 2 * u * (1 - u) * mx + u * u * ex, (1 - u) * (1 - u) * y + 2 * u * (1 - u) * my + u * u * ey];
        // needles: a fringe of short strokes hanging from the branch
        const m = Math.max(5, Math.round(L / 2.6));
        for (let i = 0; i <= m; i++) {
          const u = (i + r() * 0.8) / m, [px, py] = at(Math.min(1, u));
          const len = (5 + 11 * (1 - t)) * (1.05 - u * 0.55) * (0.6 + r() * 0.6);
          g.strokeStyle = ink(0, lit * (0.55 + 0.6 * r()) + u * 0.12); g.lineWidth = 1.5 + r() * 1.3;
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + side * len * 0.45 + (r() - 0.5) * 5, py + len); g.stroke();
        }
        // snow: thick on the shoulder of the branch, broken towards the tip
        const lumps = Math.max(3, Math.round(L / 5));
        for (let i = 0; i <= lumps; i++) {
          const u = 0.12 + (i / lumps) * 0.88;
          if (r() > load * (1.12 - u * 0.35)) continue;
          const [px, py] = at(u), wd = (3 + 6.5 * (1 - t) * (0.5 + front * 0.6)) * (0.6 + r() * 0.65) * (1.1 - u * 0.45);
          g.fillStyle = ink(1, 0.62 + 0.3 * front * r() + 0.08);
          g.beginPath(); g.ellipse(px, py - wd * 0.2, wd * 1.25, wd * 0.62, side * 0.45, 0, Math.PI * 2); g.fill();
        }
      }
    }
  };
  ([[0.4, 1.0, 0.5], [-0.6, 0.84, 0.66], [0.2, 0.94, 0.36], [0.8, 0.72, 0.56]] as const).forEach(([l, f, s], i) => cell(CELLS.spruce[i][0], CELLS.spruce[i][1], 256, 512, () => spruce(l, f, s)));

  // a branch from above: twigs like the bones of a fish, furred with needles, snow heaped along the middle
  const branch = (load: number) => {
    const stem = (u: number): [number, number] => [10 + u * 488, 128 + Math.sin(u * 5) * 5];
    g.strokeStyle = ink(0, 0.3, 1); g.lineWidth = 6; g.beginPath(); g.moveTo(...stem(0)); for (let i = 1; i <= 20; i++) g.lineTo(...stem(i / 20)); g.stroke();
    const twigs = 30;
    const heaps: [number, number, number, number, number][] = [];
    for (let i = 0; i < twigs; i++) for (const sd of [-1, 1]) {
      const u = (i + 0.3 + r() * 0.5) / twigs, [sx, sy] = stem(u);
      const L = 112 * Math.pow(Math.sin(Math.min(1, u * 1.9 + 0.22) * Math.PI * 0.5), 1.0) * Math.pow(1 - u, 0.55) * (0.75 + r() * 0.35) + 10;
      const an = 0.78 + r() * 0.25, ex = sx + Math.cos(an) * L, ey = sy + sd * Math.sin(an) * L;
      for (let k = 0; k <= L / 2.2; k++) {
        const v = k / (L / 2.2), px = sx + (ex - sx) * v, py = sy + (ey - sy) * v, ln = 11 * (1.1 - v * 0.6);
        for (const q of [-1, 1]) {
          g.strokeStyle = ink(0, 0.3 + r() * 0.45 + v * 0.16); g.lineWidth = 1.5 + r();
          const na = Math.atan2(ey - sy, ex - sx) + q * (0.7 + r() * 0.4);
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(na) * ln, py + Math.sin(na) * ln); g.stroke();
        }
      }
      for (let k = 0; k < 7; k++) { const v = k / 7; if (r() < load * (1.05 - v * 0.45)) heaps.push([sx + (ex - sx) * v, sy + (ey - sy) * v, 11 * (1.15 - v * 0.6) * (0.65 + r() * 0.6), Math.atan2(ey - sy, ex - sx), 0.7 + r() * 0.3]); }
    }
    for (const [x, y, w, a, l] of heaps) { g.fillStyle = ink(1, l); g.beginPath(); g.ellipse(x, y, w * 1.35, w * 0.72, a, 0, Math.PI * 2); g.fill(); }
  };
  cell(0, 512, 512, 256, () => branch(0.62));
  cell(0, 768, 512, 256, () => branch(0.42));

  // a birch: a pale trunk and a cloud of fine twigs white with frost
  const birch = (spread: number) => {
    const twig = (x: number, y: number, a: number, len: number, w: number, deep: number) => {
      const steps = 5; let px = x, py = y, an = a;
      for (let i = 0; i < steps; i++) {
        const nx = px + Math.cos(an) * len / steps, ny = py + Math.sin(an) * len / steps;
        g.strokeStyle = deep > 2 ? ink(0.55 + r() * 0.45, 0.6 + r() * 0.3, 1) : ink(deep > 0 ? 0.35 : 0, 0.5 + r() * 0.25, 1);
        g.lineWidth = Math.max(0.8, w * (1 - i / steps * 0.5)); g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
        px = nx; py = ny; an += (r() - 0.5) * 0.35 + (deep > 2 ? 0.09 * Math.sign(Math.cos(an) || 1) : 0);
        if (deep < 4 && i > 0) { const s = r() < 0.5 ? -1 : 1; twig(px, py, an + s * (0.4 + r() * 0.45), len * (0.52 + r() * 0.16), w * 0.55, deep + 1); if (r() < 0.5) twig(px, py, an - s * (0.35 + r() * 0.5), len * 0.45, w * 0.5, deep + 1); }
      }
    };
    const bark = () => { for (let y = 508; y > 140; y -= 4 + r() * 11) { g.strokeStyle = ink(0, 0.08, 1); g.lineWidth = 1 + r() * 1.6; const wd = 7 * (y / 508); g.beginPath(); g.moveTo(128 - wd * r(), y); g.lineTo(128 + wd * r(), y + 0.5); g.stroke(); } };
    g.strokeStyle = ink(0, 0.85, 1); g.lineWidth = 11; g.beginPath(); g.moveTo(128, 510); g.lineTo(127, 330); g.stroke();
    g.lineWidth = 7; g.beginPath(); g.moveTo(127, 330); g.lineTo(131, 170); g.stroke();
    bark();
    for (let i = 0; i < 13; i++) { const y = 350 - i * 20, s = i % 2 ? 1 : -1; twig(128, y, -Math.PI / 2 + s * (0.85 - i * 0.045) * spread, 118 - i * 4, 3.4 - i * 0.12, 1); }
    twig(131, 172, -Math.PI / 2, 120, 3, 1);
  };
  cell(512, 512, 256, 512, () => birch(1)); cell(768, 512, 256, 512, () => birch(0.75));

  const px = g.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, o = ((S - 1 - y) * S + x) * 4, a = px[i + 3];
    // where nothing is painted, the colour of the trees all the same, so their edges stay clean from afar
    if (a < 6) { out[o] = 90; out[o + 1] = 120; out[o + 2] = 0; } else { out[o] = px[i]; out[o + 1] = px[i + 1]; out[o + 2] = px[i + 2]; }
    out[o + 3] = a;
  }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
let sheet: THREE.DataTexture | null = null;
const uvRect = (x: number, y: number, w: number, h: number): [number, number, number, number] => [(x + 3) / S, 1 - (y + h - 3) / S, (w - 6) / S, (h - 6) / S];

// ---------- light ----------
const FRAG = /* glsl */ `
#include <common>
#include <clipping_planes_pars_fragment>
varying vec2 vUv;
varying vec3 vW, vN;
varying vec4 vTree;                // light of its own, how high up the tree (0 to 1), birch, how far it has faded in
uniform sampler2D uSheet, uNoise;
uniform vec3 uKeyLight, uAmbSky, uAmbGround;
uniform float uWinter;
${AIR_GLSL}
${SNOW_GLSL}
void main() {
  vec4 diffuseColor = vec4(1.0);
  #include <clipping_planes_fragment>
  vec4 t = texture2D(uSheet, vUv);
  float a = t.a * (1.0 + 0.55 * clamp(log2(max(length(dFdx(vUv)), length(dFdy(vUv))) * 1024.0), 0.0, 3.0));   // small pictures would lose their twigs
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (a < 0.34 || vTree.w < turn) discard;
  vec3 toP = vW - cameraPosition;
  float dist = length(toP);
  vec3 N = normalize(vN);
#ifdef CARDS
  if (!gl_FrontFacing) t.r *= 0.15;
#endif
  // from afar the sheet's pictures are smaller than a pixel's worth of snow and needles: they mix instead of flickering
  float blur = clamp(log2(max(length(dFdx(vUv)), length(dFdy(vUv))) * 1024.0) * 0.5, 0.0, 1.0);
  float snowy = mix(smoothstep(0.35, 0.65, t.r), smoothstep(0.16, 0.95, t.r), blur) * uWinter * (1.0 - 0.55 * vTree.z);
  float n = texture2D(uNoise, vW.xz * 0.21 + vW.y * 0.13).r;
  vec3 needles = mix(mix(vec3(0.020, 0.052, 0.018), vec3(0.055, 0.125, 0.030), n), mix(vec3(0.012, 0.026, 0.020), vec3(0.030, 0.052, 0.036), n), uWinter);
  vec3 wood = mix(vec3(0.060, 0.042, 0.030), vec3(0.50, 0.47, 0.43), vTree.z);
  float bud = vTree.z * (1.0 - uWinter);
  wood = mix(wood, vec3(0.16, 0.28, 0.06), bud * step(0.3, t.r));
  vec3 alb = mix(needles, wood * (0.35 + t.g), step(0.5, t.b));
  float ls = cloudShade(vW.xz, uNoise) * landShade(vW + N * 1.4);
  vec3 key = uKeyLight * ls;
  float up = vTree.y;
  // deep between the branches and low in the forest it is dark
  float ao = (0.34 + 0.9 * t.g) * (0.55 + 0.45 * smoothstep(0.0, 0.5, up));
  vec3 amb = mix(uAmbGround, uAmbSky, 0.5 + 0.5 * N.y) * ao;
  float c = dot(N, uAirSun);
  float back = pow(max(dot(toP / dist, uAirSun), 0.0), 4.0);
  vec3 lit = alb * (key * (max(c * 0.8 + 0.2, 0.0) * 1.25 * ao + back * 0.5 * (1.0 - vTree.z * 0.6)) + amb);
  vec3 snow = mix(vec3(0.82, 0.89, 0.97), vec3(0.95, 0.97, 0.99), t.g) * (snowLight(normalize(N + vec3(0.0, 0.55, 0.0)), uAirSun, key * (0.35 + 0.75 * t.g), amb * 1.05) + key * back * 0.28);
  vec3 col = mix(lit, snow, snowy) * vTree.x;
  col = mix(col, airColor(toP / dist), airAmount(dist, vW.y));
  gl_FragColor = vec4(col, clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0));
}`;

const FAR_VERT = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
attribute vec4 aPos;               // where it stands, how tall
attribute vec4 aLook;              // picture, light, mirrored (-1/1), birch
varying vec2 vUv; varying vec3 vW, vN; varying vec4 vTree;
uniform float uNearD;
uniform vec3 uEye;                 // the camera, or (for shadows) nothing: then uFace says where the light comes from
uniform vec3 uFace;
uniform vec4 uRects[6];
void main() {
  vec4 rc = uRects[int(aLook.x)];
  vec2 to = uFace.z > 0.5 ? uFace.xy : cameraPosition.xz - aPos.xz;
  float d = length(to);
  vec2 f = to / max(d, 0.001);
  vec3 right = vec3(f.y, 0.0, -f.x);
  float w = aPos.w * 0.56;
  vec3 p = aPos.xyz + right * position.x * w * aLook.z + vec3(0.0, position.y * aPos.w, 0.0);
  p.x += sin(uAirTime_ * 0.9 + aPos.x * 0.05) * position.y * position.y * aPos.w * 0.006;
  vUv = rc.xy + vec2(position.x + 0.5, position.y) * rc.zw;
  vN = normalize(right * position.x * 1.2 * aLook.z + vec3(f.x, 0.0, f.y) * 0.75 + vec3(0.0, 0.35 + position.y * 0.25, 0.0));
  vW = p;
  float k = uNearD > 0.0 && uFace.z < 0.5 ? smoothstep(uNearD - 9.0, uNearD + 9.0, d) : 1.0;
  vTree = vec4(aLook.y, position.y, aLook.w, k * 1.001);
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  #include <clipping_planes_vertex>
  gl_Position = projectionMatrix * mvPosition;
}`.replace(/uAirTime_/g, 'uSway').replace('uniform float uNearD;', 'uniform float uNearD, uSway;');

const NEAR_VERT = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
attribute vec4 aLook;
varying vec2 vUv; varying vec3 vW, vN; varying vec4 vTree;
uniform float uNearD, uSway;
void main() {
  vUv = uv;
  vec4 wp = instanceMatrix * vec4(position, 1.0);
  vec3 c = instanceMatrix[3].xyz;
  float h = length(instanceMatrix[1].xyz), up = position.y;
  float r2 = dot(position.xz, position.xz);
  wp.x += sin(uSway * 0.9 + c.x * 0.05) * up * up * h * 0.006 + sin(uSway * 2.1 + c.z + position.x * 9.0) * r2 * h * 0.03;
  wp.y += sin(uSway * 1.7 + c.x + position.z * 11.0) * r2 * h * 0.03;
  vW = wp.xyz;
  vN = normalize(mat3(instanceMatrix) * normal);
  float d = length(cameraPosition.xz - c.xz);
  vTree = vec4(aLook.y, up, aLook.w, (1.0 - smoothstep(uNearD - 9.0, uNearD + 9.0, d)) * 1.001);
  vec4 mvPosition = viewMatrix * wp;
  #include <clipping_planes_vertex>
  gl_Position = projectionMatrix * mvPosition;
}`;

const SHADE_FRAG = /* glsl */ `
varying vec2 vUv; varying vec4 vTree;
uniform sampler2D uSheet;
void main() { if (texture2D(uSheet, vUv).a < 0.4) discard; gl_FragColor = vec4(1.0); }`;

/** A spruce of branches, one metre tall: whorls of bent, roof-shaped cards, each a painted branch. */
function spruceGeometry(): THREE.BufferGeometry {
  const r = rng(99), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const rects = CELLS.branch.map(([x, y]) => uvRect(x, y, 512, 256));
  const card = (y: number, az: number, len: number, wide: number, droop: number, rise: number, rc: number[]) => {
    const base = pos.length / 3, ca = Math.cos(az), sa = Math.sin(az), SEG = 4;
    for (let i = 0; i <= SEG; i++) for (let k = 0; k < 3; k++) {
      const u = i / SEG, s = k - 1;                              // along the branch, across it
      const out = len * (u * (1 - 0.12 * u * droop)), drop = rise * u * len - droop * len * u * u * 0.62 - Math.abs(s) * wide * 0.17 * (0.3 + u);
      const side = s * wide * 0.5;
      pos.push(ca * out - sa * side, y + drop, sa * out + ca * side);
      // light falls on the tree as a whole, not on each card
      const n = new THREE.Vector3(ca * (0.35 + u * 0.55) - sa * s * 0.35, 0.75, sa * (0.35 + u * 0.55) + ca * s * 0.35).normalize();
      nor.push(n.x, n.y, n.z);
      uv.push(rc[0] + u * rc[2], rc[1] + (k / 2) * rc[3]);
    }
    for (let i = 0; i < SEG; i++) for (let k = 0; k < 2; k++) { const a = base + i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  };
  const WH = 15;
  for (let w = 0; w < WH; w++) {
    const t = w / (WH - 1), y = 0.085 + 0.86 * Math.pow(t, 0.9);
    const L = (0.235 * Math.pow(1 - t, 0.8) + 0.022), n = t > 0.8 ? 4 : t > 0.5 ? 5 : 6;
    for (let k = 0; k < n; k++) {
      const l = L * (0.82 + r() * 0.34);
      card(y + (r() - 0.5) * 0.02, ((k + (w % 2) * 0.5 + (r() - 0.5) * 0.4) / n) * Math.PI * 2, l, l * (0.72 + r() * 0.16), 0.55 + 0.35 * (1 - t) + r() * 0.2, 0.12 + 0.5 * t * t, rects[r() < 0.6 ? 0 : 1]);
    }
  }
  // the leader at the tip, and the trunk, both from the picture of a whole tree
  const [tx, ty, tw, th] = uvRect(CELLS.spruce[1][0], CELLS.spruce[1][1], 256, 512);
  for (const az of [0, Math.PI / 2]) {
    const b = pos.length / 3, c = Math.cos(az), s = Math.sin(az);
    for (const [px, py] of [[-1, 0.84], [1, 0.84], [-1, 1], [1, 1]] as const) {
      pos.push(c * px * 0.05, py, s * px * 0.05); nor.push(c * px * 0.5, 0.7, s * px * 0.5);
      uv.push(tx + tw * (0.5 + px * 0.1), ty + th * py);
    }
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const b = pos.length / 3, SEG = 6;
  for (let i = 0; i <= SEG; i++) for (const [y, rad] of [[-0.03, 0.02], [0.5, 0.012]] as const) {
    const a = (i / SEG) * Math.PI * 2; pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad); nor.push(Math.cos(a), 0.1, Math.sin(a));
    uv.push(tx + tw * (0.5 + 0.004 * Math.cos(a)), ty + th * (y > 0 ? 0.045 : 0.012));
  }
  for (let i = 0; i < SEG; i++) { const a = b + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

export interface Forest {
  group: THREE.Group;
  /** Draws the forest's shadow (for the long shadows only). */
  caster: THREE.Mesh;
  update(eye: THREE.Vector3, sun: THREE.Vector3, time: number): void;
  /** How far from the camera trees are made of branches (0: never). */
  setNear(d: number, smooth: boolean): void;
}

const NEAR_MAX = 220;
export function createTrees(spots: TreeSpot[]): Forest {
  sheet ??= paintSheet();
  const group = new THREE.Group(); group.name = 'trees';
  const uNearD = { value: 0 }, uSway = { value: 0 }, uSheet = { value: sheet };
  const rects = [...CELLS.spruce, ...CELLS.birch].map(([x, y]) => new THREE.Vector4(...uvRect(x, y, 256, 512)));
  const light = { ...airUniforms(), uNoise: world.uNoise, uKeyLight: world.uKeyLight, uAmbSky: world.uAmbSky, uAmbGround: world.uAmbGround, uWinter: world.uWinter };
  const n = spots.length;
  const aPos = new Float32Array(n * 4), aLook = new Float32Array(n * 4);
  spots.forEach((s, i) => {
    const r = rng(s.seed), pic = s.kind ? 4 + Math.floor(r() * 2) : Math.floor(r() * 4);
    aPos.set([s.x, s.y, s.z, s.h], i * 4);
    aLook.set([pic, 0.84 + r() * 0.3, r() < 0.5 ? -1 : 1, s.kind], i * 4);
  });
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
  quad.setIndex([0, 1, 2, 1, 3, 2]);
  quad.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 4));
  quad.setAttribute('aLook', new THREE.InstancedBufferAttribute(aLook, 4));
  quad.instanceCount = n;
  const defines = { LAND_SHADOW: 1 } as Record<string, unknown>;
  const farMat = new THREE.ShaderMaterial({ vertexShader: FAR_VERT, fragmentShader: FRAG, side: THREE.DoubleSide, clipping: true, defines, uniforms: { ...light, uSheet, uNearD, uSway, uRects: { value: rects }, uFace: { value: new THREE.Vector3() } } });
  const far = new THREE.Mesh(quad, farMat); far.name = 'forest'; far.frustumCulled = false;
  group.add(far);

  const nearMat = new THREE.ShaderMaterial({ vertexShader: NEAR_VERT, fragmentShader: FRAG, side: THREE.DoubleSide, clipping: true, defines: { ...defines, CARDS: 1 }, uniforms: { ...light, uSheet, uNearD, uSway } });
  const nearGeo = spruceGeometry(), nearLook = new THREE.InstancedBufferAttribute(new Float32Array(NEAR_MAX * 4), 4);
  nearGeo.setAttribute('aLook', nearLook);
  const near = new THREE.InstancedMesh(nearGeo, nearMat, NEAR_MAX); near.name = 'forest-near'; near.count = 0; near.frustumCulled = false; near.visible = false;
  group.add(near);

  const uFace = { value: new THREE.Vector3(1, 0, 1) };
  const caster = new THREE.Mesh(quad, new THREE.ShaderMaterial({ vertexShader: FAR_VERT, fragmentShader: SHADE_FRAG, side: THREE.DoubleSide, colorWrite: false, uniforms: { uSheet, uNearD, uSway, uRects: { value: rects }, uFace } }));
  caster.frustumCulled = false;

  const at = new THREE.Vector3(1e9, 0, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
  let smooth = true;
  const pick = (eye: THREE.Vector3) => {
    const D = uNearD.value + 15, list: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      if (spots[i].kind) continue;
      const dx = spots[i].x - eye.x, dz = spots[i].z - eye.z, d = dx * dx + dz * dz;
      if (d < D * D) list.push([d, i]);
    }
    list.sort((a, b) => a[0] - b[0]);
    near.count = Math.min(NEAR_MAX, list.length); near.visible = near.count > 0;
    for (let k = 0; k < near.count; k++) {
      const t = spots[list[k][1]], r = rng(t.seed + 5), w = t.h * (0.9 + r() * 0.35);
      q.setFromEuler(e.set((r() - 0.5) * 0.05, r() * Math.PI * 2, (r() - 0.5) * 0.05));
      near.setMatrixAt(k, m.compose(p.set(t.x, t.y, t.z), q, s.set(w, t.h, w)));
      nearLook.setXYZW(k, 0, 0.84 + r() * 0.3, 1, 0);
    }
    near.instanceMatrix.needsUpdate = nearLook.needsUpdate = true;
  };
  return {
    group, caster,
    update(eye, sun, time) {
      uSway.value = smooth ? time : 0;
      uFace.value.set(sun.x, sun.z, 1).normalize(); uFace.value.z = 1;
      if (uNearD.value > 0 && Math.hypot(eye.x - at.x, eye.z - at.z) > 4) { at.copy(eye); pick(eye); }
    },
    setNear(d, sm) {
      uNearD.value = d; smooth = sm; at.set(1e9, 0, 0);
      if (d <= 0) near.visible = false;
      for (const mt of [farMat, nearMat]) {
        if (sm) mt.defines.LAND_SHADOW = 1; else delete mt.defines.LAND_SHADOW;
        mt.alphaToCoverage = sm; mt.needsUpdate = true;
      }
    },
  };
}
