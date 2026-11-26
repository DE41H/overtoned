You are writing a Devvit web application that will be executed on Reddit.com.

## Tech Stack

- **Frontend**: plain 2D canvas (no game framework; `src/client/app.ts` runs the loop, input and scenes), Web Audio, Vite
- **Backend**: Node.js serverless environment (Devvit), Hono
- **Communication**: plain `fetch` with shared types in `src/shared/api.ts`

## Layout & Architecture

- `/src/server`: **Backend Code**. This runs in a secure, serverless environment.
  - `routes/api.ts`: Game endpoints.
  - `index.ts`: Main server entry point (Hono app).
  - Access `redis`, `reddit`, and `context` here via `@devvit/web/server`.
- `/src/client`: **Frontend Code**. This is executed inside of an iFrame on reddit.com
  - To add an entrypoint, create a HTML file and add to the mapping inside of `devvit.json`
  - Entrypoints:
    - `game.html`: The game entry point (Expanded View).
    - `splash.html`: The tiny feed entry point (no game engine) (Inline View). This will be shown in the reddit.com feed. Please keep it fast and keep heavy dependencies inside of `game.html`
- `/src/shared`: **Shared Code**. Code to share between the client and server
  - `data/`: hand-edited content, one row per line: `attacks.ts` (the 776 attacks), `formations.ts` (the 120 ways 3 fighters can stand touching; arrows are derived from them), `tracks.ts` (one song per day)
  - `engine/`: `engine.ts` (rules, countdowns, levels), `attacks.ts` (loads and checks `data/attacks.ts`), `formations.ts` (arrows; loads `data/formations.ts`), `rng.ts`
  - `tracks.ts`: `Track` type and `trackForDay`
  - `inputs.ts`: packs a run's inputs into one integer each for `/api/submit`
  - `api.ts`: request/response types for the endpoints
- `/src/client` details: `app.ts` (canvas, frame loop, pointer input, scene switching, shake), `scenes/` (Boot, Menu, Demo, Battle, Results, Leaderboard), `render/` (battle drawing, one file per part: `view.ts` runs the frame, `pen.ts` records draw calls into a reused command buffer, `frame.ts` layout + shared frame data; no rules), `ui.ts` (labels, buttons, screens), `theme.ts` (colours, fonts, easing), `clock.ts` (the one AudioContext: audio clock, calibration, song loading and playback), `smooth.ts` (eases the coarse audio clock onto `performance.now()` so frames advance evenly), `api.ts` (server calls), `demo-inputs.json` (the scripted ghost run: its own fixed chart, inputs, captions)
- `/src/server` details: `routes/` (`api.ts`, `menu.ts`, `triggers.ts`), `core/post.ts` (creates the game post)
- `/tests`: unit tests (node:test), mirroring `src/`: `shared/` (engine, formations, attacks, rng, inputs, tracks, the demo script), `server/` (routes against in-memory redis/reddit stand-ins), `client/` (pure helpers and render smoke tests; `browser.ts` stubs the browser globals they need). Type-checked by `tests/tsconfig.json` and linted.
- `/public`: copied as-is into the client build. `public/audio/<id>.mp3` holds one file per daily song; `public/fonts/` holds the bundled font.
- Root config (`package.json`, `devvit.json`, `tsconfig*.json`, `vite.config.ts`, `eslint.config.js`) stays in the root so the tools find it without flags.

## Frontend

### Rules

- Instead of `window.location` or `window.assign`, use `navigateTo` from `@devvit/web/client`

### Limitations

- `window.alert`: Use `showToast` or `showForm` from `@devvit/web/client`
- File downloads: Use clipboard API with `showToast` to confirm
- Geolocation, camera, microphone, and notifications web APIs: No alternatives
- Inline script tags inside of `html` files: Use a script tag and separate js/ts file

## Commands

- `pnpm test:types`: Check typescript types
- `pnpm lint`: Check the linter
- `pnpm test:unit`: Run unit tests in `tests/` (node:test; `pnpm deploy` runs it too)

## Project rules

