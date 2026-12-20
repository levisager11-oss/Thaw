// The two full-screen moments: the title with the intro lines, and the ending with the story and the numbers.
import { INTRO, STORY } from '../core/story';
import type { Ctx } from './ctx';
import { button, h, icon, toggle } from './dom';
import { cleanCode, fmt, fmtTime, netErrorText } from './format';

const LINE_S = 2.5;   // seconds between intro lines
const FIRST_S = 1.4;

export function createIntro(ctx: Ctx) {
  const { game } = ctx;
  const st = game.state;

  // T is frozen solid, W has melted and is growing: the title already tells the story
  const title = h('h1', 'title');
  const sprout = h('span', 'sprout');
  sprout.innerHTML = '<svg viewBox="0 0 40 52"><path class="sp-stem" d="M20 52C20 40 20 32 20 22"/><path class="sp-leaf a" d="M20 30C8 32 3 22 5 10 17 10 22 18 20 30Z"/><path class="sp-leaf b" d="M20 22C21 10 29 3 38 4 38 15 31 23 20 22Z"/></svg>';
  [...'THAW'].forEach((ch, i) => title.append(h('span', 'tl tl' + i, ch, i === 0 ? h('i', 'icicles') : null, i === 3 ? sprout : null, i === 3 ? h('i', 'drip') : null)));
  title.setAttribute('aria-label', 'Thaw');
  const lines = INTRO.map((t, i) => h('p', 'intro-line' + (i === INTRO.length - 1 ? ' last' : ''), h('span', null, t)));
  const startLabel = h('span', null, 'Start skating');
  const start = button('btn primary big', [startLabel, icon('play')], () => begin());
  const code = h('input', 'text code-in');
  code.type = 'text'; code.maxLength = 12; code.placeholder = 'CODE'; code.autocomplete = 'off'; code.spellcheck = false;
  code.setAttribute('aria-label', 'Room code'); code.setAttribute('autocapitalize', 'characters');
  code.addEventListener('input', () => { code.value = cleanCode(code.value); });
  code.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
  const joinGo = button('btn', ['Join'], () => join());
  const joinRow = h('div', 'join-row gone', code, joinGo);
  const joinBtn = button('btn ghost', [icon('people'), h('span', null, 'Join a friend')], () => {
    ctx.sound('click');
    const open = joinRow.classList.toggle('gone');
    if (!open) code.focus();
  });
  const settings = button('btn ghost', [icon('gear'), h('span', null, 'Settings')], () => { ctx.sound('click'); ctx.open('menu', 'settings'); });
  const error = h('p', 'error gone');
  const actions = h('div', 'intro-actions', start, h('div', 'btn-row', joinBtn, settings), joinRow, error);
  const hint = h('div', 'intro-hint', 'Tap or press a key');
  const el = h('div', 'intro', h('div', 'intro-inner', title, h('div', 'intro-lines', ...lines), actions), hint);

  let t = 0, shown = -1, ready = false, busy = false, hasSave = false;

  // a link from a friend carries the room code
  try {
    const room = cleanCode(new URLSearchParams(location.search).get('room') ?? '');
    if (room) { code.value = room; joinRow.classList.remove('gone'); }
  } catch { /* no address to read */ }

  function begin(): void {
    if (busy) return;
    ctx.sound('click');
    game.audio.unlock();
    game.startGame();
  }

  function join(): void {
    if (busy) return;
    const c = cleanCode(code.value);
    if (!c) { ctx.sound('deny'); code.focus(); return; }
    ctx.sound('click');
    game.audio.unlock();
    if (game.net.status === 'open' && game.net.code === c) { game.startGame(); return; }
    busy = true; toggle(error, 'gone', true); joinGo.textContent = 'Joining…';
    game.net.join(c, ctx.playerName()).then(
      () => { busy = false; joinGo.textContent = 'Join'; game.startGame(); },
      (err) => {
        busy = false; joinGo.textContent = 'Join';
        const reason = err && typeof err === 'object' ? ((err as { code?: string; reason?: string; message?: string }).code ?? (err as { reason?: string }).reason ?? (err as { message?: string }).message) : String(err);
        error.textContent = netErrorText(reason); toggle(error, 'gone', false);
      });
  }

  function skip(): void { t = 1e6; }

  return {
    el,
    get ready() { return ready; },
    skip,
    /** A key while the title is up: first it skips the lines, then Enter starts. */
    key(e: KeyboardEvent): void {
      if (!ready) { skip(); return; }
      if (e.key === 'Enter' && document.activeElement !== code && !(document.activeElement instanceof HTMLButtonElement)) begin();
    },
    restart(): void {
      t = 0; shown = -1; ready = false; busy = false;
      for (const l of lines) l.classList.remove('on');
      el.classList.remove('ready');
    },
    frame(dt: number): void {
      t += dt;
      const n = Math.min(lines.length, Math.floor((t - FIRST_S) / LINE_S) + 1);
      while (shown < n - 1) { shown++; lines[shown].classList.add('on'); }
      if (!ready && t > FIRST_S + lines.length * LINE_S - 0.9) { ready = true; el.classList.add('ready'); }
      const save = st.player.totalEarned > 0 || st.lake.playS > 5;
      if (save !== hasSave || startLabel.textContent === '') { hasSave = save; startLabel.textContent = save ? 'Continue' : 'Start skating'; }
    },
  };
}

