import { requestExpandedMode } from '@devvit/web/client';
import { dayKey } from '../shared/engine/rng.ts';
import { trackForDay } from '../shared/tracks.ts';

// Keep this file tiny: the splash shows in the feed, the game engine only loads in game.html.
const track = trackForDay(dayKey());
const song = document.getElementById('song');
if (song) {
  // Two unbreakable halves, so a narrow card wraps between title and artist, never mid-phrase.
  const title = document.createElement('span');
  title.textContent = `Today: ${track.title}`;
  const artist = document.createElement('span');
  artist.textContent = `by ${track.artist}`;
  song.replaceChildren(title, ' ', artist);
}
document
  .getElementById('start-button')
  ?.addEventListener('click', (e) => requestExpandedMode(e, 'game'));
