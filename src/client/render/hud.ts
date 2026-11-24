import { LEVEL_MOVES, levelFor } from '../../shared/engine/engine';
import { COLORS, CSS } from '../theme';
import type { Frame } from './frame';

/**
 * Damage dealt on the left, attack level on the right, and a line filling toward the next level.
 * `bump` > 1 scales and gilds the level label just after a level-up.
 */
export function drawHud({ base: g, texts, L, s }: Frame, bump: number): void {
  const level = levelFor(s.moves);
  const from = LEVEL_MOVES[level - 1] ?? 0;
  const to = LEVEL_MOVES[level];
  const levelP = to === undefined ? 1 : (s.moves - from) / (to - from);
  const y = L.gy + L.size + 16;
  g.fillStyle(COLORS.velvet).fillRoundedRect(L.gx, y, L.size, 4, 2);
  if (levelP > 0)
    g.fillStyle(COLORS.gold, 0.8).fillRoundedRect(
      L.gx,
      y,
      Math.max(4, L.size * levelP),
      4,
      2
    );
  texts.text(`${s.score} dmg`, L.gx, L.hudY, {
    size: L.hudFont,
    font: 'display',
    oy: 0.5,
  });
  texts.text(`Level ${level}`, L.gx + L.size, L.hudY, {
    size: L.hudFont,
    font: 'display',
    color: bump > 1 ? CSS.gold : CSS.paper,
    ox: 1,
    oy: 0.5,
    scale: bump,
  });
}
