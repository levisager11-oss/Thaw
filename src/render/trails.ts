// Skate marks: a picture of the ice around the skater that the blades draw into.
// Red = the scratch (stays), green = the fresh glow (fades).
import * as THREE from 'three';

export const TRAIL_SIZE = 112; // metres the picture covers

interface Seg { ax: number; az: number; bx: number; bz: number; w: number; scratch: number; glow: number }

export class Trails {
  readonly centre = new THREE.Vector2(0, 0);
  private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget;
  private quadScene = new THREE.Scene(); private segScene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private copyMat: THREE.ShaderMaterial; private segMat: THREE.ShaderMaterial;
  private segGeo: THREE.BufferGeometry; private pos: Float32Array; private attr: Float32Array; private long: Float32Array;
  private segs: Seg[] = [];
  private texel: number;
  private first = true;
  /** Seconds until the last glow has faded out of the picture. */
  private glowLeft = 0;
  static MAX_SEGS = 64;

  constructor(readonly size: number) {
    const opts: THREE.RenderTargetOptions = { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    this.a = new THREE.WebGLRenderTarget(size, size, opts);
    this.b = new THREE.WebGLRenderTarget(size, size, opts);
    this.texel = TRAIL_SIZE / size;
    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: null }, uShift: { value: new THREE.Vector2() }, uFade: { value: 0 } },
      depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uShift; uniform float uFade;
        void main() {
          vec2 uv = vUv + uShift;
          vec4 c = (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) ? vec4(0.0) : texture2D(uTex, uv);
          c.g = max(c.g - uFade, 0.0);
          gl_FragColor = c;
        }`,
    });
    this.quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyMat));
    this.segMat = new THREE.ShaderMaterial({
      uniforms: {},
      depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,   // strokes that overlap melt into one line instead of showing their joints
       blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec3 aData; attribute vec2 aLong; varying vec3 vData; varying vec2 vLong; void main() { vData = aData; vLong = aLong; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      // round ends: how far away the stroke's middle line is, in half widths (vLong: along the stroke, and its length)
      fragmentShader: `varying vec3 vData; varying vec2 vLong; void main() {
        float over = max(max(-vLong.x, vLong.x - vLong.y), 0.0), d2 = vData.x * vData.x + over * over;
        float e = max(1.0 - d2, 0.0); gl_FragColor = vec4(vData.y * e, vData.z * e * (0.45 + 0.55 * e), 0.0, 1.0); }`,
    });
    this.pos = new Float32Array(Trails.MAX_SEGS * 6 * 3);
    this.attr = new Float32Array(Trails.MAX_SEGS * 6 * 3);
    this.long = new Float32Array(Trails.MAX_SEGS * 6 * 2);
    this.segGeo = new THREE.BufferGeometry();
    this.segGeo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.segGeo.setAttribute('aData', new THREE.BufferAttribute(this.attr, 3).setUsage(THREE.DynamicDrawUsage));
    this.segGeo.setAttribute('aLong', new THREE.BufferAttribute(this.long, 2).setUsage(THREE.DynamicDrawUsage));
    const mesh = new THREE.Mesh(this.segGeo, this.segMat);
    mesh.frustumCulled = false;
    this.segScene.add(mesh);
  }

  get texture(): THREE.Texture { return this.a.texture; }

  /** A stroke of a blade from a to b (world metres), `w` wide. */
  mark(ax: number, az: number, bx: number, bz: number, w: number, scratch: number, glow: number): void {
    if (this.segs.length < Trails.MAX_SEGS) this.segs.push({ ax, az, bx, bz, w, scratch, glow });
  }

  /** Move the picture with the skater, fade the glow, draw the new strokes. */
  update(renderer: THREE.WebGLRenderer, dt: number, x: number, z: number): void {
    const nx = Math.round(x / this.texel) * this.texel, nz = Math.round(z / this.texel) * this.texel;
    const shiftX = (nx - this.centre.x) / TRAIL_SIZE, shiftZ = (nz - this.centre.y) / TRAIL_SIZE;
    // nothing new, nothing moved and no glow left to fade (or the game stands still): the picture stays as it is
    if (!this.first && this.segs.length === 0 && shiftX === 0 && shiftZ === 0 && (this.glowLeft <= 0 || dt === 0)) return;
    this.glowLeft -= dt;
    this.centre.set(nx, nz);
    const prev = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    // copy the old picture across, shifted
    this.copyMat.uniforms.uTex.value = this.a.texture;
    // the picture's v axis runs along +z
    (this.copyMat.uniforms.uShift.value as THREE.Vector2).set(shiftX, shiftZ);
    this.copyMat.uniforms.uFade.value = this.first ? 1 : dt * 0.5;
    renderer.setRenderTarget(this.b);
    if (this.first) { renderer.setClearColor(0x000000, 0); renderer.clear(); this.first = false; }
    renderer.render(this.quadScene, this.cam);
    // the new strokes
    let n = 0;
    const half = TRAIL_SIZE / 2;
    for (const s of this.segs) {
      let dx = s.bx - s.ax, dz = s.bz - s.az;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4 || len > 8) continue;
      dx /= len; dz /= len;
      const px = -dz * s.w, pz = dx * s.w;
      const ex = dx * s.w, ez = dz * s.w, l = len / s.w; // room for the round ends
      const c = [
        [s.ax - ex + px, s.az - ez + pz, 1, -1], [s.ax - ex - px, s.az - ez - pz, -1, -1], [s.bx + ex + px, s.bz + ez + pz, 1, l + 1],
        [s.bx + ex + px, s.bz + ez + pz, 1, l + 1], [s.ax - ex - px, s.az - ez - pz, -1, -1], [s.bx + ex - px, s.bz + ez - pz, -1, l + 1],
      ];
      for (const v of c) {
        this.pos[n * 3] = (v[0] - nx) / half; this.pos[n * 3 + 1] = (v[1] - nz) / half; this.pos[n * 3 + 2] = 0;
        this.attr[n * 3] = v[2]; this.attr[n * 3 + 1] = s.scratch; this.attr[n * 3 + 2] = s.glow;
        this.long[n * 2] = v[3]; this.long[n * 2 + 1] = l;
        n++;
      }
      if (s.glow > 0) this.glowLeft = 3;   // the fade takes about 2 s
    }
    this.segs.length = 0;
    if (n > 0) {
      this.segGeo.setDrawRange(0, n);
      this.segGeo.attributes.position.needsUpdate = true;
      this.segGeo.attributes.aData.needsUpdate = true;
      this.segGeo.attributes.aLong.needsUpdate = true;
      renderer.render(this.segScene, this.cam);
    }
    renderer.setRenderTarget(prev);
    renderer.autoClear = prevAuto;
    const t = this.a; this.a = this.b; this.b = t;
  }

  dispose(): void { this.a.dispose(); this.b.dispose(); this.segGeo.dispose(); }
}
