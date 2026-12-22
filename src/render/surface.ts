// How things look close up. Every model is built from plain shapes with one colour each; what they are made of
// (wood, wool, iron, brass, snow, spruce) is painted in here, per pixel, from the shape's own measurements.
// The same place holds what all things out on the lake share: the air between them and the camera, the shadows of
// passing clouds and the long shadows of the forest.
import * as THREE from 'three';

export const SURF = {
  plain: 1, wood: 2, metal: 3, rust: 4, cloth: 5, snow: 6, stone: 7, leather: 8, brass: 9, glass: 10,
  skin: 11, paint: 12, rope: 13, bone: 14, rubber: 15, knit: 16, paper: 17, spruce: 18, bark: 19, log: 20, birch: 21, fur: 22,
} as const;
export type Surf = keyof typeof SURF;

/** Values every material looks at (one object each, so setting `.value` once is enough). */
export const world = {
  uNoise: { value: null as THREE.Texture | null },
  uAirSun: { value: new THREE.Vector3(0, 1, 0) },
  uAirGlow: { value: new THREE.Color(0, 0, 0) },
  uAirLow: { value: new THREE.Color(0.6, 0.7, 0.8) },
  uAirDensity: { value: 0.00045 },
  uAirMist: { value: 0 },
  uKeyLight: { value: new THREE.Color(1, 1, 1) },
  uAirTime: { value: 0 },
  uAirCloud: { value: 0 },
  uWinter: { value: 1 },
  uAmbSky: { value: new THREE.Color(0.3, 0.4, 0.5) },
  uAmbGround: { value: new THREE.Color(0.2, 0.25, 0.3) },
  uNearMap: { value: null as THREE.Texture | null },
  uNearM: { value: new THREE.Matrix4() },
  uNearOn: { value: 0 },
  uLandMap: { value: null as THREE.Texture | null },
  uLandM: { value: new THREE.Matrix4() },
  uLandOn: { value: 0 },
};

/** The air: haze that glows towards the low sun, mist that lies on the lake, the shadows of clouds and of the forest. */
export const AIR_GLSL = /* glsl */ `
uniform vec3 uAirSun, uAirGlow, uAirLow;
uniform float uAirDensity, uAirMist, uAirTime, uAirCloud, uLandOn;
uniform highp sampler2DShadow uLandMap;
uniform mat4 uLandM;
vec3 airColor(vec3 d) {
  float s = max(dot(d, uAirSun), 0.0);
  float s4 = s * s; s4 *= s4;
  return uAirLow + uAirGlow * (s4 * 0.3 + s4 * s4 * s4 * s4 * 0.5);
}
// how much of a thing the air hides: dist from the camera, y its height
float airAmount(float dist, float y) {
  float k = uAirDensity * dist;
  float h = max(y, 0.0) * 0.022;
  float mist = dist * uAirMist * (h > 0.001 ? (1.0 - exp(-h)) / h : 1.0);
  return 1.0 - exp(-k * k - mist);
}
float cloudShade(vec2 p, sampler2D noiseTex) {
  float c = textureLod(noiseTex, p * 0.00105 + vec2(uAirTime * 0.0016, uAirTime * 0.0005), 1.0).b;
  return mix(1.0, 0.5 + 0.5 * smoothstep(0.62, 0.42, c), uAirCloud);
}
float landShade(vec3 w) {
#ifdef LAND_SHADOW
  if (uLandOn < 0.5) return 1.0;
  vec3 c = (uLandM * vec4(w, 1.0)).xyz;
  if (c.x < 0.002 || c.y < 0.002 || c.x > 0.998 || c.y > 0.998 || c.z > 1.0) return 1.0;
  const float T = 1.0 / 2048.0;
  c.z -= 0.0011;
  float rim = smoothstep(0.4, 0.498, max(abs(c.x - 0.5), abs(c.y - 0.5)));
  float a = texture(uLandMap, c + vec3(-0.7 * T, -0.4 * T, 0.0)) + texture(uLandMap, c + vec3(0.8 * T, -0.6 * T, 0.0))
          + texture(uLandMap, c + vec3(-0.3 * T, 0.8 * T, 0.0)) + texture(uLandMap, c + vec3(0.5 * T, 0.5 * T, 0.0));
  return mix(mix(0.12, 1.0, a * 0.25), 1.0, rim);
#else
  return 1.0;
#endif
}`;

