import { context, texts } from './browser.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { screen, type Touch } from '../../src/client/app.ts';
import {
  button,
  drawItems,
  label,
  pressAt,
  Screen,
  settled,
  wrap,
  type Layer,
} from '../../src/client/ui.ts';

const touch = (x: number, y: number, at = 0): Touch => ({ x, y, at, id: 1 });

test('wrap breaks between words within the width and keeps explicit newlines', () => {
  const { c } = context();
  c.font = '10px x'; // the fake measures 5 px per character
  assert.deepEqual(wrap(c, 'aaa bbb ccc', 40), ['aaa bbb', 'ccc']);
  assert.deepEqual(wrap(c, 'one\ntwo three', 1000), ['one', 'two three']);
  // a word longer than the line gets a line of its own rather than being cut
  assert.deepEqual(wrap(c, 'a verylongword b', 20), ['a', 'verylongword', 'b']);
});

test('label centres its lines on y and measures only when the text changes', () => {
  const layer: Layer = { items: [] };
  const l = label(layer, 100, 50, 'aaa bbb ccc', 10, 'display', '#000', 40);
  assert.equal(layer.items.length, 1);
  const { c, calls } = context();
  drawItems(c, layer.items, 1000);
  const drawn = calls().filter((k) => k.name === 'fillText');
  assert.deepEqual(
    drawn.map((k) => k.args[0]),
    ['aaa bbb', 'ccc']
  );
  // two lines 11 px apart, centred on the label's origin
  assert.deepEqual(
    drawn.map((k) => k.args[2]),
    [-5.5, 5.5]
  );
  const measured = () => calls().filter((k) => k.name === 'measureText').length;
  const before = measured();
  drawItems(c, layer.items, 1016);
  assert.equal(measured(), before, 're-measured unchanged text');
  l.text = 'zz yy';
  drawItems(c, layer.items, 1032);
  assert.ok(measured() > before);
  assert.equal(texts(calls()).at(-1), 'zz yy');
});

test('a button fires once, after its squash, and forgives a slightly-off finger', () => {
  const layer: Layer = { items: [] };
  let clicks = 0;
  const b = button(layer, 200, 300, 'Play', () => clicks++);
  assert.equal(b.w, 200); // never narrower than 200
  pressAt(layer.items, touch(200 + 100 + 8, 300, 1000)); // 8 px past the right edge
  assert.equal(b.pressedAt, 1000);
  const { c } = context();
  drawItems(c, layer.items, 1100);
  assert.equal(clicks, 0, 'clicked before the squash finished');
  drawItems(c, layer.items, 1140);
  assert.equal(clicks, 1);
  pressAt(layer.items, touch(200, 300, 1200));
  drawItems(c, layer.items, 1500);
  assert.equal(clicks, 1, 'a pressed button fired twice');
});

test('pressAt ignores touches well outside and picks the nearer of two buttons', () => {
  const layer: Layer = { items: [] };
  const hits: string[] = [];
  const top = button(layer, 200, 100, 'Top', () => hits.push('top'));
  const bottom = button(layer, 200, 164, 'Bottom', () => hits.push('bottom'));
  pressAt(layer.items, touch(200, 400));
  pressAt(layer.items, touch(200 + 100 + 20, 100)); // 20 px past the edge
  assert.equal(top.pressedAt ?? bottom.pressedAt, undefined);
  // 134 is within both buttons' 10 px slop (centres 64 px apart, 54 px tall), nearer Bottom's edge
  pressAt(layer.items, touch(200, 134));
  assert.equal(top.pressedAt, undefined);
  assert.equal(bottom.pressedAt, 0);
});

test('settled is false while anything drifts in or a click is pending', () => {
  const layer: Layer = { items: [] };
  const b = button(layer, 0, 0, 'Go', () => {});
  assert.ok(settled(layer.items, 0));
  b.shownAt = 1000;
  assert.ok(!settled(layer.items, 1200));
  assert.ok(settled(layer.items, 1400));
  pressAt(layer.items, touch(0, 0, 2000));
  assert.ok(!settled(layer.items, 2100));
  drawItems(context().c, layer.items, 2150); // fires the click
  assert.ok(settled(layer.items, 2200));
});

test('drawItems fades items in from below and multiplies their alpha', () => {
  const layer: Layer = { items: [] };
  const l = label(layer, 0, 100, 'hi');
  l.shownAt = 1000;
  l.alpha = 0.5;
  const { c, calls } = context();
  drawItems(c, layer.items, 1000);
  assert.equal(texts(calls()).length, 0, 'drew an item at zero opacity');
  drawItems(c, layer.items, 1130);
  const half = calls().find((k) => k.name === 'fillText');
  assert.ok(half && half.alpha > 0 && half.alpha < 0.5);
  const moved = calls()
    .filter((k) => k.name === 'translate')
    .at(-1);
  assert.ok(Number(moved?.args[1]) > 100, 'not drifting up from below');
  drawItems(c, layer.items, 2000);
  assert.equal(
    calls()
      .filter((k) => k.name === 'fillText')
      .at(-1)?.alpha,
    0.5
  );
});

class Stack extends Screen {
  builds: [number, number][] = [];
  protected build(W: number, H: number) {
    this.builds.push([W, H]);
    label(this, W / 2, 300, 'bottom');
    label(this, W / 2, 100, 'top');
    button(this, W / 2, 200, 'middle', () => {});
  }
}

test('Screen staggers its items top to bottom and rebuilds at the new size', () => {
  screen.width = 400;
  screen.height = 700;
  const s = new Stack();
  s.enter();
  const order = [...s.items]
    .sort((a, b) => (a.shownAt ?? 0) - (b.shownAt ?? 0))
    .map((it) => it.y);
  assert.deepEqual(order, [100, 200, 300]);
  const shown = s.items[0]?.shownAt ?? 0;
  assert.ok(!s.still(shown));
  assert.ok(s.still(shown + 2000));

  screen.width = 800;
  s.resize();
  assert.deepEqual(s.builds.at(-1), [800, 700]);
  assert.ok(
    s.items.every((it) => it.shownAt === undefined),
    'resize replayed the drift-in'
  );
  assert.equal(s.items[0]?.x, 400);
});
