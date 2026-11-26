import { go } from '../app.ts';
import { trackForDay } from '../../shared/tracks.ts';
import { session } from '../api.ts';
import { COLORS, CSS, REDUCED_MOTION, rgba } from '../theme.ts';
import { button, label, Screen } from '../ui.ts';

export class Menu extends Screen {
  override still(now: number): boolean {
    return REDUCED_MOTION && super.still(now); // otherwise the record never stops turning
  }

  protected build(W: number, H: number) {
    const track = trackForDay(session.day);
    const compact = W < 360 || H < 640;
    // One centred stack: record, name, tagline, today's song, then the two buttons.
    const titleSize = compact ? 40 : 48;
    const best = session.best !== null;
    const rest =
      20 + titleSize + 12 + 20 + 28 + 26 + 22 + (best ? 24 : 0) + 36 + 122;
    // The record takes whatever height is left, so the buttons always fit.
    const r = Math.max(
      36,
      Math.min(W * 0.28, H * 0.15, (H - 48 - rest) / 2.5, 150)
    );
    const total = r * 2.5 + rest;
    let y = Math.max(16, (H - total) / 2);
    const sprite = recordSprite(r);
    this.items.push({
      x: W / 2,
      y: y + r * 1.25,
      w: 0,
      h: 0,
      alpha: 1,
      paint: (c, now) => {
        // The one ambient motion on this screen: today's record turning.
        if (!REDUCED_MOTION) c.rotate(((now / 1000) * Math.PI * 2) / 6);
        c.drawImage(sprite, -r, -r, r * 2, r * 2);
      },
    });
    y += r * 2.5 + 20;

    label(this, W / 2, y + titleSize / 2, 'Overtoned', titleSize);
    y += titleSize + 12;
    label(this, W / 2, y + 10, 'Survive the song.', 15, 'ui', CSS.muted);
    y += 20 + 28;
    label(
      this,
      W / 2,
      y + 13,
      `Today: ${track.title}`,
      22,
      'display',
      CSS.paper,
      W - 32
    );
    y += 26;
    label(this, W / 2, y + 11, track.artist, 14, 'ui', CSS.muted);
    y += 22;
    if (best) {
      label(
        this,
        W / 2,
        y + 12,
        `Your best: ${session.best}`,
        15,
        'ui',
        CSS.gold
      );
      y += 24;
    }
    y += 36;
    button(this, W / 2, y + 27, 'Play', () => go('Battle'));
    button(this, W / 2, y + 27 + 68, 'Demo', () => go('Demo'), false);
  }
}

/** The record drawn once into a bitmap at screen resolution, so each frame only rotates an image. */
function recordSprite(r: number): HTMLCanvasElement {
  const k = Math.min(2, devicePixelRatio || 1);
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = Math.ceil(r * 2 * k) + 2;
  const c = sprite.getContext('2d');
  if (c) {
    c.translate(sprite.width / 2, sprite.height / 2);
    c.scale(k, k);
    drawRecord(c, r);
  }
  return sprite;
}

/** Today's record, centred on the origin. */
function drawRecord(ctx: CanvasRenderingContext2D, r: number) {
  const circle = (c: CanvasRenderingContext2D, k: number) => {
    c.beginPath();
    c.arc(0, 0, r * k, 0, Math.PI * 2);
  };
  circle(ctx, 1);
  ctx.fillStyle = rgba(COLORS.ink);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = rgba(COLORS.velvetLine, 0.9);
  for (let k = 0.5; k < 0.97; k += 0.07) {
    circle(ctx, k);
    ctx.stroke();
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = rgba(COLORS.bg, 0.2);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.8, -2.4, -1.7);
  ctx.stroke();
  circle(ctx, 0.42);
  ctx.fillStyle = rgba(COLORS.gold);
  ctx.fill();
  ctx.fillStyle = rgba(COLORS.ink);
  ctx.beginPath();
  ctx.arc(r * 0.33, 0, r * 0.04, 0, Math.PI * 2);
  ctx.fill();
  circle(ctx, 0.05);
  ctx.fill();
}
