// What lies under the ice: the frozen finds and the ship, drawn into their own picture
// that the ice shader looks through.
import * as THREE from 'three';
import { FIND_BY_ID, WORLD } from '../core/config';
import type { World } from '../core/world';

/** Things under the ice look closer than they are (the ice bends the light): 1 / 1.31. */
export const APPARENT = 0.763;
export const LAYER_REFLECT = 1;
export const LAYER_UNDER = 2;

export function makeUnderUniforms() {
  return {
    uDepth: { value: null as THREE.Texture | null },
    uLin: { value: new THREE.Color(1, 1, 1) },
    uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
    uTime: { value: 0 },
    uGlow: { value: 0 },
    uLook: { value: new THREE.Vector4(1, 1, 1, 0) },   // the lake's tint and clearness, as in the ice
  };
}
export type UnderUniforms = ReturnType<typeof makeUnderUniforms>;

/** One material for everything under the ice: dark, lit from above, fading into the haze with depth. */
export function createUnderMaterial(u: UnderUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: u as any,
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec3 vC;
      void main() {
        vec4 p = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          n = mat3(instanceMatrix) * n;
        #endif
        vec4 w = modelMatrix * p;
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * n);
        #ifdef USE_COLOR
          vC = color.rgb;
        #else
          vC = vec3(0.4);
        #endif
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec3 vC;
      uniform sampler2D uDepth;
      uniform vec3 uLin, uKeyDir;
      uniform float uTime, uGlow;
      uniform vec4 uLook;
      void main() {
        if (vW.y > 0.0) discard;                               // only what is below the surface
        vec2 wuv = vW.xz / ${WORLD.toFixed(1)} + 0.5;
        float d01 = texture2D(uDepth, wuv).r;
        float clear = clamp(smoothstep(0.0, 0.85, d01) + uLook.w * (1.0 - smoothstep(0.55, 0.95, d01)), 0.0, 1.0);
        float depth = -vW.y / ${APPARENT.toFixed(3)};
        vec3 hazeAlb = mix(vec3(0.075, 0.145, 0.185), vec3(0.005, 0.022, 0.036), clear) * uLook.rgb;
        hazeAlb += vec3(0.004, 0.02, 0.036) * smoothstep(0.74, 0.95, d01);
        vec3 haze = hazeAlb * uLin;
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float ndl = max(dot(n, uKeyDir), 0.0) * 0.55 + max(n.y, 0.0) * 0.3 + 0.2;
        // bright things glint out of the dark (brass, the log pages)
        float lum = dot(vC, vec3(0.3, 0.5, 0.2));
        vec3 alb = vC * (0.42 + 0.9 * smoothstep(0.7, 1.0, lum));
        vec3 c = alb * uLin * ndl;
        c += vC * smoothstep(0.82, 1.0, lum) * (0.25 + 0.15 * sin(uTime * 2.0 + vW.x)) * (0.3 + uGlow);
        float k = mix(0.5, 0.085, clear);                      // milky ice hides fast, black ice lets you see deep
        float fog = 1.0 - exp(-depth * k);
        c = mix(c, haze, fog);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

/** The finds, drawn as instances near the camera only. */
export class FrozenFinds {
  readonly group = new THREE.Group();
  private meshes = new Map<string, THREE.InstancedMesh>();
  private lastX = 1e9; private lastZ = 1e9; private timer = 0;
  private dummy = new THREE.Object3D();
  dirty = true;

  /** The mesh of each kind of find is made the first time one of that kind is to be drawn (a lake has only some). */
  constructor(private world: World, private geometry: (type: string) => THREE.BufferGeometry, private material: THREE.Material) {}

  private meshOf(type: string): THREE.InstancedMesh | undefined {
    let mesh = this.meshes.get(type);
    if (mesh) return mesh;
    const f = FIND_BY_ID[type];
    if (!f) return undefined;
    mesh = new THREE.InstancedMesh(this.geometry(f.id), this.material, f.count + 3);   // + the first trip's
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.layers.set(LAYER_UNDER);
    this.meshes.set(f.id, mesh);
    this.group.add(mesh);
    return mesh;
  }

  setWorld(world: World): void { this.world = world; this.dirty = true; }

  /** Pick the finds worth drawing: close by and with their snow swept off. */
  update(dt: number, camX: number, camZ: number, range: number): void {
    this.timer -= dt;
    const moved = Math.hypot(camX - this.lastX, camZ - this.lastZ);
    if (!this.dirty && (this.timer > 0 || moved < 4)) { if (this.timer > 0 || moved < 4) { if (this.timer <= 0) this.timer = 0.3; return; } }
    this.dirty = false; this.timer = 0.4; this.lastX = camX; this.lastZ = camZ;
    for (const m of this.meshes.values()) m.count = 0;
    const r2 = range * range;
    for (const o of this.world.objects) {
      if (this.world.freed.has(o.id)) continue;
      const dx = o.x - camX, dz = o.z - camZ;
      if (dx * dx + dz * dz > r2) continue;
      if (this.world.snowAt(o.x, o.z) > 215) continue;
      const mesh = this.meshOf(o.type);
      if (!mesh || mesh.count >= mesh.instanceMatrix.count) continue;
      const d = this.dummy;
      d.position.set(o.x, -o.depthM * APPARENT, o.z);
      d.rotation.set(o.tilt * 0.6, o.rot, o.tilt * 0.4);
      d.scale.set(o.scale, o.scale * APPARENT, o.scale);
      d.updateMatrix();
      mesh.setMatrixAt(mesh.count++, d.matrix);
    }
    for (const m of this.meshes.values()) m.instanceMatrix.needsUpdate = true;
  }
}
