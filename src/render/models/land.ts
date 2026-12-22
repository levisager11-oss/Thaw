// The ground round the lake and the mountains behind it: one shader paints both, per pixel, from the lie of the land.
// Snow lies where it can, rock shows where it is too steep, dark forest climbs the lower slopes; in spring the snow
// draws back up the mountains and leaves grass, scree and flowers.
import * as THREE from 'three';
import { AIR_GLSL, NEAR_GLSL, SNOW_GLSL, airUniforms, nearUniforms, world } from '../surface';

const VERT = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
attribute vec4 aLand;
varying vec4 vLand;
varying vec3 vW, vN;
void main() {
  vLand = aLand;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(vec3(normal.x / modelMatrix[0][0], normal.y / modelMatrix[1][1], normal.z / modelMatrix[2][2]));
  vec4 mvPosition = viewMatrix * wp;
  #include <clipping_planes_vertex>
  gl_Position = projectionMatrix * mvPosition;
}`;

const FRAG = /* glsl */ `
#include <common>
#include <clipping_planes_pars_fragment>
varying vec4 vLand;                 // forest, steep rock, frozen sea, distance from the ice (metres / 100)
varying vec3 vW, vN;
uniform sampler2D uNoise;
uniform vec3 uKeyLight, uAmbSky, uAmbGround;
uniform float uWinter;
${AIR_GLSL}
${NEAR_GLSL}
${SNOW_GLSL}
// slope of a height field made of noise: size of its hills in metres, and how high they are
vec2 slopeOf(vec2 p, float size, float high, float ch) {
  vec2 u = p / size;
  const float e = 0.012;
  vec3 a = texture2D(uNoise, u).rgb, b = texture2D(uNoise, u + vec2(e, 0.0)).rgb, c = texture2D(uNoise, u + vec2(0.0, e)).rgb;
  vec2 d = ch < 0.5 ? vec2(b.r - a.r, c.r - a.r) : ch < 1.5 ? vec2(b.g - a.g, c.g - a.g) : vec2(b.b - a.b, c.b - a.b);
  return d / e * high / size;
}
void main() {
  vec4 diffuseColor = vec4(1.0);
  #include <clipping_planes_fragment>
  vec3 toP = vW - cameraPosition;
  float dist = length(toP);
  vec3 V = toP / dist;
  vec3 N = normalize(vN);
  vec2 P = vW.xz;
  float along = atan(P.y, P.x);
  vec4 n0 = texture2D(uNoise, P * 0.0031);
  vec4 n1 = texture2D(uNoise, P.yx * 0.0173 + 0.31);
  vec4 n2 = texture2D(uNoise, P * 0.092 + 0.17);

#ifdef PEAKS
  // gullies and ribs run down the faces, ledges across them
  float R = length(P);
  vec2 gp = vec2(along * R, vW.y);
  vec2 q1 = vec2(gp.x / 610.0, gp.y / 2300.0), q2 = vec2(gp.x / 210.0 + n0.r * 0.35, gp.y / 1100.0);
  const float e = 0.01;
  float g1 = texture2D(uNoise, q1 + vec2(e, 0.0)).r - texture2D(uNoise, q1 - vec2(e, 0.0)).r;
  float g2 = texture2D(uNoise, q2 + vec2(e, 0.0)).g - texture2D(uNoise, q2 - vec2(e, 0.0)).g;
  vec3 side = normalize(vec3(-P.y, 0.0, P.x));
  float face = smoothstep(0.97, 0.75, N.y);
  vec2 s = slopeOf(P, 540.0, 78.0, 0.0) + slopeOf(P.yx, 190.0, 24.0, 1.0).yx
#ifdef RELIEF
    + slopeOf(P, 62.0, 7.0, 1.0)
#endif
    ;
  vec3 Nd = normalize(N + vec3(-s.x, 0.0, -s.y) * 0.62 - side * (g1 * 7.5 + g2 * 3.6) * face);
  float ledge = texture2D(uNoise, vec2(gp.x / 260.0, gp.y / 46.0 + n0.g)).g;
  float ledge2 = texture2D(uNoise, vec2(gp.x / 90.0, gp.y / 13.0)).r;
  float steep = 1.0 - Nd.y;
  float snowLie = smoothstep(0.60, 0.40, steep + (n1.g - 0.5) * 0.30 + (n0.r - 0.5) * 0.22);
  snowLie = max(snowLie, smoothstep(0.53, 0.64, ledge * 0.62 + ledge2 * 0.4 + (0.55 - steep) * 0.35) * 0.85);
  float strata = texture2D(uNoise, vec2(gp.x / 1900.0, gp.y / 88.0 + n0.b * 0.7)).r;
  vec3 rock = mix(vec3(0.050, 0.056, 0.068), vec3(0.140, 0.137, 0.136), smoothstep(0.3, 0.7, strata * 0.6 + ledge2 * 0.4));
  rock *= 0.7 + 0.6 * n1.r;
  // the forest climbs the foot of the mountains
  float line = TREELINE + (n0.g - 0.5) * 130.0 + (n1.r - 0.5) * 60.0;
  float woods = smoothstep(line + 14.0, line - 26.0, vW.y) * smoothstep(0.62, 0.4, steep);
  float tree = texture2D(uNoise, vec2(gp.x / 34.0, gp.y / 30.0)).g * 0.6 + texture2D(uNoise, vec2(gp.x / 9.0, gp.y / 13.0)).a * 0.4;
#else
  vec2 s = slopeOf(P, 74.0, 3.0, 2.0);
#ifdef RELIEF
  // drifts the wind has carved, sharper close by
  vec2 w = vec2(dot(P, vec2(-0.6, 0.8)), dot(P, vec2(0.8, 0.6)) * 0.4);
  vec2 sw = slopeOf(w + (n1.rg - 0.5) * 5.0, 9.5, 0.62, 2.0) * exp(-dist * 0.008);
  s += vec2(-0.6, 0.8) * sw.x + vec2(0.8, 0.6) * sw.y * 0.4;
  s += slopeOf(P.yx, 1.7, 0.05, 1.0).yx * exp(-dist * 0.045);
#endif
  float open = 1.0 - vLand.z;
  vec3 Nd = normalize(N + vec3(-s.x, 0.0, -s.y));
  float steep = 1.0 - Nd.y;
  // crags: bands of rock across the slope, with snow on every ledge
  vec2 cp = vec2(along * length(P), vW.y);
  vec4 broad = texture2D(uNoise, P.yx * 0.00137 + 0.43);
  float ledge = texture2D(uNoise, vec2(cp.x / 211.0 + broad.g * 0.6 + cp.y * 0.0107, cp.y / 41.0 + n0.g * 1.9 + cp.x * 0.0011)).g, ledge2 = texture2D(uNoise, vec2(cp.x / 63.0 + n1.r * 0.3 + broad.b * 1.4 + cp.y * 0.0365, cp.y / 12.7 + cp.x * 0.0031 + n0.b * 1.3)).r;
  float cragN = vLand.y * 0.95 - 0.1 + (n0.r - 0.5) * 1.1 + (broad.r - 0.5) * 1.2 + (n1.g - 0.5) * 0.25 - smoothstep(0.42, 0.62, ledge * 0.6 + ledge2 * 0.42) * 0.36;
  float snowLie = 1.0 - smoothstep(0.40, 0.56, cragN);
  vec3 rock = mix(vec3(0.045, 0.051, 0.062), vec3(0.150, 0.152, 0.158), smoothstep(0.25, 0.75, ledge2 * 0.6 + n1.r * 0.4));
  if (vLand.y > 0.02) Nd = normalize(mix(N, Nd, mix(0.3, 1.0, snowLie)) + (vec3(-P.y, 0.0, P.x) / length(P) * (ledge2 - 0.5) + vec3(0.0, ledge - 0.5, 0.0)) * (1.0 - snowLie) * 1.3);
  float woods = 0.0, tree = 0.0;
#endif

  float ls = cloudShade(P, uNoise) * landShade(vW + N * 0.4);
#ifndef PEAKS
  ls *= nearShade(vW, fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))));