- All game rules live in `src/shared/engine`. It must not import Devvit or browser APIs.
- Client scenes only render engine state; they never decide hits, links or score.
- The engine is pure: `step(chart, state, inputs, end)` returns the state after the next event and never mutates the one it was given; `advance()` loops it, `simulate()` is `advance()` from `start()`. The client keeps one `Run` (a thin holder of the latest state and the moves) per battle and advances it each frame (never replay from zero); the server uses `simulate()`, and the tests check the two agree.
- Time gameplay with the audio clock (`src/client/clock.ts`), never the engine's frame time/`elapsed`.
- The server recomputes scores by replaying inputs; never accept a score from the client.
- Attacks are generated in `src/shared/engine` because the server needs the same ones to replay submitted inputs.
- Audio is `.mp3`: iOS Safari can't play Ogg.
- Shakes and flashes are skipped when the OS asks for reduced motion.

## Game design

A daily battle on a 3×3 grid, set to the day's song. You control 3 fighters; the opponent sits on top: a living record. Hook: "Dodge the countdown. Every move speeds it up."

- **Controls:** tap a fighter to select it; the empty squares next to it get gold corner brackets. Tap one to move there. The fighter stays selected so you can keep moving it; tap it again (or any other square) to drop it. On touch screens you can also swipe a fighter one square in any direction.
- **Attacks** run one at a time. Each starts a 5 s countdown on its target squares (red hatching that thickens, a frame closing in, the seconds left), then lands. Each wave's targets are fired from the record as red notes that fly to the squares, and the record glares as the wave is about to land. Every move takes 0.5 s off the running countdown (`MOVE_COST_MS`), and enough moves make it land immediately. Later waves of the same attack count down from the pattern's gap (2.5 s or 1.5 s). The pattern's name and wave number show bottom-left under the grid, the score bottom-right; the next wave shows as a faint outline.
- **Levels:** 776 attacks in `data/attacks.ts`, each tagged with a level (1–10, one per `LEVEL_MOVES` entry); originally generated and sorted by difficulty (squares per wave; each later wave weighted by the squares it newly threatens and its speed) into levels of 100 (seeded random "Rain" filler has since been removed, so levels hold 60–100). Families: one-wave strikes of 1–6 squares (Spark, Scatter, Line, Cross, Barrage…), Chase, Spin, Orbit, Snake, Swap, Squeeze, Checker, Earthquake, Landslide, Ripple, Implode, Bloom and Wilt. Strikes of 4–6 squares appear once per rotation/reflection. Every wave hits at most 6 squares, so at least 3 are always safe.
- Levels unlock by total moves (`LEVEL_MOVES`: 0, 10, 22, 36, 52, 70, 92, 118, 148, 184). Each attack picks one of the four highest unlocked levels, then a random pattern in it, from the day seed, so the same moves give everyone the same attacks.
- **HP is per fighter (3 each).** Each hit greys that fighter's tile and changes its face (smile → worried → scared with a sweat drop → crossed out); the run is lost as soon as any one fighter falls.
- **The record never runs out.** Score is the total link damage dealt; the run ends when a fighter falls or the song ends.
- **Hearts:** on any beat there is a 0.5% chance a heart appears on a random square. A fighter that reaches it heals 1 (capped at full).

### Arrow links

- Arrows point at any of the 8 neighbours (diagonals too). An arrow links when the cell it points at holds another of your fighters; a linked arrow glows gold.
- The arrows always describe one formation: a way the 3 fighters can stand touching each other (8-way) somewhere on the grid. Each fighter points at every teammate it touches in that formation, so arrows come in interlocking pairs (A→B and B→A) and each fighter has 1 or 2. `data/formations.ts` lists all 120.
- The record is hit for 3 (`LINK_DAMAGE`) only when every arrow of all 3 fighters links at once. Checked after every move; the hit lands immediately.
- After every successful attack the arrows reroll to a random formation the fighters aren't already standing in, so the same link can't be farmed.
- Fighters still move orthogonally only (`MOVES`); only arrows use diagonals.
- Tuning lives in `src/shared/engine/engine.ts`.
- This borrows Arrowmancer's arrow-matching idea. Keep distance: own art, own names, and the move-cost countdown stays the headline.

