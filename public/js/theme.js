// Applied in <head> before the page paints, so the chosen theme never flashes.
/* global Constants */
(function () {
  var t = localStorage.getItem('theme');
  if (!Constants.THEMES.some(([key]) => key === t)) t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
})();
