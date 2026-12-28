// Pré-amorçage /admin : garantit la barre oblique finale (/admin/) et met à jour tout ancien Service Worker (V16) sur Safari
(function () {
  try {
    if (window.location.pathname.endsWith('/admin')) {
      window.location.replace(window.location.pathname + '/' + window.location.search + window.location.hash);
      return;
    }
    if ('serviceWorker' in navigator && typeof navigator.serviceWorker.getRegistrations === 'function') {
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        regs.forEach(function (r) {
          try { r.update(); } catch (_e) {}
        });
      }).catch(function () {});
    }
  } catch (_e) {}
})();
