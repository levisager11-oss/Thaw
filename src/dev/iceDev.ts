// Test page for the ice: ?t=0.3 (time of day) &q=high &x=..&z=..&h=.. (camera) &look=..
import * as THREE from 'three';
import { World } from '../core/world';
import { Stage } from '../render/stage';
import { FrozenFinds, LAYER_UNDER } from '../render/under';
import { FINDS, type Quality } from '../core/config';

const qs = new URLSearchParams(location.search);
const num = (k: string, d: number) => (qs.has(k) ? Number(qs.get(k)) : d);
const world = new World(1234);
const stage = new Stage(document.getElementById('game') as HTMLCanvasElement, world, (qs.get('q') as Quality) || 'high');
(window as any).stage = stage; (window as any).world = world;

// sweep a winding path and a clearing, cut a few holes
const cx = num('x', 60), cz = num('z', 300);
for (let i = 0; i < 260; i++) {
  const t = i / 260;
  world.sweep(cx - 60 + t * 160 + Math.sin(t * 9) * 14, cz - 40 + Math.cos(t * 7) * 22 - t * 30, 3.4 + Math.sin(t * 20) * 0.8);
}
for (let i = 0; i < 80; i++) world.sweep(cx + Math.cos(i) * (i * 0.3), cz - 20 + Math.sin(i) * (i * 0.3), 6);
for (const [dx, dz] of [[6, -14], [9, -14], [9, -17], [-12, -30], [20, -6]]) world.openCell(world.cellAt(cx + dx, cz + dz));
world.cut[world.cellAt(cx - 3, cz - 12)] = 2; world.cutDirty = true;

const colored = (g: THREE.BufferGeometry, c: number) => {
  const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const geos = new Map<string, THREE.BufferGeometry>();
const finds = new FrozenFinds(world, (type) => {
  if (!geos.has(type)) {
    const f = FINDS.find((d) => d.id === type)!;
    geos.set(type, colored(new THREE.TorusKnotGeometry(f.size * 0.3, f.size * 0.1, 48, 8), [0x8a6a4a, 0x5a7a6a, 0xb09050, 0x705050][type.length % 4]));
  }
  return geos.get(type)!;
}, new THREE.MeshBasicMaterial());
stage.scene.add(finds.group);
// a stand-in ship under the ice and some poles to mirror
const ship = new THREE.Mesh(colored(new THREE.BoxGeometry(14, 8, 62), 0x4a3524), new THREE.MeshStandardMaterial({ vertexColors: true }));
ship.position.set(0, -14, 0); ship.rotation.y = 0.55; ship.layers.enable(LAYER_UNDER);
stage.scene.add(ship);
for (let i = 0; i < 3; i++) {
  const m = new THREE.Mesh(colored(new THREE.CylinderGeometry(0.35, 0.5, 34, 8), 0xd8e4ea), new THREE.MeshStandardMaterial({ vertexColors: true }));
  m.position.set(Math.sin(0.55) * (i - 1) * 18, 0, -Math.cos(0.55) * (i - 1) * 18 * -1);
  m.position.y = -8; stage.scene.add(m); stage.reflect(m); m.layers.enable(LAYER_UNDER);
}
const man = new THREE.Mesh(colored(new THREE.CapsuleGeometry(0.35, 1.1, 4, 12), 0xd24a3a), new THREE.MeshStandardMaterial({ vertexColors: true }));
man.position.set(cx, 0.9, cz - 6); stage.scene.add(man); stage.reflect(man);
// far hills, to see the mirror
for (let i = 0; i < 40; i++) {
  const a = (i / 40) * Math.PI * 2, r = 1500 + (i % 3) * 300;
  const m = new THREE.Mesh(colored(new THREE.ConeGeometry(420, 380 + (i * 37 % 300), 5), 0x93a6bd), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }));
  m.position.set(Math.cos(a) * r, 150, Math.sin(a) * r); stage.scene.add(m); stage.reflect(m);
}

const camH = num('h', 5.5), look = num('look', 0), pitch = num('pitch', 0.42);
let time = num('t', 0.3);
const speed = num('speed', 0);
let last = performance.now(), frames = 0;
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  time += dt * speed;
  stage.setTime(time, num('spring', 0));
  stage.setFinale(num('crackR', 0), num('glow', 0), num('gap', 0), num('melt', 0));
  stage.camera.position.set(cx, camH, cz + 6);
  stage.camera.rotation.set(-pitch, look, 0, 'YXZ');
  stage.camera.updateMatrixWorld();
  finds.update(dt, cx, cz, 200);
  stage.trails.mark(cx - 4, cz - 4, cx - 3 + Math.sin(now * 0.001), cz - 9, 0.12, 0.8, 0.9);
  stage.update(dt, cx, cz - 6);
  stage.addShadow(cx, cz - 6, 0.5, 1.8);
  stage.addLamp(cx + 14, cz - 10, 10, 1.2);
  stage.render();
  frames++;
  (window as any).__frames = frames;
  requestAnimationFrame(frame);
}
window.addEventListener('resize', () => stage.resize());
requestAnimationFrame(frame);
