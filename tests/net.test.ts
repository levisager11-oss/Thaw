// Co-op: runs the room relay (server/worker.ts) locally with `wrangler dev` and talks to it, first
// with raw WebSockets, then through the game's own client (src/net/net.ts). Also checks that
// toki.json lists the same achievements as the game.
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, BOARD_CATALOGUE, BOARD_COMBO, BOARD_TIME, BOARD_TIME_BAY, BOARD_TIME_TARN } from '../src/core/achievements';
import { createBus } from '../src/core/events';
import type { GameEvents, NetMsg } from '../src/core/types';
import { cleanCode, createNet, NetError, randomCode } from '../src/net/net';
import { roomFromAddress } from '../src/toki';

const root = fileURLToPath(new URL('..', import.meta.url));
let proc: ChildProcess | null = null;
let port = 0;
let log = '';

const freePort = () => new Promise<number>((resolve, reject) => {
  const s = createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => resolve(p)); });
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  port = await freePort();
  const inspector = await freePort();
  proc = spawn(process.execPath, [
    'node_modules/wrangler/bin/wrangler.js', 'dev', '--config', 'server/wrangler.toml', '--env', 'dev',
    '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(inspector),
  ], { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', FORCE_COLOR: '0' } });
  proc.stdout?.on('data', (d) => { log += d; });
  proc.stderr?.on('data', (d) => { log += d; });
  let exited = false;
  proc.once('exit', () => { exited = true; });
  for (let i = 0; i < 240; i++) {
    if (exited) break;
    try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) return; } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('wrangler dev did not start:\n' + log.slice(-2000));
}, 90_000);

afterAll(() => {
  if (!proc?.pid) return;
  try { process.kill(-proc.pid, 'SIGTERM'); } catch { try { proc.kill('SIGTERM'); } catch { /* gone */ } }
});

// ---------- a raw client ----------
interface Raw {
  ws: WebSocket;
  msgs: any[];
  /** The next message that fits (also one that already came), taken off the list. */
  next(fits?: (m: any) => boolean, ms?: number): Promise<any>;
  /** How the socket closed. */
  closed: Promise<{ code: number; reason: string }>;
  send(o: unknown): void;
}
const ORIGIN = 'https://thaw.playtoki.app';
function raw(code: string, o: { create?: boolean; name?: string; origin?: string | null } = {}): Raw {
  const q = new URLSearchParams();
  if (o.name) q.set('name', o.name);
  if (o.create) q.set('create', '1');
  const url = `ws://127.0.0.1:${port}/room/${code}?${q}`;
  const origin = o.origin === undefined ? ORIGIN : o.origin;
  // Node's WebSocket takes headers as an extra (browsers set Origin themselves).
  const ws: WebSocket = origin ? new (WebSocket as any)(url, { headers: { origin } }) : new WebSocket(url);
  const msgs: any[] = [];
  const waiting: { fits: (m: any) => boolean; resolve: (m: any) => void }[] = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    const k = waiting.findIndex((w) => w.fits(m));
    if (k >= 0) waiting.splice(k, 1)[0].resolve(m); else msgs.push(m);
  };
  const closed = new Promise<{ code: number; reason: string }>((resolve) => {
    ws.onclose = (e) => resolve({ code: e.code, reason: e.reason });
    // a refused handshake: Node reports an error and no close
    ws.onerror = () => resolve({ code: 1006, reason: '' });
  });
  return {
    ws, msgs, closed,
    next(fits = () => true, ms = 4000) {
      const k = msgs.findIndex(fits);
      if (k >= 0) return Promise.resolve(msgs.splice(k, 1)[0]);
      return new Promise((resolve, reject) => {
        const w = { fits, resolve: (m: any) => { clearTimeout(t); resolve(m); } };
        const t = setTimeout(() => { waiting.splice(waiting.indexOf(w), 1); reject(new Error('no message in time; have ' + JSON.stringify(msgs))); }, ms);
        waiting.push(w);
      });
    },
    send(o) { ws.send(JSON.stringify(o)); },
  };
}
const is = (t: string) => (m: any) => m.t === t;
/** Nothing fitting arrives for a moment. */
async function quiet(c: Raw, fits: (m: any) => boolean, ms = 300): Promise<void> {
  await sleep(ms);
  expect(c.msgs.filter(fits)).toEqual([]);
}

