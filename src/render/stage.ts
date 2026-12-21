// The render pipeline: sky, lake, the pictures the ice needs (what is under it, what mirrors in it,
// the skate marks), lights that follow the time of day, and the final grade with bloom.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GRID, SNOW_N, WORLD, type Quality } from '../core/config';
import type { LakeId } from '../core/lakes';
import { CUT_SOLID, type World } from '../core/world';
import { createIceMaterial, createIceMesh, makeIceUniforms, MAX_LAMPS, MAX_SHADOWS, MAX_SPRINGS, type IceQuality, type IceUniforms } from './ice';
import { applyDaylight, computeDaylight, createSkyDome, makeDaylight, makeSkyUniforms, type Daylight, type SkyUniforms } from './sky';
import type { TexKind } from './texgen';
import type { TexPixels } from './texwork';
import { makeTexture, setPixels } from './textures';
import { Trails, TRAIL_SIZE } from './trails';
import { createUnderMaterial, LAYER_REFLECT, LAYER_UNDER, makeUnderUniforms, type UnderUniforms } from './under';

interface Tier extends IceQuality { pixelRatio: number; maxPixels: number; bloom: boolean; msaa: number; reflScale: number; underScale: number; trail: number; cracks: number }
/** The size of the crack texture a quality starts with (it stays when the quality changes). */
export function cracksSize(q: Quality): number { return TIERS[q].cracks; }
const TIERS: Record<Quality, Tier> = {
  low: { pixelRatio: 1, maxPixels: 1280 * 720, crackSteps: 2, bubbleSteps: 2, auroraSteps: 4, reflection: false, caustics: false, bloom: false, msaa: 0, reflScale: 0, underScale: 0.5, trail: 512, cracks: 512 },
  medium: { pixelRatio: 1.5, maxPixels: 1920 * 1080, crackSteps: 4, bubbleSteps: 3, auroraSteps: 6, reflection: true, caustics: true, bloom: true, msaa: 2, reflScale: 0.4, underScale: 0.5, trail: 1024, cracks: 1024 },
  high: { pixelRatio: 2, maxPixels: 2560 * 1440, crackSteps: 6, bubbleSteps: 5, auroraSteps: 10, reflection: true, caustics: true, bloom: true, msaa: 4, reflScale: 0.5, underScale: 0.75, trail: 2048, cracks: 1024 },
};

/** How each lake's ice looks: a tint, how clear it is (added to its depth), salt, and the haze over it. */
const LOOKS: Record<LakeId, { tint: [number, number, number]; clear: number; salt: number; fog: number }> = {
  home: { tint: [1, 1, 1], clear: 0, salt: 0, fog: 0.00045 },
  tarn: { tint: [0.5, 1.05, 1.7], clear: 0.2, salt: 0, fog: 0.00033 },   // clear blue mountain ice, clear air
  bay: { tint: [1.12, 1.1, 1.03], clear: -0.3, salt: 1, fog: 0.0006 },   // milky sea ice, sea smoke
};

