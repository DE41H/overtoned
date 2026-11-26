# Overtoned

> Dodge the countdown. Every move speeds it up.

A daily rhythm battle for Reddit. Three fighters, a 3×3 grid, and one living vinyl record that attacks to the beat of the day's song. Everyone gets the same song and the same attacks, so the leaderboard is fair.

## How to play

**Move.** Tap a fighter, then tap a gold-cornered square next to it. It stays selected so you can keep going. On touch screens you can also swipe.

**Dodge.** Red striped squares are about to be hit. Each attack counts down from 5 seconds, and **every move you make takes half a second off**. Waves roll across the grid, but at least 3 squares are always safe.

**Strike.** Each fighter has one or two arrows on its frame. Together they describe a formation. Stand so that **every arrow points at a teammate** and you hit the record. Then the arrows change.

**Survive.** Each fighter has 3 HP, and the run ends when any one falls. Grab the odd heart to heal. The more you move, the harder the attacks get (10 levels, 776 patterns).

Deal as much damage as you can before the song ends. New song every day. Not sure yet? Hit **Demo** on the menu for a short ghost run.

## Under the hood

- **Devvit Web** on a plain 2D canvas, **Hono** on the server, no game framework.
- A pure, deterministic engine in [`src/shared/engine`](src/shared/engine) runs the same on client and server. The server **replays your inputs** to score the run, so scores can't be faked.
- Attacks and hearts come from the UTC day seed and your move count. There are no hand-made charts.
- Everything is timed off the Web Audio clock, and gameplay is drawn as hand-inked strokes. The demo replays real inputs through the engine.

## Development

```bash
pnpm install
pnpm dev        # playtest on the dev subreddit
pnpm test:unit  # engine, server and client tests
pnpm deploy     # types + lint + tests, then upload
```

<details>
<summary><b>Adding a daily song</b></summary>

1. Drop the file in `public/audio/<id>.mp3`. It has to be mp3 because iOS Safari can't play Ogg.
2. Add a row to `TRACKS` in [`src/shared/data/tracks.ts`](src/shared/data/tracks.ts) with `day`, `id`, `title`, `artist`, `license`, `source`, `bpm`, `offsetMs` and `durationMs`.
3. Deploy. A day with no row replays the latest earlier song.

</details>

## Credits

- **Music:** [HoliznaCC0](https://freemusicarchive.org/music/holiznacc0) and [Komiku](https://freemusicarchive.org/music/Komiku), CC0 1.0, via Free Music Archive.
- **Font:** [Patrick Hand](public/fonts/PatrickHand-LICENSE.txt), SIL Open Font License.
- **Code:** [BSD-3-Clause](LICENSE.md).
