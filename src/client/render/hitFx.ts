import { COLORS, CSS, easeOut, progress } from '../theme.ts';
import { BEAM_MS, BOLT_MS, center, type Frame } from './frame.ts';

/** Link attack: beams between teammates, bolts flying to the record, a damage pop and a burst. */
export function drawHitFx({ fx, texts, L, s, now }: Frame): void {
  const hit = s.lastHit;
  if (!hit || now - hit.timeMs > 1400) return;
  const t = now - hit.timeMs;
  const beamP = Math.min(1, t / BEAM_MS);
  const fade = 1 - progress(now, hit.timeMs + BEAM_MS, 420);
  hit.beams.forEach((bm, i) => {
    const a = center(L, bm.from);
    const z = center(L, bm.to);
    const ex = a.x + (z.x - a.x) * easeOut(beamP);
    const ey = a.y + (z.y - a.y) * easeOut(beamP);
    fx.lineStyle(3, COLORS.ink, fade).lineBetween(a.x, a.y, ex, ey);
    // Bolt from the middle of the beam up into the record, with a short trail.
    const bt = (t - BEAM_MS * 0.6 - i * 30) / (BOLT_MS - BEAM_MS * 0.6);
    if (bt > 0 && bt < 1) {
      const mx = (a.x + z.x) / 2;
      const my = (a.y + z.y) / 2;
      const e = bt * bt;
      const bx = mx + (L.rx - mx) * e;
      const by = my + (L.ry - my) * e - Math.sin(bt * Math.PI) * L.cell * 0.4;
      fx.fillStyle(COLORS.gold).fillCircle(bx, by, 6);
      fx.lineStyle(2, COLORS.ink).strokeCircle(bx, by, 6);
    }
  });

  const landP = progress(now, hit.timeMs + BOLT_MS, 520);
  if (now >= hit.timeMs + BOLT_MS && landP < 1) {
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2 + hit.timeMs;
      const d = L.r * (0.9 + 0.8 * easeOut(landP));
      fx.fillStyle(k % 2 ? COLORS.gold : COLORS.paper, 1 - landP).fillCircle(
        L.rx + Math.cos(ang) * d,
        L.ry + Math.sin(ang) * d,
        5 * (1 - landP) + 1
      );
    }
  }
  const popP = progress(now, hit.timeMs + BOLT_MS, 900);
  const shown = now >= hit.timeMs + BOLT_MS && popP < 1;
  const overshoot = popP < 0.2 ? 0.6 + 2 * popP : 1;
  if (shown)
    texts.text(
      `−${hit.damage}`,
      L.rx + L.r * 1.25,
      L.ry - L.r * 0.4 - 30 * easeOut(popP),
      {
        size: 44,
        font: 'display',
        color: CSS.gold,
        ox: 0.5,
        oy: 0.5,
        stroke: 6,
        scale: overshoot,
        alpha: 1 - popP ** 3,
      }
    );
}