export const airUniforms = () => ({
  uAirSun: world.uAirSun, uAirGlow: world.uAirGlow, uAirLow: world.uAirLow, uAirDensity: world.uAirDensity, uAirMist: world.uAirMist,
  uAirTime: world.uAirTime, uAirCloud: world.uAirCloud, uLandMap: world.uLandMap, uLandM: world.uLandM, uLandOn: world.uLandOn,
});

/** The sharp shadows of what is close to the skater (NEAR_SHADOW: the size of the picture they are in). */
export const NEAR_GLSL = /* glsl */ `
uniform highp sampler2DShadow uNearMap;
uniform mat4 uNearM;
uniform float uNearOn;
float nearShade(vec3 w, float turn) {
#ifdef NEAR_SHADOW
  vec3 c = (uNearM * vec4(w, 1.0)).xyz;
  vec2 b = abs(c.xy - 0.5);
  float m = max(b.x, b.y);
  if (uNearOn < 0.5 || m > 0.498 || c.z > 1.0) return 1.0;
  c.z -= 0.0012;
  float a = 0.0, ph = turn * 6.2832;
  for (int i = 0; i < 6; i++) {
    float r = sqrt((float(i) + 0.5) / 6.0) * (2.1 / NEAR_SHADOW), th = float(i) * 2.39996 + ph;
    a += texture(uNearMap, vec3(c.xy + vec2(cos(th), sin(th)) * r, c.z));
  }
  return mix(a / 6.0, 1.0, smoothstep(0.43, 0.498, m));
#else
  return 1.0;
#endif
}`;
export const nearUniforms = () => ({ uNearMap: world.uNearMap, uNearM: world.uNearM, uNearOn: world.uNearOn });

/** How snow takes the light: it soaks in, so the edge of the shade is soft and the shade itself is blue. */
export const SNOW_GLSL = /* glsl */ `
vec3 snowLight(vec3 n, vec3 sunDir, vec3 key, vec3 amb) {
  float c = dot(n, sunDir);
  vec3 soak = max(vec3((c + 0.3) / 1.3), 0.0) * vec3(0.80, 0.93, 1.12);
  return key * (mix(soak, vec3(max(c, 0.0)), 0.45) * 1.2 + 0.03) + amb * (0.92 + 0.38 * n.y * n.y);
}`;

const VERT_PARS = /* glsl */ `
attribute vec4 aSurf;
varying vec4 vSurf;
varying vec3 vWPos;`;

// after the vertex has been moved (bones, instances)
const VERT_POS = /* glsl */ `
vSurf = aSurf;
{
  vec4 wp4 = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp4 = instanceMatrix * wp4;
  #endif
  vWPos = (modelMatrix * wp4).xyz;
}`;

const FRAG_PARS = /* glsl */ `
varying vec4 vSurf;
varying vec3 vWPos;
uniform sampler2D uNoise;
uniform vec3 uKeyLight;
uniform float uWinter, uDust;
${AIR_GLSL}
vec3 bumpBy(vec3 n, float h) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}`;

