# Thaw

A browser game for [Toki](https://playtoki.app). You skate across a huge frozen lake, sweep the snow away, look into the ice, cut out blocks and whatever is frozen in them, and haul it all to the buyer on your sled. Better tools reach deeper ice and open new lakes, crews and machines keep working while you skate, and deep in the middle of every lake something is waiting to be freed. Alone or with up to four players on one lake.

### The lakes (2.0)

| Lake | Opens with | What is different | In the middle |
|---|---|---|---|
| The great lake | the start | the first lake: the forest, the orchard | the Marigold, a ship |
| High Tarn | the hand saw | small (radius 236 m) and deep: its shore ice is already grey ice; clear blue ice; gusts off the peaks push the skater; the dark thin ice over springs gives way under a skater who stands still | the Wren, a mail seaplane |
| Whalebone Bay | the ice auger | a bay of the northern sea: salty ice cuts faster but sells for less and refreezes slower; leads of open water drift and open and close with the time of day; long polar nights; a ridge of broken floes towards the frozen sea | the Old Grey, a whale |

Each lake has its own finds (nine or ten kinds), six pages of its own story and its own ending. Players travel from the cabin (the cabin's list, or the menu's *Lakes*), or from any lake in spring. Coins, gear and the catalogue go with the player; every lake keeps its own ice, snow, crews, machines, lamps and clock. Crews on a lake that was left earn for the time away (as when the game is closed) when the player comes back.

### The first trip

A new player is walked through one trip, step by step, on the goal line under the compass: skate out, sweep the snow off a glowing spot (three shallow finds lie under a drift a short skate north of the start), cut them out, haul them to the cabin and sell. The first load ever sold gets a welcome of 80 coins from the buyer, enough for the hand saw, which is the next goal. While on the first trip the HUD leaves out the flow bar, the speed and the clock.

## Play

| | Keyboard | Touch |
|---|---|---|
| Skate | `W` `A` `S` `D` or arrow keys | left stick |
| Drift | `Shift` | Drift button |
| Jump (spin in the air by steering) | `Space` | Jump button |
| Use your tool | `E`, `F` or the mouse button | Tool button |
| Trade at the cabin | `E` or `Enter` on the jetty | Trade button |
| Map, journal, menu | `M`, `J`, `Esc` | buttons at the top |
| Place a crew, machine or heat lamp | `1`, `2`, `3` | build bar |

The buyer at the cabin hangs out three orders: bring exactly what is on a tag and there is a bonus on top. At night a star can fall on the lake; reach it before it fades and it pays well. The line under the compass always names the next thing to do, and the journal keeps a catalogue of every kind of find.

A gamepad works too. Progress is saved in the browser (and by Toki, across devices, when you are signed in).

### Promo recording mode

Menu → *Promo recording mode* hides the interface. Then:

- `R` starts and stops a recording of the game picture (saved as a video file by the browser)
- `P` switches the camera (chase, low, side, top, orbit, vista)
- `T` moves the time of day forward
- `O` lets the skater skate by themselves
- `H` or `Esc` brings the interface back

Opening the game with `?promo=1` starts in this mode, `?demo=1` also switches the autopilot on.

`?record=1&scene=<0-4>&seed=<number>` is for [toki-clips](https://github.com/levisager11-oss/toki-clips), which films the daily promo videos: one scene plays by itself with no interface, the same way for the same seed (`src/record/promo.ts`). Players never load that code.

`promo/` holds the cover picture, a short clip (`thaw-promo.mp4`) and screenshots from before 3.0, all taken from the game itself, and the scripts that make the interface's pictures.

## Develop

```bash
npm install
npm run dev        # the game on http://localhost:5173
npm test           # the rules, the world, saving, co-op messages, the interface helpers
npm run typecheck
npm run build      # the finished game in dist/
```

- `src/core/`: the rules without any drawing: the lakes (`lakes.ts`: size, depths, finds, what lies in the middle, dangers, polar time), the lake itself (`world.ts`: made from a seed and the kind of lake; springs and leads), skating, cutting, selling, stations, the dangers and the ending (`sim.ts`), saving (`state.ts`), prices and balance (`config.ts`), the goal line and the first trip (`goals.ts`), the stories (`story.ts`).
- `src/render/`: the picture (three.js): the ice shader (`ice.ts`: each lake's tint and clearness, salt, springs, leads, the first trip's glowing spot), the sky with the aurora (`sky.ts`), everything under the ice (`under.ts`), the skate trails (`trails.ts`), the models (`models/`: the land of each lake in `env.ts` and `land.ts`, the plane and the whale in `centre.ts`), how surfaces are painted (`surface.ts`: wood, wool, iron, brass, rope, snow and frost, all worked out in the shader from a number each corner of a model carries), and the camera (`view.ts`). What each picture quality draws is one table, `TIERS` in `stage.ts`.
- `src/ui/`: the interface (plain DOM and CSS, all of it in `styles.css`). `pics.ts` hands out the little pictures of tools, finds and lakes in `src/ui/pics/`: they are photographs of the game's own models, taken with `node promo/pictures.mjs [id …]` while `npm run dev` runs (`title` is the logo). Take them again after changing a model. `chart.ts` draws the map in ink. The wool, wood and paper in `src/ui/img/` come from `promo/textures.py`.
- `src/audio/`: all sound and music, made in the browser with WebAudio, except two recorded ambience loops: `public/audio/tarn.mp3` (High Tarn) and `public/audio/bay.mp3` (Whalebone Bay), made with ElevenLabs sound effects, cut into seamless 26 s loops (2 s crossfade), mono 64 kbit/s, about -30 LUFS. `game.ts` registers them with `setSample('amb_tarn' | 'amb_bay', url)`; each loads after the first tap once the player is on its lake (a player who never leaves the great lake never downloads them), `loops.ts` fades each in on its own lake (the made wind drops to 30% under it) and out elsewhere (and stops it a few seconds after it falls silent), and if a file fails to load the made wind simply stays. They follow the sound-effects volume and the pause. `src/audio/audio.ts` is the one place to swap in more recorded tracks.
- `src/net/` and `server/`: co-op.
- `dev.html` shows only the ice, with the time of day and the camera in the address (`?t=0.7&q=high`).
- `star-dev.html` shows a fallen star in front of the camera (`?q=medium&d=120`). With `&bad=sqrt` its shaft of light puts out broken numbers on purpose: the picture must stay, not turn black or white.

### Speed on phones (2.0.2)

- **Start**: the ice's four textures (`src/render/texgen.ts`) are made by two workers (`texwork.ts`, inlined into the bundle) while the main thread builds the lake, the land and the models; without workers the main thread makes them. Their pixels must never change: `tests/texgen.test.ts` holds a fingerprint of each. The shaders are handed to the GPU early (`Stage.precompile`, `GameView.prepare`), the first picture waits for the textures (`startThaw` is async). The snow a lake starts with is only worked out on the lake (`tests/world.test.ts` holds its fingerprints, as co-op players must build the same lake).
- **Frames**: `frameCap` in `game.ts` with `src/core/pace.ts`: the title, a paused menu or card, the cabin's shop and the spring postcard are drawn 30 times a second; play on touch devices at most 60 (desktops follow the screen, recording is never capped). The automatic quality still steps down under a cap; under the 60 cap on a faster screen a GPU fence (`pollFence`) tells whether there is room to step up. The pines and the orchard stand in 16 slices so the ones out of view are not drawn; spray particles and the skate-mark picture do nothing while there is nothing to show; the low quality's sky picture for shiny things is 128 pixels a side.
- **Battery saver (2.0.3)**: a switch in Settings (`batterySaver`, off by default, saved with the other settings). When on it changes only the drawing: `capFor` in `src/core/pace.ts` holds every screen to 30 pictures a second (recording excepted), the quality is the lowest (`startQualityFor`), the pixel ratio is at most 1.5 (`Stage.maxRatio`), and the automatic quality never raises it. The game's steps stay at most 1/60 s long (`tick`), so the lake, the sim and rooms behave as on any 30 a second screen.\n- **Hidden tab**: the browser stops the animation frames; the sound engine suspends (`audio.ts`), and after 20 s in a paused menu too.

### Saves

One JSON string in `localStorage` (`thaw-save-v1`). Its top level is the great lake, as in 1.x; the other lakes the player has skated on are under `away`, and `here` says which lake the game was on. A save from before 2.0 has neither and loads as the great lake. On a friend's lake only the player's own part (coins, gear, stats) is saved.

### Stats moments (Toki)

Sent with `toki.event` from `src/toki.ts`; Toki counts each once per player and day.

| Name | When |
|---|---|
| `game-start` | the intro is over and the player is on the ice |
| `trip-skate` | first trip: skated out (22 m) |
| `trip-seen` | first trip: swept the snow off something frozen in the ice |
| `trip-find` | first trip: cut a find out of the ice |
| `first-block` | cut a block |
| `first-sale` | sold a load at the cabin |
| `tool-saw`, `tool-auger`, `tool-chainsaw`, `tool-drill`, `tool-rig` | bought that tool |
| `first-crew` | set up a harvest crew |
| `tarn-reached`, `bay-reached` | on High Tarn / Whalebone Bay |
| `hull-started` | cut the first lock of the Marigold's hull |
| `ship-free`, `tarn-free`, `bay-free` | freed the ship / the plane / the whale |
| `coop-joined` | on a lake together with a friend |

Lists: the main list is coins earned; `thaw-time`, `thaw-time-tarn` and `thaw-time-bay` are the fastest thaw of each lake (only the lake's own player gets a time), `best-combo` the best trick combo, `catalogue` the number of kinds of finds taken out of the ice.

### Co-op rooms

The host's lake is the room's lake. When the host travels, everyone in the room comes along (the host sends the new lake to all); guests cannot travel themselves. Changes to a lake carry its seed (`w`), so a change made on a lake the room has just left is dropped.

Players in a room talk to each other through a small relay, a Cloudflare Worker with one Durable Object per room (`server/worker.ts`). It only passes messages on and stores nothing. It runs at `wss://thaw-rooms.levisager.workers.dev` and only accepts the game from playtoki.app (and from localhost while developing).

```bash
npm run rooms:dev      # the relay on this computer
npm run rooms:deploy   # put a changed relay on Cloudflare
```

On Cloudflare's free plan the relay is good for roughly 14 hours of four-player co-op per day.

## Publishing on Toki

Every push to `main` builds the game and puts it on Toki (`.github/workflows/toki.yml`). The game's page (title, texts, cover, screenshots, leaderboards, achievements) comes from `toki.json`; the cover and the screenshots it names are in `public/toki/`. A new `version` there is announced to players with its `update_title` and `notes`.

## Credits

Built with [three.js](https://threejs.org) (MIT). The typefaces are Barlow and Barlow Condensed by Jeremy Tribby (SIL Open Font License), bundled with the game. Nothing is loaded from other servers.
