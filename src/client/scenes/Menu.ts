import { Actor, Canvas, vec } from 'excalibur';
import { trackForDay } from '../../shared/tracks';
import { session } from '../api';
import { COLORS, CSS, REDUCED_MOTION, rgba } from '../theme';
import { button, label, Screen } from '../ui';

export class Menu extends Screen {
  protected build(W: number, H: number) {
    const track = trackForDay(session.day);
    const compact = W < 360 || H < 640;
    // One centred stack: record, name, tagline, today's song, then the two buttons.
    const titleSize = compact ? 40 : 48;
    const best = session.best !== null;
    const rest =
      20 + titleSize + 12 + 40 + 28 + 26 + 22 + (best ? 24 : 0) + 36 + 122;
    // The record takes whatever height is left, so the buttons always fit.
    const r = Math.max(
      36,
      Math.min(W * 0.28, H * 0.15, (H - 48 - rest) / 2.5, 150)
    );
    const total = r * 2.5 + rest;
    let y = Math.max(16, (H - total) / 2);
    const record = new Actor({ pos: vec(W / 2, y + r * 1.25) });
    record.graphics.use(recordGraphic(r));
    // The one ambient motion on this screen: today's record turning.
    if (!REDUCED_MOTION) record.angularVelocity = (Math.PI * 2) / 6;
    this.add(record);
    y += r * 2.5 + 20;

    label(this, W / 2, y + titleSize / 2, 'Overtoned', titleSize);
    y += titleSize + 12;
    label(
      this,
      W / 2,
      y + 20,
      'Dodge the countdown.\nEvery move speeds it up.',
      15,
      'ui',
      CSS.muted
    );
    y += 40 + 28;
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
        `Your best today: ${session.best} damage`,
        15,
        'ui',
        CSS.gold
      );
      y += 24;
    }
    y += 36;
    button(
      this,
      W / 2,
      y + 27,
      'Play',
      () => void this.engine.goToScene('Battle')
    );
    button(
      this,
      W / 2,
      y + 27 + 68,
      'How to play',
      () => void this.engine.goToScene('Demo'),
      false
    );
  }
}

function recordGraphic(r: number) {
  const s = r * 2.5;
  const circle = (ctx: CanvasRenderingContext2D, k: number) => {
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, r * k, 0, Math.PI * 2);
  };
  return new Canvas({
    width: s,
    height: s,
    cache: true,
    smoothing: true,
    quality: Math.min(3, devicePixelRatio || 1),
    draw: (ctx) => {
      circle(ctx, 1.25);
      ctx.fillStyle = rgba(COLORS.gold, 0.08);
      ctx.fill();
      circle(ctx, 1);
      ctx.fillStyle = '#140b26';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(COLORS.velvetLine, 0.9);
      for (let k = 0.5; k < 0.97; k += 0.07) {
        circle(ctx, k);
        ctx.stroke();
      }
      ctx.lineWidth = 3;
      ctx.strokeStyle = rgba(COLORS.paper, 0.12);
      ctx.beginPath();
      ctx.arc(s / 2, s / 2, r * 0.8, -2.4, -1.7);
      ctx.stroke();
      circle(ctx, 0.42);
      ctx.fillStyle = rgba(COLORS.gold);
      ctx.fill();
      ctx.fillStyle = rgba(COLORS.ink);
      ctx.beginPath();
      ctx.arc(s / 2 + r * 0.33, s / 2, r * 0.04, 0, Math.PI * 2);
      ctx.fill();
      circle(ctx, 0.05);
      ctx.fill();
    },
  });
}