// Works out what the pixel is made of: changes diffuseColor, and leaves sRough, sMetal, sBump, sSoft for the lines below.
const FRAG_COLOR = /* glsl */ `
float sRough = -1.0, sMetal = 0.0, sBump = 0.0, sSoft = 0.0, sFur = 0.0;
int sCode = int(floor(vSurf.w + 0.001));
{
  float rnd = fract(vSurf.w + 0.001);
  vec3 q = vSurf.xyz;
  float far = length(vViewPosition);
  float near = 1.0 - smoothstep(14.0, 60.0, far);
  vec3 c = diffuseColor.rgb;
  if (sCode == 2 || sCode == 20) {
    // wood: grain along the length, darker rings and a few knots; logs are cracked and greyer
    vec2 g = vec2(q.x * 0.55 + rnd * 7.3, (q.y + q.z * 1.37) * 3.4 + rnd * 5.1);
    float a = texture2D(uNoise, g * vec2(0.5, 1.0)).g;
    float b = texture2D(uNoise, g * vec2(0.9, 3.7) + 0.3).r;
    float knot = smoothstep(0.7, 0.8, texture2D(uNoise, g * vec2(0.42, 0.23) + 0.7).g);
    float grain = mix(0.5, a * 0.6 + b * 0.4, 0.35 + 0.65 * near);
    c *= (0.62 + 0.78 * grain) * (0.88 + 0.24 * rnd) * (1.0 - 0.45 * knot);
    if (sCode == 20) {
      float crack = smoothstep(0.42, 0.3, b) * near;
      c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(1.02, 1.0, 0.96), 0.32);
      c *= 1.0 - 0.55 * crack;
      sBump = -crack * 0.006;
    }
    sRough = 0.72 + 0.2 * b; sBump += (a * 0.4 + b * 0.6) * 0.004;
  } else if (sCode == 3) {
    // steel: brushed, with scratches and dull patches
    float a = texture2D(uNoise, vec2(q.x * 0.7 + rnd * 3.0, (q.y + q.z) * 9.0)).g;
    float b = texture2D(uNoise, q.xy * 1.3 + q.z + rnd * 5.0).r;
    c *= 0.82 + 0.36 * a * near + 0.18 * (1.0 - near);
    sMetal = 0.85; sRough = 0.24 + 0.3 * b + 0.12 * a;
  } else if (sCode == 4) {
    // iron: dark, pitted, rust creeping in from the hollows
    float a = texture2D(uNoise, q.xy * 0.9 + q.zx * 0.7 + rnd * 7.0).r;
    float b = texture2D(uNoise, q.xz * 4.1 + q.y * 3.3 + rnd * 2.0).g;
    float rust = smoothstep(0.5, 0.62, a * 0.7 + b * 0.36);
    c = mix(c * (0.75 + 0.5 * b), mix(vec3(0.20, 0.07, 0.025), vec3(0.36, 0.15, 0.05), b), rust * 0.75);
    sMetal = 0.6 * (1.0 - rust); sRough = mix(0.45, 0.95, rust); sBump = (b * 0.6 + rust * 0.4) * 0.004;
  } else if (sCode == 5) {
    // cloth: soft folds and a fine weave
    float a = texture2D(uNoise, q.xy * 0.8 + q.z * 0.5 + rnd * 5.0).r;
    float b = texture2D(uNoise, q.xz * 7.0 + q.y * 5.0).a;
    c *= 0.78 + 0.4 * a + (b - 0.5) * 0.1 * near;
    sRough = 0.96; sBump = a * 0.02; sFur = 0.35;
  } else if (sCode == 16) {
    // knitting: rows of little v-shaped stitches
    vec2 k = vec2((abs(q.y) > abs(q.z) ? q.z : q.y) * 118.0, q.x * 135.0);
    float st = abs(fract(k.x) - 0.5) * 2.0;
    float row = fract(k.y + st * 0.55);
    float v = smoothstep(0.0, 0.35, row) * smoothstep(1.0, 0.65, row) * smoothstep(0.0, 0.3, st);
    float a = texture2D(uNoise, q.xy * 2.0 + rnd).r;
    float knitNear = 1.0 - smoothstep(3.0, 11.0, far);
    c *= mix(0.88, 0.66 + 0.44 * v, knitNear) * (0.85 + 0.3 * a);
    sRough = 1.0; sBump = v * 0.0022 * knitNear; sFur = 0.6;
  } else if (sCode == 6) {
    sSoft = 1.0;
  } else if (sCode == 7) {
    // stone: mottled, with lichen
    float a = texture2D(uNoise, q.xy * 0.45 + q.zx * 0.4 + rnd * 9.0).r;
    float b = texture2D(uNoise, q.xz * 2.7 + q.y * 2.1 + rnd * 3.0).g;
    c *= 0.6 + 0.55 * a + 0.35 * b;
    c = mix(c, vec3(0.30, 0.31, 0.19), smoothstep(0.62, 0.72, texture2D(uNoise, q.zy * 0.8 + rnd * 4.0).g) * 0.35);
    sRough = 0.92; sBump = (a + b * 0.7) * 0.014;
  } else if (sCode == 8) {
    float a = texture2D(uNoise, q.xy * 2.2 + q.z * 1.7 + rnd * 5.0).r, b = texture2D(uNoise, q.xz * 11.0 + q.y * 9.0).g;
    c *= 0.62 + 0.7 * a; sRough = 0.58 + 0.3 * b; sBump = (a * 0.6 + b * 0.25) * 0.006;
  } else if (sCode == 9) {
    // brass: warm and bright on the edges, green-brown where the water got at it
    float a = texture2D(uNoise, q.xy * 1.1 + q.zx * 0.9 + rnd * 4.0).r, b = texture2D(uNoise, q.xz * 5.0 + q.y * 4.0).g;
    float pat = smoothstep(0.52, 0.66, a * 0.75 + b * 0.3);
    c = mix(c * (0.85 + 0.4 * b), vec3(0.09, 0.17, 0.12), pat * 0.7);
    sMetal = 0.9 * (1.0 - pat * 0.8); sRough = mix(0.2 + 0.18 * b, 0.8, pat);
  } else if (sCode == 10) {
    sRough = 0.04; sMetal = 0.0;
  } else if (sCode == 11) {
    float a = texture2D(uNoise, q.xy * 5.0 + q.z).r;
    c *= 0.94 + 0.12 * a; sRough = 0.55; sSoft = 0.45;
  } else if (sCode == 12) {
    // old paint: worn through to the wood or metal along scratches
    float a = texture2D(uNoise, q.xy * 0.7 + q.zx * 0.6 + rnd * 6.0).r, b = texture2D(uNoise, vec2(q.x * 0.9, (q.y + q.z) * 5.0) + rnd * 3.0).g;
    float chip = smoothstep(0.6, 0.66, a * 0.55 + b * 0.5);
    c = mix(c * (0.84 + 0.3 * a), c * 0.35 + vec3(0.05, 0.035, 0.02), chip * 0.75);
    sRough = 0.42 + 0.4 * chip + 0.15 * a; sBump = -chip * 0.002;
  } else if (sCode == 13) {
    float tw = 0.5 + 0.5 * sin(q.x * 150.0 + atan(q.y, q.z) * 2.0);
    c *= mix(0.8, 0.55 + 0.6 * tw, near); sRough = 1.0; sBump = tw * 0.004 * near;
  } else if (sCode == 14) {
    float a = texture2D(uNoise, q.xy * 1.2 + q.z * 0.9 + rnd * 4.0).r, b = texture2D(uNoise, vec2(q.x * 1.5, (q.y + q.z) * 9.0) + rnd).g;
    c *= 0.66 + 0.4 * a + 0.24 * b; c = mix(c, c * vec3(0.72, 0.6, 0.42), smoothstep(0.5, 0.75, a) * 0.6);
    sRough = 0.6 + 0.25 * b; sBump = b * 0.003;
  } else if (sCode == 15) {
    sRough = 0.75; c *= 0.8 + 0.4 * texture2D(uNoise, q.xy * 3.0 + q.z).r;
  } else if (sCode == 17) {
    float a = texture2D(uNoise, q.xy * 1.6 + q.z).r;
    c *= 0.8 + 0.36 * a; sRough = 0.95;
  } else if (sCode == 18 || sCode == 21) {
    // spruce: dark needles under snow that lies thick near the trunk and breaks up towards the tips (q.x: 1 at the tips)
    vec2 u = vec2(q.y * 1.9 + rnd * 7.0, q.z * 2.6 + vWPos.x * 0.06 + vWPos.z * 0.045);
    float a = texture2D(uNoise, u).r, b = texture2D(uNoise, u * 4.3 + 0.4).g;
    float lie = smoothstep(0.36, 0.56, (1.0 - q.x) * 0.62 + (a - 0.5) * 1.25 + (b - 0.5) * 0.55 * (0.4 + 0.6 * near) + 0.17);
    lie *= uWinter;
    if (!gl_FrontFacing) { lie *= 0.12; c *= 0.4; }
    c *= 0.55 + 0.9 * b;
    c = mix(c, vec3(0.86, 0.91, 0.97), lie);
    sSoft = lie; sRough = 0.95; sBump = (a * 0.4 + b * 0.35) * 0.25 * near;
  } else if (sCode == 22) {
    float a = texture2D(uNoise, vec2(q.x * 9.0, q.y * 13.0 + q.z * 11.0) + rnd).g;
    c *= 0.6 + 0.75 * a; sRough = 1.0; sFur = 1.0; sBump = a * 0.012;
  }
  if (sSoft > 0.5 && sCode == 6) {
    float a = texture2D(uNoise, vWPos.xz * 0.31 + vWPos.y * 0.2).r, b = texture2D(uNoise, vWPos.xz * 1.9 + vWPos.y * 1.3).g;
    c = mix(c, vec3(0.88, 0.93, 0.98), uWinter * 0.6) * (0.93 + 0.1 * a);
    sRough = 0.92; sBump = (a * 0.05 + b * 0.012) * near;
  }
  diffuseColor.rgb = c;
}`;

