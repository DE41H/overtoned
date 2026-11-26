import { CHAR_HP } from '../../shared/engine/engine.ts';
import { delta, target } from '../../shared/engine/formations.ts';
import { COLORS, easeOut, mix, progress, REDUCED_MOTION } from '../theme.ts';
import { BOLT_MS, center, type Frame } from './frame.ts';
import type { Pen } from './pen.ts';

/**
 * Framed tiles with faces and arrow notches. `shown` holds smoothed on-screen positions so moves
 * glide; `glide` (0–1) is how far each one closes on its cell this frame.
 */
export function drawFighters(
  { fighters: f, fx, L, s, now, pulse, landT }: Frame,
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
    // Squash and stretch: longer along the way it's gliding, thinner across it.
    const vx = REDUCED_MOTION
      ? 0
      : Math.min(1, Math.abs(goal.x - cur.x) / cell);
    const vy = REDUCED_MOTION
      ? 0
      : Math.min(1, Math.abs(goal.y - cur.y) / cell);
    const size = cell * 0.74 * (1 + 0.06 * lift);
    const w = size * (1 + 0.22 * vx - 0.12 * vy);
    const h = size * (1 + 0.22 * vy - 0.12 * vx);
    const bob = dead || REDUCED_MOTION ? 0 : 2 * pulse; // a small nod on the beat
    const x = cur.x + shake;
    const y = cur.y - 4 * lift - bob;
    const half = size / 2;
    const hw = w / 2;
    const hh = h / 2;
    const color = COLORS.fighters[c] ?? COLORS.paper;
    const body = mix(COLORS.ash, color, hp / CHAR_HP); // greyer with every hit; fully grey = gone

    f.fillStyle(body).fillRoundedRect(x - hw, y - hh, w, h, size * 0.2);
    f.lineStyle(
      lift ? 3.5 : 2.5,
      lift ? COLORS.gold : COLORS.ink
    ).strokeRoundedRect(x - hw, y - hh, w, h, size * 0.2);
    drawFace(f, x, y, size, {
      hp,
      dead,
      hurt: hurtP < 1,
      blink: (now + c * 1370) % 3900 < 130, // each fighter blinks on its own rhythm
      now,
    });

    // Arrow highlights on the frame: a glowing bar along the edge (or across the corner, for a
    // diagonal) and a notch pointing out.
    if (!dead) {
      for (const d of s.arrows[c] ?? []) {
        const [dy, dx] = delta(d);
        const diag = dx !== 0 && dy !== 0;
        const t = target(p, d);
        const live = t !== null && s.positions.includes(t);
        const k = easeOut(arrowsP);
        const len = size * (diag ? 0.26 : 0.42) * k;
        // Unit vector out of the tile, and the bar's direction across it.
        const ux = diag ? dx * Math.SQRT1_2 : dx;
        const uy = diag ? dy * Math.SQRT1_2 : dy;
        const inset = diag ? size * 0.2 * (1 - Math.SQRT1_2) : 0; // onto the rounded corner
        const ax = x + dx * (hw - inset);
        const ay = y + dy * (hh - inset);
        const hue = live ? COLORS.gold : COLORS.paper;
        f.lineStyle(3.5, hue, 1).lineBetween(
          ax - (uy * len) / 2,
          ay + (ux * len) / 2,
          ax + (uy * len) / 2,
          ay - (ux * len) / 2
        );
        const tip = size * 0.13 * k;
        f.fillStyle(hue).fillTriangle(
          ax + ux * tip,
          ay + uy * tip,
          ax - uy * tip * 0.8,
          ay + ux * tip * 0.8,
          ax + uy * tip * 0.8,
          ay - ux * tip * 0.8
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

type Mood = {
  hp: number;
  dead: boolean;
  hurt: boolean;
  blink: boolean;
  now: number;
};

/**
 * The face shows health at a glance: a smile at full HP, a worried wobble at 2, scared with a
 * sweat drop at 1, crossed out when gone. Winces for a moment on every hit.
 */
function drawFace(f: Pen, x: number, y: number, size: number, m: Mood): void {
  const ink = COLORS.ink;
  const ex = size * 0.16;
  const ey = y - size * 0.06;
  const er = size * 0.055;
  const my = y + size * 0.17;
  const mw = size * 0.13;
  f.lineStyle(Math.max(2, size * 0.035), ink);

  // Eyes
  if (m.dead) {
    const k = size * 0.06;
    for (const sx of [-1, 1]) {
      f.lineBetween(x + sx * ex - k, ey - k, x + sx * ex + k, ey + k);
      f.lineBetween(x + sx * ex - k, ey + k, x + sx * ex + k, ey - k);
    }
  } else if (m.hurt) {
    // squeezed shut: > <
    const k = size * 0.06;
    for (const sx of [-1, 1]) {
      f.lineBetween(x + sx * ex - sx * k, ey - k, x + sx * ex + sx * k, ey);
      f.lineBetween(x + sx * ex + sx * k, ey, x + sx * ex - sx * k, ey + k);
    }
  } else if (m.blink) {
    f.lineBetween(x - ex - er, ey, x - ex + er, ey);
    f.lineBetween(x + ex - er, ey, x + ex + er, ey);
  } else if (m.hp <= 1) {
    // wide, tiny pupils
    f.strokeCircle(x - ex, ey, er * 1.5).strokeCircle(x + ex, ey, er * 1.5);
    f.fillStyle(ink)
      .fillCircle(x - ex, ey, er * 0.5)
      .fillCircle(x + ex, ey, er * 0.5);
  } else {
    f.fillStyle(ink)
      .fillCircle(x - ex, ey, er)
      .fillCircle(x + ex, ey, er);
  }

  // Brows tilt up in the middle once hurt.
  if (!m.dead && m.hp < CHAR_HP) {
    const by = ey - size * 0.13;
    const tilt = size * (m.hp <= 1 ? 0.06 : 0.035);
    f.lineBetween(x - ex - er * 1.4, by + tilt, x - ex + er * 1.4, by - tilt);
    f.lineBetween(x + ex + er * 1.4, by + tilt, x + ex - er * 1.4, by - tilt);
  }

  // Mouth
  if (m.dead || m.hurt || m.hp <= 1) {
    f.strokeArc(x, my + size * 0.09, mw, -Math.PI * 0.8, -Math.PI * 0.2); // frown
  } else if (m.hp >= CHAR_HP) {
    f.strokeArc(x, my - size * 0.07, mw, Math.PI * 0.2, Math.PI * 0.8); // smile
  } else {
    // wavy, unsure
    const pts: [number, number][] = [];
    for (let i = 0; i <= 4; i++)
      pts.push([x - mw + (i * mw) / 2, my + (i % 2 ? -1 : 1) * size * 0.02]);
    f.strokePoints(pts);
  }

  // Sweat drop on the last life, sliding down the cheek.
  if (!m.dead && m.hp <= 1 && !REDUCED_MOTION) {
    const t = (m.now % 1400) / 1400;
    const dx = x + size * 0.32;
    const dy = y - size * 0.18 + t * size * 0.18;
    const r = size * 0.045;
    f.fillStyle(0x8fc9e8, 1 - t * 0.6);
    f.fillCircle(dx, dy, r).fillTriangle(
      dx - r,
      dy,
      dx + r,
      dy,
      dx,
      dy - r * 2.2
    );
  }
}
