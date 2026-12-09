// Throwaway viewer for looking at the models. /src/render/models/dev/index.html?m=finds&view=top
import * as THREE from 'three';
import { FINDS, SLEDS, BLOCK_VALUE } from '../../../core/config';

const q = new URLSearchParams(location.search);
const what = q.get('m') ?? 'finds';
const view = q.get('view') ?? 'persp';
const T = Number(q.get('t') ?? 0);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const bg = q.get('bg') ?? '#9aa6b0';
scene.background = new THREE.Color(bg);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.6); sun.position.set(-6, 10, -4); scene.add(sun);
scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x6b6f78, 1.3));
const pm = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene(); envScene.background = new THREE.Color(0xbfd4e6);
scene.environment = pm.fromScene(envScene).texture;

let cam: THREE.Camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 9000);
const frame = (center: THREE.Vector3, size: number, dir: THREE.Vector3) => {
  if (view === 'top') {
    const a = innerWidth / innerHeight, h = size * 0.55;
    const o = new THREE.OrthographicCamera(-h * a, h * a, h, -h, 0.1, 9000);
    o.position.copy(center).add(new THREE.Vector3(0, 500, 0)); o.up.set(0, 0, -1); o.lookAt(center); cam = o;
  } else {
    const p = cam as THREE.PerspectiveCamera;
    p.position.copy(center).add(dir.clone().normalize().multiplyScalar(size * 1.7)); p.lookAt(center);
  }
};
const ground = (size: number, color = 0xdfe6ea) => {
  const g = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  g.rotation.x = -Math.PI / 2; g.position.y = -0.001; scene.add(g);
};
const dirOf = () => {
  const d = (q.get('dir') ?? '1,0.6,-1.4').split(',').map(Number);
  return new THREE.Vector3(d[0], d[1], d[2]);
};
let tick: (dt: number, t: number) => void = () => {};

