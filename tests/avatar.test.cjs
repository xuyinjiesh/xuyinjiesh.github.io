const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = file => fs.readFileSync(path.join(root, file), 'utf8');

function setup() {
  let now = new Date(2027, 0, 1, 12);
  const images = [], listeners = {}, timers = new Map();
  const avatar = {
    dataset: {},
    setAttribute(key, value) { this[key] = value; },
    toggleAttribute(key, value) { this[key] = value; },
    replaceChildren(img) { this.img = img; }
  };
  const context = {
    window: {}, URLSearchParams, location: { search: '' },
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } },
    document: {
      getElementById(id) { assert.equal(id, 'avatar'); return avatar; },
      addEventListener(name, fn) { listeners[name] = fn; }
    },
    Image: class { constructor() { images.push(this); } },
    setTimeout(fn, delay) { timers.set(fn, delay); return fn; },
    clearTimeout(id) { timers.delete(id); }
  };
  vm.runInNewContext(source('js/themes.js'), context);
  const engine = context.ThemeEngine = context.window.ThemeEngine;
  vm.runInNewContext(source('js/avatar.js'), context);
  function refresh() {
    context.window.PandaAvatar.refresh();
    return avatar.dataset.portrait;
  }
  function scene(id) {
    context.window.__theme = id ? engine.get(id) : engine.resolve(now);
    return refresh();
  }
  return {
    avatar, images, engine, timers, scene, refresh,
    at(time) { now = new Date(time); return scene(); },
    weather(sky) { engine.setWeather(sky); return refresh(); },
    music(state) { listeners.musicchange({ detail: { enabled: state !== 'off', state } }); }
  };
}

test('panda follows calendar, solar terms and local periods while respecting a chosen scene', () => {
  const s = setup();
  for (const [time, expected] of [
    ['2026-02-04T12:00', 'spring'], ['2026-06-15T12:00', 'summer'],
    ['2026-09-15T12:00', 'autumn'], ['2026-12-29T19:00', 'winter'],
    ['2026-12-29T21:00', 'midnight'], ['2026-12-31T23:30', 'new-year'],
    ['2026-02-17T01:00', 'new-year'], ['2026-09-25T12:00', 'midnight'],
    ['2026-06-15T20:59', 'summer'], ['2026-06-15T21:00', 'midnight']
  ]) assert.equal(s.at(time), expected, time);
  assert.equal(s.scene('spring'), 'spring');
  assert.equal(s.scene('night'), 'midnight');
  s.at('2026-06-15T16:29');
  const count = s.images.length;
  assert.equal(s.avatar.dataset.period, '下午');
  s.at('2026-06-15T16:30');
  assert.equal(s.avatar.dataset.period, '夕照时分');
  assert.equal(s.images.length, count, 'a change in light should reuse the same portrait');
});

test('local weather changes without a theme change, festivals and hearth previews take priority', () => {
  const s = setup();
  s.scene('summer');
  assert.equal(s.weather('rain'), 'rain');
  assert.equal(s.weather('snow'), 'winter');
  assert.equal(s.weather('fog'), 'summer');
  assert.equal(s.avatar.dataset.sky, 'fog');
  assert.equal(s.weather(null), 'summer');
  assert.equal(s.avatar.dataset.sky, '');
  assert.equal(s.scene('yushui'), 'rain');
  assert.equal(s.weather('clear'), 'spring');
  assert.equal(s.scene('hearth-rain'), 'rain');
  assert.equal(s.scene('hearth-snow'), 'winter');
  assert.equal(s.scene('new-year'), 'new-year');
  assert.equal(s.weather('rain'), 'new-year');
});

test('headphones require playback and return to live weather without replaying on track changes', () => {
  const s = setup();
  s.scene('spring');
  for (const state of ['loading', 'waiting', 'unavailable']) {
    s.music(state);
    assert.equal(s.avatar.dataset.portrait, 'spring');
    assert.equal(s.avatar['data-playing'], false);
  }
  s.music('playing');
  s.music('playing');
  assert.equal(s.avatar.dataset.portrait, 'music');
  assert.equal(s.timers.size, 1);
  s.weather('rain');
  const [finish] = s.timers.keys();
  s.timers.delete(finish);
  finish();
  assert.equal(s.avatar.dataset.portrait, 'rain');
  assert.equal(s.avatar['data-playing'], true);
  s.music('paused');
  assert.equal(s.avatar['data-playing'], false);
  s.music('playing');
  assert.equal(s.avatar.dataset.portrait, 'rain');
  s.music('off');
  s.music('playing');
  assert.equal(s.avatar.dataset.portrait, 'music');
  assert.equal(s.scene('new-year'), 'new-year');
  assert.equal(s.timers.size, 0);
  s.music('off');
  assert.equal(s.avatar['data-playing'], false);
});

test('late and missing images cannot replace the newest panda, all local assets exist', () => {
  const s = setup();
  s.scene('spring');
  s.scene('autumn');
  s.images[1].onload();
  s.images[0].onload();
  assert.equal(s.avatar.img.src, 'assets/avatars/autumn.webp');
  s.scene('winter');
  s.images[2].onerror();
  assert.equal(s.avatar.img, undefined);
  for (const id of Object.keys(s.engine.THEMES)) s.scene(id);
  s.music('playing');
  const paths = new Set(s.images.map(image => image.src));
  assert.equal(paths.size, 8);
  for (const file of paths) assert.ok(fs.existsSync(path.join(root, file)), file);
  for (const name of ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png']) {
    assert.ok(source('index.html').includes('href="assets/icons/' + name + '"'));
    assert.ok(fs.existsSync(path.join(root, 'assets/icons', name)));
  }
});