const FRAG_ROUGH = /* glsl */ `
if (sRough >= 0.0) roughnessFactor = sRough;
if (sMetal > 0.0) metalnessFactor = sMetal;`;

const FRAG_NORMAL = /* glsl */ `
#ifndef PLAIN
if (sBump != 0.0) normal = bumpBy(normal, sBump);
#endif
if (uDust > 0.0 && uWinter > 0.01) {
  // snow that has settled on whatever faces the sky
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float dn = texture2D(uNoise, vWPos.xz * 0.9 + vWPos.y * 0.37).r * 0.6 + texture2D(uNoise, vWPos.zx * 3.7 + vWPos.y).g * 0.4;
  float dust = smoothstep(0.62, 0.8, wn.y + (dn - 0.5) * 0.9 - (1.0 - uDust) * 0.6) * uWinter;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.93, 0.98), dust);
  roughnessFactor = mix(roughnessFactor, 0.93, dust); metalnessFactor *= 1.0 - dust; sSoft = max(sSoft, dust);
}`;

// after the lights: shadows from afar, light that soaks through snow and glows in the nap of wool, frost that glitters
const FRAG_LIGHT = /* glsl */ `
{
  float ls = cloudShade(vWPos.xz, uNoise) * landShade(vWPos);
  reflectedLight.directDiffuse *= ls;
  reflectedLight.directSpecular *= ls;
  vec3 sunV = (viewMatrix * vec4(uAirSun, 0.0)).xyz;
  float nl = dot(normal, sunV);
  if (sSoft > 0.0) reflectedLight.directDiffuse += diffuseColor.rgb * uKeyLight * ls * sSoft * max(0.0, (nl + 0.45) / 1.45 - max(nl, 0.0)) * vec3(0.62, 0.74, 0.9);
  if (sFur > 0.0) {
    float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * (ambientLightColor + uKeyLight * ls * 1.2) * rim * sFur * 0.6;
  }
}`;

