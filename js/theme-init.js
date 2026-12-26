/* Initialisation synchrone du thème & confort avant le premier rendu (zéro flash, 100 % CSP 'self') */
(function () {
  try {
    var mode = localStorage.getItem('mpq_theme_mode') || 'auto';
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = mode === 'dark' || (mode !== 'light' && prefersDark);
    var root = document.documentElement;
    if (isDark) {
      root.dataset.theme = 'dark';
    } else {
      delete root.dataset.theme;
    }
    if (localStorage.getItem('mpq_calm_mode') === '1') {
      root.dataset.calm = '1';
    } else {
      delete root.dataset.calm;
    }
    if (window.navigator && window.navigator.standalone === true) {
      root.classList.add('ios-standalone');
    }
    var meta = document.getElementById('meta-theme-color');
    if (meta) {
      var qs = window.location && window.location.search ? window.location.search : '';
      var isMissalLaunch = /[?&]open=missal(?:&|$)/i.test(qs);
      var isNonHomeLaunch = /[?&](open|chant)=/i.test(qs) && !/[?&]open=home(?:&|$)/i.test(qs);
      var shieldCol = '#060709';
      if (isMissalLaunch) {
        root.classList.remove('home-hero-top');
        var pt = localStorage.getItem('mpq_paper_theme_v1') || (isDark ? 'night' : 'day');
        shieldCol = pt === 'candle' ? '#EFE0C2' : (pt === 'night' ? '#16120E' : '#F4EBDC');
      } else if (isNonHomeLaunch) {
        root.classList.remove('home-hero-top');
        shieldCol = isDark ? '#07090D' : '#F3EDE1';
      } else {
        root.classList.add('home-hero-top');
        shieldCol = '#060709';
      }
      meta.setAttribute('content', shieldCol);
      root.style.setProperty('--status-shield-bg', shieldCol);
    }
  } catch (e) {
    // Stockage indisponible
  }
}());
