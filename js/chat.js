/*
 * 聊天引擎：消息渲染、打字机节奏、意图路由、历史续聊。
 */
(function () {
  'use strict';

  var theme = window.__theme;
  var SITE = window.SITE;
  var STORE_KEY = 'homepage.chat.v1';
  var MAX_HISTORY = 100;

  var $msgs = document.getElementById('messages');
  var $quick = document.getElementById('quick-replies');
  var $form = document.getElementById('composer');
  var $input = document.getElementById('composer-input');
  var $motion = document.getElementById('motion-toggle');

  // ---- 动效开关：首次访问默认开，之后沿用访客的选择 ----
  var MOTION_KEY = 'homepage.motion.v1';

  function storedMotion() {
    try { return localStorage.getItem(MOTION_KEY); } catch (e) { return null; }
  }
  var reducedMotion = storedMotion() === 'off';

  function syncParticles() {
    if (!window.Particles) return;
    if (reducedMotion) window.Particles.stop();
    else window.Particles.start(theme.particles, theme.vars['--accent'], theme);
  }

  function renderMotionBtn() {
    $motion.setAttribute('aria-pressed', String(!reducedMotion));
    $motion.textContent = reducedMotion ? '动效：关' : '动效：开';
  }

  $motion.addEventListener('click', function () {
    reducedMotion = !reducedMotion;
    try { localStorage.setItem(MOTION_KEY, reducedMotion ? 'off' : 'on'); } catch (e) {}
    document.documentElement.dataset.motion = reducedMotion ? 'reduce' : 'full';
    renderMotionBtn();
    syncParticles();
  });

  // 背景留给互动，保留消息、表单、链接和弹窗的原生菜单。
  document.addEventListener('contextmenu', function (event) {
    if (!event.target.closest('.messages, input, textarea, select, a, dialog, [contenteditable]')) {
      event.preventDefault();
    }
  });

  // ---- 氛围音乐开关：首次访问默认开，之后沿用访客的选择 ----
  // 自动播放被拦截时，由 js/audio.js 等待首次点击/按键后重试。
  var MUSIC_KEY = 'homepage.music.v1';
  var $music = document.getElementById('music-toggle');
  var musicOn = (function () {
    try { return localStorage.getItem(MUSIC_KEY) !== 'off'; } catch (e) { return true; }
  })();

  // 首次拆分时沿用旧开关，避免给已静音的访客突然打开音效。
  var EFFECTS_KEY = 'homepage.effects.v1';
  var $effects = document.getElementById('effects-toggle');
  var effectsOn = musicOn;
  try {
    var savedEffects = localStorage.getItem(EFFECTS_KEY);
    if (savedEffects === null) localStorage.setItem(EFFECTS_KEY, effectsOn ? 'on' : 'off');
    else effectsOn = savedEffects === 'on';
  } catch (e) {}

  function renderEffectsBtn() {
    $effects.setAttribute('aria-pressed', String(effectsOn));
    $effects.textContent = effectsOn ? '音效：开' : '音效：关';
  }

  $effects.addEventListener('click', function () {
    effectsOn = !effectsOn;
    try { localStorage.setItem(EFFECTS_KEY, effectsOn ? 'on' : 'off'); } catch (e) {}
    renderEffectsBtn();
    if (window.AmbientAudio) window.AmbientAudio.setEffectsEnabled(effectsOn);
  });

  var BACKGROUND_MUSIC_KEY = 'homepage.backgroundMusic.v1';
  var $backgroundMusic = document.getElementById('background-music-toggle');
  var backgroundMusicOn = false;
  try { backgroundMusicOn = localStorage.getItem(BACKGROUND_MUSIC_KEY) === 'on'; } catch (e) {}

  function syncBackgroundMusic() {
    $backgroundMusic.setAttribute('aria-pressed', String(backgroundMusicOn));
    $backgroundMusic.textContent = backgroundMusicOn ? '后台播放：开' : '后台播放：关';
    if (window.AmbientAudio) window.AmbientAudio.setBackgroundMusic(backgroundMusicOn);
  }

  $backgroundMusic.addEventListener('click', function () {
    backgroundMusicOn = !backgroundMusicOn;
    try { localStorage.setItem(BACKGROUND_MUSIC_KEY, backgroundMusicOn ? 'on' : 'off'); } catch (e) {}
    syncBackgroundMusic();
  });

  function renderMusicBtn() {
    $music.setAttribute('aria-pressed', String(musicOn));
    $music.textContent = musicOn ? '音乐：开' : '音乐：关';
  }

  document.addEventListener('musicchange', function (event) {
    if (musicOn !== event.detail.enabled) {
      musicOn = event.detail.enabled;
      try { localStorage.setItem(MUSIC_KEY, musicOn ? 'on' : 'off'); } catch (e) {}
    }
    renderMusicBtn();
  });

  $music.addEventListener('click', function () {
    musicOn = !musicOn;
    try { localStorage.setItem(MUSIC_KEY, musicOn ? 'on' : 'off'); } catch (e) {}
    renderMusicBtn();
    if (window.AmbientAudio) window.AmbientAudio.setEnabled(musicOn); // 点击本身是合法手势
  });

  // ---- 跟随天气：默认关；打开后请求定位，拉 Open-Meteo 当前天气，叠加音效层 ----
  // 定位权限被拒 / 拉取失败都安静跳过，不影响其他功能
  var WEATHER_KEY = 'homepage.weather.v1';
  var $weather = document.getElementById('weather-toggle');
  var weatherTimer = null;
  var localMood = null;
  function syncMood() {
    var sky = theme.sky && !document.documentElement.hasAttribute('data-bing-wallpaper') && theme.sky;
    if (window.AmbientAudio) window.AmbientAudio.setMood(sky ? 'hearth-' + (sky === 'rain' ? 'rain' : 'snow') : localMood);
  }
  document.addEventListener('wallpaperchange', syncMood);
  function updateWeather(code) {
    localMood = moodFromCode(code);
    ThemeEngine.setWeather(code == null ? null : code === 45 || code === 48 ? 'fog' :
      localMood === 'wind' ? 'snow' : localMood ? 'rain' : 'clear');
    checkTheme();
    syncMood();
  }
  var weatherOn = (function () {
    try { return localStorage.getItem(WEATHER_KEY) === 'on'; } catch (e) { return false; }
  })();

  function renderWeatherBtn() {
    $weather.setAttribute('aria-pressed', String(weatherOn));
    $weather.textContent = weatherOn ? '天气：开' : '天气：关';
  }

  // WMO 天气码 → 音效档位
  function moodFromCode(code) {
    if (code === 95 || code === 96 || code === 99) return 'thunder';      // 雷暴
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain'; // 毛毛雨/雨/阵雨
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'wind'; // 雪
    return null;
  }

  function fetchWeather(lat, lon) {
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat +
      '&longitude=' + lon + '&current=weather_code';
    return fetch(url).then(function (r) { return r.json(); }).then(function (d) {
      var code = d && d.current && d.current.weather_code;
      if (weatherOn && Number.isFinite(code)) updateWeather(code);
    });
  }

  // ---- 蓝调时刻：太阳在地平线下 4°–8°（民用晨昏蒙影深处），早晚各一段，约 20–40 分钟 ----
  // 有经纬度 + 时间即可本地算太阳高度角，无需网络。每分钟检查一次。
  var blueTimer = null;
  // 蓝调时刻曲目：本地文件名（对应 assets/audio/<名字>.mp3）或 http(s) 直链
  var BLUEHOUR_TRACK = 'reverie';

  function sunElevation(lat, lon, date) {
    var rad = Math.PI / 180;
    var doy = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) -
      Date.UTC(date.getUTCFullYear(), 0, 0)) / 86400000);
    var utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
    var B = (360 / 365) * (doy - 81) * rad;
    var eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // 均时差（分钟）
    var decl = -23.44 * Math.cos((360 / 365) * (doy + 10) * rad);              // 赤纬（度）
    var hourAngle = ((utcMin + eot + 4 * lon) / 4 - 180) * rad;                // 时角（东经为正）
    var latR = lat * rad, dR = decl * rad;
    return Math.asin(Math.sin(latR) * Math.sin(dR) +
      Math.cos(latR) * Math.cos(dR) * Math.cos(hourAngle)) / rad;
  }

  function checkBlueHour(lat, lon) {
    if (!window.AmbientAudio) return;
    var e = sunElevation(lat, lon, new Date());
    window.AmbientAudio.setMoment(e <= -4 && e >= -8 ? BLUEHOUR_TRACK : null);
  }

  function startBlueHour(lat, lon) {
    checkBlueHour(lat, lon);
    blueTimer = setInterval(function () { checkBlueHour(lat, lon); }, 60 * 1000);
  }

  function stopBlueHour() {
    clearInterval(blueTimer); blueTimer = null;
    if (window.AmbientAudio) window.AmbientAudio.setMoment(null);
  }

  function startWeather() {
    if (!('geolocation' in navigator)) { weatherOn = false; renderWeatherBtn(); return; }
    navigator.geolocation.getCurrentPosition(function (pos) {
      if (!weatherOn) return;
      // 坐标裁到两位小数（约 1km 精度），够用也更克制
      var lat = parseFloat(pos.coords.latitude.toFixed(2));
      var lon = parseFloat(pos.coords.longitude.toFixed(2));
      fetchWeather(lat, lon).catch(function () {});
      clearInterval(weatherTimer);
      weatherTimer = setInterval(function () {
        fetchWeather(lat, lon).catch(function () {});
      }, 30 * 60 * 1000); // 半小时刷新一次天气
      startBlueHour(lat, lon); // 蓝调时刻纯本地计算，同一组坐标复用
    }, function () {
      // 拒绝定位：安静关闭开关
      weatherOn = false;
      try { localStorage.setItem(WEATHER_KEY, 'off'); } catch (e) {}
      renderWeatherBtn();
    });
  }

  function stopWeather() {
    clearInterval(weatherTimer); weatherTimer = null;
    stopBlueHour();
    updateWeather(null);
  }

  $weather.addEventListener('click', function () {
    weatherOn = !weatherOn;
    try { localStorage.setItem(WEATHER_KEY, weatherOn ? 'on' : 'off'); } catch (e) {}
    renderWeatherBtn();
    if (weatherOn) startWeather(); else stopWeather();
  });

  // ---- 外观 ----
  function applyPersona() {
    if (window.PandaAvatar) window.PandaAvatar.refresh();
    document.getElementById('peer-name').textContent = theme.persona.name;
    document.getElementById('peer-status').textContent = theme.persona.status;
    document.title = SITE.profile.name + ' · 主页';
  }

  // ---- 口令解锁 ----
  // 源码只存口令的 SHA-256 哈希；命中后解锁隐藏主题和 locked 内容。
  var KEY_STORE = 'homepage.key.v1';
  var unlocked = false;

  function sha256Hex(s) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    });
  }

  function secretConfigured() {
    return SITE.secret && SITE.secret.sha256 && SITE.secret.sha256.indexOf('REPLACE') !== 0;
  }

  function tryUnlock(key) {
    if (!key || !secretConfigured()) return Promise.resolve(false);
    return sha256Hex(key.trim()).then(function (h) {
      if (h !== SITE.secret.sha256.toLowerCase()) return false;
      unlocked = true;
      try { localStorage.setItem(KEY_STORE, key.trim()); } catch (e) {}
      return true;
    }).catch(function () { return false; });
  }

  // ---- 工具 ----
  function rand(min, max) { return min + Math.random() * (max - min); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function delay(ms) { return new Promise(function (r) { setTimeout(r, reducedMotion ? 0 : ms); }); }

  function esc(s) {
    return s.replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function scrollBottom() {
    $msgs.scrollTop = $msgs.scrollHeight;
  }

  // ---- 历史 ----
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; }
    catch (e) { return []; }
  }
  function saveMsg(side, html) {
    var h = loadHistory();
    h.push({ side: side, html: html, ts: Date.now() });
    if (h.length > MAX_HISTORY) h = h.slice(-MAX_HISTORY);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(h)); } catch (e) {}
  }

  // ---- 渲染 ----
  function addMsg(side, html, opts) {
    opts = opts || {};
    var li = document.createElement('li');
    li.className = 'msg ' + side + (opts.hongbao ? ' hongbao' : '');
    var time = new Date(opts.ts || Date.now());
    var ts = ('0' + time.getHours()).slice(-2) + ':' + ('0' + time.getMinutes()).slice(-2);
    li.innerHTML = '<div class="bubble">' + html + '</div><span class="ts">' + ts + '</span>';
    $msgs.appendChild(li);
    scrollBottom();
    if (!opts.restore) saveMsg(side, html);
    hydrateProjects(li);
    return li;
  }

  var typingEl = null;
  function typingOn() {
    typingEl = document.createElement('li');
    typingEl.className = 'msg bot typing';
    typingEl.innerHTML = '<div class="bubble"><i></i><i></i><i></i></div>';
    $msgs.appendChild(typingEl);
    scrollBottom();
  }
  function typingOff() {
    if (typingEl) { typingEl.remove(); typingEl = null; }
  }

  // 机器人逐条回复：typing -> 延迟 -> 冒出
  var chain = Promise.resolve();
  function botSay(items) {
    chain = chain.then(function () {
      return items.reduce(function (p, item) {
        return p.then(function () {
          typingOn();
          return delay(rand(theme.typingDelay[0], theme.typingDelay[1])).then(function () {
            typingOff();
            if (typeof item === 'string') item = { html: item };
            addMsg('bot', item.html, { hongbao: item.hongbao });
            return delay(250);
          });
        });
      }, Promise.resolve());
    });
    return chain;
  }

  // ---- 六爻占卜：对话里问事 → 掷六次铜钱 → 成卦释义 + 排盘 ----
  var liuyao = null; // { stage: 'ask'|'toss', question, tosses }
  var chartTexts = []; // 排盘文本注册表，供“复制排盘”按钮按序号取

  function liuyaoTossLabel() {
    return '🪙 掷铜钱（第' + (liuyao.tosses.length + 1) + '次）';
  }
  function liuyaoReplies() {
    return [
      { label: liuyaoTossLabel(), action: function () { liuyaoToss(); } },
      { label: '不占了', action: function () { liuyaoCancel(); } }
    ];
  }

  function startLiuyao() {
    if (!window.LiuYao) return ['占卜模块没加载出来，刷新试试？'];
    liuyao = { stage: 'ask', question: '', tosses: [] };
    renderQuickReplies([{ label: '不占了', action: function () { liuyaoCancel(); } }]);
    return [
      '好，铜钱备好。🪙',
      '六爻讲究「一事一占」：先说说你想问什么（事业、感情、财运……都行），然后默想此事，连掷六次铜钱成卦。',
      '你问的是？'
    ];
  }

  function liuyaoCancel() {
    liuyao = null;
    renderQuickReplies();
    botSay(['好，这事就先放着，想占了随时来。']);
  }

  function liuyaoAsk(text) {
    liuyao.question = text.slice(0, 50);
    liuyao.stage = 'toss';
    renderQuickReplies(liuyaoReplies());
    botSay(['记下了。默想此事，开始掷铜钱——从下往上，一共六次。']);
  }

  // 掷一次；用户消息由调用方负责回显（按钮在 renderQuickReplies 里，输入在 userSend 里）
  function liuyaoToss() {
    if (!liuyao || liuyao.stage !== 'toss') return;
    var t = LiuYao.toss();
    liuyao.tosses.push(t);
    var n = liuyao.tosses.length;
    var coinStr = t.coins.map(function (c) { return c === 3 ? '字' : '背'; }).join('·');
    var msgs = [
      '第' + n + '掷：' + coinStr + ' —— ' + t.name + ' ' + (t.yang ? '⚊' : '⚋') +
        (t.moving ? '（动爻 ' + t.mark + '）' : ''),
      { html: '<pre class="chart">' + esc(LiuYao.progress(liuyao.tosses)) + '</pre>' }
    ];
    if (n < 6) {
      renderQuickReplies(liuyaoReplies());
      botSay(msgs);
    } else {
      finishLiuyao(msgs);
    }
  }

  function finishLiuyao(msgs) {
    var chart = LiuYao.build(liuyao.tosses, liuyao.question, new Date());
    var text = LiuYao.format(chart);
    chartTexts.push(text);
    var idx = chartTexts.length - 1;
    msgs.push('卦成了：' + chart.ben.hex.n +
      (chart.bian ? ' 之 ' + chart.bian.hex.n : '（六爻安静，无动爻）') + '。');
    msgs.push('《' + chart.ben.hex.n + '》' + chart.ben.hex.c + ' —— ' + chart.ben.hex.b);
    if (chart.bian) msgs.push('变卦《' + chart.bian.hex.n + '》：' + chart.bian.hex.b);
    msgs.push('更细的断法（用神、生克、应期）我就不逞能了——这是完整排盘，复制给 AI 让它细断 👇');
    msgs.push({
      html: '<pre class="chart">' + esc(text) + '</pre>' +
        '<button type="button" class="copy-chart" data-idx="' + idx + '">复制排盘</button>'
    });
    liuyao = null;
    renderQuickReplies();
    botSay(msgs);
  }

  // “复制排盘”按钮（事件委托，历史消息恢复后按钮失效则静默忽略）
  $msgs.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.copy-chart') : null;
    if (!btn) return;
    var text = chartTexts[+btn.getAttribute('data-idx')];
    if (!text || !navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(function () { btn.textContent = '已复制 ✓'; });
  });

  // ---- 私信小纸条：访客写留言，直接进站主邮箱 ----
  function startNote() {
    if (!window.Note) return ['小纸条模块没加载出来，刷新试试？'];
    if (!window.Note.ready()) return ['小纸条还没接通，站主配好密钥就能用了。'];
    return [
      '给你一张小纸条——写完点「递出去」，内容会直接进我邮箱，别人看不到。',
      { html: window.Note.card() }
    ];
  }

  // ---- 意图 ----
  function renderProjectCards(projects) {
    var html = '<div class="cards project-cards">';
    projects.forEach(function (p) {
      if (p.locked && !unlocked) return;
      html += '<a class="card project-card" href="' + esc(p.link) + '" target="_blank" rel="noopener">' +
        '<span class="project-card-top"><span class="card-tag">' + esc(p.tag || '代码仓库') + '</span><span aria-hidden="true">↗</span></span>' +
        '<strong>' + esc(p.title) + '</strong>' +
        '<span class="project-description">' + esc(p.desc || '还没有写项目介绍，去仓库看看吧。') + '</span>';
      if (typeof p.stars === 'number') {
        html += '<span class="project-meta"><span aria-label="' + p.stars + ' 个 Star">☆ ' + p.stars + '</span>' +
          '<span aria-label="' + p.forks + ' 个 Fork"><svg class="project-fork-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 5v2a4 4 0 0 0 4 4m4-6v2a4 4 0 0 1-4 4v2"/><circle cx="4" cy="3" r="2"/><circle cx="12" cy="3" r="2"/><circle cx="8" cy="14" r="1.5"/></svg>' + p.forks + '</span>';
        if (p.updatedAt) html += '<time datetime="' + esc(p.updatedAt) + '">更新于 ' + esc(p.updatedAt.slice(0, 10).replace(/-/g, '.')) + '</time>';
        html += '</span>';
      }
      html += '</a>';
    });
    return html + '</div>';
  }

  function projectCards() {
    if (!window.GitHubProjects || !window.GitHubProjects.available()) return renderProjectCards(SITE.profile.projects);
    return '<div class="project-collection" data-github-projects aria-busy="true">' +
      '<p class="project-loading" role="status">正在看看 GitHub 上的项目…</p></div>';
  }

  function hydrateProjects(li) {
    var panel = li.querySelector('[data-github-projects]');
    if (!panel) return;
    li.classList.add('project-response');
    function render(result) {
      if (!panel.isConnected) return;
      var nearBottom = $msgs.scrollHeight - $msgs.scrollTop - $msgs.clientHeight < 64;
      var automatic = ['live', 'cache', 'stale'].indexOf(result.source) !== -1;
      var projects = automatic ? result.projects.concat(SITE.profile.projects.filter(function (p) { return p.locked && unlocked; })) : SITE.profile.projects;
      var user = (SITE.githubProjects && SITE.githubProjects.username) || (window.IDENTITY && window.IDENTITY.github);
      panel.innerHTML = '<div class="project-heading"><strong>公开作品</strong><span>' +
        (automatic ? 'GitHub · 最近推送' : '项目选集') + '</span></div>' +
        (projects.length ? renderProjectCards(projects) : '<p class="project-empty">还没有可展示的公开项目，之后再来看看吧。</p>') +
        (result.source === 'stale' ? '<p class="project-note">这是上次看到的项目，最新动态可以去 GitHub 看看。</p>' : '') +
        (!automatic ? '<p class="project-note">先看看这几项作品，更多项目在 GitHub。</p>' : '') +
        (user ? '<a class="project-more" href="https://github.com/' + encodeURIComponent(user) + '?tab=repositories" target="_blank" rel="noopener">去 GitHub 看全部 <span aria-hidden="true">↗</span></a>' : '');
      panel.setAttribute('aria-busy', 'false');
      // 列表展开时先展示第一张卡片；访客已向上翻阅则保留其位置。
      if (nearBottom) {
        if (li.offsetHeight > $msgs.clientHeight) $msgs.scrollTop += li.getBoundingClientRect().top - $msgs.getBoundingClientRect().top - 16;
        else scrollBottom();
      }
    }
    if (!window.GitHubProjects) { render({ source: 'fallback', projects: [] }); return; }
    window.GitHubProjects.load().then(render, function () { render({ source: 'fallback', projects: [] }); });
  }

  function contactCard() {
    var html = '<div class="cards">';
    SITE.profile.contacts.forEach(function (c) {
      html += '<a class="card" href="' + esc(c.href) + '" target="_blank" rel="noopener">' +
        '<strong>' + esc(c.label) + '</strong><span>' + esc(c.value) + '</span></a>';
    });
    return html + '</div>';
  }

  function intentReply(intent) {
    switch (intent) {
      case 'who':
        return SITE.profile.bio.slice();
      case 'projects':
        return ['做过的部分项目，点卡片就能去看看：', { html: projectCards() }];
      case 'now':
        return SITE.profile.now.slice();
      case 'contact':
        return ['这是我的“名片”，随时来撩：', { html: contactCard() }];
      case 'liuyao':
        return startLiuyao();
      case 'note':
        return startNote();
      case 'bainian':
        return [
          '给你拜年啦！🎊',
          '祝你新的一年：代码一次跑通，需求永不改稿，想做的事都能成。',
          { html: '🧧 赛博红包拿好，图个吉利！', hongbao: true }
        ];
      case 'birthday-wish':
        return ['谢谢！🎂', '愿望分你一个：愿你也被这个世界温柔以待。'];
      case 'chat':
        return [pick(SITE.smalltalk)];
      default:
        return [pick(SITE.fallback)];
    }
  }

  // ---- 路由 ----
  function route(text) {
    var lower = text.toLowerCase();
    for (var i = 0; i < SITE.keywords.length; i++) {
      var k = SITE.keywords[i];
      if (k.themeOnly && k.themeOnly !== theme.id) continue;
      var hit = k.keys.some(function (key) { return lower.indexOf(key.toLowerCase()) !== -1; });
      if (!hit) continue;
      if (k.intent) return intentReply(k.intent);
      return k.reply.map(function (r, idx) {
        return (k.hongbao && idx === 0) ? { html: r, hongbao: true } : r;
      });
    }
    // 数字/字母较多的“真问题”兜底提示用快捷回复，纯闲聊用 smalltalk
    return [pick(text.length <= 6 ? SITE.smalltalk : SITE.fallback)];
  }

  function userSend(text) {
    text = text.trim();
    if (!text) return;
    addMsg('user', esc(text));
    // 占卜流程中的输入优先接管：取消 / 记下所问 / 记一掷
    if (liuyao) {
      if (/^(不占了?|取消|算了)/.test(text)) liuyaoCancel();
      else if (liuyao.stage === 'ask') liuyaoAsk(text);
      else liuyaoToss();
      return;
    }
    // 任何输入都先悄悄试一次口令；命中则原地切到隐藏主题，未命中走正常路由
    tryUnlock(text).then(function (ok) {
      if (!ok) { botSay(route(text)); return; }
      // 原地换装，不再 location.reload()——重载会打断正在播的氛围音乐
      var unlockT = ThemeEngine.get(SITE.secret.unlocksTheme || 'birthday');
      botSay(['🎂 暗号正确！为你打开隐藏主题…']).then(function () {
        return delay(1000);
      }).then(function () {
        switchTheme(unlockT);
        if (!unlockT) botSay(['这个主题暂时没配好，不过暗号我记住了。']);
      });
    });
  }

  // ---- 快捷回复 ----
  // 传 items 时渲染临时按钮（占卜流程用，带 action）；不传则回到当前主题的常驻按钮
  // 小纸条入口：密钥配好了才出现，附在常驻快捷回复最后（各主题通用，不用逐主题改）
  function noteEntry() {
    if (!SITE.note || !window.Note || !window.Note.ready() || !SITE.note.quickReply) return [];
    return [{ label: SITE.note.quickReply, intent: 'note' }];
  }

  function renderQuickReplies(items) {
    $quick.innerHTML = '';
    (items && items.length ? items : theme.quickReplies.concat(noteEntry())).forEach(function (q) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = q.label;
      btn.setAttribute('aria-label', q.label);
      btn.addEventListener('click', function () {
        addMsg('user', esc(q.label));
        if (q.action) { q.action(); return; }
        botSay(intentReply(q.intent));
      });
      $quick.appendChild(btn);
    });
  }

  // ---- 事件 ----
  $form.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $input.value;
    $input.value = '';
    userSend(v);
  });

  document.getElementById('clear-chat').addEventListener('click', function () {
    localStorage.removeItem(STORE_KEY);
    $msgs.innerHTML = '';
    greet(false);
  });

  // ---- 开场 ----
  function greet(returning) {
    var lines;
    if (returning) {
      lines = theme.returnGreetings ? [pick(theme.returnGreetings)]
        : ['又见面了。👋', '接着上次聊？'];
    } else {
      lines = [pick(theme.greetings)];
      if (Math.random() < 0.5 && theme.greetings.length > 1) {
        var second = pick(theme.greetings);
        if (second !== lines[0]) lines.push(second);
      }
      lines.push('不知道从何聊起的话，试试下面的快捷回复 👇');
    }
    botSay(lines);
  }

  // ---- 主题切换：原地换装，不重载页面（重载会把音乐一起带走） ----
  // 同时负责刷新问候语、快捷回复、粒子与背景音乐，等价于原来 location.reload() 后的效果
  function switchTheme(t) {
    if (!t) return false;
    theme = t;
    ThemeEngine.apply(t);
    applyPersona();
    if (liuyao) renderQuickReplies(liuyaoReplies());
    else renderQuickReplies();
    syncParticles();
    if (window.AmbientAudio) window.AmbientAudio.setTheme(theme);
    syncMood();
    return true;
  }

  document.addEventListener('theme-request', function (event) {
    switchTheme(ThemeEngine.select(event.detail));
  });

  // 跨过午夜（或跨过按小时命中的规则）时重新解析主题，只在真的变了的时候换装。
  // 用定期检查而不是一次性定时器，避免标签页休眠/系统挂起把定时器拖偏。
  function checkTheme() {
    // 保留口令解锁的主题。即便壁纸没变，头像的时辰和天气也可能已经更新。
    var storedKey = null;
    try { storedKey = localStorage.getItem(KEY_STORE); } catch (e) {}
    if (!(storedKey && secretConfigured())) {
      var next = ThemeEngine.resolve(new Date());
      if (next && next.id !== theme.id) return switchTheme(next);
    }
    if (window.PandaAvatar) window.PandaAvatar.refresh();
  }
  function scheduleThemeRefresh() {
    setInterval(checkTheme, 30 * 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) checkTheme(); });
    window.addEventListener('pageshow', function (event) { if (event.persisted) checkTheme(); });
  }

  function start() {
    applyPersona();
    renderQuickReplies();
    var history = loadHistory();
    if (history.length) {
      history.forEach(function (m) {
        // 跳过旧版已停用的游戏面板，不改写访客的聊天记录。
        if (m.side === 'bot' && /^<div class="sb sd"/.test(m.html)) return;
        addMsg(m.side, m.html, { restore: true, ts: m.ts });
      });
      greet(true);
    } else {
      greet(false);
    }
    scheduleThemeRefresh();

    renderMotionBtn();
    syncParticles();
    renderMusicBtn();
    renderEffectsBtn();
    syncBackgroundMusic();
    if (window.AmbientAudio) {
      window.AmbientAudio.setTheme(theme);
      syncMood();
      window.AmbientAudio.setEnabled(musicOn);
      window.AmbientAudio.setEffectsEnabled(effectsOn);
    }
    renderWeatherBtn();
    if (weatherOn) startWeather();
  }

  function boot() {
    // 口令来源：URL ?key= 优先，其次 localStorage 里存过的
    var urlKey = new URLSearchParams(location.search).get('key');
    var stored = null;
    try { stored = localStorage.getItem(KEY_STORE); } catch (e) {}
    var candidate = urlKey || stored;
    var check = candidate ? tryUnlock(candidate) : Promise.resolve(false);
    check.then(function (ok) {
      if (ok) {
        if (urlKey && history.replaceState) {
          history.replaceState(null, '', location.pathname); // 抹掉 URL 里的口令
        }
        var t = ThemeEngine.get(SITE.secret.unlocksTheme || 'birthday');
        if (t) switchTheme(t);
      }
      start();
    });
  }

  boot();
})();
