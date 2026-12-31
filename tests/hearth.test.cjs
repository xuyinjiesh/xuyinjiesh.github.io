// node --test tests/hearth.test.cjs — run the actual renderer with a manual clock.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/hearth.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function setup() {
  const events = {}, frames = new Map(), pending = [], attrs = new Set();
  const layers = [], maps = [], positions = [];
  let next = 0;
  const noop = () => {};
  const element = { dataset: { motion: 'full' }, hasAttribute: name => attrs.has(name),
    toggleAttribute: (name, on) => on ? attrs.add(name) : attrs.delete(name) };
  const makeCanvas = () => {
    const canvas = { hidden: true, clientWidth: 1440, clientHeight: 810 };
    const ctx = {
      canvas, save: noop, restore: noop, scale: noop, transform: noop, setTransform: noop, rotate: noop,
      beginPath: noop, arc: noop, ellipse: noop, fill: noop, fillRect: noop, clip: noop,
      moveTo: noop, lineTo: noop, stroke: noop, createRadialGradient: () => ({ addColorStop: noop }),
      translate: (x, y) => positions.push([x, y]),
      drawImage: image => { if (image.name) layers.push(image.name); },
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w*h*4) }),
      putImageData: image => maps.push(Buffer.from(image.data))
    };
    canvas.getContext = () => ctx;
    return canvas;
  };
  const canvas = makeCanvas();
  const listen = (name, fn) => { events[name] = fn; };
  const document = { documentElement: element, getElementById: () => canvas, createElement: makeCanvas,
    hidden: false, addEventListener: listen };
  const window = { addEventListener: listen, __theme: {}, innerWidth: 1440, innerHeight: 810, devicePixelRatio: 2 };
  vm.runInNewContext(source, { document, window, Path2D: class {},
    Image: class {
      set src(file) {
        const data = fs.readFileSync(path.join(root, file));
        assert.equal(data.toString('ascii', 8, 12), 'WEBP', file);
        this.name = path.basename(file, '.webp');
        pending.push(this);
      }
    },
    MutationObserver: class { constructor(fn) { listen('motion', fn); } observe() {} },
    requestAnimationFrame(fn) { frames.set(++next, fn); return next; },
    cancelAnimationFrame(id) { frames.delete(id); }
  });
  return { document, events, element, canvas, attrs, frames, layers, pending, positions, maps,
    select(sky) { window.__theme = { sky, motif: 'hearth' }; return events.themechange(); },
    async load(broken) {
      for (const image of pending.splice(0)) image.name === broken ? image.onerror() : image.onload();
      await settle();
    },
    step(now) {
      assert.equal(frames.size, 1);
      const [[key, cb]] = frames;
      frames.delete(key);
      layers.length = maps.length = positions.length = 0;
      cb(now);
    }
  };
}

test('snow sits behind the room and the flame, both plumes and four light maps evolve', async () => {
  const s = setup();
  await settle();
  assert.equal(s.pending.length, 0);
  s.select('snow');
  await s.load();
  s.step(100);
  assert.deepEqual(s.layers.filter(n => n !== 'mist'),
    ['sky', 'ranges', 'woods', 'powder', 'plum', 'frost', 'room', 'table', 'kettle', 'cup']);
  const initial = s.maps.slice();
  assert.equal(initial.length, 7);
  s.events.pointermove({ clientX: 0, clientY: 500, pointerType: 'mouse' });
  s.step(173);
  s.maps.forEach((map, i) => assert.ok(!map.equals(initial[i]), `frozen raster: ${i}`));
  assert.ok(s.positions[0][0] > 0 && s.positions.some(([x]) => x > 10*s.positions[0][0]));
  for (const sky of ['rain', 'fog', 'clear']) {
    await s.select(sky);
    s.step(240);
    assert.ok(!s.layers.includes('frost') && !s.layers.includes('powder'));
    assert.equal(s.pending.length, 0);
  }
});

test('Bing supersedes pending loads; a missing plane keeps the poster visible', async () => {
  const s = setup();
  await settle();
  s.select('snow');
  s.attrs.add('data-bing-wallpaper');
  s.events.wallpaperchange();
  await s.load();
  assert.equal(s.attrs.has('data-hearth'), false);
  assert.equal(s.canvas.hidden, true);
  assert.equal(s.frames.size, 0);
  s.attrs.delete('data-bing-wallpaper');
  s.events.wallpaperchange();
  await s.load('room');
  assert.equal(s.canvas.hidden, true);
  assert.equal(s.frames.size, 0);
  s.select('rain');
  await s.load();
  assert.equal(s.canvas.hidden, false);
});

test('pause on hide or reduced motion, render once on mobile resize, release on exit', async () => {
  const s = setup();
  await settle();
  s.select('snow');
  await s.load();
  s.document.hidden = true;
  s.events.visibilitychange();
  assert.equal(s.frames.size, 0);
  s.document.hidden = false;
  s.events.visibilitychange();
  s.step(100);
  s.element.dataset.motion = 'reduce';
  s.events.motion();
  s.canvas.clientWidth = 390; s.canvas.clientHeight = 844;
  s.layers.length = 0;
  s.events.resize();
  assert.equal(s.layers.filter(n => n === 'table').length, 1);
  assert.ok(s.canvas.width < s.canvas.height && s.canvas.height <= 941);
  assert.equal(s.frames.size, 0);
  s.element.dataset.motion = 'full';
  s.events.motion();
  s.step(160);
  s.attrs.add('data-bing-wallpaper');
  s.events.wallpaperchange();
  assert.equal(s.frames.size, 0);
  assert.equal(s.canvas.width, 1);
});
