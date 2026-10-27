// Applies the saved theme (light, dark or the system's) and the reduced-motion choice before the page paints, so a
// dark-mode user never sees a flash of light paper. A classic script, loaded in <head>, read-only: it reads the one
// settings key that src/engine/store.js writes and never writes storage itself.
(function applySavedLook() {
  var root = document.documentElement;
  var settings = null;
  try {
    settings = JSON.parse(window.localStorage.getItem('prepdraw:v1:settings') || 'null');
  } catch (e) {
    settings = null;
  }
  if (settings && (settings.theme === 'light' || settings.theme === 'dark')) root.setAttribute('data-theme', settings.theme);
  if (settings && settings.motion === 'reduce') root.setAttribute('data-motion', 'reduce');
})();

// If the practice room's own scripts never start (a browser too old for them, or a file that would not load), the
// loading line says so after ten seconds instead of waiting for ever. This writes page text only, never storage.
(function watchStart() {
  window.setTimeout(function () {
    if (document.documentElement.getAttribute('data-ready')) return;
    var line = document.getElementById('loading');
    if (!line) return;
    line.textContent = 'The practice room did not start. Reload the page. If it still does not start, this browser may not run the scripts Prepdraw needs; try a current Chrome, Edge, Firefox or Safari.';
    line.setAttribute('data-tone', 'error');
  }, 10000);
})();
