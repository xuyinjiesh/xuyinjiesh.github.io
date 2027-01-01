/* 小熊猫与风景共用时钟、天气和音乐事件，不另开定位请求或轮询。 */
(function () {
  'use strict';

  var avatar = document.getElementById('avatar');
  var portraits = {
    spring: '春日闻樱', summer: '夏日听竹', autumn: '秋枫小憩', winter: '围炉听雪',
    'new-year': '江上花火', rain: '荷下听雨', music: '暮色听歌', midnight: '星夜好眠'
  };
  var skies = { rain: '雨', snow: '雪', fog: '雾', clear: '晴' };
  var festivals = {
    'spring-festival': 'new-year', 'little-new-year': 'new-year', 'lantern-festival': 'new-year',
    'national-day': 'new-year', 'new-year': 'new-year', birthday: 'new-year',
    'mid-autumn': 'midnight', qixi: 'midnight', xmas: 'winter'
  };

  function portrait(theme, now) {
    var season = theme.season || (portraits[theme.id] ? theme.id : now.season);
    if (theme.category === 'festival') return festivals[theme.id] || season;
    if (theme.id === 'night' && theme.manual) return 'midnight';

    // 围炉预览的窗外天气优先。默认围炉的雪景不算实况降雪。
    var sky = theme.sky || now.sky;
    if (sky === 'rain' || (!sky && theme.motif === 'rain')) return 'rain';
    if (sky === 'snow' && (theme.manual || now.sky === 'snow')) return 'winter';
    if (theme.id === 'night' || (!theme.manual && (now.period === '深夜' || now.period === '子夜'))) {
      return 'midnight';
    }
    return season;
  }

  var latestImage = null;
  function show(id) {
    if (avatar.dataset.portrait === id) return;
    avatar.dataset.portrait = id;
    var image = new Image();
    latestImage = image;
    image.alt = '';
    image.onload = function () {
      if (image !== latestImage) return;
      avatar.replaceChildren(image);
    };
    image.onerror = function () {
      if (image === latestImage) avatar.replaceChildren(); // 退回同款矢量图标
    };
    image.src = 'assets/avatars/' + id + '.webp';
  }

  var playing = false;
  var showedHeadphones = false;
  var headphoneTimer = null;
  var lastTheme = window.__theme;

  function refresh() {
    var theme = window.__theme;
    var now = ThemeEngine.conditions(new Date());
    var sky = theme.sky || now.sky;
    // 切换风景时立即展示新的头像，不必等听歌特写结束。
    if (!playing || theme !== lastTheme) {
      clearTimeout(headphoneTimer);
      headphoneTimer = null;
    }
    lastTheme = theme;
    var id = headphoneTimer !== null ? 'music' : portrait(theme, now);
    var label = ['小熊猫', portraits[id], theme.label, now.period, skies[sky], playing && '正在听歌']
      .filter(Boolean).join(' · ');
    if (avatar.title === label) return;
    avatar.title = label;
    avatar.setAttribute('aria-label', label);
    avatar.dataset.period = now.period;
    avatar.dataset.sky = sky || '';
    avatar.toggleAttribute('data-playing', playing);
    show(id);
  }

  // 默认开启音乐。每次开启后首次真正播出才戴耳机，接着用声波标记持续播放。
  document.addEventListener('musicchange', function (event) {
    var music = event.detail;
    playing = music.enabled && music.state === 'playing';
    if (!music.enabled) showedHeadphones = false;
    if (playing && !showedHeadphones) {
      showedHeadphones = true;
      headphoneTimer = setTimeout(function () {
        headphoneTimer = null;
        refresh();
      }, 5000);
    }
    refresh();
  });

  window.PandaAvatar = { refresh: refresh };
})();
