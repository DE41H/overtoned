import { ENEMY_HP } from '../../shared/engine/engine';
import { COLORS, CSS, easeOut, progress, REDUCED_MOTION } from '../theme';
import type { Frame } from './frame';

/** The opponent: a record that spins with the song, pulses on the beat and flinches when hit. */
export function drawRecord({
  base: g,
  texts,
  L,
  s,
  now,
  pulse,
  landT,
}: Frame): void {
  const hitP = progress(now, landT, 420);
  const hurt = now >= landT && hitP < 1;
  const shake =
    hurt && !REDUCED_MOTION ? Math.sin(hitP * 50) * (1 - hitP) * 8 : 0;
  const x = L.rx + shake;
  const y = L.ry;
  const r = L.r * (1 + 0.035 * pulse) * (hurt ? 1 - 0.06 * (1 - hitP) : 1);
  const spin = (Math.max(0, now) / 1000) * Math.PI * 1.1;
  const beaten = s.enemyHp <= 0;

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
  g.fillStyle(beaten ? COLORS.ash : COLORS.gold).fillCircle(x, y, lr);
  g.fillStyle(COLORS.ink);
  const ey = y - lr * 0.12;
  const ex = lr * 0.32;
  if (hurt || beaten) {
    g.lineStyle(3, COLORS.ink).lineBetween(
      x - ex - 5,
      ey - 2,
      x - ex + 5,
      ey + 2
    );
    g.lineBetween(x + ex + 5, ey - 2, x + ex - 5, ey + 2);
  } else {
    g.fillCircle(x - ex, ey, lr * 0.11).fillCircle(x + ex, ey, lr * 0.11);
  }
  // Mouth: a flat line, or a gasp when hit.
  if (hurt) g.fillCircle(x, y + lr * 0.34, lr * 0.15);
  else g.fillRoundedRect(x - lr * 0.2, y + lr * 0.3, lr * 0.4, lr * 0.09, 2);
  if (hurt && !REDUCED_MOTION)
    g.fillStyle(COLORS.bg, 0.6 * (1 - hitP)).fillCircle(x, y, r);

  // HP bar, with a pale ghost of the latest damage draining away.
  const w = L.size;
  const bx = L.gx;
  const frac = s.enemyHp / ENEMY_HP;
  const ghost =
    s.lastHit && now >= landT
      ? (s.lastHit.damage / ENEMY_HP) * (1 - easeOut(progress(now, landT, 600)))
      : 0;
  const shownFrac =
    now < landT && s.lastHit ? frac + s.lastHit.damage / ENEMY_HP : frac;
  g.fillStyle(COLORS.velvet).fillRoundedRect(bx, L.hpY, w, 8, 4);
  g.fillStyle(COLORS.ink, 0.25).fillRoundedRect(
    bx,
    L.hpY,
    Math.min(1, frac + ghost) * w,
    8,
    4
  );
  g.fillStyle(COLORS.gold).fillRoundedRect(
    bx,
    L.hpY,
    Math.max(0.0001, Math.min(1, shownFrac)) * w,
    8,
    4
  );
  g.lineStyle(1.5, COLORS.ink, 0.8).strokeRoundedRect(bx, L.hpY, w, 8, 4);
  texts.text(
    `${Math.min(ENEMY_HP, Math.round(shownFrac * ENEMY_HP))} / ${ENEMY_HP}`,
    bx + w,
    L.hpY + 12,
    { size: 13, font: 'ui', color: CSS.muted, ox: 1 }
  );
}
