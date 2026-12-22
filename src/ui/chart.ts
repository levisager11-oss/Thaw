// The map: the lake drawn by hand in ink and watercolour on the paper of its panel. The drawing is made once per lake
// and size; what moves (skaters, finds, stations, open water) is drawn over it a few times a second.
import type { GameAPI } from '../core/types';
import { h } from './dom';

const INK = '#2b3a45', RED = '#a8322a';
const DEPTH = ['', '#7fa9bb', '#4f8fae', '#2f6ea0', '#6a4d9c', '#c07a17'];
const WASH = ['', '#dfe9ea', '#c3dae2', '#a0c6d8', '#7badca', '#5a92b8'];

export function createChart(game: GameAPI) {
  const st = game.state;
  const canvas = h('canvas', 'map-canvas');
  const still = document.createElement('canvas');
  let drawnFor = '';

  /** A line as a hand draws it: never quite straight, a little uneven. */
  function wobble(seed: number): (a: number) => number {
    const p = [1.7, 3.1, 5.3, 9.7].map((f, i) => [f, ((seed * (i + 3) * 1.37) % 1) * 6.283] as const);
    return (a) => p.reduce((n, [f, ph], i) => n + Math.sin(a * Math.round(f * 2) + ph) * (1 / (i + 1)), 0) / 2;
  }

  function drawStill(size: number, dpr: number): void {
    const L = game.lakeDef(), c = size / 2, s = (size / 2 - 30) / L.r;
    still.width = still.height = Math.round(size * dpr);
    const g = still.getContext('2d')!;
    g.scale(dpr, dpr); g.lineCap = 'round'; g.lineJoin = 'round';
    let sd = 41; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const ring = (r: number, amp: number, seed: number) => { const w = wobble(seed); g.beginPath(); for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2, q = r + w(a) * amp; g.lineTo(c + Math.cos(a) * q, c + Math.sin(a) * q); } g.closePath(); };
    // watercolour: every depth a wash of its own, pooled darker at its rim
    for (let zone = L.minZone; zone <= 5; zone++) {
      const r = Math.min(L.r, L.zoneR[zone]) * s;
      ring(r, zone === L.minZone ? 1.2 : 2.4, zone * 0.37);
      g.fillStyle = WASH[zone]; g.globalAlpha = 0.92; g.fill();
      g.globalAlpha = 0.28; g.strokeStyle = '#2f6285'; g.lineWidth = 2.5; g.stroke();
      g.globalAlpha = 0.1; g.lineWidth = 7; g.stroke(); g.globalAlpha = 1;
    }
    // the shore, gone over twice, with short strokes on the land side
    g.strokeStyle = INK; g.lineWidth = 1.7; ring(L.r * s, 1.2, L.minZone * 0.37); g.stroke();
    g.lineWidth = 0.7; g.globalAlpha = 0.65; ring(L.r * s + 1.6, 1.6, 0.71); g.stroke();
    for (let i = 0; i < 150; i++) { const a = rnd() * 6.283, r0 = L.r * s + 3, l = 2 + rnd() * 5; g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a + 0.012) * (r0 + l), c + Math.sin(a + 0.012) * (r0 + l)); g.stroke(); }
    g.globalAlpha = 1;
    // forest in the corners, or peaks round the tarn, or waves round the bay
    const spots: [number, number][] = [];
    for (let t = 0; t < 900 && spots.length < 74; t++) {
      const x = 8 + rnd() * (size - 16), y = 14 + rnd() * (size - 20), d = Math.hypot(x - c, y - c);
      if (d < L.r * s + 17 || (x < 74 && y < 82) || spots.some(([a, b]) => Math.hypot(a - x, (b - y) * 1.3) < 12)) continue;
      const shx = c + L.shore.x * s, shy = c + L.shore.z * s; if (Math.hypot(x - shx, y - shy) < 26) continue;
      spots.push([x, y]);
    }
    spots.sort((a, b) => a[1] - b[1]);
    for (const [x, y] of spots) {
      const k = 0.8 + rnd() * 0.45; g.strokeStyle = INK; g.lineWidth = 1;
      if (L.id === 'tarn' && rnd() < 0.6) {
        g.beginPath(); g.moveTo(x - 10 * k, y + 5); g.lineTo(x - 1, y - 11 * k); g.lineTo(x + 10 * k, y + 5); g.fillStyle = '#e4e2d6'; g.fill(); g.stroke();
        g.lineWidth = 0.7; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x + i * 2.1, y - 7 * k + i * 3); g.lineTo(x + i * 1.1 - 1, y - 1 + i * 1.6); g.stroke(); }
      } else {
        g.beginPath(); g.moveTo(x, y + 7 * k); g.lineTo(x, y - 9 * k); g.stroke();
        g.fillStyle = 'rgba(47,74,66,.28)'; g.beginPath(); g.moveTo(x, y - 9 * k); g.lineTo(x + 4.6 * k, y + 4 * k); g.lineTo(x - 4.6 * k, y + 4 * k); g.fill();
        g.strokeStyle = '#2f4a42'; g.lineWidth = 1.1;
        for (let i = 0; i < 4; i++) { const w = (1.5 + i * 1.15) * k, yy = y - 6 * k + i * 3 * k; g.beginPath(); g.moveTo(x - w, yy + 1.7); g.lineTo(x, yy); g.lineTo(x + w, yy + 1.7); g.stroke(); }
      }
    }
    // the compass rose
    g.save(); g.translate(40, 48);
    g.strokeStyle = INK; g.lineWidth = 0.8; g.beginPath(); g.arc(0, 0, 15, 0, 6.3); g.stroke(); g.beginPath(); g.arc(0, 0, 17, 0, 6.3); g.stroke();
    for (let i = 0; i < 8; i++) { g.save(); g.rotate((i * Math.PI) / 4); const l = i % 2 ? 13 : 23, w = i % 2 ? 2.4 : 4.4; g.beginPath(); g.moveTo(0, -l); g.lineTo(w, -w); g.lineTo(0, 0); g.closePath(); g.fillStyle = i === 0 ? RED : INK; g.fill(); g.beginPath(); g.moveTo(0, -l); g.lineTo(-w, -w); g.lineTo(0, 0); g.closePath(); g.fillStyle = '#f7f1e2'; g.fill(); g.stroke(); g.restore(); }
    g.fillStyle = RED; g.font = '700 15px "Josefin Sans", sans-serif'; g.textAlign = 'center'; g.fillText('N', 0, -27); g.restore();
  }

  return {
    canvas,
    depthColors: DEPTH,
    draw(): void {
      const size = canvas.clientWidth;
      if (!size) return;
      const L = game.lakeDef(), C = L.centre, dpr = Math.min(2, window.devicePixelRatio || 1), px = Math.round(size * dpr);
      if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
      const key = `${L.id}:${px}`;
      if (key !== drawnFor) { drawnFor = key; drawStill(size, dpr); }
      const g = canvas.getContext('2d');
      if (!g) return;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, px, px); g.drawImage(still, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineJoin = 'round';
      const c = size / 2, s = (size / 2 - 30) / L.r;
      const X = (x: number) => c + x * s, Z = (z: number) => c + z * s;
      const extra = game.mapExtra();
      // thin ice over the springs, and the leads of open water as they are now
      for (const sp of extra.springs) {
        g.beginPath(); g.arc(X(sp.x), Z(sp.z), Math.max(3.5, sp.r * s), 0, 6.3); g.fillStyle = 'rgba(24,52,74,.75)'; g.fill();
        g.strokeStyle = RED; g.lineWidth = 1.3; g.setLineDash([3, 2.5]); g.stroke(); g.setLineDash([]);
      }
      g.lineCap = 'round';
      for (const l of extra.leads) { g.beginPath(); g.moveTo(X(l.ax), Z(l.az)); g.lineTo(X(l.bx), Z(l.bz)); g.strokeStyle = '#1f3c52'; g.lineWidth = Math.max(2.5, l.w * s * 1.4); g.stroke(); }

      // what lies in the middle
      g.save(); g.translate(c, c); g.rotate(C.heading);
      const SL = Math.max(20, C.length * s * 1.35), SB = Math.max(6, C.beam * s * 1.5);
      g.beginPath();
      if (C.model === 'plane') { g.rect(-1.7, -SL / 2, 3.4, SL); g.rect(-SB / 2, -SL / 4, SB, 3.6); g.rect(-SB / 5, SL / 2 - 3, SB / 2.5, 2.6); }
      else { g.moveTo(0, -SL / 2); g.quadraticCurveTo(SB / 2, -SL / 5, SB / 2.4, SL / 2.4); g.lineTo(-SB / 2.4, SL / 2.4); g.quadraticCurveTo(-SB / 2, -SL / 5, 0, -SL / 2); }
      g.fillStyle = st.lake.finished ? '#c98f3a' : INK; g.fill(); g.strokeStyle = '#f7f1e2'; g.lineWidth = 1; g.stroke();
      g.restore();

      const info = game.mapInfo();
      for (const f of info.finds) {
        if (f.wanted) continue;
        g.beginPath(); g.arc(X(f.x), Z(f.z), 2.2, 0, 6.3); g.fillStyle = DEPTH[Math.max(1, Math.min(5, f.depth))]; g.fill();
        g.strokeStyle = 'rgba(247,241,226,.75)'; g.lineWidth = 0.7; g.stroke();
      }
      // the ones the buyer has asked for: ringed in red
      for (const f of info.finds) {
        if (!f.wanted) continue;
        const x = X(f.x), z = Z(f.z);
        g.beginPath(); g.ellipse(x, z, 7.6, 6.6, 0.5, 0.2, 6.6); g.strokeStyle = RED; g.lineWidth = 1.6; g.stroke();
        g.beginPath(); g.arc(x, z, 2.6, 0, 6.3); g.fillStyle = '#d99a2b'; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.8; g.stroke();
      }
      g.lineCap = 'butt';
      for (const sta of info.stations) {
        const x = X(sta.x), z = Z(sta.z);
        g.strokeStyle = INK; g.lineWidth = 1.1;
        if (sta.kind === 'lamp') {
          g.beginPath(); g.arc(x, z, 6, 0, 6.3); g.fillStyle = 'rgba(224,150,50,.35)'; g.fill(); g.beginPath(); g.arc(x, z, 2.6, 0, 6.3); g.fillStyle = '#e8a033'; g.fill(); g.stroke();
        } else if (sta.kind === 'crew') { g.beginPath(); g.moveTo(x - 5.5, z + 3.5); g.lineTo(x, z - 5); g.lineTo(x + 5.5, z + 3.5); g.closePath(); g.fillStyle = '#f7f1e2'; g.fill(); g.stroke(); g.beginPath(); g.moveTo(x - 1.4, z + 3.5); g.lineTo(x, z); g.lineTo(x + 1.4, z + 3.5); g.stroke(); }
        else { g.beginPath(); g.rect(x - 3.4, z - 3.4, 6.8, 6.8); g.fillStyle = '#d9672c'; g.fill(); g.stroke(); }
      }
      // a fallen star: four points and a glow that breathes
      if (st.star) {
        const x = X(st.star.x), z = Z(st.star.z), k = 0.5 + 0.5 * Math.sin(performance.now() / 220);
        g.beginPath(); g.arc(x, z, 9 + k * 4, 0, 6.3); g.fillStyle = `rgba(224,160,40,${(0.4 - k * 0.2).toFixed(3)})`; g.fill();
        g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, r = i % 2 ? 2.6 : 8; g.lineTo(x + Math.sin(a) * r, z - Math.cos(a) * r); }
        g.closePath(); g.fillStyle = '#ffd766'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
      }
      // the cabin
      {
        const x = X(L.shore.x), z = Z(L.shore.z) - 2;
        g.strokeStyle = INK; g.lineWidth = 1.2;
        g.beginPath(); g.rect(x - 5.5, z - 1, 11, 7.5); g.fillStyle = RED; g.fill(); g.stroke();
        g.beginPath(); g.moveTo(x - 8, z); g.lineTo(x, z - 7.5); g.lineTo(x + 8, z); g.closePath(); g.fillStyle = '#f7f1e2'; g.fill(); g.stroke();
        g.fillStyle = '#ffd766'; g.fillRect(x - 1.6, z + 2, 3.2, 4.5);
      }
      for (const r of st.remotes.values()) {
        g.beginPath(); g.arc(X(r.x), Z(r.z), 4.4, 0, 6.3); g.fillStyle = '#' + (r.color >>> 0).toString(16).padStart(6, '0').slice(-6); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke();
      }
      // the skater: a red arrow
      g.save(); g.translate(X(st.body.x), Z(st.body.z)); g.rotate(st.body.heading);
      g.beginPath(); g.arc(0, 0, 11, 0, 6.3); g.fillStyle = 'rgba(247,241,226,.6)'; g.fill();
      g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 6.5); g.lineTo(0, 3.4); g.lineTo(-6, 6.5); g.closePath(); g.fillStyle = RED; g.fill(); g.strokeStyle = '#f7f1e2'; g.lineWidth = 1.2; g.stroke();
      g.restore();
    },
  };
}
