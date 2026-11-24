import {
  Actor,
  BaseAlign,
  Canvas,
  Color,
  Fade,
  Font,
  FontStyle,
  FontUnit,
  Label,
  MoveToWithOptions,
  ParallelActions,
  Scene,
  TextAlign,
  vec,
  type SceneActivationContext,
  type Subscription,
} from 'excalibur';
import { sketchRect } from './render/sketch';
import { COLORS, CSS, easeOut, FONTS, REDUCED_MOTION, rgba } from './theme';

/** Points the camera at the middle of the screen, so world coordinates equal screen pixels. Returns the screen size. */
export function fit(scene: Scene) {
  const { width, height } = scene.engine.screen.resolution;
  scene.camera.pos = vec(width / 2, height / 2);
  return { width, height };
}

const measurer = document.createElement('canvas').getContext('2d');

/** Greedy word wrap; honours explicit newlines. */
export function wrap(
  c: CanvasRenderingContext2D,
  str: string,
  max: number
): string[] {
  const out: string[] = [];
  for (const para of str.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && c.measureText(next).width > max) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

export function label(
  scene: Scene,
  x: number,
  y: number,
  text: string,
  size = 28,
  font: 'display' | 'ui' = 'display',
  color: string = CSS.paper,
  maxWidth?: number,
  align: TextAlign = TextAlign.Center
): Label {
  // Wrap whole words ourselves: Excalibur's maxWidth breaks lines mid-word.
  if (measurer && maxWidth !== undefined) {
    measurer.font = `${font === 'display' ? '' : 'bold '}${size}px ${FONTS[font]}`;
    text = wrap(measurer, text, maxWidth).join('\n');
  }
  const l = new Label({
    text,
    pos: vec(x, y),
    color: Color.fromHex(color),
    font: new Font({
      family: FONTS[font],
      size,
      unit: FontUnit.Px,
      style: FontStyle.Normal,
      bold: font === 'ui', // the hand font has one weight; faux bold smears it
      textAlign: align,
      baseAlign: BaseAlign.Middle,
      lineHeight: size * 1.1,
      quality: 3,
    }),
  });
  scene.add(l);
  return l;
}

/** Hand-drawn box button: marker-filled for the main action, outlined for the rest. Presses with a quick squash. */
export function button(
  scene: Scene,
  x: number,
  y: number,
  text: string,
  onClick: () => void,
  primary = true
): Actor {
  const font = `bold 19px ${FONTS.ui}`;
  if (measurer) measurer.font = font;
  const tw = measurer?.measureText(text).width ?? text.length * 11;
  const w = Math.max(200, tw + 64);
  const h = 54;
  const pill = new Canvas({
    width: w,
    height: h,
    cache: true,
    smoothing: true,
    quality: Math.min(3, devicePixelRatio || 1),
    draw: (ctx) => {
      if (primary) {
        ctx.beginPath();
        ctx.roundRect(5, 5, w - 10, h - 10, 8);
        ctx.fillStyle = rgba(COLORS.gold);
        ctx.fill();
      }
      ctx.beginPath();
      sketchRect(ctx, 5, 5, w - 10, h - 10, text.length);
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgba(COLORS.ink, primary ? 1 : 0.7);
      ctx.stroke();
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = CSS.ink;
      ctx.fillText(text, w / 2, h / 2);
    },
  });
  const b = new Actor({ pos: vec(x, y), width: w, height: h });
  b.graphics.use(pill);
  let busy = false;
  b.on('pointerdown', () => {
    if (busy) return;
    busy = true;
    b.actions
      .scaleTo({ scale: vec(0.93, 0.93), duration: 70 })
      .scaleTo({ scale: vec(1, 1), duration: 70 })
      .callMethod(onClick);
  });
  scene.add(b);
  return b;
}

/** A scene laid out once in build(), rebuilt from scratch whenever the webview changes size (rotation, expanded view). */
export abstract class Screen<T = undefined> extends Scene<T> {
  private resize: Subscription | null = null;

  protected abstract build(width: number, height: number): void;

  override onActivate(_ctx: SceneActivationContext<T>): void {
    this.rebuild();
    this.enter();
    this.resize = this.engine.screen.events.on('resize', () => this.rebuild());
  }

  override onDeactivate(): void {
    this.resize?.close();
    this.resize = null;
  }

  /** Everything drifts up and fades in, top to bottom, a beat apart. */
  protected enter() {
    if (REDUCED_MOTION) return;
    // Busy screens (the leaderboard) squeeze the stagger so the whole sweep stays under 600ms.
    const step = Math.min(45, 600 / this.actors.length);
    [...this.actors]
      .sort((a, b) => a.pos.y - b.pos.y)
      .forEach((a, i) => {
        const pos = a.pos.clone();
        a.graphics.opacity = 0;
        a.pos = pos.add(vec(0, 14));
        a.actions
          .delay(i * step)
          .runAction(
            new ParallelActions([
              new Fade(a, 1, 260),
              new MoveToWithOptions(a, { pos, duration: 340, easing: easeOut }),
            ])
          );
      });
  }

  protected rebuild() {
    this.clear(false);
    const { width, height } = fit(this);
    this.build(width, height);
  }
}
