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
  if (uAurora <= 0.003 || d.y <= 0.02) return vec3(0.0);
  vec2 p = d.xz / (d.y + 0.2);
  float t = uTime * 0.0075;
  vec3 col = vec3(0.0);
  // every pixel starts its slices at a slightly different height, so the slices never show as stripes
  float start = 0.12 + 0.76 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < AURORA_STEPS; i++) {
    float fi = (float(i) + start) / float(AURORA_STEPS);
    // slices of the curtain, higher and higher: stacking them draws the vertical rays
    vec2 q = p * (1.0 + fi * 0.62) * 0.068 + vec2(t, -t * 0.55);
    vec2 fold = (textureLod(uNoise, q * 1.7 + vec2(0.0, t * 1.6), 0.0).rg - 0.5) * 0.09;
    float n = textureLod(uNoise, q + fold, 0.0).r;
    float ray = textureLod(uNoise, (q + fold) * vec2(17.0, 6.0) + vec2(-t * 3.0, 0.31), 0.0).g;
    float ridge = 1.0 - abs(n * 2.0 - 0.96);
    ridge = pow(max(ridge, 0.0), 15.0) * (0.25 + 1.6 * ray * ray);
    // a sharp bright hem of green, paler rays above it, a breath of violet and crimson at the top
    vec3 c = mix(vec3(0.16, 1.0, 0.46), vec3(0.10, 0.62, 0.58), smoothstep(0.0, 0.45, fi));
    c = mix(c, vec3(0.42, 0.16, 0.62), smoothstep(0.35, 0.8, fi));
    c = mix(c, vec3(0.62, 0.10, 0.30), smoothstep(0.75, 1.0, fi) * 0.6);
    col += c * ridge * mix(1.5, 0.35, fi);
  }
  float band = smoothstep(0.02, 0.2, d.y) * (1.0 - smoothstep(0.6, 1.0, d.y) * 0.7);
  // strongest over the north, but it spills around the whole sky
  float north = 0.3 + 0.7 * smoothstep(-0.5, 0.7, -d.z);
  float breathe = 0.7 + 0.3 * sin(uTime * 0.19 + p.x * 0.55);
  return col * band * north * breathe * uAurora * (3.1 / float(AURORA_STEPS));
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

// the band of the galaxy, across the night from the south-west to the north-east
vec3 galaxy(vec3 d) {
  vec3 n = normalize(vec3(0.52, 0.42, 0.74));
  float b = dot(d, n);
  float w = exp(-b * b * 16.0);
  if (w < 0.02) return vec3(0.0);
  vec2 u = vec2(atan(d.y, d.x - d.z), b);
  float a = textureLod(uNoise, u * vec2(0.55, 1.3), 0.0).r, c = textureLod(uNoise, u * vec2(1.7, 3.1) + 0.4, 0.0).b;
  float dust = smoothstep(0.62, 0.4, c);
  return vec3(0.055, 0.062, 0.085) * w * smoothstep(0.3, 0.75, a) * (0.35 + dust);
}

