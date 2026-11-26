import { COLORS, progress, REDUCED_MOTION } from '../theme.ts';
import { waveStart, type Frame } from './frame.ts';

/** The opponent: a record that spins with the song, pulses on the beat and flinches when hit. */
export function drawRecord({ base: g, L, s, now, pulse, landT }: Frame): void {
  const hitP = progress(now, landT, 420);
  const hurt = now >= landT && hitP < 1;
  const shake =
    hurt && !REDUCED_MOTION ? Math.sin(hitP * 50) * (1 - hitP) * 8 : 0;
  const x = L.rx + shake;
  const y = L.ry;
  const fireP = s.attack && !s.over ? progress(now, waveStart(s), 260) : 1;
  const r =
    L.r *
    (1 + 0.035 * pulse + 0.08 * (1 - fireP)) * // swells as it fires a wave
    (hurt ? 1 - 0.06 * (1 - hitP) : 1);
  // Glares as the running wave is about to land.
  const glare = !hurt && !s.over && !!s.attack && s.attack.dueMs - now < 1000;
  const spin = (Math.max(0, now) / 1000) * Math.PI * 1.1;

  g.fillStyle(COLORS.ink).fillCircle(x, y, r);
  for (let k = 0.5; k < 0.97; k += 0.07)
    g.lineStyle(1, COLORS.velvetLine, 0.9).strokeCircle(x, y, r * k);
  // Light catching the grooves stays put while the disc turns underneath.
  g.lineStyle(3, COLORS.bg, 0.2);
  g.strokeArc(x, y, r * 0.8, -2.4, -1.7);
  g.strokeArc(x, y, r * 0.8, 0.74, 1.44);
  // A bright scratch on the grooves shows the spin; the label's face stays upright.
  g.lineStyle(3, COLORS.gold, 0.7);
  g.strokeArc(x, y, r * 0.66, spin, spin + 0.5);
  const lr = r * 0.42;
  g.fillStyle(COLORS.gold).fillCircle(x, y, lr);
  g.fillStyle(COLORS.ink);
  const ey = y - lr * 0.12;
  const ex = lr * 0.32;
  if (hurt) {
    g.lineStyle(3, COLORS.ink).lineBetween(
      x - ex - 5,
      ey - 2,
      x - ex + 5,
      ey + 2
    );
    g.lineBetween(x + ex + 5, ey - 2, x + ex - 5, ey + 2);
  } else {
    g.fillCircle(x - ex, ey, lr * 0.11).fillCircle(x + ex, ey, lr * 0.11);
    if (glare) {
      g.lineStyle(3, COLORS.ink);
      g.lineBetween(
        x - ex - lr * 0.18,
        ey - lr * 0.3,
        x - ex + lr * 0.14,
        ey - lr * 0.16
      );
      g.lineBetween(
        x + ex + lr * 0.18,
        ey - lr * 0.3,
        x + ex - lr * 0.14,
        ey - lr * 0.16
      );
    }
  }
  // Mouth: a flat line, or a gasp when hit.
  if (hurt) g.fillCircle(x, y + lr * 0.34, lr * 0.15);
  else g.fillRoundedRect(x - lr * 0.2, y + lr * 0.3, lr * 0.4, lr * 0.09, 2);
  if (hurt && !REDUCED_MOTION)
    g.fillStyle(COLORS.bg, 0.6 * (1 - hitP)).fillCircle(x, y, r);
}