const GRADE_SHADER = {
  uniforms: { tDiffuse: { value: null }, uExposure: { value: 0.62 }, uTime: { value: 0 }, uVignette: { value: 0.32 }, uWarm: { value: 0 }, uFade: { value: 0 }, uGrain: { value: 0.022 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uExposure, uTime, uVignette, uWarm, uFade, uGrain;
    vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb * uExposure;
      float sum = c.r + c.g + c.b;
      if (!(sum >= 0.0 && sum < 1.0e6)) c = vec3(0.0);   // a broken pixel stays one dark pixel
      // a touch of colour: cool shadows, warm lights
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.08);
      c *= mix(vec3(0.96, 1.0, 1.06), vec3(1.05, 1.0, 0.95), smoothstep(0.0, 1.2, l));
      c *= mix(vec3(1.0), vec3(1.08, 1.0, 0.9), uWarm);
      c = aces(c);
      vec2 q = vUv - 0.5;
      c *= 1.0 - uVignette * smoothstep(0.25, 0.95, dot(q, q) * 2.0);
      c = pow(c, vec3(1.0 / 2.2));
      c += (hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 100.0) - 0.5) * uGrain;
      c = mix(c, vec3(1.0), uFade);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

// What the bloom picks up: the bright pixels, as three's own high pass does, but never one that is not a number
// (or endless), and none brighter than a few times the sun's disc, the brightest thing there is (about 85).
// One such pixel, from any shader, would be blurred over the whole picture and turn it black or white.
const BLOOM_PICK = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec3 defaultColor; uniform float defaultOpacity, luminosityThreshold, smoothWidth;
  void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    vec4 none = vec4(defaultColor, defaultOpacity);
    float v = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
    bool sane = v >= 0.0 && v < 30000.0;   // false for a broken value, whatever the comparison
    float alpha = sane ? smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, v) : 0.0;
    gl_FragColor = sane ? mix(none, vec4(clamp(texel.rgb, 0.0, 256.0), texel.a), alpha) : none;
  }`;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.3, 6000);
  readonly sky: SkyUniforms;
  readonly ice: IceUniforms;
  readonly under: UnderUniforms;
  readonly daylight: Daylight = makeDaylight();
  readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  readonly trails: Trails;
  quality: Quality;
  tier: Tier;
  /** Extra scale on the resolution, lowered when frames are slow (0.5 to 1). */
  resScale = 1;
  /** Highest pixel ratio (1.5 under the battery saver). */
  maxRatio = Infinity;
  time = 0;
  spring = 0;
  private world: World;
  private noise: THREE.DataTexture; private cracks: THREE.DataTexture; private bubbles: THREE.DataTexture; private floes: THREE.DataTexture;
  private snowTex: THREE.DataTexture; private cutTex: THREE.DataTexture; private depthTex: THREE.DataTexture;
  private cutData = new Uint8Array(GRID * GRID);
  private iceMesh: THREE.Mesh; private skyDome: THREE.Mesh;
  private underMat: THREE.ShaderMaterial;
  private underRT: THREE.WebGLRenderTarget; private reflRT: THREE.WebGLRenderTarget | null = null;
  private reflCam = new THREE.PerspectiveCamera();
  private composer!: EffectComposer; private bloom: UnrealBloomPass | null = null; private grade!: ShaderPass;
  private clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02);
  private w = 1; private h = 1;
  private shadowN = 0; private lampN = 0;
  private envTimer = 0; private pmrem: THREE.PMREMGenerator; private envScene = new THREE.Scene(); private envRT: THREE.WebGLRenderTarget | null = null;
  private envDome: THREE.Mesh;
  private tmpV = new THREE.Vector3(); private tmpT = new THREE.Vector3();

  /**
   * `pixels`: the textures' pixels if they are made already (texwork.ts), null if they come later through
   * setTextures (nothing may be drawn before), or left out to make them here and now.
   */
  constructor(readonly canvas: HTMLCanvasElement, world: World, quality: Quality, pixels?: TexPixels | null) {
    this.world = world;
    this.quality = quality;
    this.tier = TIERS[quality];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the grade pass does the conversion
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.autoClear = true;
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    const px = (k: TexKind) => (pixels === undefined ? undefined : pixels ? pixels[k] : null);
    this.noise = makeTexture('noise', aniso, undefined, px('noise'));
    this.cracks = makeTexture('cracks', aniso, this.tier.cracks, px('cracks'));
    this.bubbles = makeTexture('bubbles', aniso, undefined, px('bubbles'));
    this.floes = makeTexture('floes', aniso, undefined, px('floes'));
    this.sky = makeSkyUniforms(this.noise);
    this.ice = makeIceUniforms(this.sky);
    this.under = makeUnderUniforms();

    this.snowTex = new THREE.DataTexture(world.snow, SNOW_N, SNOW_N, THREE.RedFormat, THREE.UnsignedByteType);
    this.snowTex.magFilter = this.snowTex.minFilter = THREE.LinearFilter;
    this.snowTex.unpackAlignment = 1;
    this.cutTex = new THREE.DataTexture(this.cutData, GRID, GRID, THREE.RedFormat, THREE.UnsignedByteType);
    this.cutTex.magFilter = this.cutTex.minFilter = THREE.NearestFilter;
    this.cutTex.unpackAlignment = 1;
    const DN = 128;
    this.depthTex = new THREE.DataTexture(new Uint8Array(DN * DN), DN, DN, THREE.RedFormat, THREE.UnsignedByteType);
    this.depthTex.magFilter = this.depthTex.minFilter = THREE.LinearFilter;
    this.depthTex.unpackAlignment = 1;
    this.setWorld(world);

    this.trails = new Trails(this.tier.trail);
    this.ice.uSnow.value = this.snowTex; this.ice.uCut.value = this.cutTex; this.ice.uDepth.value = this.depthTex;
    this.ice.uCracks.value = this.cracks; this.ice.uBubbles.value = this.bubbles; this.ice.uFloes.value = this.floes;
    this.under.uDepth.value = this.depthTex;

    this.skyDome = createSkyDome(this.sky, this.tier.auroraSteps);
    this.scene.add(this.skyDome);
    this.iceMesh = createIceMesh(createIceMaterial(this.ice, this.tier));
    this.iceMesh.renderOrder = -10;
    this.scene.add(this.iceMesh);
    this.underMat = createUnderMaterial(this.under);

    this.sun.layers.enableAll(); this.hemi.layers.enableAll();
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.scene.fog = new THREE.FogExp2(0x8899aa, LOOKS[world.kind].fog);

    this.underRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    this.ice.uUnder.value = this.underRT.texture;

    // a small picture of the sky for shiny things (the cut ice blocks)
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envDome = createSkyDome(this.sky, 4);
    (this.envDome.material as THREE.ShaderMaterial).depthTest = false;
    this.envScene.add(this.envDome);

    this.buildPost();
    this.resize();
    // the GPU can start on the big shaders (the ice, the sky) while the rest of the game is built
    this.precompile();
  }

  /**
   * Hand the shaders of everything in the scene to the GPU to compile, without waiting for them: it works on them
   * while the game goes on building, instead of all at once when the first picture is drawn.
   */
  precompile(): void {
    try { this.renderer.compile(this.scene, this.camera); } catch (err) { console.warn('[thaw] precompile', err); }
  }

  /** Get ready for the first picture: the sky's light for shiny things, and every shader on its way. */
  prepare(time: number, spring: number): void {
    this.setTime(time, spring);
    this.updateEnv();
    this.envTimer = 6;
    this.precompile();
  }

  /** The textures' pixels, made by the workers while the game started. */
  setTextures(p: TexPixels): void {
    setPixels(this.noise, p.noise); setPixels(this.cracks, p.cracks); setPixels(this.bubbles, p.bubbles); setPixels(this.floes, p.floes);
  }

  /** Swap in another lake (a friend's, or a new game). */
  setWorld(world: World): void {
    this.world = world;
    this.snowTex.image = { data: world.snow, width: SNOW_N, height: SNOW_N } as any;
    this.snowTex.needsUpdate = true;
    world.snowDirty = true; world.cutDirty = true;
    const DN = 128, d = this.depthTex.image.data as Uint8Array;
    for (let v = 0; v < DN; v++) for (let u = 0; u < DN; u++) {
      const x = ((u + 0.5) / DN - 0.5) * WORLD, z = ((v + 0.5) / DN - 0.5) * WORLD;
      d[v * DN + u] = Math.round(world.depth01(x, z) * 255);
    }
    this.depthTex.needsUpdate = true;
    const look = LOOKS[world.kind];
    this.ice.uLook.value.set(look.tint[0], look.tint[1], look.tint[2], look.clear);
    this.under.uLook.value.copy(this.ice.uLook.value);
    this.ice.uSalt.value = look.salt;
    this.ice.uFogDensity.value = look.fog;
    if (this.scene.fog) (this.scene.fog as THREE.FogExp2).density = look.fog;
    for (let k = 0; k < MAX_SPRINGS; k++) {
      const sp = world.springs[k];
      this.ice.uSprings.value[k].set(sp?.x ?? 0, sp?.z ?? 0, sp?.r ?? 0, 0);
    }
    this.ice.uLeadW.value.set(0, 0, 0, 0);
  }

  private buildPost(): void {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.tier.msaa, depthBuffer: true });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = null;
    if (this.tier.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.38, 0.7, 3.2);
      this.bloom.materialHighPassFilter.fragmentShader = BLOOM_PICK;
      this.bloom.materialHighPassFilter.needsUpdate = true;
      this.composer.addPass(this.bloom);
    }
    this.grade = new ShaderPass(GRADE_SHADER);
    this.composer.addPass(this.grade);
  }

  setQuality(q: Quality): void {
    if (q === this.quality) return;
    this.quality = q; this.tier = TIERS[q];
    (this.iceMesh.material as THREE.Material).dispose();
    this.iceMesh.material = createIceMaterial(this.ice, this.tier);
    (this.skyDome.material as THREE.ShaderMaterial).defines.AURORA_STEPS = this.tier.auroraSteps;
    (this.skyDome.material as THREE.ShaderMaterial).needsUpdate = true;
    this.composer.dispose();
    this.buildPost();
    this.resize();
  }

  resize(): void {
    const cw = this.canvas.clientWidth || window.innerWidth, ch = this.canvas.clientHeight || window.innerHeight;
    let pr = Math.min(window.devicePixelRatio || 1, this.tier.pixelRatio, this.maxRatio) * this.resScale;
    const px = cw * ch * pr * pr;
    if (px > this.tier.maxPixels) pr *= Math.sqrt(this.tier.maxPixels / px);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(cw, ch, false);
    this.w = Math.max(2, Math.floor(cw * pr)); this.h = Math.max(2, Math.floor(ch * pr));
    this.camera.aspect = cw / ch;
    this.camera.updateProjectionMatrix();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(cw, ch);
    this.ice.uResolution.value.set(this.w, this.h);
    this.underRT.setSize(Math.floor(this.w * this.tier.underScale), Math.floor(this.h * this.tier.underScale));
    if (this.tier.reflection) {
      const rw = Math.max(2, Math.floor(this.w * this.tier.reflScale)), rh = Math.max(2, Math.floor(this.h * this.tier.reflScale));
      if (!this.reflRT) {
        this.reflRT = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: true });
      } else this.reflRT.setSize(rw, rh);
      this.ice.uRefl.value = this.reflRT.texture; this.ice.uUseRefl.value = 1;
    } else {
      this.reflRT?.dispose(); this.reflRT = null;
      this.ice.uRefl.value = this.underRT.texture; this.ice.uUseRefl.value = 0;
    }
  }

  // ---------- per frame ----------
  /** Things that throw a soft shadow on the ice this frame: call before render(). */
  addShadow(x: number, z: number, radius: number, height: number): void {
    if (this.shadowN < MAX_SHADOWS) this.ice.uShadows.value[this.shadowN++].set(x, z, radius, height);
  }
  /** Warm lights on the ice (the cabin, heat lamps, fires). */
  addLamp(x: number, z: number, radius: number, strength: number): void {
    if (this.lampN < MAX_LAMPS) this.ice.uLamps.value[this.lampN++].set(x, z, radius, strength);
  }

  setTime(time: number, spring: number): void {
    this.spring = spring;
    const d = computeDaylight(this.daylight, time, spring);
    applyDaylight(this.sky, d);
    this.ice.uKeyDir.value.copy(d.keyDir); this.ice.uKeyColor.value.copy(d.keyColor);
    this.ice.uAmbSky.value.copy(d.ambientSky); this.ice.uFogColor.value.copy(d.fog);
    this.ice.uDay.value = d.day; this.ice.uSpring.value = spring;
    this.sun.color.copy(d.keyColor); this.sun.intensity = 1.0;
    this.hemi.color.copy(d.ambientSky).multiplyScalar(1.5); this.hemi.groundColor.copy(d.ambientGround).multiplyScalar(1.5); this.hemi.intensity = 1;
    (this.scene.fog as THREE.FogExp2).color.copy(d.fog);
    this.under.uKeyDir.value.copy(d.keyDir);
    this.under.uLin.value.copy(d.keyColor).multiplyScalar(0.3 + 0.7 * d.keyDir.y).add(this.tmpC.copy(d.ambientSky).multiplyScalar(1.15));
    this.grade.uniforms.uWarm.value = spring * 0.5;
    // by day only the sun and its glints bloom; at night the aurora, lamps and windows do
    if (this.bloom) { this.bloom.threshold = THREE.MathUtils.lerp(0.75, 3.4, d.day); this.bloom.strength = THREE.MathUtils.lerp(0.55, 0.32, d.day); }
  }
  private tmpC = new THREE.Color();

  update(dt: number, focusX: number, focusZ: number): void {
    this.time += dt;
    this.sky.uTime.value = this.time; this.under.uTime.value = this.time;
    this.grade.uniforms.uTime.value = this.time;
    const w = this.world;
    if (w.snowDirty) { this.snowTex.needsUpdate = true; w.snowDirty = false; }
    if (w.cutDirty) {
      this.cutData.set(w.cut);
      for (const lock of w.hull) if (!lock.done && this.cutData[lock.cell] === CUT_SOLID) this.cutData[lock.cell] = 4;
      this.cutTex.needsUpdate = true; w.cutDirty = false;
    }
    this.trails.update(this.renderer, dt, focusX, focusZ);
    this.ice.uTrail.value = this.trails.texture;
    this.ice.uTrailRect.value.set(this.trails.centre.x, this.trails.centre.y, TRAIL_SIZE);
    // the sun follows the camera so its light direction is all that matters
    this.sun.position.copy(this.camera.position).addScaledVector(this.daylight.keyDir, 200);
    this.sun.target.position.copy(this.camera.position);
    this.skyDome.position.copy(this.camera.position);
    this.envTimer -= dt;
    if (this.envTimer <= 0) { this.envTimer = 6; this.updateEnv(); }
  }

  private updateEnv(): void {
    const old = this.envRT;
    // the low quality (phones) takes a smaller sky picture: a quarter of the GPU's work, and the rough and small
    // shiny things it lights look the same
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { size: this.quality === 'low' ? 128 : 256 });
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;
    old?.dispose();
  }

  setFinale(crackR: number, glow: number, gap: number, melt: number): void {
    this.ice.uCrackR.value = crackR; this.ice.uCrackGlow.value = glow; this.ice.uGap.value = gap; this.ice.uMelt.value = melt;
  }
  setFade(white: number): void { this.grade.uniforms.uFade.value = white; }
  setExposure(e: number): void { this.grade.uniforms.uExposure.value = e; }

  render(): void {
    const r = this.renderer, cam = this.camera;
    // 1. what is under the ice
    cam.layers.set(LAYER_UNDER);
    this.scene.overrideMaterial = this.underMat;
    const bg = this.scene.background; this.scene.background = null;
    const fog = this.scene.fog; this.scene.fog = null;
    r.setRenderTarget(this.underRT);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.scene, cam);
    this.scene.overrideMaterial = null;
    this.scene.fog = fog;
    // 2. what mirrors in the ice
    if (this.reflRT) {
      const rc = this.reflCam;
      rc.fov = cam.fov; rc.aspect = cam.aspect; rc.near = cam.near; rc.far = cam.far;
      rc.updateProjectionMatrix();
      rc.position.set(cam.position.x, -cam.position.y, cam.position.z);
      cam.getWorldDirection(this.tmpV);
      this.tmpT.copy(cam.position).add(this.tmpV); this.tmpT.y = -this.tmpT.y;
      rc.up.set(0, 1, 0).applyQuaternion(cam.quaternion); rc.up.y = -rc.up.y;
      rc.lookAt(this.tmpT);
      rc.updateMatrixWorld();
      rc.layers.set(LAYER_REFLECT);
      this.ice.uReflVP.value.multiplyMatrices(rc.projectionMatrix, rc.matrixWorldInverse);
      r.clippingPlanes = [this.clipPlane];
      r.setRenderTarget(this.reflRT);
      r.setClearColor(0x000000, 0);
      r.clear();
      r.render(this.scene, rc);
      r.clippingPlanes = [];
    }
    this.scene.background = bg;
    r.setRenderTarget(null);
    // 3. the world
    cam.layers.set(0);
    this.composer.render();
    this.shadowN = 0; this.lampN = 0;
    for (const s of this.ice.uShadows.value) s.z = 0;
    for (const l of this.ice.uLamps.value) l.w = 0;
  }

  /** Mark an object (and its children) to mirror in the ice. */
  reflect(o: THREE.Object3D): void { o.traverse((c) => c.layers.enable(LAYER_REFLECT)); }
  /** Mark an object to be seen under the ice as well. */
  submerge(o: THREE.Object3D): void { o.traverse((c) => c.layers.enable(LAYER_UNDER)); }

  dispose(): void {
    this.trails.dispose(); this.composer.dispose(); this.underRT.dispose(); this.reflRT?.dispose();
    this.envRT?.dispose(); this.pmrem.dispose(); this.renderer.dispose();
  }
}
