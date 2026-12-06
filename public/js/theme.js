// Applied in <head> before the page paints, so the chosen theme never flashes.
(function () {
  var t = localStorage.getItem('theme');
  if (['light', 'dark', 'blue', 'cobalt'].indexOf(t) < 0) t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
})();
