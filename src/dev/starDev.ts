// Test page for the fallen star: ?q=high &t=0.75 (time of day) &d=120 (how far away) &h=4 (camera height)
// &pitch=0.1 (looking down) &off=0 (degrees the view is turned away from it) &age=10 (seconds since it appeared, -1 = runs)
import * as THREE from 'three';
import { World } from '../core/world';
import { Stage } from '../render/stage';
import { Particles } from '../render/fx';
import { StarFx } from '../render/star';
import { STAR, type Quality } from '../core/config';

const qs = new URLSearchParams(location.search);
const num = (k: string, d: number) => (qs.has(k) ? Number(qs.get(k)) : d);
const world = new World(1234);
const stage = new Stage(document.getElementById('game') as HTMLCanvasElement, world, (qs.get('q') as Quality) || 'high');
const particles = new Particles(), star = new StarFx();
stage.scene.add(particles.points, star.group);
stage.reflect(star.group);
(window as any).stage = stage;
// ?bad=pow|sqrt|div: make the shaft of light put out the broken number a real graphics card can produce at its rim
const bad = qs.get('bad');
if (bad) {
  const expr: Record<string, string> = { pow: 'pow(-0.2 - a, 1.8)', sqrt: 'sqrt(-1.0 - a)', div: '(a - a) / (a - a)' };
  star.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (m?.fragmentShader) { m.fragmentShader = m.fragmentShader.replace('gl_FragColor =', `a = ${expr[bad] ?? expr.pow}; gl_FragColor =`); m.needsUpdate = true; }
  });
}

const sx = 60, sz = 300, life = STAR.lifeS;
const dist = num('d', 120), camH = num('h', 4), pitch = num('pitch', 0.1), off = (num('off', 0) * Math.PI) / 180, fixed = num('age', 10);
let last = performance.now(), frames = 0, t = 0, age = 0;
const gl = stage.renderer.getContext();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  t += dt; age = fixed >= 0 ? fixed : (age + dt) % life;
  stage.setTime(num('t', 0.75), 0);
  stage.setFinale(0, 0, 0, 0);
  stage.camera.position.set(sx, camH, sz + dist);
  stage.camera.rotation.set(-pitch, off, 0, 'YXZ');
  stage.camera.updateMatrixWorld();
  const s = { x: sx, z: sz, age, life };
  star.update(dt, s, t, particles, stage.camera.position);
  if (age >= STAR.fallS) stage.addLamp(sx, sz, 15, 1.1 * Math.min(1, (life - age) / 2.5));
  stage.update(dt, sx, sz + dist - 8);
  const h = stage.renderer.domElement.height;
  particles.setLight(new THREE.Color(0.2, 0.25, 0.35), h / (2 * Math.tan((stage.camera.fov * Math.PI) / 360)));
  particles.update(dt);
  stage.render();
  // how much of the picture is plain black (a broken frame is all of it)
  const w = gl.drawingBufferWidth, hh = gl.drawingBufferHeight, px = new Uint8Array(w * hh * 4);
  gl.readPixels(0, 0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let black = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] < 6) black++;
  (window as any).__black = black / (w * hh);
  (window as any).__frames = ++frames;
  requestAnimationFrame(frame);
}
window.addEventListener('resize', () => stage.resize());
requestAnimationFrame(frame);
