import { CSS, easeOut, progress } from '../theme.ts';
import type { Frame } from './frame.ts';

/**
 * Under the grid: the running attack's name on the left (slides in when a new one starts, `nameMs`)
 * and the score on the right, which ticks up and swells when the bolts land.
 */
export function drawHud(
  { texts, L, s, now, pulse, landT }: Frame,
  nameMs: number
): void {
  const size = L.hudFont;
  const run = s.over ? null : s.attack;
  if (run) {
    const waves = run.pattern.steps.length;
    const p = easeOut(progress(now, nameMs, 320));
    texts.text(
      `${run.pattern.name}${waves > 1 ? `  ${run.step + 1}/${waves}` : ''}`,
      L.gx - 14 * (1 - p),
      L.hudY,
      {
        size,
        font: 'display',
        color: CSS.alarm,
        oy: 0.5,
        alpha: p * (0.75 + 0.25 * pulse),
      }
    );
  }
  const hit = s.lastHit;
  const pending = hit && now < landT ? hit.damage : 0;
  const bump = hit && now >= landT ? 1 - progress(now, landT, 400) : 0;
  texts.text(`Score: ${s.score - pending}`, L.gx + L.size, L.hudY, {
    size,
    font: 'display',
    color: bump > 0 ? CSS.gold : CSS.paper,
    ox: 1,
    oy: 0.5,
    scale: 1 + 0.3 * easeOut(bump),
  });
}
