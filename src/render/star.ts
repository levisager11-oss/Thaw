// A fallen star: it streaks down out of the night, lands, and waits on the ice as a turning shard
// in a shaft of light that can be seen from across the lake.
import * as THREE from 'three';
import { STAR } from '../core/config';
import type { Particles } from './fx';

const BEAM_H = 90;
const UP = new THREE.Vector3(0, 1, 0);
const FROM_SIDE = 165, FROM_UP = 58;   // where it comes from, relative to where it lands: low, so it crosses the view

export class StarFx {
  readonly group = new THREE.Group();
  private shard: THREE.Mesh;
  private beam: THREE.Mesh;
  private beamMat: THREE.ShaderMaterial;
  private wasFalling = false;
  private sparkT = 0;
  private from = new THREE.Vector3(FROM_SIDE, FROM_UP, 0);
  private tmp = new THREE.Vector3();
  private shardMat: THREE.MeshBasicMaterial;
  private streak: THREE.Mesh;
  private streakMat: THREE.ShaderMaterial;

  constructor() {
    const geo = new THREE.OctahedronGeometry(0.6, 0);
    geo.scale(1, 1.7, 1);
    // brighter than white: the bloom of the night picks it up
    this.shardMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.7, 1.5), fog: false });
    this.shard = new THREE.Mesh(geo, this.shardMat);
    this.beamMat = new THREE.ShaderMaterial({
      uniforms: { uAlpha: { value: 0 }, uColor: { value: new THREE.Color(1.9, 1.5, 0.8) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: /* glsl */ `
        varying float vUp; varying float vFace;
        void main() {
          vUp = uv.y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * normal);
          vFace = abs(dot(n, normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAlpha; uniform vec3 uColor;
        varying float vUp; varying float vFace;
        void main() {
          // strongest at the foot and in the middle of the shaft, gone at its rim and its top
          // Both are clamped: at the rim of the shaft a graphics card can hand in values just outside 0 to 1,
          // and pow() of a negative number is not a number, which the bloom then smears over the whole picture.
          float a = pow(clamp(1.0 - vUp, 0.0, 1.0), 1.8) * pow(clamp(vFace, 0.0, 1.0), 2.2) * uAlpha;
          gl_FragColor = vec4(uColor * a, a);
        }`,
    });
    const cyl = new THREE.CylinderGeometry(0.7, 1.7, BEAM_H, 20, 1, true);
    cyl.translate(0, BEAM_H / 2, 0);
    this.beam = new THREE.Mesh(cyl, this.beamMat);
    this.beam.renderOrder = 15;
    this.beam.frustumCulled = false;
    // the streak it draws across the sky on its way down: bright at the head, thinning out behind
    this.streakMat = this.beamMat.clone();
    this.streakMat.uniforms.uColor.value = new THREE.Color(3.0, 2.5, 1.5);
    const tail = new THREE.CylinderGeometry(0.15, 1.5, 1, 10, 1, true);
    tail.translate(0, 0.5, 0);
    this.streak = new THREE.Mesh(tail, this.streakMat);
    this.streak.renderOrder = 15;
    this.streak.frustumCulled = false;
    this.group.add(this.beam, this.shard, this.streak);
    this.group.visible = false;
  }

  /** Returns true in the frame the star lands. `camD` is how far the camera is: up close the light is turned down so it does not blind. */
  update(dt: number, star: { x: number; z: number; age: number; life: number } | null, t: number, p: Particles, cam: THREE.Vector3): boolean {
    if (!star) { this.group.visible = false; this.wasFalling = false; return false; }
    this.group.visible = true;
    this.group.position.set(star.x, 0, star.z);
    const falling = star.age < STAR.fallS;
    const cx = star.x - cam.x, cz = star.z - cam.z, camD = Math.hypot(cx, cz);
    const far = THREE.MathUtils.smoothstep(camD, 10, 75);
    this.shardMat.color.setRGB(3.4, 2.7, 1.5).multiplyScalar(falling ? 1 : 0.5 + 0.5 * far);
    let landed = false;
    if (falling) {
      if (!this.wasFalling) {
        // it comes in from the side as the camera sees it, so that it draws its line right across the view
        const side = Math.random() < 0.5 ? -1 : 1, n = Math.max(1, camD);
        this.from.set((-cz / n) * side * FROM_SIDE, FROM_UP, (cx / n) * side * FROM_SIDE);
        this.streak.quaternion.setFromUnitVectors(UP, this.tmp.copy(this.from).normalize());
      }
      const FROM = this.from;
      const k = star.age / STAR.fallS, e = Math.pow(k, 1.35);   // a little faster towards the end
      const x = FROM.x * (1 - e), y = 1.4 + (FROM.y - 1.4) * (1 - e), z = FROM.z * (1 - e);
      this.shard.position.set(x, y, z);
      this.shard.scale.setScalar(2.6);
      this.beamMat.uniforms.uAlpha.value = 0;
      this.streak.visible = true;
      this.streak.position.set(x, y, z);
      this.streak.scale.set(1, Math.min(60, 10 + 150 * k), 1);
      this.streakMat.uniforms.uAlpha.value = Math.min(1, k * 5);
      // a tail of sparks behind it
      for (let i = 0; i < 5; i++) {
        const b = Math.random() * 0.06;
        const kk = Math.max(0, k - b), ee = Math.pow(kk, 1.35);
        p.spawn(star.x + FROM.x * (1 - ee), 1.4 + (FROM.y - 1.4) * (1 - ee), star.z + FROM.z * (1 - ee),
          (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 0.5 + Math.random() * 0.5, 0.5 + Math.random() * 0.6, 1.0, 0.86, 0.5, 2.2, 0, 0.6);
      }
      this.wasFalling = true;
    } else {
      this.streak.visible = false;
      if (this.wasFalling) {
        this.wasFalling = false; landed = true;
        for (let i = 0; i < 70; i++) {
          const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 9;
          p.spawn(star.x, 0.4, star.z, Math.cos(a) * s, 2 + Math.random() * 7, Math.sin(a) * s, 0.2 + Math.random() * 0.35, 0.9 + Math.random() * 1.1, 1.0, 0.88, 0.55, 1.8, 10, 1.2);
        }
      }
      const left = star.life - star.age, since = star.age - STAR.fallS;
      // it flickers when it is about to go, and shrinks away at the very end
      const flicker = left < 12 ? 0.55 + 0.45 * Math.sin(t * (left < 5 ? 22 : 11)) : 1;
      const fade = Math.min(1, left / 2.5);
      this.shard.position.set(0, 1.5 + Math.sin(t * 2.1) * 0.25, 0);
      this.shard.rotation.y = t * 1.7;
      this.shard.scale.setScalar((1 + Math.sin(t * 5.3) * 0.06) * fade);
      this.beamMat.uniforms.uAlpha.value = Math.min(1, since * 2) * flicker * fade * (0.85 + 0.15 * Math.sin(t * 3.1)) * (0.2 + 0.8 * far);
      this.sparkT -= dt;
      if (this.sparkT <= 0) {
        this.sparkT = 0.09;
        const a = Math.random() * Math.PI * 2, r = Math.random() * 1.4;
        p.spawn(star.x + Math.cos(a) * r, 0.3 + Math.random() * 1.5, star.z + Math.sin(a) * r, 0, 1.2 + Math.random() * 2.2, 0, 0.12 + Math.random() * 0.16, 1.2 + Math.random(), 1.0, 0.9, 0.6, 2, -0.5, 0.4);
      }
    }
    return landed;
  }
}