### Visual design

A sketchbook page, OMORI-style: black pen lines on off-white paper, muted pastels, no glows or shadows. The opponent is a living vinyl record (spins with the song, pulses on the beat, winces when hit); it is the one bold element, everything else stays quiet.

- Palette (`src/client/theme.ts`): page `#F3EFE6`, ink `#1C1A1F` (lines, text, faces), tiles `#E7E1D4`, marker yellow `#D29B1C` (selection, your attacks), fighters peach `#F0A37A` / mint `#7CC4B0` / periwinkle `#9FB1E6`, alarm `#D6453D` (incoming), ash `#BAB4AA` (no HP).
- Every stroke goes through `render/sketch.ts` (via `Pen`): lines bow and overshoot, circles wobble, each traced twice. Wobble is seeded per stroke so lines don't boil.
- Type: Patrick Hand (OFL, in `public/fonts/`), a handwritten face, for titles and numbers; the system UI font for small text and buttons.
- Fighters are framed tiles; each arrow is a glowing bar plus a notch on that edge of the frame (on the corner for a diagonal).
- All gameplay animation is computed from the audio clock and event times in engine state, so the demo and replays animate identically.

### First-run demo

- Everyone lands on the menu; the demo plays only when picked there ("Demo"): a ghost run showing dodging, a link, the countdown speeding up, a wave attack and a heart.
- A **Skip** button is always visible. Keep it under ~20 seconds with one caption per idea.
- It replays recorded inputs through the real engine (not a video), so it always matches the rules.
- It pauses at each idea with a speech bubble pointing at the square, fighter or record (tap to continue). Inputs with `say` in `demo-inputs.json` wait for the player to tap the fighter, then the gold square, themselves.

### Daily loop

- One song per day, the same for everyone (see "Adding a daily song" in README.md). A day with no row replays the latest earlier one.
- Attacks are picked during the run from the UTC day seed and the player's move count; hearts come from the song's BPM and the seed (`makeChart`). Arrows, attacks and hearts each draw from their own stream, seeded by hashing the day with the stream's name (`seedFor` in `rng.ts`), so no stream repeats another day's. No hand-made chart.
- Daily leaderboard (Redis sorted set, resets with each song) + streaks (Redis hashes). End-of-run card: score, rank, streak.

## Hackathon (Reddit Game of the Day)

- **Deadline:** Dec 8, 2026, 6:00pm PT (Dec 9, 7:30am IST). Judging Dec 9–16, winners ~Dec 17.
- **Judged on** (equal weight): delightful UX, polish, Reddit-y, daily content. Quick onboarding with hints, not walls of text; clear visual identity; no clutter during play; fair, well-tuned daily content. AI use shouldn't be obvious.
- **Deliverables:**
  - [ ] App on Devvit, kept private (don't publish)
  - [ ] App listing link: `developers.reddit.com/apps/{app-name}`
  - [ ] Public test subreddit + self-explanatory demo post running the game
  - [x] `README.md` in app root: what it is + how to play
  - [ ] Text description on Devpost
  - [ ] Optional: <1 min demo video, public repo, feedback survey
- **Name:** Overtoned (Devvit slug `play-overtoned`, dev subreddit `r/play_overtoned_dev`).
- **Open questions:** how the 3 fighters differ (if at all), scoring formula (damage, accuracy, speed tier, survival time?).
- **Stretch:** shareable Wordle-style result comment; streak flair, snoovatar integration, Devvit journey events.

## Code Style

- Prefer type aliases over interfaces when writing typescript
- Prefer named exports over default exports
- Never cast typescript types

## Global Rules

- You may find code that references blocks or `@devvit/public-api` while building a feature. Do NOT use this code as this project is configured to use Devvit web only.
- Whenever you add an endpoint for a new menu item action, ensure that you've added the corresponding mapping to `devvit.json` so that it is properly registered

Docs: https://developers.reddit.com/docs/llms.txt.
