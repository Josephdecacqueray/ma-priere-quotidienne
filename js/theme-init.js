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
    var meta = document.getElementById('meta-theme-color');
    if (meta) {
      var qs = window.location && window.location.search ? window.location.search : '';
      var isMissalLaunch = /[?&]open=missal(?:&|$)/i.test(qs);
      var isNonHomeLaunch = /[?&](open|chant)=/i.test(qs) && !/[?&]open=home(?:&|$)/i.test(qs);
      if (isMissalLaunch) {
        var pt = localStorage.getItem('mpq_paper_theme_v1') || (isDark ? 'night' : 'day');
        meta.setAttribute('content', pt === 'candle' ? '#EFE0C2' : (pt === 'night' ? '#16120E' : '#F4EBDC'));
      } else {
        meta.setAttribute('content', isNonHomeLaunch ? (isDark ? '#07090D' : '#F3EDE1') : '#060709');
      }
    }
  } catch (e) {
    // Stockage indisponible
  }
}());
