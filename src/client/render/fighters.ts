import { CHAR_HP } from '../../shared/engine/engine';
import { target, type Dir } from '../../shared/engine/links';
import { COLORS, easeOut, mix, progress, REDUCED_MOTION } from '../theme';
import { BOLT_MS, center, type Frame } from './frame';

const DIR_VEC: Record<Dir, [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

/**
 * Framed tiles with faces and arrow notches. `shown` holds smoothed on-screen positions so moves
 * glide; `glide` (0–1) is how far each one closes on its cell this frame.
 */
export function drawFighters(
  { fighters: f, fx, L, s, now, landT }: Frame,
  selected: number | null,
  shown: { x: number; y: number }[],
  glide: number
): void {
  const { cell } = L;
  const arrowsP = progress(now, s.arrowsMs + BOLT_MS, 280);

  s.positions.forEach((p, c) => {
    const goal = center(L, p);
    const cur = (shown[c] ??= { ...goal });
    cur.x += (goal.x - cur.x) * glide;
    cur.y += (goal.y - cur.y) * glide;
    if (Math.abs(goal.x - cur.x) + Math.abs(goal.y - cur.y) > cell * 2)
      Object.assign(cur, goal); // resized

    const hp = s.hp[c] ?? 0;
    const hurtP = progress(now, s.hurtMs[c] ?? -Infinity, 360);
    const healP = progress(now, s.healMs[c] ?? -Infinity, 500);
    const dead = s.dead === c;
    const lift = selected === c && !s.over ? 1 : 0;
    const shake =
      hurtP < 1 && !REDUCED_MOTION ? Math.sin(hurtP * 44) * (1 - hurtP) * 7 : 0;
    const size = cell * 0.74 * (1 + 0.06 * lift);
    const x = cur.x + shake;
    const y = cur.y - 4 * lift;
    const half = size / 2;
    const color = COLORS.fighters[c] ?? COLORS.paper;
    const body = mix(COLORS.ash, color, hp / CHAR_HP); // greyer with every hit; fully grey = gone

    f.fillStyle(body).fillRoundedRect(
      x - half,
      y - half,
      size,
      size,
      size * 0.2
    );
    f.lineStyle(
      lift ? 3.5 : 2.5,
      lift ? COLORS.gold : COLORS.ink
    ).strokeRoundedRect(x - half, y - half, size, size, size * 0.2);

    // Face: winces when hit, crosses out when gone.
    const ink = COLORS.ink;
    const ex = size * 0.16;
    const ey = y - size * 0.04;
    if (dead) {
      f.lineStyle(3, ink);
      for (const sx of [-1, 1]) {
        f.lineBetween(x + sx * ex - 5, ey - 5, x + sx * ex + 5, ey + 5);
        f.lineBetween(x + sx * ex - 5, ey + 5, x + sx * ex + 5, ey - 5);
      }
    } else if (hurtP < 1) {
      f.lineStyle(3, ink)
        .lineBetween(x - ex - 5, ey, x - ex + 5, ey)
        .lineBetween(x + ex - 5, ey, x + ex + 5, ey);
    } else {
      f.fillStyle(ink)
        .fillCircle(x - ex, ey, size * 0.055)
        .fillCircle(x + ex, ey, size * 0.055);
    }
    f.fillStyle(ink).fillRoundedRect(
      x - size * 0.09,
      y + size * 0.14,
      size * 0.18,
      size * 0.05,
      2
    );

    // Arrow highlights on the frame: a glowing bar along the edge and a notch pointing out.
    if (!dead) {
      for (const d of s.arrows[c] ?? []) {
        const [dx, dy] = DIR_VEC[d];
        const t = target(p, d);
        const live = t !== null && s.positions.includes(t);
        const k = easeOut(arrowsP);
        const len = size * 0.42 * k;
        const ax = x + dx * half;
        const ay = y + dy * half;
        const hue = live ? COLORS.gold : COLORS.paper;
        f.lineStyle(3.5, hue, 1).lineBetween(
          ax - (dy * len) / 2,
          ay - (dx * len) / 2,
          ax + (dy * len) / 2,
          ay + (dx * len) / 2
        );
        const tip = size * 0.13 * k;
        f.fillStyle(hue).fillTriangle(
          ax + dx * tip,
          ay + dy * tip,
          ax - dy * tip * 0.8,
          ay - dx * tip * 0.8,
          ax + dy * tip * 0.8,
          ay + dx * tip * 0.8
        );
      }
    }

    if (hurtP < 1)
      fx.fillStyle(COLORS.alarm, 0.55 * (1 - hurtP)).fillRoundedRect(
        x - half,
        y - half,
        size,
        size,
        size * 0.2
      );
    if (healP < 1)
      fx.lineStyle(4 * (1 - healP), COLORS.heart, 1 - healP).strokeCircle(
        x,
        y,
        size * (0.5 + 0.5 * easeOut(healP))
      );
    if (
      now >= landT &&
      progress(now, landT, 300) < 1 &&
      s.lastHit?.beams.some((bm) => bm.from === p)
    ) {
      fx.lineStyle(
        3,
        COLORS.gold,
        1 - progress(now, landT, 300)
      ).strokeRoundedRect(
        x - half - 4,
        y - half - 4,
        size + 8,
        size + 8,
        size * 0.22
      );
    }
  });
}
