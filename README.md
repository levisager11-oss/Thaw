# Thaw

A browser game for [Toki](https://playtoki.app). You skate across a huge frozen lake, sweep the snow away, look into the ice, cut out blocks and whatever is frozen in them, and haul it all to the buyer on your sled. Better tools reach deeper ice, crews and machines keep working while you skate, and deep in the middle a ship is waiting to be freed. Alone or with up to four players on one lake.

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

`promo/` holds the cover picture, screenshots and a short clip (`thaw-promo.mp4`), all taken from the game itself.

## Develop

```bash
npm install
npm run dev        # the game on http://localhost:5173
npm test           # the rules, the world, saving, co-op messages, the interface helpers
npm run typecheck
npm run build      # the finished game in dist/
```

- `src/core/`: the rules without any drawing: the lake (`world.ts`), skating, cutting, selling, stations and the ending (`sim.ts`), saving (`state.ts`), prices and balance (`config.ts`), the story (`story.ts`).
- `src/render/`: the picture (three.js): the ice shader (`ice.ts`), the sky with the aurora (`sky.ts`), everything under the ice (`under.ts`), the skate trails (`trails.ts`), the models (`models/`), and the camera (`view.ts`).
- `src/ui/`: the interface (plain DOM and CSS).
- `src/audio/`: all sound and music, made in the browser with WebAudio. `src/audio/audio.ts` is the one place to swap in recorded tracks later.
- `src/net/` and `server/`: co-op.
- `dev.html` shows only the ice, with the time of day and the camera in the address (`?t=0.7&q=high`).
- `star-dev.html` shows a fallen star in front of the camera (`?q=medium&d=120`). With `&bad=sqrt` its shaft of light puts out broken numbers on purpose: the picture must stay, not turn black or white.

### Co-op rooms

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