describe('room relay', () => {
  it('answers plain requests', async () => {
    const home = await fetch(`http://127.0.0.1:${port}/`);
    expect(await home.text()).toContain('thaw rooms');
    expect((await fetch(`http://127.0.0.1:${port}/room/ABCDE`)).status).toBe(426);
    expect((await fetch(`http://127.0.0.1:${port}/nothing`)).status).toBe(404);
  });

  it('welcomes players, says who joins and leaves, and relays to all and to one', async () => {
    const code = randomCode();
    const host = raw(code, { create: true, name: 'Ada' });
    const w0 = await host.next(is('welcome'));
    expect(w0.host).toBe(w0.id);
    expect(w0.peers).toEqual([]);

    const a = raw(code, { name: '  Ben <b>  ' });
    const wa = await a.next(is('welcome'));
    expect(wa.host).toBe(w0.id);
    expect(wa.peers).toEqual([{ id: w0.id, name: 'Ada' }]);
    expect(await host.next(is('join'))).toEqual({ t: 'join', id: wa.id, name: 'Ben b' });

    const b = raw(code, { name: 'x'.repeat(60) });
    const wb = await b.next(is('welcome'));
    expect(wb.peers.map((p: any) => p.id).sort()).toEqual([w0.id, wa.id].sort());
    expect((await a.next(is('join'))).name).toBe('x'.repeat(24));
    await host.next(is('join'));
    expect(new Set([w0.id, wa.id, wb.id]).size).toBe(3);

    // to everyone else, untouched
    const d = { k: 'pos', x: 1.5, z: -2, nested: { list: [1, 2, 3] } };
    a.send({ t: 'm', d });
    expect(await host.next(is('m'))).toEqual({ t: 'm', from: wa.id, d });
    expect(await b.next(is('m'))).toEqual({ t: 'm', from: wa.id, d });
    await quiet(a, is('m'));

    // to one player only
    host.send({ t: 'm', d: { k: 'world' }, to: wb.id });
    expect(await b.next(is('m'))).toEqual({ t: 'm', from: w0.id, d: { k: 'world' } });
    await quiet(a, is('m'));

    // junk is ignored, a ping is answered
    a.ws.send('not json');
    a.send({ t: 'welcome', id: 'fake' });
    a.ws.send('{"t":"ping"}');
    expect(await a.next(is('pong'))).toEqual({ t: 'pong' });
    await quiet(host, () => true, 200);

    // a guest leaves
    a.ws.close();
    expect(await host.next(is('leave'))).toEqual({ t: 'leave', id: wa.id });
    expect(await b.next(is('leave'))).toEqual({ t: 'leave', id: wa.id });
    host.ws.close(); b.ws.close();
  });

  it('lets four players in and tells the fifth the room is full', async () => {
    const code = randomCode();
    const players = [raw(code, { create: true })];
    await players[0].next(is('welcome'));
    for (let i = 1; i < 4; i++) { players.push(raw(code)); await players[i].next(is('welcome')); }
    const fifth = raw(code);
    expect(await fifth.next(is('closed'))).toEqual({ t: 'closed', reason: 'full' });
    expect(await fifth.closed).toEqual({ code: 4002, reason: 'full' });
    await sleep(200);
    expect(players[0].msgs.filter(is('join')).length).toBe(3);
    // once someone leaves, there is room again
    players[3].ws.close();
    await players[0].next(is('leave'));
    const again = raw(code);
    expect((await again.next(is('welcome'))).peers.length).toBe(3);
    for (const p of [...players, again]) p.ws.close();
  });

  it('refuses unknown rooms, a second host, bad codes and foreign sites', async () => {
    const nobody = raw(randomCode());
    expect(await nobody.next(is('closed'))).toEqual({ t: 'closed', reason: 'no_room' });
    expect((await nobody.closed).code).toBe(4001);

    const code = randomCode();
    const host = raw(code, { create: true });
    await host.next(is('welcome'));
    const second = raw(code, { create: true });
    expect(await second.next(is('closed'))).toEqual({ t: 'closed', reason: 'taken' });
    expect((await second.closed).code).toBe(4003);

    // lower case finds the same room; a code of other characters is none
    const lower = raw(code.toLowerCase());
    expect((await lower.next(is('welcome'))).host).toBeTruthy();
    const bad = raw('ABC1O');
    expect((await bad.closed).code).not.toBe(1000);
    expect(bad.msgs).toEqual([]);

    // only Toki's pages and local ones may connect
    for (const origin of ['https://evil.example', 'https://playtoki.app.evil.example', 'http://playtoki.app', 'https://notplaytoki.app']) {
      const c = raw(code, { origin });
      await c.closed;
      expect(c.msgs, origin).toEqual([]);
    }
    for (const origin of ['https://playtoki.app', 'https://www.playtoki.app', 'http://localhost:5173', 'http://127.0.0.1:4173']) {
      const code2 = randomCode();
      const c = raw(code2, { create: true, origin });
      expect((await c.next(is('welcome'))).id, origin).toBeTruthy();
      c.ws.close();
    }
    host.ws.close(); lower.ws.close();
  });

  it('ends the room for everyone when the host leaves', async () => {
    const code = randomCode();
    const host = raw(code, { create: true });
    await host.next(is('welcome'));
    const a = raw(code), b = raw(code);
    await a.next(is('welcome')); await b.next(is('welcome'));
    host.ws.close();
    expect(await a.next(is('closed'))).toEqual({ t: 'closed', reason: 'host_left' });
    expect(await b.next(is('closed'))).toEqual({ t: 'closed', reason: 'host_left' });
    expect(a.msgs.filter(is('leave'))).toEqual([]);
    a.ws.close(); b.ws.close(); // like the game's client: the `closed` message is the end
    const late = raw(code);
    expect(await late.next(is('closed'))).toEqual({ t: 'closed', reason: 'no_room' });
    // the code is free for a new room
    const next = raw(code, { create: true });
    expect((await next.next(is('welcome'))).peers).toEqual([]);
    next.ws.close();
  });

  it('drops messages that are too big or come too fast', async () => {
    const code = randomCode();
    const host = raw(code, { create: true });
    await host.next(is('welcome'));
    const a = raw(code);
    const wa = await a.next(is('welcome'));
    await host.next(is('join'));

    // 200 KB passes
    const big = 'x'.repeat(200 * 1024);
    a.send({ t: 'm', d: { k: 'world', snow: big } });
    expect((await host.next(is('m'))).d.snow.length).toBe(big.length);

    // a burst: at most 80 a second get through, the rest is dropped
    for (let i = 0; i < 200; i++) a.send({ t: 'm', d: { i } });
    await sleep(600);
    const got = host.msgs.filter(is('m'));
    expect(got.length).toBeGreaterThan(0);
    expect(got.length).toBeLessThanOrEqual(160);
    host.msgs.length = 0;

    // more than 256 KB ends the connection; the others hear that the player left
    a.send({ t: 'm', d: 'y'.repeat(300 * 1024) });
    expect((await a.closed).code).toBe(4009);
    expect(await host.next(is('leave'))).toEqual({ t: 'leave', id: wa.id });
    host.ws.close();
  });
});

