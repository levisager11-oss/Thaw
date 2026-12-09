// Co-op: the connection to a room on Thaw's relay (server/worker.ts). The relay only passes
// messages on; what they mean is the game's business (NetMsg in core/types.ts).
import { MAX_PLAYERS } from '../core/config';
import type { Bus, NetAPI, NetMsg } from '../core/types';

/**
 * ============================================================================================
 *  PLACEHOLDER: the address of the deployed relay. Fill it in after `npm run rooms:deploy`
 *  (wss://thaw-rooms.<your-subdomain>.workers.dev), or set VITE_ROOMS_URL when building.
 * ============================================================================================
 */
export const ROOMS_URL = 'wss://thaw-rooms.levisager.workers.dev';
const PLACEHOLDER = 'wss://thaw-rooms.example.workers.dev';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
const PING = '{"t":"ping"}';
const PING_MS = 25_000;
const CONNECT_MS = 10_000;
const RETRY_MS = 1_500;

export type NetReason = 'no_room' | 'full' | 'host_left' | 'offline';
type Status = NetAPI['status'];

/** What host() and join() fail with: `code` says why. */
export class NetError extends Error {
  constructor(message: string, readonly code: NetReason | 'taken' | 'not_set_up' | 'bad_code') { super(message); }
}

const TEXT: Record<string, string> = {
  no_room: 'There is no lake with this code.',
  full: 'This lake is full.',
  host_left: 'The host has left the lake.',
  offline: 'Could not reach the co-op server.',
  taken: 'This code is in use.',
  bad_code: 'A lake code has five letters and digits.',
};

export function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  let code = '';
  for (const b of bytes) code += CODE_CHARS[b % CODE_CHARS.length];
  return code;
}

/** A typed or pasted code as the relay knows it. */
export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

function cleanName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Skater';
}

