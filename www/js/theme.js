// Classic script in <head>: sets the theme and app colour before first paint, so a saved choice
// doesn't flash the device theme while app.js loads. The settings themselves live in prefs
// (store.js); this reads the copies app.js keeps in localStorage, because the Android store
// (Preferences) can only be read asynchronously.
(function () {
  var pref = null, css = '';
  try { pref = localStorage.getItem('ghest-theme'); css = localStorage.getItem('ghest-accent') || ''; } catch (e) {}
  var dark = pref === 'dark' || pref === 'black' || (pref !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  var root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  if (pref === 'black') root.dataset.black = '';
  if (css) {
    var el = document.createElement('style');
    el.id = 'accent';
    el.textContent = css;
    document.head.appendChild(el);
  }
})();