describe('the game\'s client', () => {
  const url = () => `ws://127.0.0.1:${port}`;
  function player() {
    const bus = createBus();
    const net: GameEvents['net'][] = [], peer: GameEvents['peer'][] = [];
    bus.on('net', (e) => net.push(e));
    bus.on('peer', (e) => peer.push(e));
    const api = createNet(bus, url());
    const got: { from: string; msg: NetMsg }[] = [];
    api.onMessage((from, msg) => got.push({ from, msg }));
    return { api, net, peer, got };
  }
  const until = async (ok: () => boolean, ms = 4000) => {
    for (let t = 0; t < ms; t += 20) { if (ok()) return; await sleep(20); }
    throw new Error('did not happen in time');
  };

  it('hosts, joins, sends and leaves', async () => {
    const h = player(), g = player();
    expect(h.api.status).toBe('off');
    const code = await h.api.host('Ada');
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
    expect(h.api.status).toBe('open');
    expect(h.api.isHost).toBe(true);
    expect(h.api.code).toBe(code);
    expect(h.net.map((e) => e.status)).toEqual(['connecting', 'open']);
    expect(h.net[1]).toMatchObject({ code, players: 1 });

    await g.api.join(` ${code.toLowerCase()} `, 'Ben');
    expect(g.api.status).toBe('open');
    expect(g.api.isHost).toBe(false);
    expect(g.api.peers).toEqual([{ id: h.api.id, name: 'Ada' }]);
    expect(g.peer).toEqual([{ id: h.api.id, name: 'Ada', joined: true }]);
    await until(() => h.api.peers.length === 1);
    expect(h.api.peers).toEqual([{ id: g.api.id, name: 'Ben' }]);
    expect(h.peer).toEqual([{ id: g.api.id, name: 'Ben', joined: true }]);
    expect(h.net.at(-1)).toMatchObject({ status: 'open', players: 2 });

    g.api.send({ k: 'hi', name: 'Ben', color: 0xff8800 });
    await until(() => h.got.length === 1);
    expect(h.got[0]).toEqual({ from: g.api.id, msg: { k: 'hi', name: 'Ben', color: 0xff8800 } });
    h.api.send({ k: 'needWorld' }, g.api.id!);
    await until(() => g.got.length === 1);
    expect(g.got[0]).toEqual({ from: h.api.id, msg: { k: 'needWorld' } });
    h.api.send({ k: 'finale' }, 'nobody');
    await sleep(200);
    expect(g.got.length).toBe(1);

    // a third player comes and goes
    const t = player();
    await t.api.join(code, 'Cy');
    await until(() => h.api.peers.length === 2 && g.api.peers.length === 2);
    t.api.leave();
    expect(t.api.status).toBe('off');
    expect(t.net.at(-1)).toMatchObject({ status: 'off' });
    t.api.send({ k: 'finale' }); // silently nothing
    await until(() => h.api.peers.length === 1 && g.api.peers.length === 1);
    expect(g.peer.at(-1)).toMatchObject({ name: 'Cy', joined: false });

    // the host leaves: the room is over for the guest
    const hostId = h.api.id;
    h.api.leave();
    await until(() => g.api.status === 'closed');
    expect(g.net.at(-1)).toMatchObject({ status: 'closed', reason: 'host_left' });
    expect(g.api.peers).toEqual([]);
    expect(g.api.code).toBe(null);
    expect(g.peer.at(-1)).toMatchObject({ id: hostId, joined: false });
  });

  it('says why a room can not be joined', async () => {
    const g = player();
    await expect(g.api.join(randomCode(), 'Ben')).rejects.toMatchObject({ code: 'no_room' });
    expect(g.net.at(-1)).toMatchObject({ status: 'error', reason: 'no_room' });
    await expect(g.api.join('AB', 'Ben')).rejects.toMatchObject({ code: 'bad_code' });

    const h = player();
    const code = await h.api.host('Ada');
    const others = [player(), player(), player()];
    for (const o of others) await o.api.join(code, 'x');
    await expect(g.api.join(code, 'Ben')).rejects.toMatchObject({ code: 'full' });
    expect(g.net.at(-1)).toMatchObject({ status: 'error', reason: 'full' });
    // and it can still host its own afterwards
    const own = await g.api.host('Ben');
    expect(g.api.status).toBe('open');
    expect(own).not.toBe(code);
    for (const p of [h, g, ...others]) p.api.leave();
  });

  it('reports an unreachable relay, and one that is not set up', async () => {
    const bus = createBus();
    const events: GameEvents['net'][] = [];
    bus.on('net', (e) => events.push(e));
    const dead = createNet(bus, `ws://127.0.0.1:${await freePort()}`);
    await expect(dead.host('Ada')).rejects.toBeInstanceOf(NetError);
    expect(events.at(-1)).toMatchObject({ status: 'error', reason: 'offline' });
    expect(dead.status).toBe('error');

    const none = createNet(createBus(), 'wss://thaw-rooms.example.workers.dev');
    await expect(none.host('Ada')).rejects.toThrow('Co-op is not set up yet');
    await expect(none.join('ABCDE', 'Ada')).rejects.toThrow('Co-op is not set up yet');
    none.send({ k: 'finale' });
    none.leave();
    expect(none.status).toBe('off');
  });

  it('cleans typed codes', () => {
    expect(cleanCode(' ab-c2 3')).toBe('ABC23');
    expect(cleanCode('abcdefgh')).toBe('ABCDE');
    for (let i = 0; i < 50; i++) expect(randomCode()).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
  });
});