export function createNet(bus: Bus, url?: string): NetAPI {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const base = (url ?? env?.VITE_ROOMS_URL ?? ROOMS_URL).replace(/\/+$/, '');

  let ws: WebSocket | null = null;
  let status: Status = 'off';
  let code: string | null = null;
  let id: string | null = null;
  let hostId: string | null = null;
  let myName = 'Skater';
  let peers: { id: string; name: string }[] = [];
  let ping: ReturnType<typeof setInterval> | null = null;
  let retried = false;            // a guest gets one try to come back after a drop
  let session = 0;                // goes up with every connection, so late events of an old one are ignored
  const handlers: ((from: string, msg: NetMsg) => void)[] = [];

  const setStatus = (s: Status, reason?: string) => {
    status = s;
    bus.emit('net', { status: s, code: code ?? undefined, players: s === 'open' ? peers.length + 1 : undefined, reason });
  };

  const stopSocket = () => {
    if (ping) { clearInterval(ping); ping = null; }
    const old = ws;
    ws = null;
    if (old) {
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      try { old.close(1000, 'bye'); } catch { /* already closed */ }
    }
  };

  const forgetPeers = () => {
    const gone = peers;
    peers = [];
    for (const p of gone) bus.emit('peer', { id: p.id, name: p.name, joined: false });
  };

  /** The room is over for this player. */
  const end = (s: 'closed' | 'error' | 'off', reason?: NetReason) => {
    session++;
    stopSocket();
    forgetPeers();
    id = null; hostId = null;
    setStatus(s, reason);
    code = null;
  };

  /** Opens one socket and resolves at the relay's welcome; rejects with why it didn't come. */
  const connect = (roomCode: string, create: boolean): Promise<void> => new Promise((resolve, reject) => {
    const mine = ++session;
    stopSocket();
    let welcomed = false, settled = false;
    const fail = (reason: string) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      reject(new NetError(TEXT[reason] ?? TEXT.offline, (reason in TEXT ? reason : 'offline') as NetError['code']));
    };
    let sock: WebSocket;
    try {
      sock = new WebSocket(`${base}/room/${roomCode}?name=${encodeURIComponent(myName)}${create ? '&create=1' : ''}`);
    } catch { fail('offline'); return; }
    ws = sock;
    const timer = setTimeout(() => { if (mine === session && !welcomed) { stopSocket(); fail('offline'); } }, CONNECT_MS);

    sock.onmessage = (ev) => {
      if (mine !== session || typeof ev.data !== 'string') return;
      let m: any;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      switch (m.t) {
        case 'welcome': {
          if (welcomed || typeof m.id !== 'string') return;
          welcomed = true; settled = true; clearTimeout(timer);
          id = m.id; hostId = typeof m.host === 'string' ? m.host : m.id; code = roomCode;
          const before = peers;
          peers = (Array.isArray(m.peers) ? m.peers : [])
            .filter((p: any) => p && typeof p.id === 'string')
            .slice(0, MAX_PLAYERS - 1)
            .map((p: any) => ({ id: p.id as string, name: cleanName(String(p.name ?? '')) }));
          ping = setInterval(() => { try { sock.send(PING); } catch { /* closing */ } }, PING_MS);
          setStatus('open');
          for (const p of before) if (!peers.some((q) => q.id === p.id)) bus.emit('peer', { id: p.id, name: p.name, joined: false });
          for (const p of peers) if (!before.some((q) => q.id === p.id)) bus.emit('peer', { id: p.id, name: p.name, joined: true });
          resolve();
          break;
        }
        case 'join': {
          if (typeof m.id !== 'string' || m.id === id || peers.some((p) => p.id === m.id)) return;
          const p = { id: m.id as string, name: cleanName(String(m.name ?? '')) };
          peers = [...peers, p];
          bus.emit('peer', { id: p.id, name: p.name, joined: true });
          setStatus('open');
          break;
        }
        case 'leave': {
          const p = peers.find((q) => q.id === m.id);
          if (!p) return;
          peers = peers.filter((q) => q !== p);
          bus.emit('peer', { id: p.id, name: p.name, joined: false });
          setStatus('open');
          break;
        }
        case 'closed': {
          // The relay's last word. It is acted on right away, without waiting for the socket to close.
          const reason = typeof m.reason === 'string' ? m.reason : 'offline';
          if (!welcomed) { stopSocket(); fail(reason); } else dropped(reason);
          break;
        }
        case 'm':
          if (typeof m.from !== 'string' || !m.d || typeof m.d !== 'object') return;
          for (const fn of handlers) { try { fn(m.from, m.d as NetMsg); } catch (err) { console.error('[net]', err); } }
          break;
      }
    };
    sock.onclose = (ev) => {
      if (mine !== session) return;
      const reason = ev.reason && ev.reason in TEXT ? ev.reason : null;
      if (!welcomed) { stopSocket(); fail(reason ?? 'offline'); return; }
      dropped(reason);
    };
    // Before the welcome an error means the relay can't be reached (not every runtime sends a close then).
    sock.onerror = () => { if (mine === session && !welcomed) { stopSocket(); fail('offline'); } };
  });

  /** The open connection ended without leave(). */
  const dropped = (reason: string | null) => {
    const wasHost = id !== null && id === hostId;
    const room = code;
    if (reason === 'host_left' || reason === 'full' || reason === 'no_room') return end('closed', reason);
    if (wasHost || !room || retried || reason === 'abuse' || reason === 'too_big') return end('closed', 'offline');
    // A guest whose connection broke: try once to get back in.
    retried = true;
    stopSocket();
    id = null;
    setStatus('connecting');
    const mine = ++session;
    setTimeout(() => {
      if (mine !== session) return;
      connect(room, false).catch((err: NetError) => {
        if (status === 'connecting') end('closed', err.code === 'no_room' ? 'host_left' : err.code === 'full' ? 'full' : 'offline');
      });
    }, RETRY_MS);
  };

  const notSetUp = () => base === PLACEHOLDER || !/^wss?:\/\//.test(base);

  const api: NetAPI = {
    get status() { return status; },
    get code() { return code; },
    get id() { return id; },
    get isHost() { return id !== null && id === hostId; },
    get peers() { return peers; },

    async host(name) {
      if (notSetUp()) throw new NetError('Co-op is not set up yet', 'not_set_up');
      if (status === 'open' && api.isHost && code) return code;
      if (status !== 'off') api.leave();
      myName = cleanName(name); retried = false;
      setStatus('connecting');
      for (let tries = 0; ; tries++) {
        const c = randomCode();
        try { await connect(c, true); return c; } catch (err) {
          if ((err as NetError).code === 'taken' && tries < 5) continue;
          end('error', 'offline');
          throw err;
        }
      }
    },

    async join(raw, name) {
      if (notSetUp()) throw new NetError('Co-op is not set up yet', 'not_set_up');
      const c = cleanCode(raw);
      if (!CODE_RE.test(c)) throw new NetError(TEXT.bad_code, 'bad_code');
      if (status === 'open' && code === c) return;
      if (status !== 'off') api.leave();
      myName = cleanName(name); retried = false;
      code = c;
      setStatus('connecting');
      try { await connect(c, false); } catch (err) {
        const why = (err as NetError).code;
        end('error', why === 'no_room' || why === 'full' ? why : 'offline');
        throw err;
      }
    },

    leave() {
      if (status === 'off' && !ws) return;
      end('off');
    },

    send(msg, to) {
      if (status !== 'open' || !ws || ws.readyState !== WebSocket.OPEN) return;
      try { ws.send(JSON.stringify(to ? { t: 'm', d: msg, to } : { t: 'm', d: msg })); } catch { /* closing */ }
    },

    onMessage(fn) { handlers.push(fn); },
  };
  return api;
}
