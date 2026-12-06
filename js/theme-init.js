/* Initialisation synchrone du thème avant le premier rendu (zéro flash blanc, 100 % CSP 'self') */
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
    var meta = document.getElementById('meta-theme-color');
    if (meta) {
      meta.setAttribute('content', isDark ? '#0B1128' : '#F3EDE1');
    }
  } catch (e) {
    // Stockage indisponible
  }
}());