const FRAG_FOG = /* glsl */ `
#ifdef USE_FOG
{
  vec3 toP = vWPos - cameraPosition;
  float dist = length(toP);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, airColor(toP / dist), airAmount(dist, vWPos.y));
}
#endif`;

type Hook = (sh: { uniforms: Record<string, any>; vertexShader: string; fragmentShader: string }) => void;
const all = new Set<THREE.Material>();
let rich = true;

/** Add a change to a material's shader on top of those it already has. */
export function hook(mat: THREE.Material, key: string, fn: Hook): void {
  const list = (mat.userData.hooks ??= []) as { key: string; fn: Hook }[];
  list.push({ key, fn });
  mat.onBeforeCompile = (sh) => { for (const h of list) h.fn(sh as any); };
  mat.customProgramCacheKey = () => list.map((h) => h.key).join('|');
}

/** Give a standard material the surfaces, the air and the shadows from afar. `dust`: snow that lies on it (0 to 1). */
export function dress<T extends THREE.MeshStandardMaterial>(mat: T, dust = 0): T {
  const uDust = { value: dust };
  mat.userData.uDust = uDust;
  mat.defines = { ...(mat.defines ?? {}) };
  setRich(mat);
  all.add(mat);
  mat.addEventListener('dispose', () => all.delete(mat));
  hook(mat, 'dress', (sh) => {
    Object.assign(sh.uniforms, airUniforms(), { uNoise: world.uNoise, uKeyLight: world.uKeyLight, uWinter: world.uWinter, uDust });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_POS}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n//SURF_PARS')
      .replace('#include <bumpmap_pars_fragment>', `#include <bumpmap_pars_fragment>\n`)
      .replace('void main() {', `${FRAG_PARS}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}\n//SURF_AFTER_COLOR`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${FRAG_ROUGH}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n//SURF_NORMAL\n${FRAG_NORMAL}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FRAG_LIGHT}`)
      .replace('#include <fog_fragment>', FRAG_FOG);
  });
  return mat;
}

