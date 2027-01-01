// node --test tests/fireworks.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup(mobile = false) {
  let now = 0, seed = 632, lines = 0, waves = 0;
  const events = [], attrs = new Set(['data-wallpaper']);
  const width = mobile ? 390 : 1366, height = mobile ? 844 : 768, riverH = mobile ? 354 : height;
  const chat = mobile ? { top: 323, left: 12 } : { top: 100, left: 703 };
  const bar = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    documentElement: { hasAttribute: name => attrs.has(name) },
    querySelector: selector => ({
      '.firework-palette': bar,
      '.chat-window': { getBoundingClientRect: () => chat },
      '.bg-wallpaper': { getBoundingClientRect: () => ({ height: riverH }) },
      'dialog[open]': document.dialog
    })[selector],
    createElement: () => ({ getContext: () => ({
      createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}
    }) })
  });
  for (const type of ['firework-launch', 'firework-burst', 'firework-stop']) {
    document.addEventListener(type, e => events.push({ ...e.detail, type, now }));
  }
  const window = {};
  const source = fs.readFileSync(path.join(__dirname, '../js/fireworks.js'), 'utf8');
  vm.runInNewContext(source, {
    window, document, CustomEvent: class extends Event {
      constructor(name, options) { super(name); this.detail = options?.detail; }
    },
    Math: Object.assign(Object.create(Math), { random: () => (seed = seed * 16807 % 2147483647) / 2147483647 })
  });
  const ctx = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, stroke() {}, drawImage() {},
    lineTo(x, y) { assert.ok(Number.isFinite(x + y)); lines++; },
    fillRect(x, y, w) { if (y > riverH * .7 && w > 3) waves++; }
  };
  const show = window.Fireworks.create(ctx, { id: 'new-year' });
  show.resize(width, height);
  return {
    document, attrs, events, show, bar,
    press(kind) {
      bar.closest = () => ({ dataset: { shell: kind } });
      bar.dispatchEvent(new Event('click'));
    },
    advance(seconds, step = .04) {
      const end = now + seconds;
      while (end - now > 1e-8) {
        const dt = Math.min(step, end - now);
        now += dt;
        lines = waves = 0;
        show.tick(dt);
      }
      return { lines, waves };
    }
  };
}

test('all five buttons launch distinct shells, one synchronized report and a reflection', () => {
  const shapes = new Set();
  for (const kind of ['peony', 'willow', 'ring', 'heart', 'bouquet']) {
    const s = setup();
    s.press(kind);
    s.press('willow');
    assert.equal(s.events.length, 1);
    const lift = s.events[0];
    assert.equal(lift.type, 'firework-launch');
    assert.equal(lift.kind, kind);
    assert.equal(lift.auto, false);
    assert.ok(lift.x > .1 && lift.x < .51, 'clear of chat');
    s.advance(lift.flight - .01);
    assert.equal(s.events.length, 1);
    const { lines, waves } = s.advance(.8);
    assert.ok(lines && waves);
    shapes.add(lines);
    assert.equal(s.events.length, 2);
    assert.equal(s.events[1].type, 'firework-burst');
    assert.equal(s.events[1].kind, kind);
    assert.ok(Math.abs(s.events[1].now - lift.flight) < .042);
    assert.deepEqual(s.advance(1.8), { lines: 0, waves: 0 });
  }
  assert.equal(shapes.size, 5);
});

test('no automatic show during loading, while hidden or in a dialog, and no river effects over Bing', () => {
  const s = setup(true);
  s.attrs.add('data-loading');
  s.advance(2);
  s.attrs.delete('data-loading');
  s.document.dialog = true;
  s.advance(2);
  s.document.dialog = false;
  s.document.hidden = true;
  s.advance(2);
  assert.equal(s.events.length, 0);
  s.document.hidden = false;
  s.advance(1.2);
  assert.equal(s.events.length, 2);
  assert.equal(s.events[0].auto, true);
  s.attrs.add('data-bing-wallpaper');
  s.document.dispatchEvent(new Event('wallpaperchange'));
  assert.equal(s.events.at(-1).type, 'firework-stop');
  s.show.launch(130, 150);
  assert.equal(s.events.at(-1).x, 130 / 390);
  const { lines, waves } = s.advance(1.4);
  assert.ok(lines > 0);
  assert.equal(waves, 0);
});

test('trajectory timing is frame independent and stop unbinds the palette', () => {
  for (const step of [1 / 30, 1 / 120]) {
    const s = setup();
    s.show.launch(330, 250);
    const { flight } = s.events[0];
    s.advance(1.2, step);
    assert.ok(Math.abs(s.events[1].now - flight) <= step + 1e-6);
    s.show.stop();
    assert.ok(s.bar.hidden);
    s.press('heart');
    s.document.dispatchEvent(new Event('wallpaperchange'));
    assert.deepEqual(s.events.map(e => e.type), ['firework-launch', 'firework-burst', 'firework-stop']);
  }
});
