# Overtoned

A daily battle on a 3×3 grid, set to the day's song. Your three fighters face one opponent: a living record.

## How to play

1. Tap **Play**, then tap anywhere to start the music.
2. Tap one of your fighters to select it. The empty squares next to it get gold corners.
3. Tap a gold square to move there. Your fighter stays selected, so you can keep moving it.
4. Each attack gives you a 5 second countdown on its red striped squares, then hits them. Every move you make takes half a second off the countdown, so plan your steps. Some attacks roll across the grid in waves, like Earthquake and Ripple. Every wave leaves at least 3 squares safe.
5. Each fighter has one or two arrows, shown as marks on its frame (diagonals point from the corners). Together they spell out a formation: when every arrow on all three fighters points at a teammate, you hit the record. After every hit, the arrows change to a new formation.
6. Each fighter has 5 HP. Getting hit turns its tile greyer; if any fighter turns fully grey, the run ends. Grab the occasional heart to heal.
7. Attacks come in 10 levels. The more moves you make, the harder the attacks that can appear. Survive the song and deal as much damage as you can.

There's a new song every day, and everyone plays the same attacks. Your best score goes on the daily leaderboard.

## Development

```bash
pnpm install
pnpm dev        # playtest on the dev subreddit
pnpm test:unit  # engine and track tests
```

Built with Devvit Web, Excalibur and Hono. The game rules are a pure, deterministic TypeScript engine (`src/shared/engine`); the server replays each run's inputs through it to compute the score, so the client never sends a score.

### Adding a daily song

1. Drop `public/audio/<id>.mp3` (mp3, since iOS Safari can't play Ogg).
2. Add a row to `TRACKS` in `src/shared/data/tracks.ts`: `day`, `id`, `title`, `artist`, `license`, `source`, `bpm`, `offsetMs`, `durationMs`.
3. Deploy. A day with no row replays the latest earlier song.
