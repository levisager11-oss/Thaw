// Small moving things: snow spray from the blades, ice chips, splashes, sparkles, falling snow,
// and the blocks and finds that fly from the hole onto the sled.
import * as THREE from 'three';

const MAX = 900;

export class Particles {
  readonly points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 4);     // rgb + glow
  private misc = new Float32Array(MAX * 3);    // size, life left (0..1), drag
  private life = new Float32Array(MAX);        // seconds of life in total
  private grav = new Float32Array(MAX);
  private next = 0;
  private mat: THREE.ShaderMaterial;
  /** Whether any particle may still be alive; while none is, nothing is moved, sent to the GPU or drawn. */
  private awake = false;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aMisc', new THREE.BufferAttribute(this.misc, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uLight: { value: new THREE.Color(1, 1, 1) }, uScale: { value: 600 } },
      transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aCol; attribute vec3 aMisc;
        varying vec4 vCol; varying float vLife;
        uniform float uScale;
        void main() {
          vCol = aCol; vLife = aMisc.y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aMisc.y > 0.0 ? aMisc.x * uScale / max(-mv.z, 0.5) : 0.0;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vCol; varying float vLife;
        uniform vec3 uLight;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float d = dot(q, q) * 4.0;
          if (d > 1.0) discard;
          float a = (1.0 - d) * smoothstep(0.0, 0.25, vLife);
          vec3 c = vCol.rgb * mix(uLight, vec3(1.0), min(vCol.a, 1.0)) * (1.0 + vCol.a * 2.5);
          gl_FragColor = vec4(c, a * 0.85);
        }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    this.points.visible = false;
  }

  setLight(c: THREE.Color, pixelScale: number): void {
    (this.mat.uniforms.uLight.value as THREE.Color).copy(c);
    this.mat.uniforms.uScale.value = pixelScale;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, r: number, g: number, b: number, glow = 0, gravity = 9, drag = 1.5): void {
    const i = this.next; this.next = (this.next + 1) % MAX;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = glow;
    this.misc[i * 3] = size; this.misc[i * 3 + 1] = 1; this.misc[i * 3 + 2] = drag;
    this.life[i] = life; this.grav[i] = gravity;
    this.awake = true; this.points.visible = true;
  }

  /** A burst in a cone around a direction. */
  burst(n: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, speed: number, spread: number, size: number, life: number, r: number, g: number, b: number, glow = 0, gravity = 9): void {
    for (let k = 0; k < n; k++) {
      const s = speed * (0.4 + Math.random() * 0.8);
      this.spawn(
        x + (Math.random() - 0.5) * 0.3, y + Math.random() * 0.15, z + (Math.random() - 0.5) * 0.3,
        (dx + (Math.random() - 0.5) * spread) * s, (dy + (Math.random() - 0.3) * spread) * s, (dz + (Math.random() - 0.5) * spread) * s,
        size * (0.5 + Math.random()), life * (0.5 + Math.random() * 0.8), r, g, b, glow, gravity,
      );
    }
  }

  update(dt: number): void {
    if (!this.awake) return;
    let alive = 0;
    for (let i = 0; i < MAX; i++) {
      let l = this.misc[i * 3 + 1];
      if (l <= 0) continue;
      alive++;
      l -= dt / this.life[i];
      this.misc[i * 3 + 1] = l;
      const drag = Math.exp(-this.misc[i * 3 + 2] * dt);
      this.vel[i * 3] *= drag; this.vel[i * 3 + 2] *= drag;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.02 && this.grav[i] > 0) { this.pos[i * 3 + 1] = 0.02; this.vel[i * 3 + 1] = 0; this.vel[i * 3] *= 0.5; this.vel[i * 3 + 2] *= 0.5; }
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aCol.needsUpdate = true; g.attributes.aMisc.needsUpdate = true;
    // all gone (this last upload hands the GPU their ends): rest until the next spawn
    if (alive === 0) { this.awake = false; this.points.visible = false; }
  }
}

