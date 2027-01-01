/* 默认 Bing 每日壁纸，元旦和春节优先节日场景。手动选择的每日更新和固定图片始终优先。
 * 用 Blob URL 复用已下载的图片，避免随机接口在预览、应用时返回不同图片。
 */
(function () {
  'use strict';

  var ENDPOINT = 'https://uapis.cn/api/v1/image/bing-daily';
  var TIMEOUT_MS = 15000;
  var STORE_KEY = 'homepage.bing-wallpaper.v1';
  var root = document.documentElement;
  var frame = document.getElementById('bing-preview');
  var source = document.getElementById('bing-source');
  var sourceLink = document.getElementById('bing-source-link');
  var placeholder = document.getElementById('bing-placeholder');
  var status = document.getElementById('bing-status');
  var randomButton = document.getElementById('bing-random');
  var applyButton = document.getElementById('bing-apply');
  var resetButton = document.getElementById('bing-reset');
  var dailyButton = document.getElementById('bing-daily');
  var daily = false;
  var defaultDaily = false;
  var festivalScenes = { 'new-year': '江上花火', 'spring-festival': '万家灯火' };
  var sceneKey = 'homepage.scene.v1';
  var badge = document.getElementById('bing-active');
  var selectionStatus = document.getElementById('theme-selection-status');
  var memoryHint = document.getElementById('bing-memory');
  var candidate = null;
  var candidateBlob = null;
  var candidateData = null;
  var candidateSource = null;
  var applied = null;
  var busy = false;
  var attempted = false;
  var selectionVersion = 0;
  var restoreCancelled = false;

  function release(url) {
    if (url && url.indexOf('blob:') === 0 && url !== candidate && url !== applied) URL.revokeObjectURL(url);
  }

  function updateControls() {
    randomButton.disabled = busy;
    randomButton.textContent = busy ? '加载中…' : '随机一张';
    dailyButton.disabled = busy || daily;
    dailyButton.textContent = daily ? '每日更新中' : '每日更新';
    applyButton.disabled = busy || !candidate || (!daily && candidate === applied);
    applyButton.textContent = candidate && candidate === applied ? (daily ? '固定这张' : '已设为背景') : '设为背景';
    resetButton.disabled = !applied && !busy;
    badge.hidden = !applied;
    frame.setAttribute('aria-busy', String(busy));
    source.hidden = !candidateSource;
    sourceLink.textContent = candidateSource || '';
    if (candidateSource) sourceLink.href = candidateSource;
    else sourceLink.removeAttribute('href');
  }

  function imageSource(value) {
    try {
      var url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch (error) { return null; }
  }

  function notifyChange() {
    updateControls();
    document.dispatchEvent(new CustomEvent('wallpaperchange'));
  }

  function decodeImage(url, signal) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.alt = 'Bing 随机风景预览';
      function cleanup() {
        image.onload = image.onerror = null;
        signal.removeEventListener('abort', abort);
      }
      function abort() {
        cleanup();
        reject(new Error('Image loading timed out'));
      }
      image.onload = function () { cleanup(); resolve(image); };
      image.onerror = function () { cleanup(); reject(new Error('Invalid image')); };
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) { abort(); return; }
      image.src = url;
    });
  }

  function forgetSaved() {
    try { localStorage.removeItem(STORE_KEY); return true; } catch (error) { return false; }
  }

  function readImageData(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = reader.onabort = function () { reject(new Error('Image could not be saved')); };
      reader.readAsDataURL(blob);
    });
  }

  async function remember(blob, data, url, sourceUrl, version) {
    try {
      var saved = data || await readImageData(blob);
      // 转换图片期间可能已恢复主题或应用另一张；旧任务不能写回选择。
      if (version !== selectionVersion || applied !== url) return;
      localStorage.setItem(STORE_KEY, JSON.stringify({ image: saved, source: sourceUrl }));
      memoryHint.textContent = '已记住这帧风景';
      status.textContent = '已记住这帧风景，下次打开还会在这里。';
    } catch (error) {
      if (version !== selectionVersion || applied !== url) return;
      forgetSaved();
      memoryHint.textContent = '暂未保存，仅本次生效';
      status.textContent = '已设为背景，但浏览器暂时无法保存，下次可重新选择。';
    }
  }

  async function restoreSaved() {
    var saved;
    try { saved = localStorage.getItem(STORE_KEY); } catch (error) { return; }
    if (!saved) return;
    var savedSource = null;
    // 兼容旧版只保存图片数据的记录；新记录同时保存对应的固定链接。
    if (saved.charAt(0) === '{') {
      try {
        var record = JSON.parse(saved);
        saved = record.image;
        savedSource = imageSource(record.source);
      } catch (error) { forgetSaved(); return; }
    }
    // 只接受自己保存的图片数据，不恢复远程地址或已失效的 Blob URL。
    if (typeof saved !== 'string' || !/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i.test(saved)) { forgetSaved(); return; }
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
    try {
      var image = await decodeImage(saved, controller.signal);
      if (restoreCancelled) return;
      candidate = applied = candidateData = saved;
      candidateSource = savedSource;
      attempted = true;
      frame.replaceChildren(image);
      root.style.setProperty('--bing-wallpaper', 'url("' + applied + '")');
      root.dataset.bingWallpaper = '';
      memoryHint.textContent = '已记住这帧风景';
      status.textContent = '已恢复上次选择的风景，欢迎回来。';
      notifyChange();
    } catch (error) {
      if (!restoreCancelled) {
        forgetSaved();
        status.textContent = '保存的风景暂时无法打开，请重新选一帧。';
      }
    } finally {
      clearTimeout(timer);
    }
  }

  async function randomPreview(asDaily, byDefault) {
    if (busy) return;
    var version = selectionVersion;
    restoreCancelled = true;
    attempted = true;
    busy = true;
    status.textContent = '正在寻找一帧风景…';
    updateControls();
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
    var url = null;
    try {
      var endpoint = new URL(ENDPOINT);
      if (!asDaily) endpoint.searchParams.set('random', 'true');
      endpoint.searchParams.set('resolution', '1080');
      endpoint.searchParams.set('format', 'json');
      endpoint.searchParams.set('r', Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
      var response = await fetch(endpoint.href, {
        signal: controller.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer'
      });
      if (!response.ok) throw new Error('Wallpaper request failed');
      var metadata = await response.json();
      var sourceUrl = imageSource(metadata.image_url);
      if (!sourceUrl || !/^\d{4}-\d{2}-\d{2}$/.test(metadata.date)) throw new Error('Invalid wallpaper metadata');
      // 用同一天的图片生成预览，避免再次随机导致链接与图片不一致。
      endpoint.searchParams.delete('random');
      endpoint.searchParams.delete('format');
      endpoint.searchParams.set('date', metadata.date);
      response = await fetch(endpoint.href, {
        signal: controller.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer'
      });
      if (!response.ok) throw new Error('Wallpaper image request failed');
      var blob = await response.blob();
      if (!/^image\//i.test(blob.type) || !blob.size) throw new Error('Invalid image response');
      url = URL.createObjectURL(blob);
      var image = await decodeImage(url, controller.signal);
      if (asDaily && (selectionVersion !== version || (byDefault && festivalScenes[window.__theme.id]))) return;
      var previous = candidate;
      candidate = url;
      candidateBlob = blob;
      candidateData = null;
      candidateSource = sourceUrl;
      frame.replaceChildren(image);
      release(previous);
      status.textContent = '喜欢这帧风景，就把它设为背景吧。';
      if (asDaily) {
        var old = applied;
        applied = candidate;
        daily = true;
        defaultDaily = !!byDefault;
        root.style.setProperty('--bing-wallpaper', 'url("' + applied + '")');
        root.dataset.bingWallpaper = '';
        release(old);
        forgetSaved();
        if (!byDefault) {
          try { localStorage.setItem(sceneKey, 'bing-daily'); } catch (e) {}
        }
        memoryHint.textContent = '每天打开，遇见新的风景';
        status.textContent = '今日风景 · ' + metadata.date;
        notifyChange();
      }
    } catch (error) {
      status.textContent = '这次没能载入风景，点击「随机一张」再试试。';
      if (!candidate) placeholder.textContent = '风景暂时没有抵达';
    } finally {
      clearTimeout(timer);
      release(url);
      busy = false;
      updateControls();
    }
  }

  function reset() {
    daily = false;
    try { localStorage.setItem(sceneKey, 'auto'); } catch (e) {}
    restoreCancelled = true;
    selectionVersion++;
    var cleared = forgetSaved();
    var previous = applied;
    applied = null;
    root.style.removeProperty('--bing-wallpaper');
    delete root.dataset.bingWallpaper;
    release(previous);
    memoryHint.textContent = '会记住已应用的壁纸';
    if (previous) {
      status.textContent = cleared ? '已恢复主题背景，并清除保存的选择。' : '已恢复主题背景，但浏览器未能清除保存记录。';
      selectionStatus.textContent = '已恢复主题背景';
      notifyChange();
    }
  }

  dailyButton.addEventListener('click', function () { randomPreview(true); });
  document.addEventListener('themechange', function (event) {
    // 跨入节日时，只撤下系统默认加载的每日图。
    var scene = festivalScenes[event.detail.id];
    if (!daily || !defaultDaily || !scene) return;
    daily = false;
    var previous = applied;
    applied = null;
    release(previous);
    root.style.removeProperty('--bing-wallpaper');
    delete root.dataset.bingWallpaper;
    memoryHint.textContent = '会记住已应用的壁纸';
    status.textContent = event.detail.label + '期间展示' + scene;
    notifyChange();
  });
  randomButton.addEventListener('click', function () { randomPreview(false); });
  applyButton.addEventListener('click', function () {
    if (busy || !candidate) return;
    daily = false;
    try { localStorage.removeItem(sceneKey); } catch (e) {}
    restoreCancelled = true;
    var version = ++selectionVersion;
    var previous = applied;
    applied = candidate;
    root.style.setProperty('--bing-wallpaper', 'url("' + applied + '")');
    root.dataset.bingWallpaper = '';
    release(previous);
    status.textContent = '已换上这帧风景，主题配色与音乐照常。';
    selectionStatus.textContent = '已应用 · Bing 壁纸';
    memoryHint.textContent = '正在记住这帧风景…';
    notifyChange();
    remember(candidateBlob, candidateData, applied, candidateSource, version);
  });
  resetButton.addEventListener('click', function () {
    reset();
    document.dispatchEvent(new CustomEvent('theme-request', { detail: null }));
  });

  window.BingWallpaper = {
    open: function () { window.__bingWallpaperReady.then(function () { if (!attempted) randomPreview(); }); },
    reset: reset,
    isActive: function () { return !!applied; }
  };
  updateControls();
  async function init() {
    var forced = new URLSearchParams(location.search).get('theme');
    if (forced && ThemeEngine.get(forced)) return;
    var choice;
    try { choice = localStorage.getItem(sceneKey); } catch (e) {}
    if (choice && choice !== 'bing-daily') return;
    await restoreSaved();
    if (!applied && !restoreCancelled && (choice || !festivalScenes[window.__theme.id])) {
      await randomPreview(true, !choice);
    }
  }
  window.__bingWallpaperReady = init();
})();
