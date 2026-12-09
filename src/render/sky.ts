// The sky: day and night, sun, moon, stars, thin clouds and the aurora.
// The same GLSL function draws the sky dome and the sky mirrored in the ice.
import * as THREE from 'three';

export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunColor;
uniform vec3 uMoonColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform float uNight;
uniform float uAurora;
uniform float uTime;
uniform float uCloud;
uniform sampler2D uNoise;

float skyHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

vec3 auroraColor(vec3 d) {
  if (uAurora <= 0.003 || d.y <= 0.03) return vec3(0.0);
  vec2 p = d.xz / (d.y + 0.22);
  float t = uTime * 0.009;
  vec3 col = vec3(0.0);
  for (int i = 0; i < AURORA_STEPS; i++) {
    float fi = float(i) / float(AURORA_STEPS - 1);
    // slices of the curtain, higher and higher: stacking them draws the vertical rays
    vec2 q = p * (1.0 + fi * 0.5) * 0.085 + vec2(t, -t * 0.55);
    float n = textureLod(uNoise, q, 0.0).r;
    float fine = textureLod(uNoise, q * vec2(9.0, 2.2) + vec2(-t * 2.2, 0.31), 0.0).g;
    float ridge = 1.0 - abs(n * 2.0 - 1.0);
    ridge = pow(ridge, 11.0) * (0.35 + 1.3 * fine * fine);
    vec3 c = mix(vec3(0.08, 1.0, 0.42), vec3(0.62, 0.16, 0.95), fi * fi);
    c = mix(c, vec3(0.1, 0.75, 1.0), 0.35 * (1.0 - fi) * fine);
    col += c * ridge * (1.0 - 0.55 * fi);
  }
  float band = smoothstep(0.03, 0.22, d.y) * (1.0 - smoothstep(0.55, 1.0, d.y) * 0.75);
  // strongest over the north, but it spills around the whole sky
  float north = 0.3 + 0.7 * smoothstep(-0.5, 0.7, -d.z);
  float breathe = 0.75 + 0.25 * sin(uTime * 0.21 + p.x * 0.6);
  return col * band * north * breathe * uAurora * (3.4 / float(AURORA_STEPS));
}

vec3 starColor(vec3 d) {
  vec3 g = d * 210.0;
  vec3 id = floor(g);
  float h = skyHash(id);
  if (h < 0.988) return vec3(0.0);
  vec3 f = fract(g) - 0.5;
  float tw = 0.65 + 0.35 * sin(uTime * (1.5 + h * 40.0) + h * 100.0);
  float s = smoothstep(0.42, 0.0, length(f)) * (h - 0.988) * 83.0 * tw;
  vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), fract(h * 91.0));
  return tint * s * s * 2.2;
}

