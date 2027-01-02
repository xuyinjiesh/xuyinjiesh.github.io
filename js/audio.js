/*
 * 氛围音乐：目录与主题搭配见 js/music.js，本地录音在 assets/audio/music/。
 * 回退链：时刻曲目 → 当前主题及备选 → 日常曲目 → 对应录音的远程源。
 * 时刻由调用方按太阳高度角喂入（见 js/chat.js 的蓝调时刻计算）。
 * 天气音效层：assets/audio/<mood>.mp3 或 .wav（rain / thunder / wind），低音量叠在音乐下，
 * 由调用方按“跟随天气”开关喂入 mood（见 js/chat.js）。
 * 烟花与花灯共用一次性音效播放器，跟随音效开关、主题和页面可见性。
 * 浏览器禁止手势前播放有声内容，play() 被拒时自动等待首次手势。
 * 切走标签页/切到别的 App：渐出至静音后暂停，回来从原进度渐入。
 * 页面卸载时立即收尾；前进/后退缓存恢复后可继续渐入。
 * 同时用 MediaSession 把曲目信息交给系统媒体控件。
 * 是否启用由调用方按站内开关决定（见 js/chat.js）。
 */
(function () {
  'use strict';

  var VOLUME = 0.3;
  var SFX_VOLUME = 0.15;
  var BURST_VOLUME = 0.25;
  var FADE_MS = 1500;
  var FADE_OUT_MS = 650;
  var FADE_STEP_MS = 25;

  var el = null;        // 音乐层
  var sfx = null;       // 天气音效层
  var enabled = false; // 音乐
  var effectsEnabled = false;
  var theme = null;
  var moment = null;    // 时刻曲目（如 'bluehour'）
  var mood = null;
  var moodSrc = null;
  var candidates = [];
  var candidateIdx = 0;
  // 曲目切换和页面显隐分别控制音量，切标签页不会打断换曲的回调。
  var fades = { music: null, sfx: null, bursts: null, musicPresence: null, presence: null };
  var levels = { music: 0, sfx: 0, bursts: 1, musicPresence: document.hidden ? 0 : 1, presence: document.hidden ? 0 : 1 };
  var pausedForVisibility = { music: false, sfx: false };
  var waitingForMusic = false;
  var waitingForSfx = false;
  var changingTrack = false;
  var currentTrack = null;
  var musicState = 'off';
  var backgroundMusic = false;
  var pageHiding = false;
  var musicAwayState = document.hidden;
  var awayState = document.hidden;
  var mediaSessionReady = false;
  var waitingGesture = false;
  var bursts = [];
  var lastBurstAt = -Infinity;
  var lastBurstIndex = -1;

  function isMusicAway() { return pageHiding || (document.hidden && !backgroundMusic); }

  function isAway() { return pageHiding || document.hidden; }

  function stopFade(key) {
    if (fades[key] !== null) clearTimeout(fades[key]);
    fades[key] = null;
  }

  function setLevel(key, value) {
    levels[key] = value;
    if (el) el.volume = Math.max(0, Math.min(1, levels.music * levels.musicPresence));
    if (sfx) sfx.volume = Math.max(0, Math.min(1, levels.sfx * levels.presence));
    bursts.forEach(function (voice) {
      voice.setVolume(voice.level * levels.bursts * levels.presence);
    });
  }

  function fadeTo(key, target, done, ms) {
    stopFade(key);
    var dur = ms === undefined ? FADE_MS : ms;
    var from = levels[key], t0 = performance.now();
    function step() {
      var k = dur > 0 ? Math.min((performance.now() - t0) / dur, 1) : 1;
      var eased = k * k * (3 - 2 * k);
      setLevel(key, from + (target - from) * eased);
      // 后台标签页会停止 rAF；音频渐变使用计时器，并按实际经过时间收尾。
      if (k < 1) fades[key] = setTimeout(step, FADE_STEP_MS);
      else { fades[key] = null; if (done) done(); }
    }
    step();
  }

  function tryPlay(elm) {
    var p = elm.play();
    if (p && p.catch) p.catch(function (e) {
      if (e && e.name === 'NotAllowedError') {
        if (elm === el) publishMusic('waiting');
        waitGesture();
      }
    });
  }

  function waitGesture() {
    if (waitingGesture) return;
    waitingGesture = true;
    var once = function (event) {
      if (event && event.type === 'pointerdown' && event.button !== 0) return;
      document.removeEventListener('pointerdown', once);
      document.removeEventListener('keydown', once);
      waitingGesture = false;
      if (isAway()) return;
      if (enabled && el && el.paused && el.src) tryPlay(el);
      if (effectsEnabled && sfx && sfx.paused && mood && moodSrc) tryPlay(sfx);
    };
    document.addEventListener('pointerdown', once);
    document.addEventListener('keydown', once);
  }

  function pauseForVisibility() {
    if (sfx && !sfx.paused) { pausedForVisibility.sfx = effectsEnabled && !!mood; sfx.pause(); }
    stopBursts(); // 一次性爆声离开后丢弃，返回时不从半截继续播放。
  }

  function pauseMusicForVisibility() {
    if (el && !el.paused) { pausedForVisibility.music = enabled; el.pause(); }
  }

  function syncMusicVisibility() {
    var away = isMusicAway();
    if (away === musicAwayState) return;
    musicAwayState = away;
    if (away) {
      fadeTo('musicPresence', 0, pauseMusicForVisibility, FADE_OUT_MS);
      return;
    }
    if (enabled && pausedForVisibility.music && el && el.src) {
      pausedForVisibility.music = false;
      tryPlay(el);
    }
    fadeTo('musicPresence', 1);
  }

  function onVisibility() {
    syncMusicVisibility();
    var away = isAway();
    if (away === awayState) return;
    awayState = away;
    if (away) {
      fadeTo('presence', 0, function () {
        if (isAway()) pauseForVisibility();
      }, FADE_OUT_MS);
      return;
    }
    if (effectsEnabled && pausedForVisibility.sfx && sfx && moodSrc) {
      pausedForVisibility.sfx = false;
      tryPlay(sfx);
    }
    fadeTo('presence', 1);
  }

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', function () {
    pageHiding = true;
    awayState = true;
    // 导航/刷新可能立即冻结或销毁页面，不能等待异步渐变结束。
    musicAwayState = true;
    stopFade('musicPresence');
    setLevel('musicPresence', 0);
    pauseMusicForVisibility();
    stopFade('presence');
    setLevel('presence', 0);
    pauseForVisibility();
  });
  window.addEventListener('pageshow', function () {
    pageHiding = false;
    onVisibility();
  });

  // ---- 系统媒体会话：让锁屏 / 系统媒体面板认识这个站 ----
  function trackLabel(src) {
    if (!src) return '';
    var s = String(src).split('?')[0].split('/').pop() || '';
    try { s = decodeURIComponent(s); } catch (e) {}
    return s.replace(/\.[a-z0-9]{2,4}$/i, '');
  }

  function setMediaMeta() {
    if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
    var title = currentTrack ? currentTrack.title : trackLabel(el && el.src) || '氛围音乐';
    var artist = currentTrack ? currentTrack.artist : (theme && theme.persona && theme.persona.name) || document.title || '';
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title,
        artist: artist,
        album: (theme && (theme.label || theme.id)) || ''
      });
    } catch (e) {}
  }

  function publishMusic(state) {
    musicState = enabled ? state : 'off';
    if (document.dispatchEvent && window.CustomEvent) {
      document.dispatchEvent(new CustomEvent('musicchange', {
        detail: { enabled: enabled, state: musicState, track: currentTrack }
      }));
    }
  }

  function setPlaybackState(state) {
    publishMusic(state);
    if (!('mediaSession' in navigator)) return;
    try { navigator.mediaSession.playbackState = state; } catch (e) {}
  }

  function ensureMediaSession() {
    if (!('mediaSession' in navigator) || mediaSessionReady) return;
    mediaSessionReady = true;
    setMediaMeta();
    // 系统面板上的播放/暂停只切音乐，保持与站内「音乐」按钮同一份状态
    try {
      navigator.mediaSession.setActionHandler('play', function () { window.AmbientAudio.setEnabled(true); });
      navigator.mediaSession.setActionHandler('pause', function () { window.AmbientAudio.setEnabled(false); });
      navigator.mediaSession.setActionHandler('stop', function () { window.AmbientAudio.setEnabled(false); });
    } catch (e) {}
  }

  // ---- 音乐层 ----
  function ensureEl() {
    if (el) return;
    el = new Audio();
    el.loop = true;
    el.playsInline = true;
    el.volume = 0;
    el.addEventListener('error', onError);
    el.addEventListener('playing', function () {
      if (!enabled) { el.pause(); return; }
      if (isMusicAway() && levels.musicPresence === 0) {
        pausedForVisibility.music = true;
        el.pause();
        return;
      }
      if (waitingForMusic) {
        waitingForMusic = false;
        fadeTo('music', VOLUME);
      }
      setPlaybackState('playing');
    });
    el.addEventListener('pause', function () { setPlaybackState('paused'); });
    ensureMediaSession();
  }

  function onError() {
    if (!enabled || changingTrack) return;
    candidateIdx++;
    if (candidateIdx < candidates.length) load(candidates[candidateIdx]);
    else publishMusic('unavailable');
  }

  function buildCandidates(t) {
    var list = [];
    var library = window.MusicLibrary;
    if (library && t && t.musicTrack) {
      var tracks = [];
      var momentTrack = library.get(moment);
      if (momentTrack) tracks.push(momentTrack);
      else if (moment) list.push(/^https?:\/\//.test(moment) ? moment : 'assets/audio/' + moment + '.mp3');
      tracks.push(t.musicTrack);
      tracks = tracks.concat(t.musicFallbacks || [], library.forTheme('default'));
      tracks.forEach(function (track) { if (list.indexOf(track.src) === -1) list.push(track.src); });
      tracks.forEach(function (track) { if (track.download && list.indexOf(track.download) === -1) list.push(track.download); });
      return list;
    }
    if (moment) list.push(/^https?:\/\//.test(moment) ? moment : 'assets/audio/' + moment + '.mp3'); // 时刻曲目优先（蓝调时刻等），可配直链
    if (t && t.music) list.push(t.music); // 主题可直接指定远程 URL（如 Pixabay CDN 直链）
    if (t && t.id) list.push('assets/audio/' + t.id + '.mp3');
    if (t && t.season && t.season !== t.id) list.push('assets/audio/' + t.season + '.mp3');
    list.push('assets/audio/default.mp3');
    return list;
  }

  function load(src) {
    stopFade('music');
    setLevel('music', 0);
    waitingForMusic = true;
    currentTrack = window.MusicLibrary ? window.MusicLibrary.findSource(src) : null;
    el.src = src;
    setMediaMeta(); // 换曲后同步系统媒体信息
    publishMusic('loading');
    if (isMusicAway()) pausedForVisibility.music = true;
    else tryPlay(el);
  }

  function startPlayback() {
    changingTrack = false;
    candidates = buildCandidates(theme);
    candidateIdx = 0;
    load(candidates[0]);
  }

  function changeTrack() {
    waitingForMusic = false;
    changingTrack = true;
    fadeTo('music', 0, startPlayback);
  }

  // ---- 天气音效层 ----
  var SFX_EXTS = ['mp3', 'wav']; // 无转码工具时可直接放 .wav
  var sfxCandidates = [], sfxIdx = 0;

  function ensureSfx() {
    if (sfx) return;
    sfx = new Audio();
    sfx.loop = true;
    sfx.volume = 0;
    sfx.addEventListener('playing', function () {
      if (!effectsEnabled || !mood || !moodSrc) { sfx.pause(); return; }
      if (isAway() && levels.presence === 0) {
        pausedForVisibility.sfx = true;
        sfx.pause();
        return;
      }
      if (waitingForSfx) {
        waitingForSfx = false;
        fadeTo('sfx', SFX_VOLUME);
      }
    });
    sfx.addEventListener('error', function () {
      if (!effectsEnabled || !mood) return;
      sfxIdx++;
      if (sfxIdx < sfxCandidates.length) loadSfx(sfxCandidates[sfxIdx]);
      // 全部缺失：安静跳过
    });
  }

  function loadSfx(src) {
    stopFade('sfx');
    setLevel('sfx', 0);
    waitingForSfx = true;
    moodSrc = src;
    sfx.src = src;
    if (isAway()) pausedForVisibility.sfx = true;
    else tryPlay(sfx);
  }

  function applyMood() {
    if (!effectsEnabled) return; // 音效开关关闭时只记 mood，保持安静
    if (!mood) {
      stopFade('sfx');
      waitingForSfx = false;
      pausedForVisibility.sfx = false;
      if (sfx && moodSrc) fadeTo('sfx', 0, function () { sfx.pause(); moodSrc = null; });
      return;
    }
    ensureSfx();
    var formats = mood.indexOf('hearth-') === 0 ? ['wav'] : SFX_EXTS;
    var next = formats.map(function (e) { return 'assets/audio/' + mood + '.' + e; });
    if (sfxCandidates[0] === next[0] && moodSrc) {
      stopFade('sfx');
      waitingForSfx = true;
      if (isAway()) pausedForVisibility.sfx = true;
      else if (sfx.paused) tryPlay(sfx);
      else { waitingForSfx = false; fadeTo('sfx', SFX_VOLUME); }
      return;
    }
    sfxCandidates = next;
    sfxIdx = 0;
    fadeTo('sfx', 0, function () {
      loadSfx(sfxCandidates[0]);
    });
  }

  // 只预解码当前场景的音效。缓存按素材名区分，切换场景后可复用。
  var reports = {
    peony: ['fireworks-1', .28], willow: ['fireworks-2', .19], ring: ['fireworks-3', .29],
    heart: ['fireworks-4', .27], bouquet: ['fireworks-5', .31]
  };
  var lanternCues = {
    fu: ['lantern-fu', .11], palace: ['lantern-palace', .2], carp: ['lantern-carp', .22],
    lotus: ['lantern-lotus', .17], sky: ['lantern-sky', .16]
  };
  var sounds = {
    fireworks: ['fireworks-lift'].concat(Object.values(reports).map(function (r) { return r[0]; })),
    lanterns: Object.values(lanternCues).map(function (r) { return r[0]; })
  };
  var audioContext = null;
  var buffers = new Map();
  var lastLiftAt = -Infinity;

  function soundPath(id) { return 'assets/audio/' + id + '.wav?v=4'; }

  function prepareSounds(event) {
    if (event && event.type === 'pointerdown' && event.button !== 0) return;
    var effects = theme && theme.particles && sounds[theme.particles.type];
    if (!effectsEnabled || isAway() || !effects ||
        !window.AudioContext || !window.fetch || document.documentElement.dataset.motion === 'reduce') return;
    if (!audioContext) {
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      try { audioContext = new AudioContext(); } catch (e) { return; }
    }
    if (audioContext.state === 'suspended') audioContext.resume().catch(function () {});
    effects.forEach(function (id) {
      if (buffers.has(id)) return;
      buffers.set(id, null);
      fetch(soundPath(id)).then(function (response) { return response.arrayBuffer(); })
        .then(function (bytes) { return audioContext.decodeAudioData(bytes); })
        .then(function (buffer) { buffers.set(id, buffer); })
        .catch(function () { /* 单个素材解码失败时交给 Audio。 */ });
    });
  }
  document.addEventListener('pointerdown', prepareSounds);
  document.addEventListener('keydown', prepareSounds);

  function stopBursts() {
    bursts.slice().forEach(function (voice) { voice.stop(); });
    lastBurstAt = lastLiftAt = -Infinity;
  }
  document.addEventListener('firework-stop', stopBursts);
  document.addEventListener('lantern-stop', stopBursts);

  function playShot(id, level, rate, x) {
    var a = null;
    var voice = {
      lift: id === 'fireworks-lift',
      level: level,
      cleanup: function () {
        if (a) {
          a.removeEventListener('ended', voice.cleanup);
          a.removeEventListener('error', voice.cleanup);
        }
        var i = bursts.indexOf(voice);
        if (i !== -1) bursts.splice(i, 1);
      }
    };
    var volume = level * levels.bursts * levels.presence;
    var buffer = buffers.get(id);
    if (buffer && audioContext.state === 'running') {
      var source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      var gain = audioContext.createGain();
      gain.gain.value = volume;
      source.connect(gain);
      if (audioContext.createStereoPanner) {
        var panner = audioContext.createStereoPanner();
        panner.pan.value = Math.max(-.68, Math.min(.68, (x - .5) * 1.36));
        gain.connect(panner).connect(audioContext.destination);
      } else gain.connect(audioContext.destination);
      voice.setVolume = function (v) { gain.gain.value = v; };
      voice.stop = function () { source.stop(); voice.cleanup(); };
      source.onended = voice.cleanup;
      bursts.push(voice);
      source.start();
      return;
    }

    // 浏览器不支持 Web Audio 或第一次点击还在解码时，及时播放同一段本地音效。
    a = new Audio();
    a.src = soundPath(id);
    a.volume = volume;
    a.playbackRate = rate;
    a.preservesPitch = false;
    a.playsInline = true;
    voice.setVolume = function (v) { a.volume = v; };
    voice.stop = function () { a.pause(); voice.cleanup(); };
    a.addEventListener('ended', voice.cleanup);
    a.addEventListener('error', voice.cleanup);
    bursts.push(voice);
    var p = a.play();
    if (p && p.catch) p.catch(voice.cleanup);
  }

  document.addEventListener('firework-launch', function (event) {
    if (!effectsEnabled || isAway() || bursts.some(function (voice) { return voice.lift; })) return;
    var now = performance.now();
    if (now - lastLiftAt < 380) return;
    lastLiftAt = now;
    prepareSounds();
    var d = event.detail;
    playShot('fireworks-lift', d.auto ? .012 : .031, .75 / d.flight, d.x);
  });

  function playCue(event) {
    if (!effectsEnabled || isAway()) return;
    var lantern = event.type === 'lantern-light';
    var d = event.detail;
    var cue = d && (lantern ? lanternCues : reports)[d.kind];
    if (lantern && !cue) return;
    var now = performance.now();
    var playing = bursts.filter(function (voice) { return !voice.lift; }).length;
    if (playing >= 3 || now - lastBurstAt < 140) return;
    lastBurstAt = now;
    if (cue) {
      if (lantern) prepareSounds();
      var level = cue[1] * (d.auto ? .52 : 1) / Math.sqrt(1 + playing);
      playShot(cue[0], level, .96 + Math.random() * .08, d.x);
    } else {
      // 兼容未标记花型的爆发事件。
      var count = Object.keys(reports).length;
      lastBurstIndex = (lastBurstIndex + 1 + Math.floor(Math.random() * (count - 1))) % count;
      playShot('fireworks-' + (lastBurstIndex + 1), BURST_VOLUME, 1, .5);
    }
  }
  document.addEventListener('firework-burst', playCue);
  document.addEventListener('lantern-light', playCue);

  window.AmbientAudio = {
    setEnabled: function (on) {
      if (enabled === !!on) return;
      enabled = !!on;
      if (!enabled) {
        pausedForVisibility.music = false;
        publishMusic('off');
        if (el) fadeTo('music', 0, function () { el.pause(); }, FADE_OUT_MS);
        return;
      }
      ensureEl();
      startPlayback();
    },
    setBackgroundMusic: function (on) {
      backgroundMusic = !!on;
      syncMusicVisibility();
    },
    setEffectsEnabled: function (on) {
      if (effectsEnabled === !!on) return;
      effectsEnabled = !!on;
      if (!effectsEnabled) {
        pausedForVisibility.sfx = false;
        waitingForSfx = false;
        if (sfx) fadeTo('sfx', 0, function () { sfx.pause(); }, FADE_OUT_MS);
        fadeTo('bursts', 0, stopBursts, FADE_OUT_MS);
        return;
      }
      stopFade('bursts');
      setLevel('bursts', 1);
      prepareSounds();
      applyMood();
    },
    setTheme: function (t) {
      var sameTrack = theme && t && buildCandidates(theme)[0] === buildCandidates(t)[0];
      if (theme && t && theme.id !== t.id) stopBursts();
      theme = t;
      prepareSounds();
      if (!enabled || !el) return;
      // 相邻节气共用曲目时保留播放进度，也保留正在进行的切换。
      if (sameTrack && !changingTrack) { setMediaMeta(); return; }
      changeTrack(); // 淡出换曲再淡入
    },
    setMoment: function (m) {
      m = m || null;
      if (m === moment) return;
      moment = m;
      if (!enabled || !el) return;
      // 链首候选不变就不换曲（例如时刻曲目缺失、已在播回退曲目时离开蓝调时刻）
      if (candidates[candidateIdx] === buildCandidates(theme)[0]) return;
      changeTrack();
    },
    setMood: function (m) {
      mood = m || null;
      applyMood();
    },
    isEnabled: function () { return enabled; },
    getState: function () { return { enabled: enabled, state: musicState, track: currentTrack }; }
  };
})();