export function createFinale(ctx: Ctx) {
  const { game } = ctx;
  const st = game.state;

  let lines = STORY.home.ending.map((t) => h('p', 'end-line', t));
  const story = h('div', 'end-story', ...lines);
  /** Each lake ends with its own story. */
  function setStory(): void {
    lines = STORY[game.lakeDef().id].ending.map((t) => h('p', 'end-line', t));
    story.replaceChildren(...lines);
  }
  const tap = h('div', 'end-tap', 'Tap or press a key');
  const stats = h('div', 'end-stats gone');
  const overlay = h('div', 'ending gone', story, stats, tap);
  const skipBtn = button('skip gone', ['Skip'], () => skip(), 'Skip');
  const springBtn = button('icon-btn spring-btn', [icon('menu')], () => { ctx.sound('click'); ctx.open('menu', 'main'); }, 'Menu');
  const el = h('div', 'finale', overlay, skipBtn, springBtn);

  let stage = -1, line = -1, lineT = 0, inStory = false, inStats = false;

  function skip(): void {
    ctx.sound('click');
    if (inStory) { showStats(); return; }
    game.skipFinale();
  }

  function showStory(): void {
    if (inStory || inStats) return;
    setStory();
    inStory = true; line = -1; lineT = 0;
    for (const l of lines) l.classList.remove('on', 'old');
    toggle(overlay, 'gone', false); toggle(story, 'gone', false); toggle(stats, 'gone', true); toggle(tap, 'gone', false);
    toggle(skipBtn, 'gone', false);
    next();
  }

  function next(): void {
    if (!inStory) return;
    if (line >= lines.length - 1) { showStats(); return; }
    if (line >= 0) lines[line].classList.add('old');
    line++; lineT = 0;
    lines[line].classList.add('on');
  }

  function showStats(): void {
    inStory = false; inStats = true;
    toggle(story, 'gone', true); toggle(tap, 'gone', true); toggle(skipBtn, 'gone', true);
    const s = st.player.stats, lake = st.lake;
    const cell = (label: string, value: string) => h('div', 'stat', h('div', 'stat-v', value), h('div', 'stat-l', label));
    let armed = false;
    const again = button('btn ghost', ['Start a new winter'], () => {
      ctx.sound('click');
      if (!armed) { armed = true; again.textContent = 'Really? Everything freezes again'; again.classList.add('danger'); return; }
      close(); game.resetSave();
    });
    const L = game.lakeDef(), who = L.centre.name.replace(/^the /, 'The ');
    stats.replaceChildren(
      h('div', 'kicker', `${who} is free`),
      h('h2', null, L.id === 'home' ? 'Spring on the lake' : `Spring on ${L.name}`),
      h('div', 'stat-grid',
        cell('Time on the ice', fmtTime(lake.finishS > 0 ? lake.finishS : lake.playS)),
        cell('Coins earned', fmt(st.player.totalEarned)),
        cell('Blocks cut', fmt(s.blocks)),
        cell('Finds freed', fmt(s.finds)),
        cell('Snow swept', `${Math.round(game.sweptShare() * 100)} %`),
        cell('Best combo', '×' + fmt(Math.max(1, s.bestCombo)))),
      h('div', 'btn-row', button('btn primary', ['Look around'], () => { ctx.sound('click'); close(); if (st.mode === 'finale') game.skipFinale(); }), again));
    toggle(stats, 'gone', false);
  }

  function close(): void {
    inStory = false; inStats = false;
    toggle(overlay, 'gone', true); toggle(skipBtn, 'gone', true);
  }

  const offs: (() => void)[] = [];
  offs.push(game.bus.on('finale', (e) => {
    stage = e.stage;
    if (e.stage === 0) { ctx.close(); setStory(); toggle(skipBtn, 'gone', false); }
    else if (e.stage === 4) showStory();
    else if (e.stage === 5 && !inStory && !inStats) toggle(skipBtn, 'gone', true);
  }));

  return {
    el,
    /** Whether the story or the numbers cover the screen (then keys belong to them). */
    get open() { return inStory || inStats; },
    get stage() { return stage; },
    key(e: KeyboardEvent): void {
      if (inStory) { if (e.key === 'Escape') showStats(); else next(); }
    },
    tap(): void { if (inStory) next(); },
    reset(): void { close(); stage = -1; },
    frame(dt: number): void {
      if (inStory) { lineT += dt; if (lineT > 7) next(); }
      if (st.mode !== 'finale' && st.mode !== 'spring' && (inStory || inStats)) close();
    },
    dispose() { offs.forEach((f) => f()); },
  };
}
