// The lake's surface in one shader: snow, clear ice with depth (cracks, bubbles, haze, what is frozen
// below), open water in cut holes, the mirrored sky, and the break-up of the ending.
import * as THREE from 'three';
import { CELL, GRID, LAKE_R, WORLD } from '../core/config';
import { SKY_GLSL, type SkyUniforms } from './sky';
import { AIR_GLSL, NEAR_GLSL, airUniforms, nearUniforms } from './surface';

export const MAX_SHADOWS = 6;
export const MAX_LAMPS = 10;
export const MAX_SPRINGS = 9;
export const MAX_LEADS = 4;

export interface IceQuality { crackSteps: number; bubbleSteps: number; auroraSteps: number; reflection: boolean; caustics: boolean; shadow: number; relief: boolean }

export function makeIceUniforms(sky: SkyUniforms) {
  return {
    ...sky,
    ...airUniforms(),
    ...nearUniforms(),
    uSnow: { value: null as THREE.Texture | null },
    uCut: { value: null as THREE.Texture | null },
    uDepth: { value: null as THREE.Texture | null },
    uCracks: { value: null as THREE.Texture | null },
    uBubbles: { value: null as THREE.Texture | null },
    uFloes: { value: null as THREE.Texture | null },
    uUnder: { value: null as THREE.Texture | null },
    uRefl: { value: null as THREE.Texture | null },
    uReflVP: { value: new THREE.Matrix4() },
    uUseRefl: { value: 0 },
    uTrail: { value: null as THREE.Texture | null },
    uTrailRect: { value: new THREE.Vector3(0, 0, 1) },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
    uKeyColor: { value: new THREE.Color(1, 1, 1) },
    uAmbSky: { value: new THREE.Color(0.3, 0.4, 0.6) },
    uShadows: { value: Array.from({ length: MAX_SHADOWS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uLamps: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4(0, 0, 1, 0)) },
    uLampColor: { value: new THREE.Color(1.0, 0.55, 0.22) },
    uFlowColor: { value: new THREE.Color(0.35, 0.9, 1.0) },
    uTarget: { value: new THREE.Vector4(0, 0, 0, 0) },   // x, z, side in metres, progress (negative: hidden)
    uPing: { value: new THREE.Vector4(0, 0, 0, 0) },     // x, z, radius, strength
    uCrackR: { value: 0 }, uCrackGlow: { value: 0 }, uGap: { value: 0 }, uMelt: { value: 0 }, uSpring: { value: 0 },
    uDay: { value: 1 },
    // the lake's own look (lakes.ts): a tint for the ice, how clear it is, salt
    uLook: { value: new THREE.Vector4(1, 1, 1, 0) },
    uSalt: { value: 0 },
    uDrift: { value: new THREE.Vector3(1, 0, 0) },
    // High Tarn's springs (x, z, radius) and the bay's leads (from x, z to x, z; widths in uLeadW)
    uSprings: { value: Array.from({ length: MAX_SPRINGS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uLeads: { value: Array.from({ length: MAX_LEADS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uLeadW: { value: new THREE.Vector4(0, 0, 0, 0) },
    // the first trip's glowing spot: x, z, radius, strength
    uGuide: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
}
export type IceUniforms = ReturnType<typeof makeIceUniforms>;

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
varying vec3 vWorld;
${SKY_GLSL}
uniform sampler2D uSnow, uCut, uDepth, uCracks, uBubbles, uFloes, uUnder, uRefl, uTrail;
uniform mat4 uReflVP;
uniform float uUseRefl;
uniform vec3 uTrailRect;
uniform vec2 uResolution;
uniform vec3 uKeyDir, uKeyColor, uAmbSky, uLampColor, uFlowColor;
uniform vec4 uShadows[${MAX_SHADOWS}];
uniform vec4 uLamps[${MAX_LAMPS}];
uniform vec4 uTarget, uPing;
uniform float uCrackR, uCrackGlow, uGap, uMelt, uSpring, uDay;
uniform vec4 uLook, uLeadW, uGuide;
uniform float uSalt;
uniform vec3 uDrift;                 // powder blowing low over the ice: which way (a unit vector), how much
uniform vec4 uSprings[${MAX_SPRINGS}];
uniform vec4 uLeads[${MAX_LEADS}];

const float WORLD = ${WORLD.toFixed(1)};
const float GRIDN = ${GRID.toFixed(1)};
const float CELLM = ${CELL.toFixed(1)};
const float LAKE_R = ${LAKE_R.toFixed(1)};

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

${AIR_GLSL}

${NEAR_GLSL}

float cutState(vec2 cell) { return floor(texture2D(uCut, (cell + 0.5) / GRIDN).r * 255.0 + 0.5); }
bool isOpen(float s) { return s == 1.0 || s == 3.0; }

void main() {
  vec2 P = vWorld.xz;
  vec3 toFrag = vWorld - cameraPosition;
  float dist = length(toFrag);
  vec3 V = toFrag / dist;
  vec2 dPx = dFdx(P), dPy = dFdy(P);
  vec2 wuv = P / WORLD + 0.5;
  vec2 scr = gl_FragCoord.xy / uResolution;
  float rr = length(P);
  float dither = ign(gl_FragCoord.xy);

  vec4 nA = textureGrad(uNoise, P * 0.021, dPx * 0.021, dPy * 0.021);
  vec4 nB = textureGrad(uNoise, P * 0.17 + 0.37, dPx * 0.17, dPy * 0.17);
  float d01 = texture2D(uDepth, wuv).r;

  // ---------- light ----------
  float cloudSh = cloudShade(P, uNoise) * landShade(vWorld);
  float shadow = nearShade(vWorld, dither);
#ifndef NEAR_SHADOW
  vec2 Ldir = -uKeyDir.xz / max(uKeyDir.y, 0.08);
  for (int i = 0; i < ${MAX_SHADOWS}; i++) {
    vec4 s = uShadows[i];
    if (s.z <= 0.0) continue;
    // a standing shape of height s.w throws a shadow along the light
    vec2 a = s.xy, b = s.xy + Ldir * s.w;
    vec2 pa = P - a, ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
    float dd = length(pa - ba * h);
    float soft = s.z * (0.55 + h * 1.6);
    shadow *= 1.0 - (1.0 - smoothstep(soft * 0.35, soft, dd)) * (0.62 - 0.4 * h);
  }
#else
  // where something stands on the ice, less of the sky reaches it too
  float touchSh = 1.0;
  for (int i = 0; i < ${MAX_SHADOWS}; i++) {
    vec4 s = uShadows[i];
    if (s.z <= 0.0) continue;
    float dd = length(P - s.xy) / (s.z * 1.5);
    touchSh *= 1.0 - 0.5 * exp(-dd * dd * 2.2);
  }
#endif
  vec3 lamp = vec3(0.0);
  for (int i = 0; i < ${MAX_LAMPS}; i++) {
    vec4 l = uLamps[i];
    if (l.w <= 0.0) continue;
    float dd = length(P - l.xy) / l.z;
    lamp += uLampColor * l.w * exp(-dd * dd * 3.0);
  }
  vec3 key = uKeyColor * cloudSh * shadow;
#ifdef NEAR_SHADOW
  vec3 amb = uAmbSky * touchSh;
#else
  vec3 amb = uAmbSky;
#endif
  // light that makes it down into the ice
  lamp /= 1.0 + 1.15 * lamp.r;        // close to a lamp it is bright, not burnt out
  vec3 Lin = key * (0.3 + 0.7 * uKeyDir.y) + amb * 1.15 + lamp * 0.9;
  vec3 white = Lin * vec3(0.8, 0.92, 1.0);

  // ---------- the break-up (the ending) ----------
  float floeEdge = 1.0, gapWater = 0.0, crackGlow = 0.0;
  vec2 floeRnd = vec2(0.5);
  if (uCrackR > 0.0) {
    vec4 fl = textureGrad(uFloes, P / 150.0, dPx / 150.0, dPy / 150.0);
    floeEdge = fl.r; floeRnd = fl.gb;
    float reached = smoothstep(uCrackR, uCrackR - 26.0, rr);
    float front = exp(-abs(rr - uCrackR + 12.0) * 0.06);
    float line = 1.0 - smoothstep(0.0, 0.05, floeEdge);
    crackGlow = line * reached * (uCrackGlow * (1.0 - smoothstep(0.04, 0.4, uGap)) + front * 1.8);   // the light goes out as the floes drift apart
    gapWater = reached * (1.0 - smoothstep(uGap - 0.04, uGap, floeEdge)) * step(0.001, uGap);
  }

  // ---------- holes ----------
  vec2 cellF = wuv * GRIDN;
  vec2 cellI = floor(cellF);
  vec2 cf = fract(cellF);
  float cs = cutState(cellI);
  bool hole = isOpen(cs);
  bool young = cs == 2.0;
  bool lock = cs == 4.0;
  float wall = 0.0, wallH = 0.0;
  if (hole) {
    // the ice walls of the hole, seen on its far sides
    vec2 reach = 0.62 * abs(V.xz) / max(-V.y, 0.1) / CELLM;
    float sx = V.x > 0.0 ? 1.0 : -1.0, sz = V.z > 0.0 ? 1.0 : -1.0;
    float dx = V.x > 0.0 ? 1.0 - cf.x : cf.x;
    float dz = V.z > 0.0 ? 1.0 - cf.y : cf.y;
    if (dx < reach.x && !isOpen(cutState(cellI + vec2(sx, 0.0)))) { wall = 1.0; wallH = dx / reach.x; }
    if (dz < reach.y && !isOpen(cutState(cellI + vec2(0.0, sz)))) { float h = dz / reach.y; if (wall < 0.5 || h < wallH) wallH = h; wall = 1.0; }
  }
  // the bay's leads: long cracks of open water, pointed at both ends, with slush along their lips
  float leadWater = 0.0, leadLip = 0.0;
  for (int i = 0; i < ${MAX_LEADS}; i++) {
    float lw = uLeadW[i];
    if (lw <= 0.0) continue;
    vec2 la = uLeads[i].xy, lb = uLeads[i].zw;
    vec2 ba = lb - la;
    float h = clamp(dot(P - la, ba) / dot(ba, ba), 0.0, 1.0);
    float e = 2.0 * h - 1.0;
    float lhalf = lw * 0.5 * (1.0 - e * e * e * e);
    float dd = length(P - la - ba * h);
    float jag = (nB.r - 0.5) * 0.5;
    leadWater = max(leadWater, 1.0 - smoothstep(lhalf - 0.15, lhalf + 0.1, dd + jag));
    leadLip = max(leadLip, (1.0 - smoothstep(lhalf, lhalf + 1.4, dd + jag)) * step(0.02, lhalf));
  }
  leadLip *= 1.0 - leadWater;
  float water = max(max(hole && wall < 0.5 ? 1.0 : 0.0, gapWater), leadWater);

  // skate marks
  vec2 tuv = (P - uTrailRect.xy) / uTrailRect.z + 0.5;
  vec4 trail = (tuv.x > 0.0 && tuv.x < 1.0 && tuv.y > 0.0 && tuv.y < 1.0) ? texture2D(uTrail, tuv) : vec4(0.0);
  float edgeFade = smoothstep(0.5, 0.42, max(abs(tuv.x - 0.5), abs(tuv.y - 0.5)));
  trail *= edgeFade;

  // ---------- how much snow lies here ----------
  float sn = texture2D(uSnow, wuv).r;
  float texel = WORLD / 512.0;
  float snx = texture2D(uSnow, wuv + vec2(texel / WORLD, 0.0)).r;
  float snz = texture2D(uSnow, wuv + vec2(0.0, texel / WORLD)).r;
  float melt = clamp(uMelt * 1.4 - floeRnd.x * 0.4, 0.0, 1.0);
  float sEdge = sn * (1.0 - melt) + (nB.b - 0.5) * 0.34 + (nA.g - 0.5) * 0.22;
  // under closed snow nothing of the ice is seen: all its layers and the sky in it are left out
  bool closed = sEdge > 0.57 && trail.r < 0.004 && water <= 0.0 && wall < 0.5;
  vec3 col = vec3(0.0);
  float scratch = 0.0;
  if (!closed) {
  // ---------- inside the ice ----------
  vec3 Vr = refract(V, vec3(0.0, 1.0, 0.0), 0.763);
  vec2 par = Vr.xz / max(-Vr.y, 0.3);
  float clear = clamp(smoothstep(0.0, 0.85, d01) + uLook.w * (1.0 - smoothstep(0.55, 0.95, d01)), 0.0, 1.0);   // 0 milky shore ice, 1 black ice over the ship
  float feat = young ? 0.1 : 1.0;                            // young ice is clear and flawless
  vec3 hazeAlb = mix(vec3(0.044, 0.098, 0.130), vec3(0.004, 0.016, 0.027), clear) * uLook.rgb;
  // the ancient ice around the ship holds a faint blue light of its own
  hazeAlb += vec3(0.004, 0.02, 0.036) * smoothstep(0.74, 0.95, d01);
  hazeAlb = mix(hazeAlb, vec3(0.02, 0.07, 0.10), young ? 0.7 : 0.0);
  // thin ice over a spring: dark water just under it, rings of tiny bubbles, a frosted rim
  float thin = 0.0, thinRing = 0.0;
  for (int i = 0; i < ${MAX_SPRINGS}; i++) {
    vec4 sp = uSprings[i];
    if (sp.z <= 0.0) continue;
    float dd = length(P - sp.xy);
    thin = max(thin, 1.0 - smoothstep(sp.z - 1.2, sp.z + 0.4, dd));
    thinRing = max(thinRing, exp(-(dd - sp.z) * (dd - sp.z) * 1.5) + (1.0 - smoothstep(sp.z - 1.0, sp.z, dd)) * smoothstep(0.86, 1.0, sin(dd * 2.6 - uTime * 0.7)) * 0.6);
  }
  hazeAlb = mix(hazeAlb, vec3(0.001, 0.008, 0.016), thin);
  clear = max(clear, thin);
  float caust = 0.0;
#ifdef CAUSTICS
  float c1 = textureGrad(uNoise, P * 0.06 + vec2(uTime * 0.011, uTime * 0.007), dPx * 0.06, dPy * 0.06).r;
  float c2 = textureGrad(uNoise, P * 0.047 - vec2(uTime * 0.009, -uTime * 0.012) + 0.5, dPx * 0.047, dPy * 0.047).g;
  caust = pow(max(1.0 - abs(c1 - c2) * 2.6, 0.0), 9.0) * (0.25 + 0.75 * clear);
#endif
  vec3 haze = hazeAlb * Lin * (1.0 + caust * (1.1 * uDay + 0.4));
  vec4 under = texture2D(uUnder, scr + (nB.rg - 0.5) * 0.008);
  vec3 ice = mix(haze, under.rgb, under.a);

  float sheet = 0.0;
  for (int i = 0; i < CRACK_STEPS; i++) {
    float t = (float(i) + 0.5) / float(CRACK_STEPS);
    // deeper slices are sampled blurrier: the slices melt into one sheet
    float blur = 1.0 + t * 9.0;
    vec4 ck = textureGrad(uCracks, (P + par * t * 2.3) / 26.0, dPx / 26.0 * blur + vec2(t * 0.004, 0.0), dPy / 26.0 * blur + vec2(0.0, t * 0.004));
    sheet += (ck.r * 1.6 + ck.g * 0.5) * (1.0 - t * 0.75);
  }
  sheet /= float(CRACK_STEPS);
  vec4 ck0 = textureGrad(uCracks, P / 26.0, dPx / 26.0, dPy / 26.0);
  float bigCrack = textureGrad(uCracks, P / 210.0 + 0.3, dPx / 210.0, dPy / 210.0).a;
  bigCrack = bigCrack * bigCrack * bigCrack;

  float bub = 0.0;
  // bubbles come in patches, not everywhere
  float bubPatch = smoothstep(0.5, 0.66, nA.r);
  for (int j = 0; j < BUBBLE_STEPS; j++) {
    float fj = float(j);
    vec2 buv = (P + par * (0.14 + fj * 0.27)) / 17.0 + fj * vec2(0.0013, -0.0009);
    bub += textureGrad(uBubbles, buv, dPx / 17.0 * (1.0 + fj * 0.5), dPy / 17.0 * (1.0 + fj * 0.5)).r * (1.0 - fj * 0.15);
  }
  bub *= bubPatch;
  vec4 b2 = textureGrad(uBubbles, (P + par * 0.8) / 29.0 + 0.5, dPx / 29.0, dPy / 29.0);
  vec4 b3 = textureGrad(uBubbles, (P + par * 2.4) / 71.0 + 0.21, dPx / 71.0, dPy / 71.0);
  vec4 b0 = textureGrad(uBubbles, P / 6.1, dPx / 6.1, dPy / 6.1);
  float milk = 1.0 - clear * 0.85;

  ice += white * sheet * 0.5 * feat;                                    // the sheets of the cracks, going down
  ice += white * (bub * 0.11 + b2.g * 0.12 * (1.0 - bubPatch)) * feat * (0.5 + 0.5 * milk);
  ice += white * (b2.b * 0.07 + b3.b * 0.09) * milk * feat;             // cloudy white ice
  // a crack is never one even line: it thins out, closes and opens again
  float broken = 0.25 + 1.1 * smoothstep(0.34, 0.62, nB.r) * (0.6 + 0.8 * nB.g);
  ice += white * (ck0.r * 0.5 * broken + ck0.g * 0.2 + ck0.b * 0.012) * feat;   // the cracks where they meet the surface
  ice += white * bigCrack * 0.22;
  ice = mix(ice, white * 0.32, b0.a * 0.12 * feat);                     // frost and scratches on top
  ice += white * thinRing * 0.32;
  if (uSalt > 0.0) {
    // sea ice: pale brine channels, and the seams where floes froze together in ridges
    float brine = smoothstep(0.035, 0.0, abs(nA.b - 0.5)) * 0.5 + smoothstep(0.02, 0.0, abs(nB.g - 0.5)) * 0.25;
    vec4 fs = textureGrad(uFloes, P / 95.0 + 0.37, dPx / 95.0, dPy / 95.0);
    float seam = 1.0 - smoothstep(0.0, 0.045, fs.r);
    ice = mix(ice, white * 0.8, clamp(brine * 0.4 + seam * 0.3, 0.0, 1.0) * uSalt * feat);
  }
  ice = mix(ice, white * 0.85, leadLip * 0.7);
  if (young) {
    // seams of the block that was cut here
    float seam = 1.0 - smoothstep(0.0, 0.05, min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y)));
    ice += white * seam * 0.25;
  }
  if (lock) {
    // ancient ice that holds the hull: a pale frame that breathes
    float e = min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y));
    float frame = smoothstep(0.16, 0.1, e) * smoothstep(0.02, 0.06, e);
    ice += vec3(0.35, 0.8, 1.0) * frame * (0.5 + 0.35 * sin(uTime * 1.7 + cellI.x * 1.3 + cellI.y * 0.7)) * (0.6 + Lin * 0.2);
  }

  ice = mix(ice, white * 0.75, min(trail.r, 1.0) * 0.55);

  // ---------- water and walls ----------
  vec3 N = normalize(vec3((nB.r - 0.5) * 0.05 + (b0.a - 0.2) * 0.02, 1.0, (nB.g - 0.5) * 0.05));
  vec3 base = ice;
  float gloss = 1.0;
  if (wall > 0.5) {
    // cut ice: bright at the top edge, deep blue-green down at the waterline
    vec3 wtop = white * mix(vec3(0.55, 0.8, 0.9), vec3(0.75, 0.9, 0.95), milk);
    vec3 wlow = hazeAlb * Lin * 1.4 + vec3(0.0, 0.03, 0.04) * Lin;
    base = mix(wtop, wlow, smoothstep(0.0, 1.0, wallH));
    base += white * 0.35 * smoothstep(0.12, 0.0, wallH);      // the lip
    base += white * 0.15 * step(0.9, wallH);                    // slush at the waterline
    N = vec3(0.0, 1.0, 0.0); gloss = 0.3;
  } else if (water > 0.0) {
    vec2 wv = vec2(uTime * 0.05, uTime * 0.035);
    // three layers turned against each other, so the tiles of the noise never line up into a grid
    #define ROT(v, c, s) vec2((v).x * (c) - (v).y * (s), (v).x * (s) + (v).y * (c))
    vec4 w1 = textureGrad(uNoise, ROT(P, 0.80, 0.60) * 0.173 + wv, ROT(dPx, 0.80, 0.60) * 0.173, ROT(dPy, 0.80, 0.60) * 0.173);
    vec4 w2 = textureGrad(uNoise, ROT(P, 0.28, -0.96) * 0.397 - wv * 1.3, ROT(dPx, 0.28, -0.96) * 0.397, ROT(dPy, 0.28, -0.96) * 0.397);
    vec4 w3 = textureGrad(uNoise, ROT(P, -0.47, 0.88) * 0.031 + wv * 0.25, ROT(dPx, -0.47, 0.88) * 0.031, ROT(dPy, -0.47, 0.88) * 0.031);
    float amp = mix(0.06, 0.22, uSpring) * (0.5 + w3.r) / (1.0 + dist * 0.005);
    vec3 Nw = normalize(vec3((w1.r + w2.g - 1.0) * amp, 1.0, (w1.g + w2.r - 1.0) * amp));
    vec3 deepW = mix(vec3(0.004, 0.014, 0.022), vec3(0.015, 0.10, 0.14), uSpring) * Lin;
    // slush and chips floating in a fresh hole
    float chips = hole ? step(0.78, w2.b) * step(0.6, nB.b) * 0.5 : 0.0;
    vec3 wcol = mix(deepW, white * 0.7, chips);
    base = mix(base, wcol, water);
    N = normalize(mix(N, Nw, water));
  }

  // ---------- the sky in the ice ----------
  vec3 R = reflect(V, N);
  R.y = abs(R.y) + 0.001;
  R = normalize(R);
  vec3 refl = skyColor(R);
  if (uUseRefl > 0.5) {
    vec4 rc = uReflVP * vec4(vWorld.x + N.x * 14.0, 0.0, vWorld.z + N.z * 14.0, 1.0);
    vec2 ruv = rc.xy / rc.w * 0.5 + 0.5;
    vec4 rt = texture2D(uRefl, ruv, 0.6);
    refl = mix(refl, rt.rgb, rt.a);
  }
  float ndv = max(dot(-V, N), 0.0);
  float F = 0.028 + 0.972 * pow(1.0 - ndv, 4.3);
  F *= gloss * (1.0 - b0.a * 0.35 * feat);
  col = mix(base, refl, F);
  // a wide glint of the low sun or the moon
  float sg = pow(max(dot(R, uKeyDir), 0.0), 90.0);
  col += key * sg * 0.35 * gloss;

  scratch = b0.a;
  }

  // ---------- snow ----------
  float cover = smoothstep(0.3, 0.56, sEdge);
  float dustAmt = smoothstep(0.04, 0.34, sEdge) * (0.25 + 0.3 * scratch);
  cover = max(cover, dustAmt * (1.0 - cover));
  cover *= 1.0 - min(trail.r, 1.0) * (1.0 - smoothstep(0.5, 0.95, sEdge)) * 0.9;   // blades cut through thin snow
  cover *= 1.0 - water;
  if (wall > 0.5) cover = 0.0;
  if (cover > 0.003) {
    // wind-carved ridges with a smooth back and a steep lee, fine ripples between them, and banks where the snow
    // was swept aside (the wind blows across the lake at an angle, so the ridges never line up with the way you look)
    const vec2 WIND = vec2(0.8, 0.6);
    const vec2 WPERP = vec2(-0.6, 0.8);
    vec2 sw = vec2(dot(P, WPERP), dot(P, WIND));
    vec2 ddx = vec2(dot(dPx, WPERP), dot(dPx, WIND)), ddy = vec2(dot(dPy, WPERP), dot(dPy, WIND));
    // the ridges bend round their own hollows instead of running straight
    vec2 bend = (nA.rg - 0.5) * vec2(3.0, 5.0);
    const vec2 S1 = vec2(0.16, 0.055);
    vec2 u1 = (sw + bend) * S1;
    vec2 sdx = ddx * S1, sdy = ddy * S1;
    const float e1 = 0.02;
    float h0 = textureGrad(uNoise, u1, sdx, sdy).b;
    float hx = textureGrad(uNoise, u1 + vec2(e1, 0.0), sdx, sdy).b;
    float hz = textureGrad(uNoise, u1 + vec2(0.0, e1), sdx, sdy).b;
    vec2 gw = vec2(hx - h0, (hz - h0) * 0.36) * 4.6 * smoothstep(0.3, 0.6, nA.b);
    float crest = smoothstep(0.52, 0.72, h0);
    vec2 g = WPERP * gw.x + WIND * gw.y;
#ifdef RELIEF
    // ripples a hand wide, close to the eye only
    float close = 1.0 - smoothstep(10.0, 46.0, dist);
    if (close > 0.0) {
      const vec2 S2 = vec2(0.55, 1.5);
      vec2 u2 = (sw + bend * 0.4) * S2;
      vec2 rdx = ddx * S2, rdy = ddy * S2;
      const float e2 = 0.03;
      float r0 = textureGrad(uNoise, u2, rdx, rdy).r;
      vec2 gr = vec2(textureGrad(uNoise, u2 + vec2(e2, 0.0), rdx, rdy).r - r0, textureGrad(uNoise, u2 + vec2(0.0, e2), rdx, rdy).r - r0);
      g += (WPERP * gr.x * 0.5 + WIND * gr.y) * 1.5 * close;
      vec4 gg = textureGrad(uNoise, P * 2.3, dPx * 2.3, dPy * 2.3);
      g += (gg.rg - 0.5) * 0.26 * close;
    }
#endif
    // broad drifts under it all
#ifdef RELIEF
    vec2 duv = P * 0.021;
    float d0 = nA.g;
    vec2 gd = vec2(textureGrad(uNoise, duv + vec2(0.03, 0.0), dPx * 0.021, dPy * 0.021).g - d0,
                   textureGrad(uNoise, duv + vec2(0.0, 0.03), dPx * 0.021, dPy * 0.021).g - d0) * 2.0;
    g += gd;
#endif
    g /= 1.0 + dist * 0.007;
    vec2 bank = vec2(snx - sn, snz - sn);
    g += bank * 3.0;
    vec3 Ns = normalize(vec3(-g.x, 1.0, -g.y));
    float ndl = max(dot(Ns, uKeyDir), 0.0);
    float rim = smoothstep(0.75, 0.3, sEdge);                 // thin snow at the edges lets the dark ice through
    vec3 snowAlb = mix(vec3(0.93, 0.955, 0.985), vec3(0.70, 0.83, 0.94), rim * 0.65);
    snowAlb *= 0.95 + 0.06 * crest;
    // snow scatters light inside itself: no hard edge between light and shade, and the shade is blue
    float wrap = (dot(Ns, uKeyDir) + 0.3) / 1.3;
    vec3 soak = max(vec3(wrap), 0.0) * vec3(0.80, 0.93, 1.12);
    vec3 scol = snowAlb * (key * (mix(soak, vec3(ndl), 0.45) * 1.2 + 0.03) + amb * (1.02 + 0.3 * Ns.y * Ns.y - 0.5 * smoothstep(0.0, 0.6, length(g)) ) + lamp * (0.7 + 0.8 * Ns.y));
    // light bleeding through the banks
    scol += snowAlb * key * vec3(0.10, 0.13, 0.17) * smoothstep(0.0, 0.5, length(bank) * 3.0);
    // frost crystals that flash as you pass: always about a pixel or two wide, whatever the distance
    if (dist < 120.0) {
      float px = max(length(dPx), length(dPy));
      float lod = log2(0.42 / max(px, 1e-4));
      float l0 = floor(lod);
      float cells = exp2(l0);
      vec2 sp = mat2(0.829, 0.559, -0.559, 0.829) * P * min(cells, 64.0);
      vec2 sgid = floor(sp);
      float sh = h21(sgid);
      if (sh > 0.955) {
        vec2 off = fract(sp) - 0.5 - (vec2(h21(sgid + 1.7), h21(sgid + 5.3)) - 0.5) * 0.6;
        vec3 fn = normalize(vec3(h21(sgid + 3.1) - 0.5, 0.62, h21(sgid + 7.7) - 0.5));
        float gl = pow(max(dot(reflect(V, fn), uKeyDir), 0.0), 90.0) * smoothstep(0.24, 0.05, length(off));
        scol += key * gl * 13.0 * (1.0 - dist / 120.0);
      }
    }
    col = mix(col, scol, cover);
  }

  // ---------- powder blowing low over the ice in long snakes ----------
  if (uDrift.z > 0.01 && wall < 0.5 && water < 0.5) {
    vec2 W = uDrift.xy, Wp = vec2(-W.y, W.x);
    vec2 dq = vec2(dot(P, W), dot(P, Wp)), ddqx = vec2(dot(dPx, W), dot(dPx, Wp)), ddqy = vec2(dot(dPy, W), dot(dPy, Wp));
#ifdef RELIEF
    float sway = textureGrad(uNoise, dq * vec2(0.012, 0.03) + vec2(-uTime * 0.05, 0.0), ddqx * vec2(0.012, 0.03), ddqy * vec2(0.012, 0.03)).g - 0.5;
    dq.y += sway * 7.0;
    float s1 = textureGrad(uNoise, dq * vec2(0.021, 0.115) + vec2(-uTime * 0.19, 0.0), ddqx * vec2(0.021, 0.115), ddqy * vec2(0.021, 0.115)).r;
    float s2 = textureGrad(uNoise, dq * vec2(0.055, 0.42) + vec2(-uTime * 0.6, 0.31), ddqx * vec2(0.055, 0.42), ddqy * vec2(0.055, 0.42)).b;
#else
    dq.y += (nA.b - 0.5) * 7.0;
    float s1 = textureGrad(uNoise, dq * vec2(0.021, 0.115) + vec2(-uTime * 0.19, 0.0), ddqx * vec2(0.021, 0.115), ddqy * vec2(0.021, 0.115)).r, s2 = 0.52;
#endif
    float where = smoothstep(0.38, 0.62, nA.r + (uDrift.z - 0.5) * 0.35);
    float blow = smoothstep(0.5, 0.78, s1) * (0.35 + 1.3 * smoothstep(0.35, 0.7, s2)) * where;
    blow = min(blow, 1.0) * uDrift.z * smoothstep(1.5, 9.0, dist);
    col = mix(col, white * 0.92, blow * (0.62 - 0.3 * cover));
  }

  // glowing trail, target frame, ping, the cracks of the ending
  col += uFlowColor * (1.0 - exp(-trail.g * 1.2)) * mix(1.0, 1.6, uDay) * (0.62 + 0.76 * nB.b);   // soft-capped: strokes that overlap must not burn out at night
  if (uTarget.w >= 0.0) {
    vec2 q = abs(P - uTarget.xy) / (uTarget.z * 0.5);
    float m = max(q.x, q.y);
    float frame = smoothstep(1.06, 1.0, m) * smoothstep(0.86, 0.94, m);
    float fill = step(m, 1.0) * step((P.y - uTarget.y) / uTarget.z + 0.5, uTarget.w);
    col += vec3(0.55, 0.95, 1.0) * (frame * 1.3 + fill * 0.35) * (0.7 + 0.3 * sin(uTime * 9.0));
  }
  if (uGuide.w > 0.0) {
    // where the first trip leads: a soft glow and a ring that keeps rising out of it
    float gd = length(P - uGuide.xy);
    float pulse = fract(uTime * 0.45);
    float gring = 1.0 - smoothstep(0.0, 0.7, abs(gd - uGuide.z * (0.35 + pulse * 0.9)));
    float gedge = (1.0 - smoothstep(uGuide.z - 0.3, uGuide.z + 0.2, gd)) * smoothstep(uGuide.z - 1.6, uGuide.z - 0.9, gd);
    float ga = uGuide.w * clamp(gring * (1.0 - pulse) * 0.95 + gedge + (1.0 - smoothstep(0.0, uGuide.z, gd)) * 0.28, 0.0, 1.0);
    // a strong ice blue that shows on white snow by day, and glows by night
    vec3 gcol = vec3(0.03, 0.42, 1.0) * (0.3 + 0.6 * uDay) + vec3(0.25, 0.8, 1.0) * (1.0 - uDay) * 0.9;
    col = mix(col, gcol, ga);
  }
  if (uPing.w > 0.0) {
    float pd = length(P - uPing.xy);
    col += vec3(0.5, 0.95, 1.0) * uPing.w * (1.0 - smoothstep(0.0, 0.5, abs(pd - uPing.z))) * 1.2;
  }
  col += vec3(0.45, 0.92, 1.0) * crackGlow * 1.2;

  // ---------- far away ----------
  col = mix(col, airColor(V), airAmount(dist, 0.0));
  gl_FragColor = vec4(col, 1.0);
}`;

export function createIceMaterial(uniforms: IceUniforms, q: IceQuality): THREE.ShaderMaterial {
  const defines: Record<string, number | string> = {
    AURORA_STEPS: q.auroraSteps, CRACK_STEPS: q.crackSteps, BUBBLE_STEPS: q.bubbleSteps,
  };
  if (q.caustics) defines.CAUSTICS = 1;
  if (q.relief) { defines.RELIEF = 1; defines.LAND_SHADOW = 1; }
  if (q.shadow) defines.NEAR_SHADOW = q.shadow.toFixed(1);
  return new THREE.ShaderMaterial({ uniforms: uniforms as any, defines, vertexShader: VERT, fragmentShader: FRAG, fog: false });
}

export function createIceMesh(material: THREE.Material): THREE.Mesh {
  const geo = new THREE.CircleGeometry(LAKE_R + 10, 128);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}
