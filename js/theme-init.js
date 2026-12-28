/* Initialisation synchrone du thème, langue & confort avant le premier rendu (zéro flash, 100 % CSP 'self') */
(function () {
  try {
    var root = document.documentElement;
    var mode = localStorage.getItem('mpq_theme_mode') || 'auto';
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = mode === 'dark' || (mode !== 'light' && prefersDark);
    if (isDark) {
      root.dataset.theme = 'dark';
    } else {
      delete root.dataset.theme;
    }

    // Initialisation synchrone de la langue (évite tout flash FR sur navigateur EN/ES)
    var savedLang = localStorage.getItem('mpq_lang');
    var initLang = (savedLang === 'fr' || savedLang === 'en' || savedLang === 'es') ? savedLang : '';
    if (!initLang && window.navigator) {
      var navLangs = Array.isArray(window.navigator.languages) && window.navigator.languages.length
        ? window.navigator.languages
        : [window.navigator.language || ''];
      for (var i = 0; i < navLangs.length; i += 1) {
        var c = String(navLangs[i] || '').trim().toLowerCase().slice(0, 2);
        if (c === 'fr' || c === 'en' || c === 'es') {
          initLang = c;
          break;
        }
      }
    }
    root.lang = initLang || 'fr';

    // Initialisation synchrone de la taille de police (zéro saut de mise en page)
    var rawFont = Number(localStorage.getItem('mpq_font_size_px'));
    if (Number.isFinite(rawFont) && rawFont >= 13 && rawFont <= 22) {
      root.style.setProperty('--prayer-font-size', rawFont + 'px');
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
  } catch (_e) {
    // Stockage indisponible
  }
}());