describe('Toki', () => {
  const toki = JSON.parse(readFileSync(new URL('../toki.json', import.meta.url), 'utf8'));

  it('toki.json lists the game\'s achievements', () => {
    expect(toki.achievements).toEqual(ACHIEVEMENTS);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    expect(ACHIEVEMENTS.length).toBeLessThanOrEqual(30);
    for (const a of ACHIEVEMENTS) {
      expect(a.id).toMatch(/^[A-Za-z0-9_.-]{1,32}$/);
      for (const name of [a.name, a.name_de]) { expect(name.length).toBeGreaterThan(0); expect(name.length).toBeLessThanOrEqual(40); }
      for (const d of [a.description, a.description_de]) { expect(d.length).toBeGreaterThan(0); expect(d.length).toBeLessThanOrEqual(120); expect(d).not.toContain('\n'); }
      expect([...new Intl.Segmenter().segment(a.icon)].length).toBe(1);
    }
  });

  it('toki.json fits what the game sends', () => {
    expect(toki.slug).toBe('thaw');
    expect(toki.multiplayer).toBe(true);
    expect(toki.max_players).toBe(4);
    expect(toki.folder).toBe('dist');
    expect(toki.boards.map((b: any) => b.id)).toEqual(['', BOARD_TIME, BOARD_COMBO, BOARD_TIME_TARN, BOARD_TIME_BAY, BOARD_CATALOGUE]);
    for (const id of [BOARD_TIME, BOARD_TIME_TARN, BOARD_TIME_BAY]) expect(toki.boards.find((b: any) => b.id === id)).toMatchObject({ score_order: 'low', score_format: 'time' });
    expect(toki.boards.length).toBeLessThanOrEqual(11);
    expect(toki.version).toMatch(/^\d+\.\d+/);
    expect(toki.notes.length).toBeGreaterThan(0);
    // German texts: "ss" instead of the sharp s, and no straight quotes
    const german = [toki.description_de, toki.controls_de, ...toki.boards.map((b: any) => b.name_de ?? ''), ...ACHIEVEMENTS.flatMap((a) => [a.name_de, a.description_de])].join('\n');
    expect(german).not.toMatch(/ß/);
    expect(german).not.toMatch(/"/);
  });

  it('reads the room from the address', () => {
    expect(roomFromAddress('?room=abcde')).toBe('ABCDE');
    expect(roomFromAddress('?x=1&room=K7P2M')).toBe('K7P2M');
    expect(roomFromAddress('')).toBe(null);
    expect(roomFromAddress('?room=a b')).toBe(null);
    expect(roomFromAddress('?room=' + 'a'.repeat(40))).toBe(null);
  });
});
