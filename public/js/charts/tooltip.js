// one tooltip for every chart: elements with data-tip (already escaped HTML)
let tip;
function initTip() {
  if (tip) return;
  tip = document.getElementById('tip') || Object.assign(document.createElement('div'), { id: 'tip' });
  document.body.appendChild(tip);
  const place = (x, y) => {
    tip.style.left = Math.min(x + 14, innerWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = Math.min(y + 14, innerHeight - tip.offsetHeight - 8) + 'px';
  };
  document.addEventListener('mousemove', (e) => {
    if (e.target.closest && e.target.closest('[data-xhair]')) return; // the line chart drives its own tooltip
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (!t) {
      tip.classList.remove('visible');
      return;
    }
    tip.innerHTML = t.getAttribute('data-tip');
    tip.classList.add('visible');
    place(e.clientX, e.clientY);
  });
  document.addEventListener('focusin', (e) => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (!t) return;
    const r = t.getBoundingClientRect();
    tip.innerHTML = t.getAttribute('data-tip');
    tip.classList.add('visible');
    place(r.right, r.top);
  });
  document.addEventListener('focusout', () => {
    tip.classList.remove('visible');
  });
}
const show = (html, x, y) => {
  initTip();
  tip.innerHTML = html;
  tip.classList.add('visible');
  tip.style.left = Math.min(x + 14, innerWidth - tip.offsetWidth - 8) + 'px';
  tip.style.top = Math.min(y + 14, innerHeight - tip.offsetHeight - 8) + 'px';
};
const hide = () => {
  if (tip) tip.classList.remove('visible');
};

export { initTip, show, hide };
