// node promo/pictures.mjs [id …] : with `npm run dev` running, draws the pictures of src/ui/pics/ again (all, or only the ones named; "title" is the logo).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.env.PORT ?? 5173, out = process.env.OUT ?? new URL('../src/ui/pics/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 200, height: 120 } });
p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 900)); });
await p.addInitScript(() => localStorage.setItem('thaw-settings-v1', JSON.stringify({ master: 0, quality: 'medium' })));
await p.goto(`http://localhost:${port}/`, { waitUntil: 'commit' });
await p.waitForFunction(() => window.__thaw && window.__frames > 0, null, { timeout: 120000 });
await p.evaluate(async () => { window.__thaw.hold(true); window.__P = await import('/promo/pictures.ts'); });
const ids = process.argv.length > 2 ? process.argv.slice(2) : ['title', ...(await p.evaluate(() => window.__P.IDS))];
for (const id of ids) {
  const url = await p.evaluate(([id]) => (id === 'title' ? window.__P.title(1500) : window.__P.picture(id, 256)), [id]);
  const buf = Buffer.from(url.split(',')[1], 'base64'); writeFileSync(`${out}/${id}.webp`, buf); console.log(id, (buf.length / 1024).toFixed(1) + ' kB');
}
await b.close();