#endif
  vec3 key = uKeyLight * ls;
  vec3 amb = mix(uAmbGround, uAmbSky, 0.5 + 0.5 * Nd.y);
  float ndl = max(dot(Nd, uAirSun), 0.0);
  vec3 plain = key * ndl * 1.2 + amb;

  // ---- winter
  vec3 sAlb = mix(vec3(0.80, 0.87, 0.95), vec3(0.94, 0.96, 0.985), smoothstep(0.3, 0.7, n1.b));
  vec3 snow = sAlb * snowLight(Nd, uAirSun, key, amb);
  vec3 win = mix(rock * plain, snow, snowLie);
#ifdef PEAKS
  vec3 needles = mix(vec3(0.014, 0.024, 0.022), vec3(0.030, 0.045, 0.038), n1.g);
  vec3 forest = mix(needles * plain, snow * 0.86, smoothstep(0.50, 0.66, tree + (Nd.y - 0.8) * 0.3));
  win = mix(win, forest, woods * 0.93);
#else
  if (vLand.x > 0.01) {
    // the floor of the forest lies in shade, littered with needles
    win *= 1.0 - 0.42 * vLand.x * (0.6 + 0.4 * n2.g);
  }
#ifdef SEA
  // the frozen sea: pressure ridges of blue ice between the floes, and swept grey patches
  float ridge = 1.0 - smoothstep(0.0, 0.035, abs(texture2D(uNoise, P * 0.0047).g * 0.75 + n1.r * 0.25 - 0.5));
  vec3 pack = mix(snow, vec3(0.26, 0.40, 0.50) * plain * 1.35, max(ridge * 0.75, smoothstep(0.56, 0.72, n0.b) * 0.55));
  win = mix(win, pack, vLand.z);
