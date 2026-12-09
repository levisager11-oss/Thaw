// Thaw's room relay: one small Durable Object per co-op room. It only passes messages between
// the (at most four) players of a room and never looks inside them. Nothing is stored and
// nothing is logged; with WebSocket hibernation an idle room costs nothing.
import { DurableObject } from 'cloudflare:workers';

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  /** "1" only for local tests: lets clients without an Origin header in. */
  ALLOW_NO_ORIGIN?: string;
}

const MAX_PLAYERS = 4;
const MAX_BYTES = 256 * 1024;
const MAX_PER_S = 80;
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
const PING = '{"t":"ping"}', PONG = '{"t":"pong"}';

/** Why a socket was closed, as close code and reason. */
const CLOSE = { no_room: 4001, full: 4002, taken: 4003, host_left: 4004, abuse: 4008, too_big: 4009 } as const;
type Reason = keyof typeof CLOSE;

interface Seat { id: string; name: string; host: boolean }

function originAllowed(origin: string | null, allowNone: boolean): boolean {
  if (!origin) return allowNone;
  let u: URL;
  try { u = new URL(origin); } catch { return false; }
  if (u.protocol === 'https:') return !u.port && (u.hostname === 'playtoki.app' || u.hostname.endsWith('.playtoki.app'));
  if (u.protocol === 'http:') return u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  return false;
}

function cleanName(raw: string | null): string {
  const name = (raw ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return name || 'Skater';
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/') return new Response('thaw rooms\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    const m = /^\/room\/([A-Za-z0-9]{1,16})$/.exec(url.pathname);
    if (!m) return new Response('not found\n', { status: 404 });
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('expected a websocket\n', { status: 426 });
    if (!originAllowed(request.headers.get('origin'), env.ALLOW_NO_ORIGIN === '1')) return new Response('forbidden\n', { status: 403 });
    const code = m[1].toUpperCase();
    if (!CODE.test(code)) return new Response('bad room code\n', { status: 400 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
} satisfies ExportedHandler<Env>;

export class Room extends DurableObject<Env> {
  /** Messages per socket in the running second. Lost when the room sleeps, which is fine. */
  private rate = new WeakMap<WebSocket, { t: number; n: number; over: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alive pings are answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  private seats(): { ws: WebSocket; seat: Seat }[] {
    const out: { ws: WebSocket; seat: Seat }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const seat = ws.deserializeAttachment() as Seat | null;
      if (seat) out.push({ ws, seat });
    }
    return out;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const create = url.searchParams.get('create') === '1';
    const seats = this.seats();
    const host = seats.find((s) => s.seat.host);
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];

    const refuse = (reason: Reason) => {
      // A browser can't read a refused upgrade, so the socket opens, says why, and closes.
      server.accept();
      server.send(JSON.stringify({ t: 'closed', reason }));
      server.close(CLOSE[reason], reason);
      return new Response(null, { status: 101, webSocket: client });
    };
    if (create && host) return refuse('taken');
    if (!create && !host) return refuse('no_room');
    if (!create && seats.length >= MAX_PLAYERS) return refuse('full');
    // Leftovers of a room whose host is gone (still closing): they don't belong to the new room.
    if (create) for (const s of seats) this.drop(s.ws, 'host_left');

    const seat: Seat = { id: newId(seats.map((s) => s.seat.id)), name: cleanName(url.searchParams.get('name')), host: create };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(seat);
    const others = create ? [] : seats;
    server.send(JSON.stringify({
      t: 'welcome', id: seat.id, host: create ? seat.id : host!.seat.id,
      peers: others.map((s) => ({ id: s.seat.id, name: s.seat.name })),
    }));
    this.toAll(others, JSON.stringify({ t: 'join', id: seat.id, name: seat.name }));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    if (message.length > MAX_BYTES) return this.gone(ws, 'too_big');
    if (!this.allow(ws)) return;
    const seat = ws.deserializeAttachment() as Seat | null;
    if (!seat) return;
    let msg: { t?: unknown; d?: unknown; to?: unknown };
    try { msg = JSON.parse(message); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'ping') { try { ws.send(PONG); } catch { /* closing */ } return; }
    if (msg.t !== 'm') return;
    const out = JSON.stringify({ t: 'm', from: seat.id, d: msg.d });
    const others = this.seats().filter((s) => s.ws !== ws);
    this.toAll(typeof msg.to === 'string' ? others.filter((s) => s.seat.id === msg.to) : others, out);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    this.left(ws);
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, reason); } catch { /* already closed */ }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try { ws.close(1011, 'error'); } catch { /* already closed */ }
    this.left(ws);
  }

  /** A player is gone: tell the others; when it was the host, the room ends for everyone. */
  private left(ws: WebSocket): void {
    let seat: Seat | null = null;
    try {
      seat = ws.deserializeAttachment() as Seat | null;
      ws.serializeAttachment(null); // so a second close event for it does nothing
    } catch { /* gone */ }
    if (!seat) return;
    const others = this.seats().filter((s) => s.ws !== ws);
    if (seat.host) for (const s of others) this.drop(s.ws, 'host_left');
    else this.toAll(others, JSON.stringify({ t: 'leave', id: seat.id }));
  }

  /**
   * Close a socket with a reason, without telling anyone else. The `closed` message is what
   * counts: clients end the connection themselves when they read it, and don't wait for the close.
   */
  private drop(ws: WebSocket, reason: Reason): void {
    try { ws.serializeAttachment(null); } catch { /* gone */ }
    try { ws.send(JSON.stringify({ t: 'closed', reason })); } catch { /* closing */ }
    try { ws.close(CLOSE[reason], reason); } catch { /* closing */ }
  }

  /** Close a socket that broke a limit, and treat it as having left. */
  private gone(ws: WebSocket, reason: Reason): void {
    this.left(ws);
    try { ws.send(JSON.stringify({ t: 'closed', reason })); } catch { /* closing */ }
    try { ws.close(CLOSE[reason], reason); } catch { /* closing */ }
  }

  private toAll(seats: { ws: WebSocket }[], text: string): void {
    for (const s of seats) { try { s.ws.send(text); } catch { /* closing */ } }
  }

  /** At most MAX_PER_S messages a second; extra ones are dropped, three such seconds in a row end it. */
  private allow(ws: WebSocket): boolean {
    const now = Date.now();
    let r = this.rate.get(ws);
    if (!r) this.rate.set(ws, (r = { t: now, n: 0, over: 0 }));
    if (now - r.t >= 1000) {
      r.over = r.n > MAX_PER_S && now - r.t < 2000 ? r.over + 1 : 0;
      r.t = now; r.n = 0;
    }
    r.n++;
    if (r.n <= MAX_PER_S) return true;
    if (r.over >= 2 || r.n > MAX_PER_S * 10) this.gone(ws, 'abuse');
    return false;
  }
}

function newId(taken: string[]): string {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    let id = '';
    for (const b of bytes) id += abc[b % abc.length];
    if (!taken.includes(id)) return id;
  }
}
