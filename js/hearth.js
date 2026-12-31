/* 冬夜围炉：从远至近合成透明画片。海报是首帧和加载失败时的回退，不参与分层渲染。
 * 图层原点对应 .github/scripts/generate_hearth.py，单位均为原画像素。
 */
(function () {
  'use strict';
  const root = document.documentElement;
  const canvas = document.getElementById('hearth-view');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  // 原点 x、y，满幅视差，离焦时的降采样倍率。相邻平面之间可插入雾、降水或光照。
  const planes = {
    sky:    [48, 0, 0.4, 3],
    ranges: [48, 184, 2, 4],
    woods:  [48, 184, 5, 2], powder: [48, 184, 5],
    plum:   [96, 0, 8], frost: [96, 0, 8],
    room:   [0, 0, 11],
    table:  [0, 696, 18], kettle: [200, 526, 21], cup: [436, 754, 22],
    mist:   [0, 0, 3]
  };
  // 室外空气透射、谷雾浓度、风速、离焦量。室内不受这层调色影响。
  const weather = {
    clear: { tint: '#061c3b0d', mist: .13, wind: .25, blur: 0 },
    snow:  { tint: '#9ccbea25', mist: .32, wind: .52, blur: .15 },
    rain:  { tint: '#06172c70', mist: .36, wind: 1,   blur: .35 },
    fog:   { tint: '#91afc66b', mist: .82, wind: .36, blur: .68 }
  };
  let scene, sky, view, loading, frame, last, elapsed = 0;
  const eye = { x: 0, y: 0, targetX: 0, targetY: 0 };
  const clamp = x => Math.max(0, Math.min(1, x));
  const { sin, cos, sqrt, exp, PI } = Math;

  function buffer(width, height) {
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    return c.getContext('2d');
  }

  async function loadScene() {
    const art = {}, soft = {};
    await Promise.all(Object.keys(planes).map(async name => {
      const image = new Image();
      // 隐藏标签页的 decode() 可能一直等到前台才完成。用 load 绘制静止首帧。
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('缺少围炉图层：' + name));
        image.src = 'assets/wallpapers/hearth/' + name + '.webp';
      });
      art[name] = image;
      const blur = planes[name][3];
      if (blur) {
        const small = buffer(image.width / blur, image.height / blur);
        small.imageSmoothingQuality = 'high';
        small.drawImage(image, 0, 0, small.canvas.width, small.canvas.height);
        soft[name] = small.canvas;
      }
    }));
    const flake = buffer(20, 20);
    const halo = flake.createRadialGradient(10, 10, 0, 10, 10, 10);
    halo.addColorStop(0, '#fff'); halo.addColorStop(.38, '#e1eeffcc'); halo.addColorStop(1, '#ccdcff00');
    flake.fillStyle = halo;
    flake.fillRect(0, 0, 20, 20);
    return { art, soft, flake: flake.canvas, lights: makeLights(), fire: raster(120, 50), vapor: raster(68, 96) };
  }

  // 小范围像素计算，复用位图，避免在每帧回读整幅画或依赖 WebGL。
  function raster(w, h) {
    const surface = buffer(w, h);
    const image = surface.createImageData(w, h);
    return {
      pixels: image.data,
      paint(x, y, width, height) {
        surface.putImageData(image, 0, 0);
        ctx.drawImage(surface.canvas, x, y, width, height);
      }
    };
  }

  // 各受光面的局部几何：[离桌高度、朝向观者的深度、法线 xyz、漫反射系数]。
  // 炉火不是全屏径向渐变；在低分辨率网格上逐点计算入射角及距离衰减。
  function receiver(left, top, w, h, step, geometry, glossy) {
    const map = raster(w / step, h / step);
    const points = [];
    for (let y = 0, i = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step, i += 4) {
        const u = left + x + step / 2, v = top + y + step / 2;
        const p = geometry(u, v);
        if (p) {
          points.push({ i, u, height: p[0], z: p[1], nx: p[2], ny: p[3], nz: p[4], gain: p[5] });
          map.pixels[i + 3] = 255;
        }
      }
    }
    return light => {
      const pixels = map.pixels;
      for (const p of points) {
        const x = light.x - p.u, y = light.height - p.height, z = light.z - p.z;
        const d2 = x*x + y*y + z*z;
        const incidence = Math.max(0, (x*p.nx + y*p.ny + z*p.nz) / sqrt(d2));
        let intensity = p.gain * incidence / (1 + d2 / 18700);
        // 漆面沿视线方向拉长的反射，随火心左右移动。
        if (glossy && p.z > 32) intensity += .9 / (1 + x*x/420 + (z+65)*(z+65)/6500);
        const value = light.power * intensity;
        pixels[p.i] = value * 176;
        pixels[p.i + 1] = value * 75;
        pixels[p.i + 2] = value * 19;
      }
      ctx.globalCompositeOperation = 'screen';
      map.paint(left, top, w, h);
      ctx.globalCompositeOperation = 'source-over';
    };
  }

  function makeLights() {
    return {
      wall: receiver(104, 624, 560, 172, 4, (u, v) =>
        [832-v, -242, 0, 0, 1, clamp(Math.min(u-104, 664-u, v-624, 796-v)/46)]),
      table: receiver(0, 782, 660, 120, 3, (u, v) => {
        if (v < 843 && u > 181 && u < 401) return; // 炉壁和炉脚遮光
        const shadow = u > 494 && v < 836 ? .14 : 1;
        return [0, (v-831)*3, 0, 1, 0, shadow * (.65 + .13*sin(v*1.34))];
      }, true),
      kettle: receiver(204, 682, 168, 56, 2, (u, v) => {
        const nx = (u-290)/84, ny = (687-v)/54;
        const nz = sqrt(Math.max(0, 1-nx*nx-ny*ny));
        if (nz && v < 736) return [831-v, nz*72, nx, ny, nz, .98];
      }),
      cup: receiver(457, 765, 82, 54, 1, (u, v) => {
        const nx = (u-497) / (41 - (v-765)*.29);
        if (Math.abs(nx) > 1) return;
        const nz = sqrt(1-nx*nx);
        return [821-v, nz*36, nx, -.23, nz, v < 772 ? 2.2 : 1.42];
      })
    };
  }

  // 连续噪声用于上升的热流；固定种子使关闭动效后的构图可重现。
  const field = Float32Array.from({ length: 4096 }, (_, i) => (sin(i * 417.31) * 1234.1 % 1));
  function noise(x, y) {
    const a = Math.floor(x), b = Math.floor(y), i = a + b*64;
    x -= a; y -= b;
    x *= x*(3-2*x); y *= y*(3-2*y);
    return (field[i&4095]*(1-x) + field[(i+1)&4095]*x)*(1-y) +
      (field[(i+64)&4095]*(1-x) + field[(i+65)&4095]*x)*y;
  }

  function furnace(t, light) {
    const fire = scene.fire, rgba = fire.pixels;
    for (let y = 0, i = 0; y < 50; y++) {
      const rise = y*.079 + t*6;
      for (let x = 0; x < 120; x++, i += 4) {
        const dx = (x + 235 - light.x) / 60;
        const hot = y/50 - .23 + (light.height-58)/78 - .58*dx*dx +
          .44*noise(x*.069, rise) + .12*noise(x*.18, rise*2.1);
        rgba[i] = 255;
        rgba[i+1] = 95 + hot*256;
        rgba[i+2] = hot*hot*228;
        rgba[i+3] = clamp(hot*4) * 201 * light.power;
      }
    }
    ctx.save();
    ctx.clip(furnace.mouth);
    ctx.fillStyle = 'rgba(104,23,4,.41)';
    ctx.fillRect(232, 755, 126, 60);
    fire.paint(235, 758, 120, 50);
    ctx.restore();
  }
  // 留出前排的炭块；火舌在炭后升起，不能盖过炉壁。
  furnace.mouth = new Path2D('M244 764 Q249 759 260 761 L340 759 Q359 763 346 796 L331 803 Q330 777 315 792 L308 805 L282 806 Q297 784 278 786 Q267 787 265 804 L250 805 Q232 790 244 764');

  function steam(x, y, width, height, t, wind, light) {
    const vapor = scene.vapor, rgba = vapor.pixels;
    for (let row = 0, i = 0; row < 96; row++) {
      const h = 1 - row/96, phase = h*6 - t*1.55;
      const spread = 4.4 + h*13;
      const drift = h*(wind*12 + 10*sin(phase*1.45) + 8*noise(phase, t*.3));
      for (let col = 0; col < 68; col++, i += 4) {
        const u = (col - 34 - drift)/spread;
        const wisp = u + .62*noise(col*.075, phase*2) + .26*noise(col*.15, phase*3);
        const opacity = exp(-wisp*wisp*1.8) * (.68 + .32*noise(u*2, phase*2.6));
        rgba[i] = 245; rgba[i+1] = 226; rgba[i+2] = 220 - 45*light.power*(1-h);
        rgba[i+3] = 125*opacity*clamp((1-h)*1.5)*clamp(h*35);
      }
    }
    vapor.paint(x-width/2, y-height, width, height);
  }

  function plane(name, defocus = 0) {
    const [x, y] = planes[name], image = scene.art[name];
    ctx.drawImage(image, x, y);
    if (defocus > 0) {
      ctx.globalAlpha = defocus;
      ctx.drawImage(scene.soft[name], x, y, image.width, image.height);
      ctx.globalAlpha = 1;
    }
  }

  function project(depth, y = 0) {
    ctx.save();
    ctx.translate(eye.x*depth, y + eye.y*depth*.48);
  }

  function interior(t, wind) {
    const { lights } = scene;
    const light = {
      x: 293 + 12*noise(3, t*3.7) + 6*sin(t*3.2),
      height: 58 + 10*noise(9, t*5.2), z: 54 + 7*sin(t*3.8),
      power: .82 + .19*sin(t*4.1) + .3*noise(5, t*7) + .12*noise(11, t*14)
    };
    project(planes.room[2]);
    // 竖屏拉长窗洞的中段，保留上下窗棂比例，给聊天窗下面的茶桌让出空间。
    const { sill, scale, anchor } = view;
    const room = scene.art.room;
    if (sill) {
      ctx.drawImage(room, 0, 0, 1672, 480, 0, 0, 1672, 480);
      ctx.drawImage(room, 0, 480, 1672, 75, 0, 480, 1672, 75+sill);
      ctx.drawImage(room, 0, 555, 1672, 386, 0, 555+sill, 1672, 386);
    } else plane('room');
    ctx.translate(0, sill);
    lights.wall(light);
    ctx.restore();

    project(planes.table[2]);
    ctx.translate(anchor*(1-scale), 941*(1-scale));
    ctx.scale(scale, scale);
    plane('table');
    lights.table(light);
    furnace(t, light);
    // 以接触点为轴投影立体器物：壶柄有独立视差，壶底和杯托不滑离桌面。
    for (const [name, base, sx, sy, width, height] of [
      ['kettle', 735, 390, 644, 122, 154], ['cup', 824, 496, 768, 99, 126]
    ]) {
      ctx.save();
      const offset = (planes[name][2]-planes.table[2]) / (base-planes[name][1]);
      ctx.translate(0, base);
      ctx.transform(1, 0, -offset*eye.x, 1-offset*eye.y*.45, 0, 0);
      ctx.translate(0, -base);
      plane(name);
      lights[name](light);
      steam(sx, sy, width, height, t + sx, wind, light);
      ctx.restore();
    }
    ctx.restore();
  }

  const flakes = Array.from({ length: 426 }, (_, i) => ({
    x: 64 + 1410*((i*.618034)%1), y: (i*173.29)%843, z: .17 + .83*((i*.3571)%1)
  }));
  function precipitation(t, front, wind) {
    if (sky !== 'snow' && sky !== 'rain') return;
    const rain = sky === 'rain';
    project(front ? 9 : 4);
    ctx.fillStyle = ctx.strokeStyle = '#eaf6ff';
    for (const p of flakes) {
      if ((p.z > .79) !== front) continue;
      const z = p.z, y = (p.y + t*(rain ? 675 : 52)*z) % 843;
      const x = p.x + (rain ? -y*.114 + 42 : (11 + 25*z)*sin(t*.8 + p.y)) + wind*13*z;
      ctx.globalAlpha = (rain ? .37 : .84)*z;
      ctx.beginPath();
      if (rain) {
        ctx.lineWidth = .35 + z*.8;
        ctx.moveTo(x, y); ctx.lineTo(x-3.1*z, y+27*z);
        ctx.stroke();
      } else if (front) {
        const radius = 3 + 5*(z-.79)*4;
        ctx.drawImage(scene.flake, x-radius, y-radius, radius*2, radius*2);
      } else {
        ctx.arc(x, y, .45 + 2.2*z*z, 0, PI*2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 在窗台外沿收住降水。覆雪固定在窗框坐标；雨滴落下时溅出短促的小水珠。
  function ledge(t) {
    if (sky !== 'snow' && sky !== 'rain') return;
    project(planes.room[2], view.sill);
    ctx.fillStyle = '#cbdfee99';
    if (sky === 'snow') {
      ctx.beginPath();
      ctx.moveTo(100, 625);
      for (let x = 100; x <= 1440; x += 3) {
        ctx.lineTo(x, 617 - x*.004 - 1.7*sin(.034*x) + 1.5*noise(.13*x, 3));
      }
      ctx.lineTo(1440, 625);
      ctx.fill();
    } else {
      for (let i = 0; i < 42; i++) {
        const age = (t*1.7 + i*.317) % 1;
        if (age > .42) continue;
        const x = 122 + (i*287 + Math.floor(t*1.7 + i*.317)*53) % 1300;
        const y = 620 - x*.004 - age*(.42-age)*154;
        ctx.globalAlpha = 1 - age/.42;
        ctx.fillRect(x-18*age, y, 1.6, 1.8);
        ctx.fillRect(x+14*age, y+1, 1.2, 1.4);
      }
    }
    ctx.restore();
  }

  function exterior(t, air, wind) {
    const { sill, moonX, moonY, depthScale } = view;
    const focus = clamp(air.blur + .25 - eye.y*.28);
    ctx.fillStyle = '#163758';
    ctx.fillRect(0, 0, 1672, 941);
    project(planes.sky[2]);
    ctx.translate(moonX-694, moonY-146);
    plane('sky', focus*.7);
    if (sky === 'clear') {
      ctx.fillStyle = '#ffedca';
      for (const p of flakes.slice(0, 102)) {
        ctx.globalAlpha = .24 + .23*sin(p.x + t*p.z*2);
        ctx.fillRect(p.x, p.y*.3, 1.8*p.z, 1.8*p.z);
      }
    }
    ctx.restore();
    project(planes.ranges[2], sill);
    ctx.translate(0, 616*(1-depthScale));
    ctx.scale(1, depthScale);
    plane('ranges', focus);
    ctx.restore();
    ctx.fillStyle = air.tint;
    ctx.fillRect(0, 0, 1672, 941);
    const mist = scene.art.mist;
    project(planes.mist[2], sill);
    ctx.globalAlpha = air.mist;
    ctx.drawImage(mist, 140 + sin(t*.12)*120, 309, 1050, 230);
    ctx.drawImage(mist, 230 + cos(t*.15)*114, 400, 1320, 195);
    ctx.restore();
    precipitation(t, false, wind);
    project(planes.woods[2], sill);
    plane('woods', focus*.52);
    if (sky === 'snow') plane('powder');
    ctx.restore();
    project(6);
    ctx.globalAlpha = air.mist*.73;
    ctx.drawImage(mist, -284 + sin(t*.12)*110, 426+sill, 1260, 258);
    if (sky !== 'clear') ctx.drawImage(mist, 160 + cos(t*.09)*112, 12, 1200, 290);
    ctx.restore();
    project(planes.plum[2]);
    ctx.translate(115, 137); ctx.rotate(wind*.007); ctx.translate(-115, -137);
    plane('plum');
    if (sky === 'snow') plane('frost');
    if (sky === 'rain') {
      ctx.fillStyle = '#cce7ffb3';
      for (const [x, y] of [[225, 185], [407, 209], [492, 165], [573, 227]]) {
        const age = (t+x) % 4.3;
        ctx.beginPath();
        ctx.ellipse(x, y + 1 + 710*Math.max(0, age-3.27)**2, 1.3, 1+age*.48, 0, 0, PI*2);
        ctx.fill();
      }
    }
    ctx.restore();
    precipitation(t, true, wind);
    ledge(t);
  }

  function draw() {
    const air = weather[sky];
    const wind = air.wind * (sin(elapsed*.83) + .5*sin(elapsed*1.87));
    exterior(elapsed, air, wind);
    interior(elapsed, wind);
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (last && now-last < 32) return;
    const dt = last ? Math.min(.1, (now-last)/1000) : 0;
    last = now;
    elapsed += dt;
    const ease = 1-exp(-dt*4.6);
    eye.x += (eye.targetX + .09*sin(elapsed*.31) - eye.x)*ease;
    eye.y += (eye.targetY + .09*sin(elapsed*.43) - eye.y)*ease;
    draw();
  }

  function resize() {
    if (!scene) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    // 预留相机行程；背板最大按美术原尺寸绘制，不随高分屏像素数无限增长。
    const zoom = Math.max(w/1628, h/917);
    const width = w/zoom, height = h/zoom;
    const left = 22 + (1628-width)*.09, top = 12 + (917-height)*.81;
    const portrait = w <= 760 && h > w;
    const scale = Math.min(portrait ? .53 : 1, Math.max(.48, width / 866));
    const anchor = scale === 1 ? 0 : Math.min(left + width*.29, (left-22)/(1-scale));
    const moonX = Math.min(694, left + width*(portrait ? .78 : .38));
    const moonY = Math.max(top+72, portrait ? 110 : 88 + 58*clamp((moonX-550)/90));
    view = { scale, anchor, sill: (1-scale)*315, moonX, moonY, depthScale: Math.max(.52, height/917) };
    const resolution = Math.min(1, zoom*window.devicePixelRatio);
    canvas.width = Math.round(width*resolution);
    canvas.height = Math.round(height*resolution);
    ctx.setTransform(resolution, 0, 0, resolution, -left*resolution, -top*resolution);
    draw();
  }

  function center() { eye.targetX = eye.targetY = 0; }
  function aim(event) {
    // 触摸只在背景上带动镜头，不接管表单、滚动或设备方向权限。
    if (!frame || (event.pointerType === 'touch' && event.target.closest('.chat-window, button, a, dialog'))) return;
    eye.targetX = 1 - 2*clamp(event.clientX/window.innerWidth);
    eye.targetY = 1 - 2*clamp(event.clientY/window.innerHeight);
  }

  function motion() {
    cancelAnimationFrame(frame);
    frame = last = 0;
    if (!scene) return;
    if (root.dataset.motion === 'reduce') {
      center();
      eye.x = eye.y = elapsed = 0;
      draw();
    } else if (!document.hidden) frame = requestAnimationFrame(tick);
  }

  async function refresh() {
    const theme = window.__theme;
    sky = !root.hasAttribute('data-bing-wallpaper') && theme.motif === 'hearth' && theme.sky;
    root.toggleAttribute('data-hearth', !!sky);
    if (!sky) {
      scene = loading = null;
      motion();
      canvas.hidden = true;
      canvas.width = canvas.height = 1;
      return;
    }
    if (!scene) {
      if (loading) return;
      const pending = loading = loadScene();
      try {
        const result = await pending;
        if (loading !== pending) return;
        scene = result;
      } catch (e) {
        // 网络错误或缺少图层时，保留 CSS 海报和可用的聊天界面。
        if (loading === pending) {
          loading = null;
          console.warn('围炉使用静态壁纸', e);
        }
        return;
      }
    }
    canvas.hidden = false;
    resize();
    motion();
  }

  document.addEventListener('themechange', refresh);
  document.addEventListener('wallpaperchange', refresh);
  document.addEventListener('visibilitychange', motion);
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', aim, { passive: true });
  window.addEventListener('pointerup', event => { if (event.pointerType === 'touch') center(); });
  window.addEventListener('pointercancel', center);
  document.addEventListener('pointerleave', center);
  window.addEventListener('blur', center);
  new MutationObserver(motion).observe(root, { attributes: true, attributeFilter: ['data-motion'] });
  // 默认 Bing 启动时，不为即将被覆盖的冬夜主题提前下载所有图层。
  Promise.resolve(window.__bingWallpaperReady).then(refresh);
})();
