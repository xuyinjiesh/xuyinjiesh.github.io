/* 花灯的绢面、骨架和挂件分开绘制。灯谱缩略图与场景用同一组部件。 */
(function () {
  'use strict';
  const TAU = 2 * Math.PI;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const gold = '#ffda76', rim = '#ffefb0', bronze = '#883117', ink = '#3d1721';
  const sprites = new Map();

  // 局部坐标 -100…100。描金、灯骨等细节只在首次使用该部件时栅格化。
  function sprite(name, draw) {
    if (sprites.has(name)) return sprites.get(name);
    const image = document.createElement('canvas');
    image.width = image.height = 320;
    const c = image.getContext('2d');
    c.setTransform(1.6, 0, 0, 1.6, 160, 160);
    c.lineJoin = c.lineCap = 'round';
    function paint(p, fill, stroke, weight = 2) {
      if (fill) { c.fillStyle = fill; c.fill(p); }
      if (stroke) { c.strokeStyle = stroke; c.lineWidth = weight; c.stroke(p); }
    }
    function path(d, ...style) { paint(new Path2D(d), ...style); }
    function oval(x, y, w, h, ...style) {
      const p = new Path2D();
      p.ellipse(x, y, w, h, 0, 0, TAU);
      paint(p, ...style);
    }
    function gradient(g, colors) {
      colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
      return g;
    }
    const silk = (top, bottom, ...colors) => gradient(c.createLinearGradient(0, top, 0, bottom), colors);
    const light = (x, y, r, ...colors) => gradient(c.createRadialGradient(x, y, 0, x, y, r), colors);
    const brass = gradient(c.createLinearGradient(-32, 0, 32, 0), [bronze, '#e48b32', rim, '#f6a331', bronze]);
    function mirror(fn) {
      for (const side of [-1, 1]) {
        c.save(); c.scale(side, 1); fn(); c.restore();
      }
    }
    draw({ c, path, oval, silk, light, brass, mirror });
    sprites.set(name, image);
    return image;
  }

  function fu({ c, path, oval, light, brass, mirror }) {
    oval(0, 0, 81, 62, light(0, 14, 85, '#ffcc42', '#ff7620', '#db1c0b', '#780e21'), gold);
    mirror(() => {
      // 外缘的灯骨更密，暗线旁留一道金边。
      for (const x of [19, 42, 61, 75]) {
        const rib = 'M9 -61 C' + (x*1.34) + ' -56 ' + (x*1.34) + ' 56 9 61';
        path(rib, null, '#750a18a6', 4);
        path(rib, null, '#ffb339a6', 1.4);
      }
      for (const sign of [-1, 1]) {
        c.save(); c.scale(1, sign);
        path('M14 54 Q50 51 68 30 Q59 44 50 39 Q44 36 49 32 Q55 30 53 35 M38 42 Q33 50 26 45', null, gold, 2.3);
        for (let i = 0; i < 6; i++) oval(24+i*7, 51-i*i*.51, 1.8, 1.8, gold);
        c.restore();
      }
    });
    oval(0, 0, 36, 36, '#bc1712', rim, 3);
    oval(0, 0, 31, 31, light(0, 24, 54, '#f75813', '#aa0812'), gold, 1.6);
    c.fillStyle = rim; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 43px KaiTi, "Kaiti SC", SimSun, serif';
    c.fillText('福', 0, 2);
    oval(0, -74, 7, 9, null, gold, 3);
    for (const side of [-1, 1]) {
      c.save(); c.scale(1, side);
      path('M-29 57 Q0 62 29 57 L27 70 Q0 75 -27 70Z', brass, bronze);
      path('M-28 59 Q0 64 28 59 M-26 68 Q0 73 26 68', null, rim, 1.8);
      for (let x = -20; x <= 20; x += 8) oval(x, 65, 2, 2, bronze);
      c.restore();
    }
  }

  function palace({ c, path, oval, light, brass, silk, mirror }) {
    const jade = silk(-65, 76, '#164950', '#42b6a2', '#095352');
    oval(0, -86, 6, 7, brass, gold);
    path('M-65 -48 L0 -69 65 -48 60 46 0 68 -60 46Z',
      light(0, 0, 75, '#ffffd5', '#ffe9a0', '#ffa541', '#c54418'), gold, 3);
    // 正面的剪纸梅枝与侧面透亮的纱窗。
    path('M-30 35 Q-11 20 -8 4 L18 -23 M-11 12 L-20 -12 M4 -8 L24 -6 M9 -13 L8 -31', null, '#783227', 3);
    for (const [x,y,r] of [[-19,-9,6],[10,-26,5],[20,-7,7],[-4,1,8],[-14,17,5]]) {
      c.save(); c.translate(x,y);
      for (let i = 0; i < 5; i++) { c.rotate(TAU/5); oval(0, -r*.69, r*.55, r*.64, '#de3824'); }
      oval(0, 0, 2.3, 2.3, gold); c.restore();
    }
    mirror(() => {
      path('M31 -48 L64 -57 59 45 31 51Z', '#eb7f239e', bronze, 4);
      path('M31 -49 V51 M63 -52 L59 46 M44 -43 L55 -16 42 11 54 38', null, rim, 2.4);
      path('M0 -84 C19 -69 53 -56 79 -67 L67 -43 31 -36 H0 M0 76 L33 69 68 51 66 40 29 47 H0', jade, gold, 3);
      path('M0 -77 Q27 -57 65 -57 L60 -51 30 -45 H0 M0 53 H33 L65 45 M0 67 L30 62 61 51', null, rim, 2);
      for (let i = 0; i < 5; i++) oval(6+i*11, -54-i*i*.28, 2.7, 2.7, gold);
      oval(68, 53, 5, 5, '#ee4522', gold);
    });
    path('M0 -77 L12 -59 0 -45 -12 -59Z M0 50 L10 60 0 70 -10 60Z', brass, rim);
  }

  function carp({ c, path, oval, silk, light }) {
    const fin = silk(-62, 60, gold, '#ff411c', '#c91920', '#ffb54c');
    path('M-46 -21 Q-33 -45 -48 -55 Q-10 -64 14 -33 M-27 26 Q-35 43 -12 60 Q-10 44 8 35', fin, gold);
    path('M-62 0 C-19 -58 56 -49 66 -4 C50 50 -21 55 -62 0Z',
      silk(-41, 38, '#be081c', '#ff5f15', '#ffb237', '#fff1b3'), rim, 3);
    for (let i = 0; i < 5; i++) {
      const x = -42 + i*14;
      const rows = [1,2,3,4,3][i];
      for (let j = 0; j < rows; j++) {
        const y = (j - (rows-1)/2)*15;
        path('M'+x+' '+(y-8)+'q-15 8 0 16q7 -8 0 -16', '#f25b1c8c', gold, 1.8);
      }
    }
    path('M22 -35 Q4 -5 23 30 Q61 21 66 -4 Q60 -32 22 -35Z',
      light(43, -15, 38, '#ffb039', '#ff491c', '#df1420'), gold);
    oval(42, -11, 12, 12, rim, bronze);
    oval(44, -11, 8, 8, ink); oval(47, -14, 3, 3, '#fff');
    path('M53 6 Q62 10 67 1 Q77 -9 80 1 Q80 10 75 6', null, gold, 3);
    path('M16 7 Q-4 4 -17 24 Q10 30 16 7Z', fin, rim);
    path('M12 11 L-9 21 M-32 -50 L-20 -35 M-16 -49 L-7 -39', null, gold, 1.8);
  }

  function tail({ path, silk, mirror }) {
    mirror(() => {
      path('M7 0 C-18 -8 -32 -46 -76 -42 Q-65 -35 -63 -20 Q-47 12 7 0Z',
        silk(-42, 0, '#ffb82e', '#ed2916', '#ff6541'), rim, 2.5);
      path('M-6 0 Q-43 -8 -65 -35 M-10 -2 Q-36 -2 -54 -20', null, gold);
    });
  }

  function petals(front) {
    return ({ c, path, oval, silk, light }) => {
      if (front) {
        oval(0, 38, 63, 12, silk(29, 52, '#49b4a2', '#15524e'), gold);
      } else {
        oval(0, -7, 51, 53, light(0, -7, 51, '#fffbed', gold, '#ff871400'));
        path('M0 7 C-32 -21 6 -40 -3 -66 C12 -45 32 -11 0 7', silk(-66, 5, '#ff8436', rim, '#fff'), rim);
      }
      const pink = silk(-76, 0, '#c72456', '#ff6391', '#fff8cd');
      const inner = silk(-69, 0, '#fffad3', '#ff9eac', '#e7294b');
      for (const angle of (front ? [-1.25, 1.25, -.71, .71, 0] : [-.94,.94,-.49,.49])) {
        c.save(); c.translate(0, front ? 39 : 18); c.rotate(angle);
        if (front) c.scale(1, .74 + Math.abs(angle)*.21);
        path('M0 0 Q-39 -22 0 -76 Q39 -22 0 0Z', front ? inner : pink, rim);
        path('M0 -6 Q-10 -29 0 -66 Q10 -29 0 -6', null, '#ffefbcac', 1.6);
        c.restore();
      }
    };
  }

  function sky({ path, oval, light }) {
    path('M-60 -53 Q-4 -79 60 -53 Q64 -15 37 58 Q0 73 -37 58 Q-64 -15 -60 -53Z',
      light(0, 52, 126, '#fffcd3', '#ffd144', '#ff7b20', '#ed3616', '#a9191d'), '#ffcb6b', 2.4);
    path('M-60 -53 L-32 -48 -21 61 -37 58 Q-64 -15 -60 -53 M60 -53 L34 -48 22 60 37 58 Q64 -15 60 -53', '#b51f213d');
    path('M-58 -53 Q0 -40 58 -53 M-33 -48 L-21 59 M33 -48 L21 59 M-47 11 Q0 21 47 11', null, '#ffd16da8', 1.5);
    oval(0, 59, 37, 8, '#ffed8f', bronze, 2);
    path('M-35 59 L0 64 35 59 M0 64 V51', null, '#a83510', 2);
    path('M-7 61 Q-12 53 2 33 Q1 44 8 50 Q13 64 -7 61', '#fffdeb', gold);
  }

  function tassel({ path, oval, brass, mirror }) {
    path('M0 0 V38 M0 6 L10 16 0 26 -10 16Z', null, gold, 3);
    mirror(() => {
      oval(10, 16, 6, 6, null, '#ff5b28', 3);
      for (let i = 0; i < 7; i++) {
        path('M0 34 Q'+ i +' 47 '+ (2 + i*1.8) +' '+(85-i%3*4),
          null, ['#ffc542','#ff4824','#ab1020'][i%3], 2.6);
      }
    });
    oval(0, 31, 6, 6, '#31af94', rim);
    path('M-5 36 H5 L8 45 H-8Z', brass, gold);
  }

  const bodies = { fu, palace, carp, lotus: petals(false), sky };
  const hues = { fu: '#ff5522', palace: '#ffc246', carp: '#ff8222', lotus: '#ff7492', sky: '#ff8b24' };
  const front = petals(true);
  const lights = [[.09,.67],[.393,.715],[.465,.783],[.536,.653],[.704,.782],[.851,.597],[.93,.818]];
  const lifetime = 4.8;

  function halo(ctx, x, y, radius, color, alpha) {
    const glow = sprite(color, ({ oval, light }) => {
      oval(0, 0, 100, 100, light(0, 0, 100, '#fff2b7', color + 'a6', color + '38', color + '0e', color + '00'));
    });
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= alpha;
    ctx.drawImage(glow, x-radius, y-radius, radius*2, radius*2);
    ctx.restore();
  }

  function draw(ctx, kind, t, open = 1) {
    function part(id, draw) { ctx.drawImage(sprite(id, draw), -100, -100, 200, 200); }
    function pendant(x, y, size, phase) {
      ctx.save(); ctx.translate(x, y);
      ctx.rotate(Math.sin(phase + t * 4.5) * (.18 + .14*Math.exp(-t*2)));
      ctx.scale(size, size);
      part('tassel', tassel);
      ctx.restore();
    }

    ctx.save();
    if (kind === 'carp') {
      ctx.translate(29, 0);
      ctx.save(); ctx.translate(-56, 0);
      ctx.rotate(.24 * Math.sin(t * 6)); ctx.scale(.86 + .14 * Math.cos(t*6), 1);
      part('tail', tail); ctx.restore();
    }
    if (kind === 'lotus') {
      ctx.save(); ctx.scale(.65 + .35 * open, 1);
      part(kind, bodies[kind]); ctx.restore();
      ctx.translate(0, -7 * (1-open) + Math.sin(t*2)*2);
      ctx.scale(.38 + .62 * open, 1);
      part('front', front);
    } else {
      part(kind, bodies[kind]);
    }
    if (kind === 'fu') pendant(0, 70, .84, 0);
    if (kind === 'palace') {
      pendant(0, 77, .74, 0);
      pendant(-67, 55, .55, .6);
      pendant(67, 55, .55, -.6);
    }
    if (kind === 'sky') halo(ctx, 0, 54, 49, hues.sky, .57 + .18 * Math.sin(11*t));
    ctx.restore();
  }

  function preview(button) {
    if (button.querySelector('canvas')) return;
    const kind = button.dataset.lantern;
    const icon = document.createElement('canvas');
    icon.setAttribute('aria-hidden', 'true');
    icon.width = icon.height = 96;
    const ctx = icon.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const hanging = kind === 'fu' || kind === 'palace';
    const scale = hanging ? .41 : kind === 'sky' ? .55 : .44;
    ctx.setTransform(scale, 0, 0, scale, 48, hanging ? 36 : 48);
    draw(ctx, kind, 0);
    button.prepend(icon);
  }

  function create(ctx, theme) {
    const root = document.documentElement;
    const bar = document.querySelector('.lantern-palette');
    const buttons = Array.from(bar.querySelectorAll('button'));
    buttons.forEach(preview);
    bar.hidden = false;
    const wish = document.getElementById('lantern-wish');
    const verse = wish.textContent;
    const lamps = [];
    let width, height, sceneW, sceneH, stacked, town, imageW, imageH, wallH, chat, title;
    let elapsed = 0, last = -10, previous, far = [], alternate = false;
    const clearWish = () => {
      if (previous) previous.removeAttribute('data-lit');
      if (wish.textContent !== verse) wish.textContent = verse;
    };

    function layout() {
      chat = document.querySelector('.chat-window').getBoundingClientRect();
      title = document.querySelector('.spring-greeting').getBoundingClientRect();
      wallH = document.querySelector('.bg-wallpaper').getBoundingClientRect().height;
      stacked = chat.left < width * .25 || wallH < height;
      sceneW = stacked ? width : chat.left;
      sceneH = stacked ? Math.max(100, chat.top) : height;
      town = theme.id === 'spring-festival' && !root.hasAttribute('data-bing-wallpaper');
      // 与壁纸的 left center / cover 对齐，窄屏只在聊天框上方布景。
      imageW = Math.max(width, wallH * 1672/941);
      imageH = imageW * 941/1672;
      const room = town ? sceneW - title.right : sceneW;
      const count = Math.min(theme.particles.density, Math.max(5, Math.round(room / 38)));
      far = Array.from({ length: count }, (_, i) => ({
        phase: (i + .14 + Math.random()*.65) / count,
        lane: (i*.618 + .25) % 1, speed: 1 / (18 + Math.random()*18),
        size: (i % 5 === 2 ? 2.5 : .42 + Math.random()) * clamp(sceneH / 57, 7, 17)
      }));
    }

    function launch(x, y, button) {
      if (elapsed - last < .19 || document.hidden || root.hasAttribute('data-loading') ||
          document.querySelector('dialog[open]')) return;
      const picked = x !== undefined;
      // 碰到近景屋檐下的红灯，点亮同款福灯。其余位置随机换样。
      if (!button && town && root.hasAttribute('data-wallpaper') &&
          Math.hypot(x - .087*imageW, y - (wallH/2 - .21*imageH)) < .06*imageW) {
        button = buttons[0];
      }
      if (!button) {
        const others = buttons.filter(b => b !== previous);
        button = others[Math.floor(Math.random()*others.length)];
      }
      const kind = button.dataset.lantern;
      const fish = kind === 'carp';
      // 在题字和聊天框之间放灯。直接点在门窗上或宽屏右侧时，沿点击处上方的小片留白升起。
      let left = !town && !stacked && !picked ? sceneW*.61 : title.right, right = sceneW;
      if (picked && !stacked && x > chat.right && width - chat.right > 82) {
        left = chat.right; right = width;
      } else if (picked && x < title.left && title.left > 84) {
        left = 0; right = title.left;
      }
      const space = right - left;
      const radius = Math.min(space * .385, sceneW * .123, sceneH * (stacked ? .152 : .097), 91);
      const lane = alternate ? .33 : .63;
      if (!picked) alternate = !alternate;
      const cx = clamp(picked ? x : left + space*lane, left + radius*1.25, right - radius*1.25);
      const cy = clamp(picked ? y : sceneH * (stacked ? .66 : .57),
        radius*1.35 + (stacked ? 32 : 44), sceneH - radius*1.43);
      for (const old of lamps) {
        if (Math.hypot(cx-old.x, cy-old.y) < radius * 1.55) old.life = Math.min(old.life, old.age + .4);
      }
      if (lamps.length >= 4) lamps.shift();
      const direction = cx > (left+right)/2 ? -1 : 1;
      const travel = (direction > 0 ? right-cx : cx-left) - radius*.68;
      lamps.push({
        kind, x: cx, y: cy, radius, direction, age: 0, life: lifetime,
        drift: direction * Math.min(travel, radius * (fish ? 2.9 : .84)),
        phase: Math.random()*TAU
      });
      clearWish();
      button.setAttribute('data-lit', '');
      if (town) wish.textContent = button.dataset.wish;
      previous = button;
      last = elapsed;
      document.dispatchEvent(new CustomEvent('lantern-light', { detail: { kind, x: cx/width } }));
    }

    // 远处的孔明灯从山脊升起，随高度缩小。画面中可辨认的窗灯有轻微明暗变化。
    function horizon() {
      const scenic = town && root.hasAttribute('data-wallpaper');
      const left = scenic ? Math.max(.316 * imageW, title.right) : 0;
      const top = (wallH - imageH)/2;
      const bottom = scenic ? top + imageH*.59 : sceneH;
      const quiet = Math.min(1, (elapsed-last)*3, Math.max(0, lifetime-elapsed+last));
      if (scenic) {
        halo(ctx, .087*imageW, top + .30*imageH, .112*imageW, hues.fu,
          .12 + .04 * Math.cos(elapsed*2) + .25 * Math.exp((last-elapsed)*3));
        for (const [x,y] of lights) {
          halo(ctx, x*imageW, top + y*imageH, imageW*(x < .1 ? .084 : .035), hues.sky,
            .13 + .07*Math.sin(x*24 + elapsed*1.7) + .28*Math.exp(-6*Math.abs(elapsed-last-x*1.6)));
        }
      }
      for (const p of far) {
        const u = (p.phase + elapsed * p.speed) % 1;
        const x = left + (.06 + p.lane*.88) * (sceneW - left) + sceneW*.022*Math.sin(p.phase*25 + elapsed*.45);
        const y = bottom*(1-u);
        const size = p.size * (1 - .57*u);
        ctx.save();
        // 前景亮起时压低远灯，淡出在导航文字下方。
        const fade = clamp((y - (stacked ? 32 : 12))/42, 0, 1);
        ctx.globalAlpha = Math.min(u*7, 1, (1-u)*5) * fade * (scenic ? .87 : .45) * (1 - .63*quiet);
        ctx.translate(x, y);
        ctx.rotate(Math.sin(elapsed + p.phase*14)*.12);
        halo(ctx, 0, 0, size*2.45, hues.sky, .88);
        ctx.imageSmoothingQuality = 'medium';
        ctx.drawImage(sprite('sky', sky), -size, -size, size*2, size*2);
        ctx.restore();
      }
    }

    function float(lamp) {
      const { kind, age: t, phase, radius, direction } = lamp;
      const fish = kind === 'carp', lotus = kind === 'lotus';
      const u = t/lifetime, ease = 1-Math.exp(-t*3.75);
      const sway = Math.sin(phase + t * (fish ? 3.7 : 2));
      const x = lamp.x + lamp.drift * (fish ? u : u*u) + (sway - Math.sin(phase))*radius*.085;
      const rise = (lamp.y - radius*.9) * (.28*ease + .72*u*u);
      const y = lamp.y - rise + sway*radius*(fish ? .19 : .056);
      const size = radius * (1 - .76*u*u) * (1 - .72*Math.exp(-t*8));
      ctx.save();
      ctx.globalAlpha = Math.min(1, t*10, (lamp.life-t)/.75);
      halo(ctx, x, y, size*2.15, hues[kind], .64 + .14*Math.sin(t*4));
      // 初亮时的金箔随阻力散开，后几粒跟随灯底上升。
      for (let i = 0; i < 24; i++) {
        const a = phase + i * 2.4;
        const b = t - i*.048;
        if (b < 0 || b > 1.9) continue;
        const distance = radius * (.55 + (1-Math.exp(-b*2)) * (i%4 + 2)*.28);
        const k = Math.sin(b/1.9*Math.PI) * (.64 + .34*Math.sin(t*9+a));
        const dx = x + Math.sin(a)*distance;
        const dy = y + Math.cos(a)*distance - b*radius*.39;
        halo(ctx, dx, dy, k*8, gold, .96);
        ctx.fillStyle = rim;
        ctx.fillRect(dx-k, dy-2*k, k*2, k*4);
      }
      ctx.translate(x, y);
      ctx.rotate(sway * (lotus ? .045 : .105) - direction*(fish ? .22 : .025));
      ctx.scale(size/100 * (fish ? direction : 1), size/100);
      ctx.imageSmoothingQuality = 'medium';
      draw(ctx, kind, t, ease);
      ctx.restore();
    }

    function tick(dt) {
      if (document.hidden || root.hasAttribute('data-loading')) return;
      elapsed += dt;
      horizon();
      for (let i = lamps.length-1; i >= 0; i--) {
        lamps[i].age += dt;
        if (lamps[i].age >= lamps[i].life) lamps.splice(i, 1);
      }
      for (const lamp of lamps) float(lamp);
      if (!lamps.length && previous && previous.hasAttribute('data-lit')) {
        clearWish();
        alternate = false;
      }
    }

    function light(event) {
      const button = event.target.closest('button[data-lantern]');
      if (button) launch(undefined, undefined, button);
    }
    function clear() {
      lamps.length = 0;
      clearWish();
      alternate = false;
      last = -10;
      document.dispatchEvent(new CustomEvent('lantern-stop'));
    }
    function refresh() { clear(); layout(); }
    bar.addEventListener('click', light);
    document.addEventListener('wallpaperchange', refresh);
    return {
      launch, tick,
      resize(w, h) {
        width = w; height = h;
        if (lamps.length) clear();
        layout();
      },
      stop() {
        document.removeEventListener('wallpaperchange', refresh);
        bar.removeEventListener('click', light);
        bar.hidden = true;
        clear();
      }
    };
  }

  window.Lanterns = { create };
})();
