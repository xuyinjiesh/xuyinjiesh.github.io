// node --test tests/lanterns.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../js/lanterns.js'), 'utf8');
const kinds = ['fu', 'palace', 'carp', 'lotus', 'sky'];

function setup(mobile = false) {
  const width = mobile ? 390 : 1366, height = mobile ? 844 : 768;
  const chat = mobile ? { top: 323, left: 12, right: 378 } : { top: 100, left: 703, right: 1273 };
  const title = mobile ? { left: 147, right: 203 } : { left: 301, right: 389 };
  const attrs = new Set(['data-wallpaper']);
  const events = [], wish = { textContent: '一盏照归人' };
  let seed = 36, created = 0;
  function context() {
    const gradient = () => ({ addColorStop() {} });
    return {
      images: [], positions: [], globalAlpha: 1,
      save() {}, restore() {}, setTransform() {}, fill() {}, stroke() {}, fillRect() {},
      fillText() {}, scale() {}, rotate() {}, translate(x, y) { this.positions.push([x,y]); },
      createLinearGradient: gradient, createRadialGradient: gradient,
      drawImage(image, x, y, w) { if (w === 200) this.images.push(image); }
    };
  }
  const buttons = kinds.map(kind => ({
    dataset: { lantern: kind, wish: '祝' + kind },
    setAttribute() { this.lit = true; }, removeAttribute() { this.lit = false; },
    hasAttribute() { return this.lit; },
    prepend(icon) { this.icon = icon; }, querySelector() { return this.icon; }
  }));
  const bar = Object.assign(new EventTarget(), { querySelectorAll: () => buttons });
  const document = Object.assign(new EventTarget(), {
    documentElement: { hasAttribute: name => attrs.has(name) },
    createElement() {
      const ctx = context();
      created++;
      return { setAttribute() {}, getContext: () => ctx };
    },
    getElementById: () => wish,
    querySelector: selector => ({
      '.lantern-palette': bar,
      '.chat-window': { getBoundingClientRect: () => chat },
      '.spring-greeting': { getBoundingClientRect: () => title },
      '.bg-wallpaper': { getBoundingClientRect: () => ({ height: mobile ? 354 : height }) },
      'dialog[open]': document.dialog
    })[selector]
  });
  for (const name of ['lantern-light', 'lantern-stop']) {
    document.addEventListener(name, e => events.push({ name, ...e.detail }));
  }
  const window = {}, ctx = context();
  vm.runInNewContext(source, {
    window, document, Path2D: class { ellipse() {} },
    CustomEvent: class extends Event {
      constructor(type, options) { super(type); this.detail = options?.detail; }
    },
    Math: Object.assign(Object.create(Math), { random: () => (seed = seed * 16807 % 2147483647) / 2147483647 })
  });
  const show = window.Lanterns.create(ctx, { id: 'spring-festival', particles: { density: 14 } });
  show.resize(width, height);
  return {
    show, events, buttons, bar, wish, attrs, document, ctx, created: () => created,
    press(button) {
      bar.closest = () => button;
      bar.dispatchEvent(new Event('click'));
    },
    advance(seconds, step = .04) {
      while (seconds > 1e-8) {
        ctx.images.length = ctx.positions.length = 0;
        show.tick(Math.min(step, seconds));
        seconds -= step;
      }
    }
  };
}

test('each lamp lights once, uses its preview parts and restores the verse on expiry', () => {
  const s = setup();
  s.advance(2);
  assert.equal(s.events.length, 0);
  for (const [i, button] of s.buttons.entries()) {
    s.press(button);
    s.press(button);
    assert.equal(s.events.length, i+1);
    assert.equal(s.events[i].kind, kinds[i]);
    assert.equal(s.wish.textContent, button.dataset.wish);
    assert.ok(button.lit);
    s.advance(.7);
    assert.deepEqual(s.ctx.images, button.icon.getContext().images);
    const n = s.created();
    s.advance(4.2);
    assert.equal(s.created(), n);
    assert.equal(s.wish.textContent, '一盏照归人');
    assert.ok(!button.lit);
    assert.deepEqual(s.ctx.images, []);
  }
});

test('the eaves light a 福灯, sky taps vary, and stop clears listeners and tails', () => {
  const s = setup();
  s.attrs.add('data-loading'); s.show.launch(110,224); s.attrs.clear();
  s.document.hidden = true; s.show.launch(110,224); s.document.hidden = false;
  s.document.dialog = true; s.show.launch(110,224); s.document.dialog = false;
  assert.equal(s.events.length, 0);
  s.attrs.add('data-wallpaper');
  s.show.launch(110,224);
  assert.equal(s.events[0].kind, 'fu');
  assert.equal(s.events[0].x, 110/1366);
  for (let i = 1; i <= 10; i++) {
    s.advance(.25);
    s.show.launch(520,210);
    assert.notEqual(s.events[i].kind, s.events[i-1].kind);
  }
  s.show.stop();
  assert.ok(s.bar.hidden);
  s.press(s.buttons[0]);
  s.document.dispatchEvent(new Event('wallpaperchange'));
  assert.equal(s.events.length, 12);
  assert.equal(s.events.at(-1).name, 'lantern-stop');
});

test('mobile flight stays beside the verse, above chat, and uses elapsed time', () => {
  const flight = step => {
    const s = setup(true);
    s.press(s.buttons[0]);
    s.advance(1.2, step);
    // The hanging lamp translates to its center, then attaches the pendant.
    const [x, y] = s.ctx.positions.at(-2);
    assert.ok(x > 203 + 42 && x < 390 - 42 && y > 58 && y < 323 - 66);
    s.show.resize(844,390);
    assert.equal(s.events.at(-1).name, 'lantern-stop');
    assert.equal(s.wish.textContent, '一盏照归人');
    return [x,y];
  };
  const slow = flight(1/30), fast = flight(1/120);
  assert.ok(Math.hypot(slow[0]-fast[0],slow[1]-fast[1]) < 1e-8);
});