// d must be normalised. Light arriving from direction d.
vec3 skyColor(vec3 d) {
  float y = max(d.y, 0.0);
  float sd = max(dot(d, uSunDir), 0.0);
  float sunUp = smoothstep(-0.12, 0.05, uSunDir.y);
  // three layers of air: thick and pale at the horizon, a wide clear band, deep blue overhead
  float h1 = exp(-y * 9.0), h2 = exp(-y * 2.6);
  vec3 c = mix(uZenith, mix(uZenith, uHorizon, 0.62), h2);
  c = mix(c, uHorizon, h1);
  // at dawn and dusk the shadow of the earth stands opposite the sun under a rosy belt
  float away = max(-dot(normalize(d.xz + 1e-4), normalize(uSunDir.xz + 1e-4)), 0.0);
  float dusk = smoothstep(0.32, 0.0, abs(uSunDir.y - 0.02)) * (1.0 - uNight);
  c = mix(c, vec3(0.62, 0.36, 0.44) * (0.25 + 0.75 * sunUp), away * dusk * exp(-pow((y - 0.17) * 9.0, 2.0)) * 0.5);
  c = mix(c, vec3(0.20, 0.27, 0.42) * (0.25 + 0.75 * sunUp), away * dusk * exp(-y * 14.0) * 0.6);
  // the glow of the low sun spreads along the horizon
  float low = exp(-y * 7.0);
  float lowSun = smoothstep(0.42, 0.02, uSunDir.y);          // a high sun has a small glare, a low one sets the horizon alight
  c += uSunColor * sunUp * (pow(sd, 5.0) * (0.02 + 0.06 * lowSun) + pow(sd, 32.0) * (0.07 + 0.12 * lowSun) + pow(sd, 260.0) * 0.5 + pow(sd, 3.0) * low * (0.04 + 0.2 * lowSun));
  c += uSunColor * sunUp * smoothstep(0.99952, 0.99982, sd) * 26.0;
#ifndef CLOUD_BANKS
  c += uSunColor * sunUp * pow(sd, 1500.0) * 2.4;            // the lightest level has no bloom: the glare round the disc is painted
#endif
  float moonUp = smoothstep(-0.05, 0.1, uMoonDir.y) * uNight;
  if (moonUp > 0.0) {
    float md = max(dot(d, uMoonDir), 0.0);
    c += uMoonColor * moonUp * (pow(md, 420.0) * 0.32 + pow(md, 24.0) * 0.045);
    float disc = smoothstep(0.99962, 0.99972, md);
    if (disc > 0.0) {
      // a face with seas on it, three quarters full
      vec3 e1 = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0))), e2 = cross(e1, uMoonDir);
      vec2 m = vec2(dot(d, e1), dot(d, e2)) / 0.0245;
      float sea = textureLod(uNoise, m * 0.13 + 0.2, 0.0).r;
      vec3 mn = vec3(m, sqrt(max(0.0, 1.0 - dot(m, m))));
      float lit = smoothstep(-0.12, 0.35, dot(mn, normalize(vec3(-0.75, 0.3, 0.6))));
      c = mix(c, uMoonColor * (0.02 + lit * mix(2.1, 5.2, smoothstep(0.36, 0.6, sea))), disc * moonUp);
    }
  }
  if (uNight > 0.01) c += (starColor(d) + galaxy(d) * 0.6) * uNight * smoothstep(0.0, 0.25, d.y + 0.05) * (1.0 - 0.45 * uAurora);
  if (uCloud > 0.0 && d.y > 0.0) {
    // high ice clouds, combed out by the wind
    vec2 cp = d.xz / (d.y + 0.16);
    float wisp = textureLod(uNoise, cp * vec2(0.07, 0.19) + vec2(uTime * 0.0011, 0.0), 0.0).b;
    float comb = textureLod(uNoise, cp * vec2(0.22, 0.95) + vec2(uTime * 0.0017, 0.2), 0.0).g;
    float cl = smoothstep(0.42, 0.8, wisp * 0.78 + comb * 0.28) * smoothstep(0.0, 0.2, d.y) * uCloud;
    vec3 lit = mix(uHorizon, vec3(dot(uHorizon, vec3(0.33))), 0.25) * 1.12 + uSunColor * sunUp * (0.1 + 0.75 * pow(sd, 6.0)) + uMoonColor * moonUp * 0.03;
    c = mix(c, lit, cl * 0.5);
#ifdef CLOUD_BANKS
    // banks of low cloud along the horizon and over the peaks: dark bellies, edges lit by the sun
    vec2 lp = d.xz / (d.y + 0.11);
    vec2 lu = lp * vec2(0.088, 0.125) + vec2(uTime * 0.0014, uTime * 0.0004);
    vec2 toSun = normalize(uSunDir.xz + 1e-4) * 0.022;
    float b0 = textureLod(uNoise, lu, 0.0).r, b1 = textureLod(uNoise, lu * 3.7 + 0.3, 0.0).g, b2 = textureLod(uNoise, lu * 11.0 + 0.6, 0.0).g;
    float body = b0 * 0.72 + b1 * 0.24 + b2 * 0.09;
    float cover = smoothstep(0.525, 0.62, body) * smoothstep(0.015, 0.1, d.y) * (1.0 - smoothstep(0.32, 0.75, d.y) * 0.75);
    if (cover > 0.003) {
      float s1 = textureLod(uNoise, lu + toSun, 0.0).r * 0.72 + textureLod(uNoise, (lu + toSun) * 3.7 + 0.3, 0.0).g * 0.24 + b2 * 0.09;
      float edge = clamp((body - s1) * 7.0 + 0.55, 0.0, 1.0);          // thinner towards the sun: lit
      float thick = smoothstep(0.58, 0.76, body);
      vec3 shade = mix(uZenith, uHorizon, 0.55) * vec3(0.72, 0.76, 0.84) + uMoonColor * moonUp * 0.012;
      vec3 light = uHorizon * 0.95 + uSunColor * sunUp * (0.2 + 0.9 * pow(sd, 5.0)) + uMoonColor * moonUp * 0.05;
      vec3 cc = mix(light, shade, clamp(thick * 0.75 + (1.0 - edge) * 0.6, 0.0, 1.0));
      c = mix(c, cc, cover * 0.88 * uCloud / 0.6);
    }
#endif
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

export function createSkyDome(uniforms: SkyUniforms, auroraSteps: number, banks = true): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms as any,
    defines: banks ? { AURORA_STEPS: auroraSteps, CLOUD_BANKS: 1 } : { AURORA_STEPS: auroraSteps },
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
        if (d.y < 0.0) c = mix(c, uHorizon * vec3(0.78, 0.82, 0.88), smoothstep(0.0, -0.08, d.y));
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
  { t: 0.0, zenith: 0x47689f, horizon: 0xf3bda6, sun: 0xff9c66, sunI: 1.75 },
  { t: 0.06, zenith: 0x4279bb, horizon: 0xeed2bf, sun: 0xffc696, sunI: 2.5 },
  { t: 0.15, zenith: 0x3672c0, horizon: 0xcfdfea, sun: 0xffe6c2, sunI: 3.0 },
  { t: 0.25, zenith: 0x2e6abf, horizon: 0xc3dbec, sun: 0xfff0d8, sunI: 3.2 },
  { t: 0.37, zenith: 0x3672bb, horizon: 0xd9dcd9, sun: 0xffdcae, sunI: 2.9 },
  { t: 0.44, zenith: 0x426fac, horizon: 0xf0cfab, sun: 0xffb876, sunI: 2.5 },
  { t: 0.5, zenith: 0x35588f, horizon: 0xf2aa82, sun: 0xff8148, sunI: 1.8 },
  { t: 0.55, zenith: 0x1a3265, horizon: 0x7f7f9a, sun: 0xff7452, sunI: 0.25 },
  { t: 0.62, zenith: 0x0a1836, horizon: 0x203658, sun: 0x000000, sunI: 0 },
  { t: 0.75, zenith: 0x071128, horizon: 0x182a48, sun: 0x000000, sunI: 0 },
  { t: 0.9, zenith: 0x0a1734, horizon: 0x22365a, sun: 0x000000, sunI: 0 },
  { t: 0.955, zenith: 0x203a6d, horizon: 0x8286a4, sun: 0xff7c5c, sunI: 0.3 },
  { t: 1.0, zenith: 0x47689f, horizon: 0xf3bda6, sun: 0xff9c66, sunI: 1.75 },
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
    out.keyColor.copy(out.moonColor).multiplyScalar(0.3 * THREE.MathUtils.smoothstep(out.moonDir.y, -0.05, 0.25) * out.night);
  }
  if (out.keyDir.y < 0.06) { out.keyDir.y = 0.06; out.keyDir.normalize(); }
  out.ambientSky.copy(out.zenith).lerp(out.horizon, 0.4).multiplyScalar(0.9);
  // keep the light of dawn and dusk from drowning everything in one colour
  const lum = out.ambientSky.r * 0.3 + out.ambientSky.g * 0.5 + out.ambientSky.b * 0.2;
  cb.setRGB(lum * 0.9, lum, lum * 1.12); out.ambientSky.lerp(cb, 0.35);
  // the aurora tints the night
  cb.setRGB(0.05, 0.36, 0.26); out.ambientSky.add(cb.multiplyScalar(0.11 * out.aurora));
  cb.setRGB(0.02, 0.03, 0.06); out.ambientSky.add(cb);
  // the snow throws the light back up at everything that stands on it
  const up = Math.max(0, out.keyDir.y);
  out.ambientGround.copy(out.ambientSky).multiplyScalar(0.62 * (1 - 0.35 * spring));
  cb.copy(out.keyColor).multiplyScalar(0.2 * (0.25 + up) * (1 - 0.6 * spring)); out.ambientGround.add(cb);
  out.fog.copy(out.horizon).lerp(out.zenith, 0.22);
  return out;
}

export function applyDaylight(u: SkyUniforms, d: Daylight): void {
  u.uSunDir.value.copy(d.sunDir); u.uMoonDir.value.copy(d.moonDir);
  u.uSunColor.value.copy(d.sunColor); u.uMoonColor.value.copy(d.moonColor);
  u.uZenith.value.copy(d.zenith); u.uHorizon.value.copy(d.horizon);
  u.uNight.value = d.night; u.uAurora.value = d.aurora;
}