async function main() {
  const M = await import('../index');
  if (what === 'finds') {
    const sil = q.get('sil') === '1';
    const mat = sil ? new THREE.MeshBasicMaterial({ color: 0x0b1820 }) : M.findMaterial();
    if (sil) scene.background = new THREE.Color(0x5f8ea3);
    const only = q.get('only');
    const list = FINDS.filter((f) => !only || only.split(',').includes(f.id));
    const cols = Math.ceil(Math.sqrt(list.length * 1.6)), gap = only ? 3 : 5;
    list.forEach((f, i) => {
      const m = new THREE.Mesh(M.findGeometry(f.id), mat);
      m.geometry.computeBoundingBox();
      m.position.set((i % cols) * gap, -m.geometry.boundingBox!.min.y, Math.floor(i / cols) * gap);
      scene.add(m);
    });
    if (!sil) ground(200);
    const rows = Math.ceil(list.length / cols);
    frame(new THREE.Vector3(((cols - 1) * gap) / 2, 0.3, ((rows - 1) * gap) / 2), Math.max(cols * gap / (innerWidth / innerHeight), rows * gap) * 1.05, dirOf());
  } else if (what === 'blocks') {
    for (let z = 1; z <= 5; z++) { const m = new THREE.Mesh(M.iceBlockGeometry(), M.iceBlockMaterial(z)); m.position.set(z * 1.4, 0.5, 0); scene.add(m); }
    ground(60, 0x7b8790); frame(new THREE.Vector3(4.2, 0.5, 0), 5, dirOf());
  } else if (what === 'skater') {
    const base = { t: T, speed: 0, lean: 0, stride: 0, airborne: false, y: 0, spin: 0, cutting: false, cutProgress: 0, drifting: false, braking: false, tool: 0 };
    const poses: [string, any][] = [
      ['idle', {}], ['s0', { speed: 9, stride: 0.6 }], ['s1', { speed: 14, stride: 1.6 }], ['s2', { speed: 14, stride: 3.2 }], ['s3', { speed: 20, stride: 4.6 }],
      ['glide', { speed: 16, stride: 2, glide: true }], ['lean', { speed: 16, stride: 2, lean: 0.9 }], ['drift', { speed: 15, lean: -0.8, drifting: true }], ['brake', { speed: 6, braking: true }], ['air', { speed: 12, airborne: true, y: 1, spin: 2 }],
      ['pick', { cutting: true, tool: 0 }], ['saw', { cutting: true, tool: 1 }], ['auger', { cutting: true, tool: 2 }], ['chain', { cutting: true, tool: 3, speed: 3, stride: 1 }], ['drill', { cutting: true, tool: 4 }], ['rig', { cutting: true, tool: 5 }],
      ['back1', { tool: 1, speed: 12, stride: 1 }], ['back3', { tool: 3, speed: 12, stride: 2 }], ['back5', { tool: 5, speed: 12, stride: 4 }],
    ];
    const only = q.get('only');
    const use = poses.filter((p) => !only || only.split(',').includes(p[0]));
    const models = use.map(([, p], i) => {
      const s = M.createSkater([0x2f7fd0, 0xd0452f, 0x35a36b, 0xd9a520][i % 4]);
      const pose = { ...base, ...p };
      s.setTool(pose.tool);
      s.group.position.set((i % 8) * 1.7, pose.y, Math.floor(i / 8) * 2.6);
      scene.add(s.group);
      // run a little so smoothed values settle; a "glide" pose keeps its stride still
      let st = pose.stride;
      for (let k = 0; k < 90; k++) { if (!p.glide && pose.speed > 0 && !pose.drifting && !pose.braking && !pose.airborne && !pose.cutting) st += 0; s.update(1 / 60, { ...pose, t: T + k / 60, stride: p.glide ? pose.stride : pose.stride - (90 - k) * (pose.speed > 0 ? 0.08 : 0) }); }
      return { s, pose, glide: !!p.glide };
    });
    const live = q.get('live') === '1';
    tick = (dt, t) => { if (live) for (const m of models) { if (!m.glide && m.pose.speed > 0) m.pose.stride += dt * 5; m.s.update(dt, { ...m.pose, t }); } };
    ground(120);
    const n = use.length, cols = Math.min(8, n), rows = Math.ceil(n / 8);
    frame(new THREE.Vector3(((cols - 1) * 1.7) / 2, 0.9, ((rows - 1) * 2.6) / 2), Math.max(cols * 1.7 / (innerWidth / innerHeight), rows * 2.6, 2.2) * 1.0, dirOf());
  } else if (what === 'sled') {
    SLEDS.forEach((_, lvl) => {
      const s = M.createSled(); s.setLevel(lvl);
      const n = Math.round(SLEDS[lvl].value * (q.get('full') === '0' ? 0 : 0.9));
      const items: any[] = [];
      for (let i = 0; i < n; i++) items.push(i % 5 === 4 ? { kind: 'find', id: FINDS[(i * 3 + lvl) % 18].id, value: 1, slots: 1, zone: 1 } : { kind: 'block', id: 'ice', value: BLOCK_VALUE[1], slots: 1, zone: 1 + ((i + lvl) % 5) });
      s.setCargo(items);
      s.group.position.set(lvl * 4, 0, 0); scene.add(s.group);
      const r = M.createRope();
      const from = new THREE.Vector3(lvl * 4 + 0.3, 0.95, -5); const to = new THREE.Vector3(); s.group.updateMatrixWorld(true); s.hitch.getWorldPosition(to);
      r.update(from, to, 0.4); scene.add(r.mesh);
    });
    ground(200); frame(new THREE.Vector3(10, 0.5, 0), 14, dirOf());
  } else if (what === 'ship') {
    const s = M.createShip();
    const frost = Number(q.get('frost') ?? 0), sails = Number(q.get('sails') ?? 1), glow = Number(q.get('glow') ?? 0);
    s.update(0.016, { t: T, frost, sails, glow });
    const sink = Number(q.get('sink') ?? 0);
    s.group.position.y = -sink; scene.add(s.group);
    if (sink > 0) ground(600, 0xe8eef2); else { const w = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: 0x2c5d78, roughness: 0.3 })); w.rotation.x = -Math.PI / 2; scene.add(w); }
    tick = (dt, t) => s.update(dt, { t: T + t, frost, sails, glow });
    const c = (q.get('c') ?? '0,12,0').split(',').map(Number);
    frame(new THREE.Vector3(c[0], c[1], c[2]), Number(q.get('size') ?? 46), dirOf());
  } else if (what === 'cabin') {
    const c = M.createCabin(); c.setSpring(Number(q.get('spring') ?? 0)); c.setNight?.(Number(q.get('night') ?? 0));
    scene.add(c.object); ground(300, Number(q.get('spring') ?? 0) > 0.5 ? 0x6f9a4c : 0xf0f4f7);
    const cc = (q.get('c') ?? '0,2,-3').split(',').map(Number);
    frame(new THREE.Vector3(cc[0], cc[1], cc[2]), Number(q.get('size') ?? 16), dirOf());
  } else if (what === 'stations') {
    const kinds = ['crew', 'machine', 'lamp'] as const;
    const ms = kinds.map((k, i) => { const s = M.createStationModel(k); s.group.position.x = i * 9; s.setNight(Number(q.get('night') ?? 0)); s.update(0.016, T, true); scene.add(s.group); return s; });
    tick = (dt, t) => ms.forEach((s) => s.update(dt, T + t, true));
    ground(200, 0xe8eef2);
    const cc = (q.get('c') ?? '9,1,0').split(',').map(Number);
    frame(new THREE.Vector3(cc[0], cc[1], cc[2]), Number(q.get('size') ?? 12), dirOf());
  } else if (what === 'env') {
    const spring = Number(q.get('spring') ?? 0);
    const parts = [M.createShoreTerrain(7), M.createMountains(7), M.createForest(7)];
    const cabin = M.createCabin(); cabin.object.position.copy(M.cabinSpot(7)); parts.push(cabin);
    for (const p of parts) { p.setSpring(spring); p.setNight?.(Number(q.get('night') ?? 0)); scene.add(p.object); }
    const lake = new THREE.Mesh(new THREE.CircleGeometry(420, 96), new THREE.MeshStandardMaterial({ color: spring > 0.5 ? 0x2c6d8f : 0xdbe7ee, roughness: 0.4 }));
    lake.rotation.x = -Math.PI / 2; scene.add(lake);
    scene.background = new THREE.Color(spring > 0.5 ? 0x9cc8ea : 0xb9c9d6);
    scene.fog = new THREE.Fog(scene.background as THREE.Color, 900, 5200);
    const p = (q.get('p') ?? '0,8,380').split(',').map(Number), l = (q.get('l') ?? '0,30,0').split(',').map(Number);
    const pc = cam as THREE.PerspectiveCamera; pc.fov = Number(q.get('fov') ?? 55); pc.updateProjectionMatrix();
    pc.position.set(p[0], p[1], p[2]); pc.lookAt(l[0], l[1], l[2]);
  }
  let last = performance.now(), t = 0;
  const loop = () => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    tick(dt, t);
    renderer.render(scene, cam);
    (window as any).__ready = true;
    requestAnimationFrame(loop);
  };
  loop();
}
main().catch((e) => { console.error(e); document.title = 'ERROR ' + e.message; (window as any).__error = String(e.stack || e); });