function setRich(mat: THREE.Material): void {
  const d = (mat.defines ??= {});
  if (rich) { d.LAND_SHADOW = 1; delete d.PLAIN; } else { delete d.LAND_SHADOW; d.PLAIN = 1; }
}
/** The lightest quality leaves out the relief and the forest's shadows. */
export function setSurfaceQuality(on: boolean): void {
  if (on === rich) return;
  rich = on;
  for (const m of all) { setRich(m); m.needsUpdate = true; }
}

/** Hoar frost over a model (1 = grown all over, 0 = gone): thick on what faces up, feathery where it thins out. */
export function frostOver(mat: THREE.MeshStandardMaterial, key: string, uFrost: { value: number }): void {
  hook(mat, key, (sh) => {
    sh.uniforms.uFrost = uFrost;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFrostN;\nvarying vec3 vFrostP;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvFrostN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrostP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFrost;\nvarying vec3 vFrostN;\nvarying vec3 vFrostP;')
      .replace('#include <roughnessmap_fragment>', `{
          float up = clamp(vFrostN.y * 0.5 + 0.55, 0.0, 1.0);
          vec4 fa = texture2D(uNoise, vFrostP.xy * 0.045 + vFrostP.z * vec2(0.037, 0.021));
          vec4 fb = texture2D(uNoise, vFrostP.zy * 0.31 + vFrostP.x * vec2(0.17, 0.23));
          float need = 1.0 - uFrost * mix(0.72, 1.12, up);
          float f = smoothstep(need - 0.12, need + 0.3, fa.r * 0.55 + fb.g * 0.45 + 0.08) * min(uFrost * 6.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.88, 0.95) * (0.86 + 0.24 * fb.b), f * 0.9);
        }
        #include <roughnessmap_fragment>`);
  });
}