#endif
#ifdef RELIEF
  if (dist < 90.0 && snowLie > 0.4) {
    // frost crystals flash as you pass
    float px = max(length(dFdx(P)), length(dFdy(P)));
    float cells = min(exp2(floor(log2(0.42 / max(px, 1e-4)))), 64.0);
    vec2 sp = mat2(0.829, 0.559, -0.559, 0.829) * P * cells, id = floor(sp);
    vec4 h = fract(sin(vec4(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)), dot(id, vec2(93.7, 251.1)))) * 43758.5453);
    if (h.x > 0.955) {
      vec2 off = fract(sp) - 0.5 - (h.yz - 0.5) * 0.6;
      vec3 fn = normalize(vec3(h.y - 0.5, 0.62, h.w - 0.5));
      win += key * pow(max(dot(reflect(V, fn), uAirSun), 0.0), 90.0) * smoothstep(0.24, 0.05, length(off)) * 12.0 * (1.0 - dist / 90.0);
    }
  }
#endif
#endif

  // ---- spring
  vec3 col = win;
  if (uWinter < 0.999) {
    vec3 spr;
#ifdef PEAKS
    float capLine = SNOWLINE + (n0.r - 0.5) * 190.0 + (n1.g - 0.5) * 70.0;
    float cap = smoothstep(capLine - 30.0, capLine + 40.0, vW.y) * snowLie;
    vec3 alp = mix(vec3(0.115, 0.215, 0.050), vec3(0.22, 0.30, 0.085), n1.r);
    vec3 warm = mix(rock * 1.35, alp, smoothstep(0.55, 0.38, steep + (n1.r - 0.5) * 0.3) * smoothstep(capLine + 40.0, capLine - 90.0, vW.y));
    vec3 wood = mix(vec3(0.020, 0.060, 0.022), vec3(0.060, 0.130, 0.040), smoothstep(0.35, 0.7, tree));
    spr = mix(mix(warm, wood, woods * 0.95) * plain, snow, cap);
#else
    vec3 grass = mix(vec3(0.075, 0.180, 0.030), vec3(0.200, 0.330, 0.070), smoothstep(0.3, 0.7, n1.g * 0.6 + n2.r * 0.4));
    grass = mix(grass, vec3(0.045, 0.110, 0.028), smoothstep(0.4, 4.0, vLand.w) * 0.6);
    grass = mix(grass, vec3(0.030, 0.050, 0.018), vLand.x * 0.8);
#ifdef TUNDRA
    grass = mix(grass, mix(vec3(0.26, 0.25, 0.10), vec3(0.14, 0.15, 0.06), n1.r), 0.72);
#endif
    // meadow flowers in drifts of one colour
    float fl = texture2D(uNoise, P * 0.9).a;
    float patch_ = smoothstep(0.50, 0.62, n1.b) * smoothstep(1.1, 0.5, vLand.w) * (1.0 - vLand.x);
    vec3 fcol = n0.g > 0.55 ? vec3(0.95, 0.60, 0.06) : n0.g > 0.45 ? vec3(0.95, 0.93, 0.85) : vec3(0.62, 0.36, 0.72);
    grass = mix(grass, fcol, patch_ * mix(0.28, step(0.80, fl), exp(-dist * 0.03)) * 0.8);
    grass = mix(grass, rock, smoothstep(0.30, 0.52, cragN));
    grass = mix(vec3(0.20, 0.17, 0.12) * (0.7 + 0.6 * n2.g), grass, smoothstep(-0.012, 0.030, vLand.w + (n2.r - 0.5) * 0.02));
    spr = grass * plain;
#ifdef SEA
    vec3 rd = reflect(V, normalize(vec3((n2.r - 0.5) * 0.10, 1.0, (n2.g - 0.5) * 0.10)));
    float fr = 0.03 + 0.97 * pow(1.0 - max(rd.y, 0.0), 5.0);
    vec3 sea = mix(vec3(0.010, 0.040, 0.060) * plain * 2.0, airColor(rd), fr);
    spr = mix(spr, sea, vLand.z);
#endif
#endif
    // the snow goes patch by patch, not everywhere at once
    float left = clamp(uWinter * 1.6 - 0.3 + (n1.r - 0.5) * 0.9 * (1.0 - abs(uWinter * 2.0 - 1.0)), 0.0, 1.0);
    col = mix(spr, win, smoothstep(0.35, 0.65, left));
  }
  col = mix(col, airColor(V), airAmount(dist, vW.y));
  gl_FragColor = vec4(col, 1.0);
}`;

export interface LandLook { peaks?: boolean; sea?: boolean; tundra?: boolean; treeline?: number; snowline?: number }
const mats = new Set<THREE.ShaderMaterial>();
let detail = { relief: true, shadow: 2048 };

function setDetail(m: THREE.ShaderMaterial): void {
  if (detail.relief) { m.defines.RELIEF = 1; m.defines.LAND_SHADOW = 1; } else { delete m.defines.RELIEF; delete m.defines.LAND_SHADOW; }
  if (detail.shadow && !m.defines.PEAKS) m.defines.NEAR_SHADOW = detail.shadow.toFixed(1); else delete m.defines.NEAR_SHADOW;
  if (m.defines.PEAKS) delete m.defines.LAND_SHADOW;
}
export function createLandMaterial(look: LandLook): THREE.ShaderMaterial {
  const defines: Record<string, unknown> = {};
  if (look.peaks) { defines.PEAKS = 1; defines.TREELINE = (look.treeline ?? 120).toFixed(1); defines.SNOWLINE = (look.snowline ?? 260).toFixed(1); }
  if (look.sea) defines.SEA = 1;
  if (look.tundra) defines.TUNDRA = 1;
  const m = new THREE.ShaderMaterial({
    defines, vertexShader: VERT, fragmentShader: FRAG, clipping: true,
    uniforms: { ...airUniforms(), ...nearUniforms(), uNoise: world.uNoise, uKeyLight: world.uKeyLight, uAmbSky: world.uAmbSky, uAmbGround: world.uAmbGround, uWinter: world.uWinter },
  });
  setDetail(m);
  mats.add(m); m.addEventListener('dispose', () => mats.delete(m));
  return m;
}
export function setLandQuality(relief: boolean, shadow: number): void {
  if (relief === detail.relief && shadow === detail.shadow) return;
  detail = { relief, shadow };
  for (const m of mats) { setDetail(m); m.needsUpdate = true; }
}

/** A ring-shaped piece of land from polar rows of heights: rows × around points. */
export function polarGrid(rows: number, around: number, at: (i: number, a: number) => { r: number; h: number; land: [number, number, number, number] }): THREE.BufferGeometry {
  const n = rows * around;
  const pos = new Float32Array(n * 3), land = new Float32Array(n * 4);
  for (let i = 0; i < rows; i++) for (let j = 0; j < around; j++) {
    const a = (j / around) * Math.PI * 2, k = i * around + j, v = at(i, a);
    pos[k * 3] = Math.cos(a) * v.r; pos[k * 3 + 1] = v.h; pos[k * 3 + 2] = Math.sin(a) * v.r;
    land.set(v.land, k * 4);
  }
  const idx = new Uint32Array((rows - 1) * around * 6);
  let o = 0;
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < around; j++) {
    const a = i * around + j, b = i * around + ((j + 1) % around), d = a + around, e = b + around;
    // split along the shorter fall, so ridges stay sharp
    if (Math.abs(pos[a * 3 + 1] - pos[e * 3 + 1]) < Math.abs(pos[b * 3 + 1] - pos[d * 3 + 1])) { idx[o++] = a; idx[o++] = b; idx[o++] = e; idx[o++] = a; idx[o++] = e; idx[o++] = d; }
    else { idx[o++] = a; idx[o++] = b; idx[o++] = d; idx[o++] = b; idx[o++] = e; idx[o++] = d; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aLand', new THREE.BufferAttribute(land, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  return geo;
}