/** Snow drifting down around the camera, moved in the shader. */
export class Snowfall {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;
  constructor(count: number) {
    const seed = new Float32Array(count * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uAmount: { value: 0.5 }, uLight: { value: new THREE.Color(1, 1, 1) }, uScale: { value: 600 }, uWind: { value: new THREE.Vector2(1.2, 0.4) } },
      transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime, uAmount, uScale; uniform vec3 uCam; uniform vec2 uWind;
        varying float vA;
        const vec3 BOX = vec3(70.0, 34.0, 70.0);
        void main() {
          vec3 p = position * BOX;
          float fall = 1.3 + position.y * 1.4;
          p.y -= uTime * fall;
          p.xz += uWind * uTime * (0.6 + position.x) + sin(uTime * 0.7 + position.zx * 40.0) * 0.6;
          p = mod(p - uCam, BOX) - BOX * 0.5;
          vec4 mv = viewMatrix * vec4(p + uCam, 1.0);
          gl_Position = projectionMatrix * mv;
          float shown = step(position.z, uAmount);
          vA = shown * smoothstep(0.5, 3.0, -mv.z) * smoothstep(BOX.x * 0.5, BOX.x * 0.3, length(p.xz));
          gl_PointSize = shown * (0.035 + position.x * 0.04) * uScale / max(-mv.z, 0.5);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; uniform vec3 uLight;
        void main() {
          vec2 q = gl_PointCoord - 0.5; float d = dot(q, q) * 4.0;
          if (d > 1.0) discard;
          gl_FragColor = vec4(uLight, (1.0 - d) * vA * 0.8);
        }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 21;
  }
  update(time: number, cam: THREE.Vector3, amount: number, light: THREE.Color, pixelScale: number): void {
    const u = this.mat.uniforms;
    u.uTime.value = time; (u.uCam.value as THREE.Vector3).copy(cam); u.uAmount.value = amount;
    (u.uLight.value as THREE.Color).copy(light); u.uScale.value = pixelScale;
    this.points.visible = amount > 0.01;
  }
}

interface Flyer { mesh: THREE.Mesh; t: number; dur: number; sx: number; sy: number; sz: number; scale: number; spin: number; active: boolean; find: boolean }

/** Blocks and finds that pop out of the ice and fly to the sled. */
export class Flyers {
  readonly group = new THREE.Group();
  private pool: Flyer[] = [];
  constructor(private blockGeo: THREE.BufferGeometry, private blockMat: (zone: number) => THREE.Material, private findGeo: (type: string) => THREE.BufferGeometry, private findMat: THREE.Material) {}

  private take(): Flyer {
    let f = this.pool.find((p) => !p.active);
    if (!f) {
      if (this.pool.length >= 28) { f = this.pool[0]; }
      else { f = { mesh: new THREE.Mesh(this.blockGeo, this.findMat), t: 0, dur: 1, sx: 0, sy: 0, sz: 0, scale: 1, spin: 0, active: false, find: false }; this.pool.push(f); this.group.add(f.mesh); }
    }
    return f;
  }

  block(x: number, z: number, zone: number, delay = 0): void {
    const f = this.take();
    f.mesh.geometry = this.blockGeo; f.mesh.material = this.blockMat(zone);
    f.sx = x; f.sy = -0.6; f.sz = z; f.t = -delay; f.dur = 0.85; f.scale = 1.5; f.spin = (Math.random() - 0.5) * 5; f.active = true; f.find = false;
    f.mesh.visible = false;
  }
  find(type: string, x: number, z: number, size: number, delay = 0): void {
    const f = this.take();
    f.mesh.geometry = this.findGeo(type); f.mesh.material = this.findMat;
    f.sx = x; f.sy = -1; f.sz = z; f.t = -delay; f.dur = 1.7; f.scale = Math.min(1, 2.2 / Math.max(size, 0.5)); f.spin = 3.5; f.active = true; f.find = true;
    f.mesh.visible = false;
  }

  /** `tx, ty, tz`: where the sled's load is right now. */
  update(dt: number, tx: number, ty: number, tz: number): void {
    for (const f of this.pool) {
      if (!f.active) continue;
      f.t += dt;
      if (f.t < 0) continue;
      const k = Math.min(1, f.t / f.dur);
      f.mesh.visible = true;
      // first it rises out of the hole, then it arcs over to the sled
      const rise = f.find ? 0.45 : 0.3;
      let x: number, y: number, z: number, s: number;
      if (k < rise) {
        const a = k / rise, e = 1 - (1 - a) * (1 - a);
        x = f.sx; z = f.sz; y = f.sy + (f.find ? 3.0 : 1.6) * e; s = f.scale * (0.6 + 0.4 * e);
      } else {
        const a = (k - rise) / (1 - rise), e = a * a * (3 - 2 * a);
        const top = f.sy + (f.find ? 3.0 : 1.6);
        x = f.sx + (tx - f.sx) * e; z = f.sz + (tz - f.sz) * e;
        y = top + (ty - top) * e + Math.sin(a * Math.PI) * 1.2;
        s = f.scale * (1 - 0.6 * e);
      }
      f.mesh.position.set(x, y, z);
      f.mesh.rotation.set(f.t * f.spin * 0.4, f.t * f.spin, 0);
      f.mesh.scale.setScalar(s);
      if (k >= 1) { f.active = false; f.mesh.visible = false; }
    }
  }
}
