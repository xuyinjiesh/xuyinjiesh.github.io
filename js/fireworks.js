/* 共用 Particles 的画布、时钟与开关。轨迹按秒采样，让低帧率下的烟花也能完整绽开。 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const random = (lo, hi) => lo + Math.random() * (hi - lo);
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const gold = '#ffbf56', pearl = '#ffebbe';
  const colors = {
    peony: ['#ff595c', '#ff9572', gold],
    willow: [gold, '#ffa039', pearl],
    ring: ['#4bf4de', '#69beff', pearl],
    heart: ['#ff568b', '#ffa0ce', '#ffe5cd'],
    bouquet: ['#b887ff', '#788aff', '#ffd7ff']
  };
  const kinds = Object.keys(colors);

  // 预绘柔光，核心与外晕分开。整场表演只缓存色板里的有限几种颜色。
  const lights = new Map();
  function glow(ctx, x, y, r, color, alpha) {
    if (alpha < .008) return;
    if (!lights.has(color)) {
      const image = document.createElement('canvas');
      image.width = image.height = 80;
      const brush = image.getContext('2d');
      const g = brush.createRadialGradient(40, 40, 0, 40, 40, 40);
      g.addColorStop(0, color);
      g.addColorStop(.14, color + 'a0');
      g.addColorStop(.39, color + '40');
      g.addColorStop(1, color + '00');
      brush.fillStyle = g;
      brush.fillRect(0, 0, 80, 80);
      lights.set(color, image);
    }
    ctx.globalAlpha = alpha;
    ctx.drawImage(lights.get(color), x - r, y - r, 2 * r, 2 * r);
  }

  // 坐标以爆心为原点、半径为单位。子花从母星到达的位置继续散开。
  function makeStars(kind, palette) {
    const stars = [];
    const phase = random(0, TAU);
    function add(dx, dy, color, options) {
      stars.push(Object.assign({
        dx, dy, color, ox: 0, oy: 0, delay: 0, drag: 2.2, gravity: .095,
        life: random(1.25, 1.76), tail: .3, weight: random(.72, 1.25), seed: random(0, TAU)
      }, options));
    }
    function circle(n, fn) {
      for (let i = 0; i < n; i++) fn(i * TAU / n, i);
    }

    if (kind === 'peony') {
      // 三层球冠，外层由金色曳光过渡到绯红的末梢。
      [92, 68, 42].forEach((n, layer) => circle(n, (a, i) => {
        const angle = a + phase * (layer + 1) + random(-.044, .044);
        const r = [1, .79, .53][layer] * random(layer ? .55 : .85, 1.09);
        add(Math.cos(angle) * r, Math.sin(angle) * r, palette[layer], {
          delay: layer * .045, weight: i % 4 ? random(.65, 1.24) : 1.38,
          drag: random(1.86, 2.6), tail: random(.38, .63), life: random(1.15, 1.93)
        });
      }));
    } else if (kind === 'willow') {
      // 垂柳的长枝顶端先减速，再沿重力方向拉成长串金粉。
      circle(85, (a, i) => {
        const angle = a + phase;
        const r = random(.58, 1.1);
        add(Math.cos(angle) * r, Math.sin(angle) * r * .81 - .26, palette[i % 3], {
          drag: 1.75, gravity: random(.23, .31), tail: .8, life: random(1.75, 2.54),
          weight: random(.64, 1.22)
        });
      });
    } else if (kind === 'ring') {
      const tilt = random(.25, .67) * (Math.random() < .5 ? -1 : 1);
      // 斜穿球面的星环，前排环粒更亮。
      [68, 80, 24].forEach((n, layer) => circle(n, a => {
        const x = Math.cos(a) * [.69, 1.15, .28][layer];
        const y = Math.sin(a) * [.69, .3, .28][layer];
        add(x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt),
          palette[layer], { tail: .105, delay: layer === 1 ? .12 : 0, weight: layer === 1 && y < 0 ? .72 : 1.33 });
      }));
    } else if (kind === 'heart') {
      [94, 52].forEach((n, layer) => circle(n, (a, i) => {
        const scale = layer ? .69 : 1;
        const y = 13 * Math.cos(a) - 5 * Math.cos(2*a) - 2 * Math.cos(3*a) - Math.cos(4*a);
        add(scale * Math.sin(a) ** 3, -scale * (y + 2) / 16,
          i % 7 ? palette[layer] : palette[2], { tail: .14, delay: layer * .16, gravity: .06 });
      }));
    } else {
      // 一束母星在不同高度二次绽放。
      circle(8, (a, i) => {
        const angle = a + phase;
        const r = random(.55, .79);
        const delay = random(.32, .64);
        const dx = Math.cos(angle) * r, dy = Math.sin(angle) * r;
        add(dx, dy, pearl, { life: delay + .15, drag: 4, weight: 1.6, tail: .38 });
        const reach = 1 - Math.exp(-4 * delay);
        circle(18, (b, j) => {
          const distance = random(.24, .44);
          add(Math.cos(b) * distance + dx * .27, Math.sin(b) * distance + dy * .27,
            j % 3 ? palette[i % 2] : pearl, {
              ox: dx * reach, oy: dy * reach + .095 * delay ** 2,
              delay, drag: 3, life: random(.85, 1.45), gravity: .21, tail: .27
            });
        });
      });
    }
    // 短寿命火星填充爆心，随后迅速熄灭，让空心图案显现。
    circle(32, a => {
      const r = random(.14, .54);
      add(Math.cos(a) * r, Math.sin(a) * r, pearl, { life: random(.32, .68), drag: 4, tail: .12, weight: .7 });
    });
    return stars;
  }

  function drawRocket(ctx, shell) {
    const { x, y, startX, startY, flight, age, size } = shell;
    const t = 1 + age / flight;
    // 从河岸抛射，亮芯后面散落点点余烬。
    let px, py;
    for (let i = 20; i >= 0; i--) {
      const u = t - i * .015;
      if (u < 0) continue;
      const sx = startX + (x - startX) * u;
      const sy = startY + (y - startY) * u * (1.7 - .7 * u);
      const strength = 1 - i / 21;
      if (py !== undefined) {
        ctx.strokeStyle = i < 4 ? pearl : gold;
        ctx.lineWidth = strength * size * 1.55;
        ctx.globalAlpha = strength * strength;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(sx, sy); ctx.stroke();
      }
      px = sx; py = sy;
      const drift = Math.sin(u * 30) * i * .28;
      glow(ctx, px + drift, py, i ? size * 2.4 : size * 11, i ? gold : pearl, strength);
      ctx.fillStyle = pearl;
      ctx.fillRect(px + drift - size * .6, py, size * 1.2, size * (i ? 2 : 4));
    }
  }

  function drawShell(ctx, shell) {
    const { x, y, age, radius, size, color, kind, water, stars } = shell;
    const flash = Math.max(0, 1 - age * 3.7);
    glow(ctx, x, y, radius * 1.72, color, .27 * Math.max(0, 1 - age / 1.8));
    glow(ctx, x, y, radius * .68, pearl, flash * .69);
    const willow = kind === 'willow';
    const steps = willow ? 13 : 7;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i], t = age - s.delay;
      if (t <= 0 || t >= s.life) continue;
      const fade = Math.min(1, (s.life - t) * 2.2);
      const bright = fade * (.81 + .19 * Math.sin(s.seed + t * (willow ? 32 : 17)));
      const width = s.weight * size;
      let px, py;
      ctx.strokeStyle = t < .12 ? pearl : s.color;
      for (let j = 0; j <= steps; j++) {
        const u = Math.max(0, t - s.tail * j / steps);
        const reach = 1 - Math.exp(-s.drag * u);
        const sx = x + radius * (s.ox + s.dx * reach + .014 * u * u);
        const sy = y + radius * (s.oy + s.dy * reach + s.gravity * u * u);
        if (water && sy >= water - 3) break;
        if (!j) {
          glow(ctx, sx, sy, width * 7, s.color, bright * .84);
          ctx.globalAlpha = bright;
          ctx.fillStyle = pearl;
          ctx.fillRect(sx - width * .72, sy - width * .72, width * 1.44, width * 1.44);
          if (water) reflect(ctx, shell, sx, sy, s, bright);
        } else {
          const strength = 1 - j / (steps + 1);
          ctx.globalAlpha = bright * strength * (willow || kind === 'peony' ? .86 : .61);
          ctx.lineWidth = width * (.42 + strength * .85);
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(sx, sy); ctx.stroke();
          if (willow || kind === 'peony' || (i + j) % 4 === 0) {
            ctx.globalAlpha = bright * strength * (.5 + .5 * Math.sin(38*t + s.seed + j*3));
            ctx.fillStyle = s.color;
            ctx.fillRect(sx + Math.sin(j + s.seed) * 3, sy + j * .7, width * 1.5, width * 1.5);
          }
        }
        px = sx; py = sy;
        if (u === 0) break;
      }
    }
  }

  // 以水线为轴压缩倒影，横向错开成短波纹，避开近景画舫。
  function reflect(ctx, shell, x, y, star, brightness) {
    const { water, boat, age, size } = shell;
    const depth = (water - y) * (.31 + .06 * Math.cos(star.seed * 6));
    if (depth < 3) return;
    const ripple = Math.sin(star.seed + age * 5);
    const px = x + ripple * depth * .085;
    const py = water + depth + 3 * Math.cos(star.seed * 4);
    if (Math.abs(px - boat.x) < boat.w && Math.abs(py - boat.y) < boat.h) return;
    ctx.fillStyle = star.color;
    ctx.globalAlpha = brightness * (.46 + .26 * ripple);
    ctx.fillRect(px - 5 * size, py, size * (9 + ripple * 5), size);
    ctx.globalAlpha *= .6;
    ctx.fillRect(px - 3 * size, py + 3 * size, size * (5 - ripple * 3), size * .8);
  }

  function create(ctx, theme) {
    const root = document.documentElement;
    const bar = document.querySelector('.firework-palette');
    const shells = [];
    let width, height, nextAuto = .15, lastKind, cooldown = 0;
    let first = true, companion = false;

    function launch(clickX, clickY, kind, auto = false) {
      if (cooldown > 0 || document.hidden || root.hasAttribute('data-loading') || document.querySelector('dialog[open]')) return;
      const river = theme.id === 'new-year' && root.hasAttribute('data-wallpaper') && !root.hasAttribute('data-bing-wallpaper');
      const chat = document.querySelector('.chat-window').getBoundingClientRect();
      const stacked = chat.left < width * .25;
      const sceneH = river ? document.querySelector('.bg-wallpaper').getBoundingClientRect().height : height;
      const water = river ? sceneH * .7 : 0;
      const skyH = stacked ? Math.min(sceneH, Math.max(110, chat.top)) : sceneH;
      const skyW = stacked ? width : chat.left;
      const small = auto && companion;
      const radius = Math.min(skyW * (stacked ? .26 : .225), skyH * (stacked ? .245 : river ? .19 : .14))
        * (small ? .51 : first ? 1 : random(.79, 1.06));
      const picked = clickX !== undefined;
      // 江面上方给题字留白，其他主题则避开左侧的欢迎语。
      const center = !river && !stacked ? random(.73, .8)
        : small ? .355 : first ? .63 : random(stacked ? .55 : .47, .765);
      const x = picked ? clamp(clickX, radius * .5, width - radius * .5) : skyW * center;
      const y = picked ? clamp(clickY, radius * .62, (water || skyH) - radius * .76)
        : skyH * (small ? .403 : stacked ? random(.36, .45) : river ? random(.24, .33) : random(.16, .23));
      if (!kind) {
        const choices = kinds.filter(k => k !== lastKind);
        kind = small ? 'willow' : first && auto ? 'peony' : choices[Math.floor(random(0, choices.length))];
      }
      lastKind = kind;
      const palette = colors[kind];
      const flight = clamp(.48 + ((water || height) - y) / height * .55, .52, .93);
      // 对应 CSS 的 cover 和 4% 70% 锚点，换屏时重新计算船身的遮挡范围。
      const imageW = Math.max(width, sceneH * 1672 / 941);
      const imageH = imageW * 941 / 1672;
      const shell = {
        x, y, water, radius, size: clamp(radius / 112, .45, 1.45), kind, color: palette[0],
        startX: x + random(-.35, .35) * radius, startY: water || height,
        boat: { x: .318 * imageW - .04 * (imageW - width), y: water + imageH * .105,
          w: imageW * .05, h: imageH * .047 },
        age: -flight, flight, auto
      };
      if (shells.length >= (stacked ? 4 : 6)) shells.shift();
      shells.push(shell);
      // 开场主花与远处的小金柳错峰开，访客点火时让出下一发。
      companion = first && auto && river && !stacked && skyW > 420;
      first = false;
      cooldown = auto ? 0 : .16;
      nextAuto = companion ? .48 : random(3.25, 4.65);
      if (!small) sound('firework-launch', shell);
    }

    function sound(name, shell) {
      document.dispatchEvent(new CustomEvent(name, { detail: {
        kind: shell.kind, x: shell.x / width, flight: shell.flight, auto: shell.auto
      } }));
    }

    function tick(dt) {
      if (document.hidden) return;
      cooldown -= dt;
      nextAuto -= dt;
      if (nextAuto <= 0) launch(undefined, undefined, null, true);
      if (!shells.length) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = shells.length - 1; i >= 0; i--) {
        const shell = shells[i];
        shell.age += dt;
        if (shell.age < 0) { drawRocket(ctx, shell); continue; }
        if (!shell.stars) {
          shell.stars = makeStars(shell.kind, colors[shell.kind]);
          shell.life = Math.max(...shell.stars.map(s => s.life + s.delay));
          sound('firework-burst', shell);
        }
        if (shell.age >= shell.life) shells.splice(i, 1);
        else drawShell(ctx, shell);
      }
      ctx.restore();
    }

    function fire(event) {
      const button = event.target.closest('button[data-shell]');
      if (button) launch(undefined, undefined, button.dataset.shell);
    }
    function clear() {
      shells.length = 0;
      nextAuto = .15;
      cooldown = 0;
      companion = false;
      document.dispatchEvent(new CustomEvent('firework-stop'));
    }
    bar.hidden = false;
    bar.addEventListener('click', fire);
    document.addEventListener('wallpaperchange', clear);
    return {
      launch, tick,
      resize(w, h) {
        if (width) clear();
        width = w; height = h;
      },
      stop() {
        document.removeEventListener('wallpaperchange', clear);
        bar.removeEventListener('click', fire);
        bar.hidden = true;
        clear();
      }
    };
  }
  window.Fireworks = { create };
})();