// d must be normalised. Light arriving from direction d.
vec3 skyColor(vec3 d) {
  float y = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uZenith, pow(y, 0.45));
  float sd = max(dot(d, uSunDir), 0.0);
  float sunUp = smoothstep(-0.12, 0.05, uSunDir.y);
  // the glow of the low sun spreads along the horizon
  float low = pow(1.0 - y, 6.0);
  c += uSunColor * sunUp * (pow(sd, 6.0) * 0.10 + pow(sd, 40.0) * 0.22 + pow(sd, 3.0) * low * 0.22);
  c += uSunColor * sunUp * smoothstep(0.99955, 0.99985, sd) * 22.0;
  float md = max(dot(d, uMoonDir), 0.0);
  float moonUp = smoothstep(-0.05, 0.1, uMoonDir.y) * uNight;
  c += uMoonColor * moonUp * (pow(md, 220.0) * 0.5 + pow(md, 18.0) * 0.05 + smoothstep(0.99965, 0.9999, md) * 5.0);
  if (uNight > 0.01) c += starColor(d) * uNight * smoothstep(0.0, 0.25, d.y + 0.05);
  if (uCloud > 0.0 && d.y > 0.0) {
    vec2 cp = d.xz / (d.y + 0.18);
    float cl = textureLod(uNoise, cp * vec2(0.035, 0.09) + vec2(uTime * 0.0016, 0.0), 0.0).b;
    cl = smoothstep(0.5, 0.82, cl) * smoothstep(0.0, 0.25, d.y) * uCloud;
    vec3 lit = uHorizon * 1.25 + uSunColor * sunUp * (0.12 + 0.5 * pow(sd, 4.0)) + uMoonColor * moonUp * 0.03;
    c = mix(c, lit, cl * 0.55);
  }
  c += auroraColor(d);
  return c;
}
`;

export interface SkyUniforms {
  uSunDir: { value: THREE.Vector3 }; uMoonDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color }; uMoonColor: { value: THREE.Color };
  uZenith: { value: THREE.Color }; uHorizon: { value: THREE.Color };
  uNight: { value: number }; uAurora: { value: number }; uTime: { value: number }; uCloud: { value: number };
  uNoise: { value: THREE.Texture | null };
}

export function makeSkyUniforms(noise: THREE.Texture): SkyUniforms {
  return {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) }, uMoonColor: { value: new THREE.Color(0.6, 0.7, 1) },
    uZenith: { value: new THREE.Color(0.1, 0.3, 0.7) }, uHorizon: { value: new THREE.Color(0.6, 0.75, 0.9) },
    uNight: { value: 0 }, uAurora: { value: 0 }, uTime: { value: 0 }, uCloud: { value: 0.6 },
    uNoise: { value: noise },
  };
}

export function createSkyDome(uniforms: SkyUniforms, auroraSteps: number): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms as any,
    defines: { AURORA_STEPS: auroraSteps },
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      ${SKY_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        // below the horizon: the haze of the far shore
        if (d.y < 0.0) c = mix(c, uHorizon * 0.8, smoothstep(0.0, -0.08, d.y));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return mesh;
}

// ---------- time of day ----------
export interface Daylight {
  sunDir: THREE.Vector3; moonDir: THREE.Vector3;
  sunColor: THREE.Color; moonColor: THREE.Color;
  zenith: THREE.Color; horizon: THREE.Color;
  /** The light that falls on things: the sun by day, the moon at night. */
  keyDir: THREE.Vector3; keyColor: THREE.Color;
  ambientSky: THREE.Color; ambientGround: THREE.Color;
  fog: THREE.Color;
  night: number;     // 0 day, 1 deep night
  aurora: number;    // 0 to 1
  day: number;       // how much sunlight, 0 to 1
}

interface Key { t: number; zenith: number; horizon: number; sun: number; sunI: number }
// 0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight. Colours as sRGB hex; sunI = strength.
const KEYS: Key[] = [
  { t: 0.0, zenith: 0x35508f, horizon: 0xffa98a, sun: 0xff9a5c, sunI: 1.6 },
  { t: 0.06, zenith: 0x3d78c8, horizon: 0xf5cdb0, sun: 0xffd2a0, sunI: 2.4 },
  { t: 0.25, zenith: 0x2f72d6, horizon: 0xbfdcf2, sun: 0xfff3dc, sunI: 3.0 },
  { t: 0.42, zenith: 0x3a6fc0, horizon: 0xf2cf9e, sun: 0xffc98a, sunI: 2.6 },
  { t: 0.5, zenith: 0x2a3f85, horizon: 0xff7e52, sun: 0xff6a3a, sunI: 1.5 },
  { t: 0.55, zenith: 0x121f52, horizon: 0x6b4a86, sun: 0xff5a40, sunI: 0.2 },
  { t: 0.62, zenith: 0x040a1e, horizon: 0x0c1a38, sun: 0x000000, sunI: 0 },
  { t: 0.75, zenith: 0x02060f, horizon: 0x081428, sun: 0x000000, sunI: 0 },
  { t: 0.9, zenith: 0x040a1e, horizon: 0x101c3c, sun: 0x000000, sunI: 0 },
  { t: 0.955, zenith: 0x152454, horizon: 0x7a4f78, sun: 0xff6a4a, sunI: 0.25 },
  { t: 1.0, zenith: 0x35508f, horizon: 0xffa98a, sun: 0xff9a5c, sunI: 1.6 },
];

const ca = new THREE.Color(), cb = new THREE.Color();
function lerpHex(out: THREE.Color, a: number, b: number, t: number): THREE.Color {
  ca.setHex(a); cb.setHex(b); // setHex converts sRGB to linear
  return out.copy(ca).lerp(cb, t);
}

export function makeDaylight(): Daylight {
  return {
    sunDir: new THREE.Vector3(), moonDir: new THREE.Vector3(), sunColor: new THREE.Color(), moonColor: new THREE.Color(),
    zenith: new THREE.Color(), horizon: new THREE.Color(), keyDir: new THREE.Vector3(), keyColor: new THREE.Color(),
    ambientSky: new THREE.Color(), ambientGround: new THREE.Color(), fog: new THREE.Color(), night: 0, aurora: 0, day: 1,
  };
}

/** Fill `out` for a time of day (0 to 1) and how much it is spring (0 to 1). */
export function computeDaylight(out: Daylight, time: number, spring: number): Daylight {
  const t = ((time % 1) + 1) % 1;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].t <= t) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const f = Math.min(1, Math.max(0, (t - a.t) / Math.max(1e-5, b.t - a.t)));
  lerpHex(out.zenith, a.zenith, b.zenith, f);
  lerpHex(out.horizon, a.horizon, b.horizon, f);
  lerpHex(out.sunColor, a.sun, b.sun, f).multiplyScalar(a.sunI + (b.sunI - a.sunI) * f);

  // The winter sun stays low: it rises in the south-east, peaks at 30 degrees in the south and sets in the south-west.
  // In spring it climbs higher.
  const ang = t * Math.PI * 2;                       // 0 at sunrise
  const maxEl = THREE.MathUtils.lerp(0.52, 0.95, spring);
  const el = Math.sin(ang) * maxEl;
  const az = Math.cos(ang) * 1.25;                   // east (+x) in the morning, west in the evening
  out.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
  // the moon rides the other half of the sky, a little to the east of south so it lights the ship from the cabin's side
  const mang = ang - Math.PI;
  const mel = Math.sin(mang) * 0.7;
  const maz = Math.cos(mang) * 1.0 + 0.5;
  out.moonDir.set(Math.sin(maz) * Math.cos(mel), Math.sin(mel), Math.cos(maz) * Math.cos(mel)).normalize();
  out.moonColor.setRGB(0.55, 0.68, 1.0).multiplyScalar(1.0);

  const sunUp = THREE.MathUtils.smoothstep(out.sunDir.y, -0.1, 0.12);
  out.day = sunUp;
  out.night = 1 - THREE.MathUtils.smoothstep(out.sunDir.y, -0.28, -0.04);
  out.aurora = THREE.MathUtils.smoothstep(out.night, 0.6, 1) * (1 - spring);
  if (spring > 0) {
    // spring: softer, warmer, more colour in the sky
    cb.setRGB(0.2, 0.46, 0.92); out.zenith.lerp(cb, 0.35 * spring * sunUp);
    cb.setRGB(0.78, 0.88, 0.96); out.horizon.lerp(cb, 0.25 * spring * sunUp);
  }
  // the light on things
  if (sunUp > 0.02) {
    out.keyDir.copy(out.sunDir);
    out.keyColor.copy(out.sunColor).multiplyScalar(sunUp);
  } else {
    out.keyDir.copy(out.moonDir);
    out.keyColor.copy(out.moonColor).multiplyScalar(0.32 * THREE.MathUtils.smoothstep(out.moonDir.y, -0.05, 0.25) * out.night);
  }
  if (out.keyDir.y < 0.06) { out.keyDir.y = 0.06; out.keyDir.normalize(); }
  out.ambientSky.copy(out.zenith).lerp(out.horizon, 0.4).multiplyScalar(0.9);
  // keep the light of dawn and dusk from drowning everything in one colour
  const lum = out.ambientSky.r * 0.3 + out.ambientSky.g * 0.5 + out.ambientSky.b * 0.2;
  cb.setRGB(lum * 0.9, lum, lum * 1.12); out.ambientSky.lerp(cb, 0.35);
  // the aurora tints the night
  cb.setRGB(0.05, 0.42, 0.24); out.ambientSky.add(cb.multiplyScalar(0.22 * out.aurora));
  cb.setRGB(0.02, 0.03, 0.06); out.ambientSky.add(cb);
  out.ambientGround.copy(out.horizon).multiplyScalar(0.35).add(cb.setRGB(0.01, 0.015, 0.03));
  out.fog.copy(out.horizon).lerp(out.zenith, 0.3);
  return out;
}

export function applyDaylight(u: SkyUniforms, d: Daylight): void {
  u.uSunDir.value.copy(d.sunDir); u.uMoonDir.value.copy(d.moonDir);
  u.uSunColor.value.copy(d.sunColor); u.uMoonColor.value.copy(d.moonColor);
  u.uZenith.value.copy(d.zenith); u.uHorizon.value.copy(d.horizon);
  u.uNight.value = d.night; u.uAurora.value = d.aurora;
}
