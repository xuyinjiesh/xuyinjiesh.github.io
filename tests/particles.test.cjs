// node --test tests/particles.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../js/particles.js'), 'utf8');

function setup(sky = 'snow') {
  const frames = new Map(), listeners = { click: new Set(), resize: new Set() };
  const state = { loading: false, dialog: false, isCollapsed: true };
  const images = [], sprites = new Set(), strokes = [], positions = [];
  let now = 0, nextId = 0, seed = 42;
  const noop = () => {};
  const gradient = () => ({ addColorStop: noop });
  function makeCanvas() {
    const ctx = {
      save: noop, restore: noop, setTransform: noop, rotate: noop, translate: noop, scale: noop,
      beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, ellipse: noop,
      fill: noop, stroke: noop, fillRect: noop, clearRect: noop, drawImage: noop,
      createRadialGradient: gradient, createLinearGradient: gradient
    };
    ctx.canvas = { style: {}, getContext: () => ctx };
    return ctx.canvas;
  }
  const screen = makeCanvas();
  screen.getContext().clearRect = () => { images.length = strokes.length = positions.length = 0; };
  let position;
  screen.getContext().translate = (x, y) => { position = [x, y]; };
  screen.getContext().drawImage = image => { images.push(image); positions.push(position); };
  screen.getContext().ellipse = () => strokes.push('ellipse');
  screen.getContext().arc = () => strokes.push('arc');
  screen.getContext().lineTo = () => strokes.push('line');
  const document = {
    documentElement: { hasAttribute: name => name === 'data-loading' && state.loading },
    querySelector(selector) {
      if (selector === '.chat-window') return { getBoundingClientRect: () => state.chat };
      if (selector === 'dialog[open]' && state.dialog) return {};
      return null;
    },
    getElementById: id => id === 'particles' && screen,
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const sprite = makeCanvas();
      sprites.add(sprite);
      return sprite;
    }
  };
  const window = {
    innerWidth: 1440, innerHeight: 810, devicePixelRatio: 2, getSelection: () => state,
    addEventListener: (name, fn) => listeners[name].add(fn),
    removeEventListener: (name, fn) => listeners[name].delete(fn)
  };
  vm.runInNewContext(source, {
    window, document, performance: { now: () => now },
    Math: Object.assign(Object.create(Math), { random: () => (seed = seed * 16807 % 2147483647) / 2147483647 }),
    requestAnimationFrame(fn) { frames.set(++nextId, fn); return nextId; },
    cancelAnimationFrame(id) { frames.delete(id); }
  });
  const start = () => window.Particles.start({ type: 'none' }, '#ffc58a',
    { motif: 'hearth', season: 'winter', sky });
  start();
  return {
    start, stop: window.Particles.stop, state, frames, listeners, images, sprites, strokes, positions,
    click(ancestor, overrides) {
      const target = { closest: selector => selector.split(/,\s*/).includes(ancestor) };
      for (const fn of listeners.click) fn({ target, clientX: 240, clientY: 400, button: 0, detail: 1, ...overrides });
    },
    advance(ms) {
      const end = now + ms;
      while (now < end && frames.size) {
        assert.equal(frames.size, 1);
        const [[id, fn]] = frames;
        frames.delete(id);
        now = Math.min(now + 20, end);
        fn(now);
      }
      now = end;
    }
  };
}

test('chat, controls, loading, open dialogs, selection and non-primary clicks stay idle', () => {
  const s = setup();
  for (const ancestor of ['.chat-window', 'button', 'a', 'input']) s.click(ancestor);
  for (const overrides of [{ button: 2 }, { detail: 0 }, { defaultPrevented: true }]) s.click(null, overrides);
  for (const key of ['loading', 'dialog', 'isCollapsed']) {
    s.state[key] = !s.state[key];
    s.click();
    s.state[key] = !s.state[key];
  }
  assert.equal(s.frames.size, 0);
  assert.equal(s.sprites.size, 0);
  s.click();
  assert.equal(s.frames.size, 1);
});

test('snow sprites are drawn on demand, reused across frames and cleared when the burst ends', () => {
  const s = setup();
  assert.equal(s.frames.size, 0);
  assert.equal(s.sprites.size, 0);
  s.click();
  s.advance(100);
  assert.equal(s.images.length, 1, 'the main flake appears first');
  s.advance(200);
  assert.ok(s.images.length && s.images.every(image => s.sprites.has(image)));
  assert.ok(s.sprites.size < s.images.length, 'flakes share cached sprites');
  const first = new Set(s.images);
  s.advance(200);
  assert.ok(s.images.some(image => first.has(image)));
  s.advance(3000);
  assert.equal(s.images.length, 0);
  assert.equal(s.frames.size, 0);
});

test('the 180 ms cooldown rejects rapid clicks without extending the wait', () => {
  function count(...attempts) {
    const s = setup();
    s.click();
    s.advance(179);
    if (attempts.includes(179)) s.click(null, { clientX: 600 });
    s.advance(1);
    if (attempts.includes(180)) s.click(null, { clientX: 600 });
    s.advance(400);
    return s.images.length;
  }
  const single = count();
  assert.equal(count(179), single);
  assert.ok(count(179, 180) > single);
});

test('repeated clicks at the same point fade the old burst instead of stacking crystals', () => {
  const s = setup();
  s.click();
  s.advance(400);
  const count = s.images.length;
  s.click();
  s.advance(100);
  assert.ok(s.images.length > count);
  s.advance(300);
  assert.equal(s.images.length, count);
});

test('the main crystal moves away from the chat edge on the side and below', () => {
  const chat = { left: 680, top: 80, right: 1330, bottom: 680 };
  for (const [x, y] of [[678, 400], [800, 682]]) {
    const s = setup();
    s.state.chat = chat;
    s.click(null, { clientX: x, clientY: y });
    s.advance(400);
    const [cx, cy] = s.positions.at(-1);
    assert.ok(cx < chat.left - 20 || cy > chat.bottom + 20);
  }
});

test('other hearth skies give their own feedback without creating snow crystals', () => {
  for (const [sky, mark] of [['rain', 'ellipse'], ['fog', 'arc'], ['clear', 'line']]) {
    const s = setup(sky);
    s.click();
    s.advance(400);
    assert.ok(s.strokes.includes(mark), sky);
    assert.equal(s.sprites.size, 0);
    s.advance(3100);
    assert.equal(s.frames.size, 0);
  }
});

test('stop clears the animation and restarting keeps one listener per event', () => {
  const s = setup();
  s.click();
  s.advance(300);
  s.stop();
  assert.equal(s.images.length, 0);
  assert.equal(s.frames.size, 0);
  for (const group of Object.values(s.listeners)) assert.equal(group.size, 0);
  s.start();
  s.start();
  for (const group of Object.values(s.listeners)) assert.equal(group.size, 1);
  s.click();
  assert.equal(s.frames.size, 1);
});
