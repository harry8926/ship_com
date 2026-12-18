// Shared page framework: API calls, navigation, lookups, dialogs, shortcuts, downloads.
/* global Grid */
const App = (() => {
  // line icons (24×24, stroke) in the style of Feather icons (MIT)
  const ICONS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    employees: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    // tanker, side view: hull, deck line with pipes, aft superstructure and funnel, waves
    ship: '<path d="M2.5 14.5h19l-2.4 4.1a1.6 1.6 0 0 1-1.4.8H6.3a1.6 1.6 0 0 1-1.4-.8z"/><path d="M14.5 14.5V9.5h4v5"/><path d="M15.6 9.5V7.2h1.8v2.3"/><path d="M4.5 14.5v-1.6h8v1.6"/><path d="M6.5 12.9v-1.2M10.5 12.9v-1.2"/><path d="M2 22c1.3 0 1.9-.8 3.3-.8S7.2 22 8.6 22s1.9-.8 3.3-.8 1.9.8 3.3.8 1.9-.8 3.3-.8 1.9.8 3.5.8"/>',
    sailing: '<path d="M2.5 14.5h19l-2.4 4.1a1.6 1.6 0 0 1-1.4.8H6.3a1.6 1.6 0 0 1-1.4-.8z"/><path d="M14.5 14.5V9.5h4v5"/><path d="M15.6 9.5V7.2h1.8v2.3"/><path d="M4.5 14.5v-1.6h8v1.6"/><path d="M6.5 12.9v-1.2M10.5 12.9v-1.2"/><path d="M2 22c1.3 0 1.9-.8 3.3-.8S7.2 22 8.6 22s1.9-.8 3.3-.8 1.9.8 3.3.8 1.9-.8 3.3-.8 1.9.8 3.5.8"/>',
    anchor: '<circle cx="12" cy="5" r="3"/><line x1="12" y1="22" x2="12" y2="8"/><path d="M5 12H2a10 10 0 0 0 20 0h-3"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    goods: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    mail: '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    clip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    reply: '<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
    forward: '<polyline points="15 17 20 12 15 7"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    store: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    map: '<polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/>',
    certificates: '<path d="M12.5 17.5H5a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5.6"/><path d="M7 7.5h10M7 11h6M7 14.5h3.5"/><circle cx="17.5" cy="14.5" r="3"/><path d="M15.9 17.1 15 22l2.5-1.4L20 22l-.9-4.9"/>',
    fees: '<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>',
    tax: '<line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    materials: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
    oil: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
    ships: '<polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/>',
    nav: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
    settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    users: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="M11.5 11.5 21 2"/><path d="M17 6l3 3"/><path d="M15 8l2 2"/>',
    menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    trend: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
    dollar: '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    upload: '<polyline points="16 16 12 12 8 16"/><line x1="12" y1="12" x2="12" y2="21"/><path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
    chart: '<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    left: '<polyline points="15 18 9 12 15 6"/>', up: '<polyline points="18 15 12 9 6 15"/>', list: '<line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>', grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>', down: '<polyline points="6 9 12 15 18 9"/>', right: '<polyline points="9 18 15 12 9 6"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
    backup: '<ellipse cx="11" cy="5" rx="7" ry="3"/><path d="M4 5v6c0 1.66 3.13 3 7 3 1 0 1.95-.09 2.8-.25"/><path d="M4 11v6c0 1.66 3.13 3 7 3"/><path d="M18 5v5"/><path d="M15 17l3 3 3-3"/><path d="M18 13v7"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  };
  const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
  const NAV = [
    ['dashboard', '/', 'Dashboard', 'Overview', 'Overview of the fleet'], ['mail', '/mail.html', 'Mail', 'Overview', 'Messages between users'],
    ['calendar', '/calendar.html', 'Calendar', 'Overview', 'Schedule and events'],
    ['sailing', '/sailing.html', 'Sailing', 'Operations', 'Transactions, crew, profit'], ['ships', '/ships.html', 'Ship states', 'Operations', 'Positions on the map'],
    ['oil', '/oil.html', 'Oil', 'Operations', 'Oil consumption'], ['materials', '/materials.html', 'Materials', 'Operations', 'Buy, move, stock'],
    ['goods', '/goods.html', 'Goods & categories', 'Operations', 'Classify goods'],
    ['employees', '/employees.html', 'Employees', 'People & documents', 'Profiles and photos'], ['certificates', '/certificates.html', 'Certificates', 'People & documents', 'Ship and marine'],
    ['fees', '/fees.html', 'Fees', 'Finance', 'Fees and balances'], ['tax', '/tax.html', 'Tax', 'Finance', 'Payments and plan'],
    ['settings', '/settings.html', 'Settings', 'Administration', 'Modes and types'], ['users', '/users.html', 'Users', 'Administration', 'Users and privileges'],
  ];
  const THEMES = [['light', 'Light', '#ffffff'], ['dark', 'Dark', '#181c25'], ['blue', 'Blue', '#1e6fd9'], ['cobalt', 'Cobalt', '#193549']];
  function setTheme(t, save = true) {
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('theme', t);
    document.querySelectorAll('.themes button[data-t]').forEach((b) => { b.classList.toggle('on', b.dataset.t === t); b.setAttribute('aria-selected', b.dataset.t === t); });
    // the collapsed theme menu shows the current theme
    const th = THEMES.find(([k]) => k === t);
    if (th) document.querySelectorAll('.themes.dd .tcur').forEach((b) => { b.querySelector('i').style.background = th[2]; b.querySelector('span').textContent = th[1]; });
    if (save && me) api('/api/prefs/theme', { method: 'PUT', body: { theme: t } }).catch(() => {});
    window.dispatchEvent(new CustomEvent('themechange', { detail: t }));
  }
  // theme menu: collapsed to the current theme; click it to open the list
  const themeSwitch = () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    const [, cl, cc] = THEMES.find(([k]) => k === cur) || THEMES[0];
    return `<div class="themes dd"><button type="button" class="tcur" aria-haspopup="listbox" aria-expanded="false" title="Theme"><i style="background:${cc}"></i><span>${cl}</span>${icon('down', 'chev')}</button>
      <div class="tlist" role="listbox" aria-label="Theme" hidden>${THEMES.map(([k, l, c]) =>
        `<button type="button" role="option" data-t="${k}" aria-selected="${k === cur}" class="${k === cur ? 'on' : ''}"><i style="background:${c}"></i>${l}</button>`).join('')}</div></div>`;
  };
  function bindThemes(root) {
    root.querySelectorAll('.themes.dd').forEach((dd) => {
      const cur = dd.querySelector('.tcur'), list = dd.querySelector('.tlist');
      const open = (on) => {
        list.hidden = !on; cur.setAttribute('aria-expanded', on); dd.classList.toggle('open', on);
        if (on) (list.querySelector('.on') || list.querySelector('button')).focus();
      };
      cur.onclick = () => open(list.hidden);
      list.querySelectorAll('button[data-t]').forEach((b) => (b.onclick = () => { setTheme(b.dataset.t); open(false); cur.focus(); }));
      dd.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !list.hidden) { e.stopPropagation(); open(false); cur.focus(); return; }
        if (list.hidden || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        const bs = [...list.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
        bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus();
      });
      document.addEventListener('click', (e) => { if (!list.hidden && !dd.contains(e.target)) open(false); });
      dd.addEventListener('focusout', (e) => { if (!list.hidden && !dd.contains(e.relatedTarget)) open(false); });
    });
    // a row of theme buttons (not collapsed)
    root.querySelectorAll('.themes:not(.dd) button[data-t]').forEach((b) => (b.onclick = () => setTheme(b.dataset.t)));
  }
  let me = null, lk = null;

  async function api(url, opts = {}) {
    const o = { credentials: 'same-origin', ...opts, headers: { ...(opts.headers || {}) } };
    if (o.body && !(o.body instanceof FormData) && typeof o.body !== 'string') { o.body = JSON.stringify(o.body); o.headers['Content-Type'] = 'application/json'; }
    const r = await fetch(url, o);
    if (r.status === 401) { location.href = '/login.html'; throw new Error('Please log in'); }
    if (r.status === 402) { location.href = '/license.html'; throw new Error('No valid license'); }
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : await r.text();
    if (!r.ok) throw new Error((data && data.error) || r.statusText);
    return data;
  }

  function toast(msg, kind = '') {
    let box = document.getElementById('toast');
    if (!box) { box = document.createElement('div'); box.id = 'toast'; document.body.appendChild(box); }
    const d = document.createElement('div');
    d.className = kind; d.textContent = msg; box.appendChild(d);
    setTimeout(() => d.remove(), kind === 'err' ? 7000 : 3000);
  }
  const fail = (e) => toast(e.message || String(e), 'err');

  async function init(page) {
    me = (await api('/api/me')).user;
    const main = document.querySelector('main');
    const cur = NAV.find(([k]) => k === page);
    document.body.classList.add('app');
    if (localStorage.getItem('sideMini') === '1') document.body.classList.add('mini');
    const aside = document.createElement('aside');
    aside.className = 'side';
    let sec = '';
    aside.innerHTML = `<div class="logo"><span class="mark">${icon('ship')}</span><span class="txt">Ship DevOps</span></div>
      <nav>${NAV.filter(([m]) => can(m)).map(([m, url, t, s]) => {
        const h = s !== sec ? `<div class="sec">${esc(s)}</div>` : ''; sec = s;
        return `${h}<a href="${url}" class="${m === page ? 'on' : ''}" title="${esc(t)}">${icon(m)}<span class="txt">${esc(t)}</span></a>`;
      }).join('')}</nav>
      <div class="foot"><div class="me"><span class="avatar">${me.photo ? `<img src="/uploads/${esc(me.photo)}" alt="">` : esc((me.full_name || me.username || '?').trim()[0].toUpperCase())}</span>
        <div><b>${esc(me.full_name || me.username)}</b><small>${me.is_admin ? 'Administrator' : esc(me.username)}</small></div></div></div>`;
    const content = document.createElement('div');
    content.className = 'content';
    content.innerHTML = `<header class="topbar"><button class="iconbtn" id="miniBtn" title="Collapse menu">${icon('menu')}</button>
      <span class="title">${esc(cur ? cur[2] : '')}</span><span class="sp"></span>${themeSwitch()}
      <a class="btn iconbtn" id="mailBtn" href="/mail.html" title="Mail" style="position:relative;width:36px;height:36px;padding:0;justify-content:center;border-radius:10px">${icon('mail')}</a>
      <button class="iconbtn" id="pwBtn" title="Change password">${icon('key')}</button><button class="iconbtn" id="logoutBtn" title="Log out">${icon('logout')}</button></header>`;
    document.body.prepend(aside, content);
    content.appendChild(main);
    bindThemes(content);
    content.querySelector('#miniBtn').onclick = () => { const on = document.body.classList.toggle('mini'); localStorage.setItem('sideMini', on ? '1' : '0'); window.dispatchEvent(new Event('resize')); };
    content.querySelector('#logoutBtn').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }); location.href = '/login.html'; };
    content.querySelector('#pwBtn').onclick = changePassword;
    // unread mail: badge on the mail button and in the menu, refreshed every minute
    const unread = async () => {
      try {
        const c = await api('/api/mail/counts');
        const mb = content.querySelector('#mailBtn');
        mb.querySelector('.nbadge')?.remove();
        if (c.unread) mb.insertAdjacentHTML('beforeend', `<span class="nbadge">${c.unread > 99 ? '99+' : c.unread}</span>`);
        const na = aside.querySelector('a[href="/mail.html"]');
        na?.querySelector('.cnt')?.remove();
        if (c.unread && na) na.insertAdjacentHTML('beforeend', `<span class="cnt">${c.unread}</span>`);
        window.dispatchEvent(new CustomEvent('mailcounts', { detail: c }));
      } catch { /* ignore */ }
    };
    unread();
    setInterval(unread, 60000);
    App.refreshMail = unread;
    // Free mode or a licence close to its end: a banner on every page; administrators get a License link in the menu
    if (me.is_admin) aside.querySelector('nav').insertAdjacentHTML('beforeend', `<div class="sec">Server</div><a href="/backup.html" title="Backup and restore"${page === 'backup' ? ' class="on"' : ''}>${icon('backup')}<span class="txt">Backup</span></a>`
      + `<a href="/license.html" title="License">${icon('key')}<span class="txt">License</span></a>`);
    api('/api/license').then((l) => {
      const near = l.mode === 'license' && l.days_left != null && l.days_left <= 30;
      if (l.mode !== 'trial' && !near) return;
      const msg = l.mode === 'trial' ? `<b>Free mode</b> · ${l.days_left} day${l.days_left === 1 ? '' : 's'} left. Enter a license key to keep using Ship DevOps.`
        : `The license ends on ${fd(l.expires)} (${l.days_left} days). Ask your supplier for a new key.`;
      main.insertAdjacentHTML('afterbegin', `<div class="lic-banner${l.days_left <= 7 ? ' warn' : ''}">${icon('key')}<span>${msg}</span>${me.is_admin || l.mode === 'trial' ? '<a href="/license.html">Enter license →</a>' : ''}</div>`);
    }).catch(() => {});
    // the theme follows the user to other computers
    api('/api/prefs/theme').then((p) => { if (p && p.theme && p.theme !== document.documentElement.getAttribute('data-theme')) setTheme(p.theme, false); }).catch(() => {});
    if (page && !can(page)) { main.innerHTML = '<div class="card">You have no privilege for this page.</div>'; throw new Error('no privilege'); }
    window.addEventListener('beforeunload', (e) => { if (Grid.anyDirty()) { e.preventDefault(); e.returnValue = ''; } });
    return me;
  }
  const can = (m, edit) => !!(me && me.perms[m] && (edit ? me.perms[m].edit : me.perms[m].view));

  async function lookups(force) {
    if (!lk || force) lk = await api('/api/lookups');
    return lk;
  }
  // option list helpers for select cells: [{v, l}]
  const opts = (list, label = 'name') => (list || []).map((x) => ({ v: x.id, l: x[label] }));

  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function fmt(n, d = 2) { if (n === null || n === undefined || n === '') return ''; const x = Number(n); return Number.isFinite(x) ? x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : ''; }
  // ---------------------------------------------------------------- dates are shown and typed as yyyy.m.d (2026.12.6), stored as yyyy-mm-dd
  const pad = (n) => String(n).padStart(2, '0');
  function fd(v) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(v ?? ''));
    return m ? `${m[1]}.${Number(m[2])}.${Number(m[3])}` : (v ?? '');
  }
  function fdt(v) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/.exec(String(v ?? ''));
    return m ? `${m[1]}.${Number(m[2])}.${Number(m[3])} ${pad(m[4])}:${m[5]}` : fd(v);
  }
  // typed text → 'yyyy-mm-dd' ('' when empty, null when not a date). Accepts 2026.12.6, 2026-12-06, 2026/12/6, 20261206, 12.6 (this year)
  function parseDate(t) {
    t = String(t ?? '').trim();
    if (!t) return '';
    let m = /^(\d{4})[.\-/ ](\d{1,2})[.\-/ ](\d{1,2})\.?$/.exec(t) || /^(\d{4})(\d{2})(\d{2})$/.exec(t);
    if (!m && (m = /^(\d{1,2})[.\-/](\d{1,2})\.?$/.exec(t))) m = [t, new Date().getFullYear(), m[1], m[2]];
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const x = new Date(Date.UTC(y, mo - 1, d));
    if (y < 1900 || y > 2200 || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  // 'yyyy.m.d HH:mm' → 'yyyy-mm-ddTHH:mm' (time optional, 00:00)
  function parseDateTime(t) {
    t = String(t ?? '').trim();
    if (!t) return '';
    const m = /^(.+?)(?:[ T]+(\d{1,2}):(\d{2}))?$/.exec(t);
    const d = m && parseDate(m[1]);
    if (!d) return null;
    const h = Number(m[2] || 0), mi = Number(m[3] || 0);
    if (h > 23 || mi > 59) return null;
    return `${d}T${pad(h)}:${pad(mi)}`;
  }

  // Every <input type="date|datetime-local"> on a page becomes a text field in this format. Its .value still reads and
  // writes ISO (yyyy-mm-dd / yyyy-mm-ddTHH:mm), so page code is unchanged. Click the calendar at the right, or Alt+↓, for a picker.
  const VALUE = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  let picker = null;
  function openPicker(el) {
    if (!picker) {
      picker = document.createElement('input');
      picker.tabIndex = -1;
      picker.setAttribute('aria-hidden', 'true');
      picker.style.cssText = 'position:fixed;opacity:0;pointer-events:none;width:1px;height:1px;border:0;padding:0';
      document.body.appendChild(picker);
      picker.addEventListener('change', () => { const t = picker._for; if (t && picker.value) { t.value = picker.value; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); t.focus(); } });
    }
    const r = el.getBoundingClientRect();
    picker.type = el._dtKind === 'datetime' ? 'datetime-local' : 'date';
    picker.style.left = r.left + 'px'; picker.style.top = r.bottom + 'px';
    picker._for = el;
    picker.value = el.value || '';
    try { picker.showPicker(); } catch { picker.focus(); picker.click(); }
  }
  function dateField(el) {
    if (el._dtKind) return;
    const kind = el.type === 'datetime-local' ? 'datetime' : 'date';
    const show = kind === 'date' ? fd : fdt, parse = kind === 'date' ? parseDate : parseDateTime;
    let iso = VALUE.get.call(el) || '';
    el._dtKind = kind;
    el.type = 'text';
    el.classList.add('dtf');
    el.autocomplete = 'off';
    el.placeholder = el.placeholder || (kind === 'date' ? 'yyyy.m.d' : 'yyyy.m.d hh:mm');
    if (!el.title) el.title = (kind === 'date' ? 'Date as yyyy.m.d, e.g. 2026.12.6' : 'Date and time as yyyy.m.d hh:mm') + ' · Alt+↓ or the calendar opens a picker';
    Object.defineProperty(el, 'value', {
      configurable: true,
      get: () => iso,
      set: (v) => { const x = String(v ?? '').replace(' ', 'T'); iso = kind === 'date' ? x.slice(0, 10) : x.slice(0, 16); VALUE.set.call(el, iso ? show(iso) : ''); el.classList.remove('bad'); },
    });
    VALUE.set.call(el, iso ? show(iso) : '');
    // while typing: take the value as soon as it is a complete date
    el.addEventListener('input', (e) => { if (e.isTrusted) { const v = parse(VALUE.get.call(el)); if (v !== null) iso = v; el.classList.toggle('bad', v === null); } }, true);
    const commit = () => {
      const v = parse(VALUE.get.call(el));
      if (v === null) { toast(kind === 'date' ? 'Enter the date as yyyy.m.d, e.g. 2026.12.6' : 'Enter as yyyy.m.d hh:mm', 'err'); VALUE.set.call(el, iso ? show(iso) : ''); }
      else VALUE.set.call(el, v ? show(v) : '');
      el.classList.remove('bad');
    };
    el.addEventListener('blur', commit);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') commit();
      else if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); if (!el.readOnly && !el.disabled) openPicker(el); }
    }, true);
    el.addEventListener('click', (e) => { if (!el.readOnly && !el.disabled && e.offsetX > el.clientWidth - 24) openPicker(el); });
  }
  function dateFields(root) {
    if (root.matches && root.matches('input[type=date],input[type=datetime-local]')) dateField(root);
    if (root.querySelectorAll) root.querySelectorAll('input[type=date],input[type=datetime-local]').forEach(dateField);
  }
  if (typeof MutationObserver !== 'undefined') {
    const start = () => { dateFields(document.body); new MutationObserver((ms) => ms.forEach((mu) => mu.addedNodes.forEach((n) => n.nodeType === 1 && dateFields(n)))).observe(document.body, { childList: true, subtree: true }); };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }

  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();

  // download through fetch so that server errors are shown instead of navigating away
  async function download(url) {
    try {
      const r = await fetch(url, { credentials: 'same-origin' });
      if (!r.ok) { let m = r.statusText; try { m = (await r.json()).error; } catch { /* ignore */ } throw new Error(m); }
      const cd = r.headers.get('content-disposition') || '';
      const name = decodeURIComponent((cd.match(/filename="?([^"]+)"?/) || [])[1] || 'download');
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    } catch (e) { fail(e); }
  }

  // modal dialog; buttons: [{label, cls, onClick -> false keeps it open}]
  function dialog({ title, body, buttons = [{ label: 'Close' }], width }) {
    const d = document.createElement('dialog');
    d.innerHTML = `<div class="dh"></div><div class="db"></div><div class="df"></div>`;
    d.querySelector('.dh').textContent = title;
    if (width) d.style.width = width;
    const b = d.querySelector('.db');
    if (typeof body === 'string') b.innerHTML = body; else b.appendChild(body);
    const f = d.querySelector('.df');
    for (const bt of buttons) {
      const e = document.createElement('button');
      e.textContent = bt.label; if (bt.cls) e.className = bt.cls;
      e.onclick = async () => { try { if ((await (bt.onClick ? bt.onClick(d) : true)) !== false) close(); } catch (er) { fail(er); } };
      f.appendChild(e);
    }
    const close = () => { d.close(); d.remove(); };
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.body.appendChild(d);
    d.showModal();
    return { el: d, body: b, close };
  }
  const confirmBox = (msg) => new Promise((res) => dialog({ title: 'Please confirm', body: `<p>${esc(msg)}</p>`, buttons: [
    { label: 'Cancel', onClick: () => res(false) }, { label: 'OK', cls: 'pri', onClick: () => res(true) }] }));

  function changePassword() {
    const f = document.createElement('div');
    f.innerHTML = '<div class="form" style="grid-template-columns:150px 220px"><label>Current password</label><input type="password" id="pwo"><label>New password</label><input type="password" id="pwn"><label>Repeat</label><input type="password" id="pwr"></div>';
    dialog({ title: 'Change password', body: f, buttons: [{ label: 'Cancel' }, { label: 'Change', cls: 'pri', onClick: async () => {
      if (f.querySelector('#pwn').value !== f.querySelector('#pwr').value) { toast('Passwords do not match', 'err'); return false; }
      await api('/api/me/password', { method: 'PUT', body: { old: f.querySelector('#pwo').value, new: f.querySelector('#pwn').value } });
      toast('Password changed', 'ok');
    } }] });
  }

  // tabs: container with <button data-tab="x"> and panels with id="tab-x"
  function tabs(container, onShow) {
    const btns = [...container.querySelectorAll('button[data-tab]')];
    const show = (name) => {
      btns.forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
      btns.forEach((b) => document.getElementById('tab-' + b.dataset.tab).classList.toggle('hidden', b.dataset.tab !== name));
      history.replaceState(null, '', '#' + name);
      if (onShow) onShow(name);
    };
    btns.forEach((b) => (b.onclick = () => show(b.dataset.tab)));
    const start = location.hash.slice(1);
    show(btns.some((b) => b.dataset.tab === start) ? start : btns[0].dataset.tab);
    return show;
  }

  // ---------------------------------------------------------------- map with an optional region the map is locked to
  // region: {n, s, e, w} in degrees; stored in prefs "map_region" (per user, or default for all users)
  const regionBounds = (r) => (r && Number.isFinite(r.n) && Number.isFinite(r.s) && Number.isFinite(r.e) && Number.isFinite(r.w) && r.n > r.s && r.e > r.w
    ? L.latLngBounds([r.s, r.w], [r.n, r.e]) : null);
  function applyRegion(map, region) {
    const st = map._region || (map._region = {});
    if (st.mask) { st.mask.remove(); st.mask = null; }
    if (st.frame) { st.frame.remove(); st.frame = null; }
    if (st.onResize) { map.off('resize', st.onResize); st.onResize = null; }
    const b = regionBounds(region);
    st.bounds = b;
    if (!b) { map.setMaxBounds(null); map.setMinZoom(2); return null; }
    // shade everything outside the region
    const world = [[-89.9, -539.9], [89.9, -539.9], [89.9, 539.9], [-89.9, 539.9]];
    const hole = [[b.getSouth(), b.getWest()], [b.getNorth(), b.getWest()], [b.getNorth(), b.getEast()], [b.getSouth(), b.getEast()]];
    st.mask = L.polygon([world, hole], { stroke: false, fillColor: '#0b1320', fillOpacity: 0.45, interactive: false }).addTo(map);
    st.frame = L.rectangle(b, { color: getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#4f6bed', weight: 2, fill: false, interactive: false }).addTo(map);
    const limit = () => {
      map.setMinZoom(Math.max(1, map.getBoundsZoom(b, false)));
      map.setMaxBounds(b.pad(0.02));
    };
    map.options.maxBoundsViscosity = 1.0;
    limit();
    st.onResize = limit;
    map.on('resize', st.onResize);
    return b;
  }
  // ---------------------------------------------------------------- fleet on a map: ship markers (top view, turned to the course) and tracks
  const STATES = { sail_to_target: ['Sailing to target', 's1'], loading: ['Loading', 's2'], landing: ['Landing', 's3'], arrived_target: ['Arrived at target', 's4'], sail_to_origin: ['Sailing to origin', 's5'] };
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const bearing = (a, b) => {
    const r = Math.PI / 180, y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r);
    const x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
    return (Math.atan2(y, x) / r + 360) % 360;
  };
  // ship markers on the maps: 'ship' (ship shape turned to the course), 'pin' (map pin), 'arrow' (direction arrow).
  // The choice is kept per browser and used by every map (Ship states, Sailing, transaction track).
  const MARKERS = { ship: 'Ship shape', pin: 'Map pin', arrow: 'Direction arrow' };
  const markerStyle = (v) => {
    if (v && MARKERS[v]) localStorage.setItem('map.marker', v);
    const cur = localStorage.getItem('map.marker');
    return MARKERS[cur] ? cur : 'ship';
  };
  // icon of a ship; returns the Leaflet icon and the tooltip offset that fits it
  function shipIcon(state, course, style = markerStyle()) {
    const fill = '#475569';
    const status = cssVar('--' + (STATES[state] || [0, 's1'])[1]) || '#257de0';
    const deg = Number(course) || 0;
    const hasCourse = course !== null && course !== undefined && course !== '';
    if (style === 'pin') {
      // classic map pin: the point of the pin is the position
      return {
        offset: [12, -24],
        icon: L.divIcon({ className: 'ship-mk pin', iconSize: [30, 40], iconAnchor: [15, 39],
          html: `<svg width="30" height="40" viewBox="0 0 30 40">
            <path d="M15 1.5C7.5 1.5 1.5 7.4 1.5 14.8c0 9.6 11.4 21.1 12.4 22.1a1.5 1.5 0 0 0 2.2 0c1-1 12.4-12.5 12.4-22.1C28.5 7.4 22.5 1.5 15 1.5z" fill="${fill}" stroke="#fff" stroke-width="1.8"/>
            <circle cx="15" cy="14.5" r="4.6" fill="${status}" stroke="#fff" stroke-width="1"/></svg>` }),
      };
    }
    if (style === 'arrow') {
      // navigation arrow turned to the course; a dot when the course is not known
      const html = hasCourse
        ? `<svg width="30" height="30" viewBox="0 0 30 30" style="transform:rotate(${deg}deg)">
            <path d="M15 2.5 25.5 26.5 15 20.8 4.5 26.5z" fill="${fill}" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>
            <circle cx="15" cy="15" r="2.8" fill="${status}" stroke="#fff" stroke-width="1"/></svg>`
        : `<svg width="30" height="30" viewBox="0 0 30 30">
            <circle cx="15" cy="15" r="8" fill="${fill}" stroke="#fff" stroke-width="2"/>
            <circle cx="15" cy="15" r="3" fill="${status}" stroke="#fff" stroke-width="1"/></svg>`;
      return { offset: [12, 0], icon: L.divIcon({ className: 'ship-mk arrow', iconSize: [30, 30], iconAnchor: [15, 15], html }) };
    }
    return {
      offset: [14, 0],
      icon: L.divIcon({ className: 'ship-mk', iconSize: [34, 34], iconAnchor: [17, 17],
        html: `<svg width="34" height="34" viewBox="0 0 34 34" style="transform:rotate(${deg}deg)">
          <path d="M17 2.5c3.6 3.6 5.4 8.3 5.4 13v11.8a3.2 3.2 0 0 1-3.2 3.2h-4.4a3.2 3.2 0 0 1-3.2-3.2V15.5c0-4.7 1.8-9.4 5.4-13z" fill="${fill}" stroke="#fff" stroke-width="1.8"/>
          <line x1="17" y1="9" x2="17" y2="21" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".75"/>
          <circle cx="17" cy="25.3" r="2.7" fill="${status}" stroke="#fff" stroke-width="1"/></svg>` }),
    };
  }

  // a <select> for the marker style; onChange is called after the choice is stored
  function markerSelect(onChange) {
    const sel = document.createElement('select');
    sel.title = 'How ships are shown on the map';
    sel.innerHTML = Object.entries(MARKERS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    sel.value = markerStyle();
    sel.onchange = () => { markerStyle(sel.value); if (onChange) onChange(sel.value); };
    return sel;
  }

  // data: {states: latest per ship, tracks: [{ship_id, ship, tx, points}]}; returns the drawn positions for fitting
  function drawFleet(layer, data, o = {}) {
    layer.clearLayers();
    const acc = cssVar('--acc') || '#4f6bed', pts = [];
    const tracks = o.showTracks === false ? [] : data.tracks || [];
    for (const t of tracks) {
      const line = t.points.map((p) => [p.lat, p.lon]);
      if (!line.length) continue;
      pts.push(...line);
      if (line.length > 1) {
        L.polyline(line, { color: '#ffffff', weight: 7, opacity: 0.85, interactive: false }).addTo(layer);
        L.polyline(line, { color: acc, weight: 3.5, opacity: 1, lineJoin: 'round' }).addTo(layer)
          .bindTooltip(`<b>${esc(t.ship)}</b> · ${esc(t.tx.sailing_no)}<br>${esc(t.tx.origin || '?')} → ${esc(t.tx.destination || '?')}<br>${t.points.length} reports since ${esc(fd(t.tx.begin_date))}`, { sticky: true });
      }
      t.points.forEach((p, i) => {
        if (i === t.points.length - 1 && line.length > 1) return;
        const first = i === 0;
        L.circleMarker([p.lat, p.lon], { radius: first ? 6 : 3.5, color: '#fff', weight: 2, fillColor: first ? '#ffffff' : acc, fillOpacity: 1, ...(first ? { color: acc, weight: 3 } : {}) })
          .addTo(layer).bindTooltip(`${first ? `<b>Start · ${esc(t.tx.sailing_no)}</b><br>` : ''}${esc(t.ship)} · ${esc(fdt(p.state_time))}<br>${esc((STATES[p.state] || [''])[0])}${p.speed_kn != null ? ' · ' + p.speed_kn + ' kn' : ''}${p.port ? ' · ' + esc(p.port) : ''}`);
      });
    }
    for (const s of data.states || []) {
      if (s.lat == null || s.lon == null) continue;
      const tr = tracks.find((t) => t.ship_id === s.ship_id);
      let course = s.course;
      if (course == null && tr && tr.points.length > 1) { const p = tr.points; course = bearing([p[p.length - 2].lat, p[p.length - 2].lon], [p[p.length - 1].lat, p[p.length - 1].lon]); }
      pts.push([s.lat, s.lon]);
      const ic = shipIcon(s.state, course, o.marker);
      const mk = L.marker([s.lat, s.lon], { icon: ic.icon, zIndexOffset: o.selected === s.ship_id ? 2000 : 1000 }).addTo(layer);
      if (o.onClick) mk.on('click', () => o.onClick(s));
      const head = course != null && course !== '' ? ` · ${Math.round(Number(course))}°` : '';
      mk.bindTooltip(`<b>${esc(s.ship)}</b>${tr ? ' · ' + esc(tr.tx.sailing_no) : ''}<br><small>${esc((STATES[s.state] || [''])[0])}${s.port ? ' · ' + esc(s.port) : ''}${head}</small>`,
          { permanent: o.labels !== false, direction: 'right', offset: ic.offset, className: 'ship-label' + (o.selected === s.ship_id ? ' sel' : '') });
    }
    return pts;
  }

  // ---------------------------------------------------------------- offline base map: land and coastline from coordinates
  // Natural Earth (public domain): world at 1:50m, Asia / West Pacific at 1:10m, ports. Loaded once per page.
  let geoData = null;
  const flip = (ring) => ring.map((p) => [p[1], p[0]]);
  function loadGeo() {
    if (!geoData) {
      const get = (f) => fetch('/geo/' + f, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('map data ' + f))));
      geoData = Promise.all([get('world.json'), get('asia.json'), get('ports.json')]).then(([w, a, p]) => ({
        world: w.map((r) => [flip(r)]), asiaFill: a.fill.map((r) => [flip(r)]), asiaCoast: a.coast.map(flip), ports: p,
      }));
      geoData.catch(() => { geoData = null; });
    }
    return geoData;
  }
  const mapColors = () => ({ sea: cssVar('--map-sea') || '#dbe9f6', land: cssVar('--map-land') || '#f4f1ea', coast: cssVar('--map-coast') || '#7d98b8', grid: cssVar('--map-grid') || 'rgba(60,90,130,.35)', text: cssVar('--map-text') || '#4a5d78' });
  const fmtDeg = (v, pos, neg) => { const a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60; return `${d}°${m.toFixed(1).padStart(4, '0')}′${v >= 0 ? pos : neg}`; };

  function offlineBase(map) {
    const renderer = L.canvas({ padding: 0.5 });
    const group = L.layerGroup();
    const c = mapColors();
    const world = L.polygon([], { renderer, interactive: false, stroke: true, color: c.coast, weight: 0.8, fillColor: c.land, fillOpacity: 1 });
    const asiaFill = L.polygon([], { renderer, interactive: false, stroke: false, fillColor: c.land, fillOpacity: 1 });
    const asiaCoast = L.polyline([], { renderer, interactive: false, color: c.coast, weight: 1.1 });
    group.addLayer(world);
    loadGeo().then((g) => {
      world.setLatLngs(g.world); asiaFill.setLatLngs(g.asiaFill); asiaCoast.setLatLngs(g.asiaCoast);
      detail();
    }).catch(() => toast('Offline map data could not be loaded', 'err'));
    // the detailed Asian coastline from zoom 4 on
    const detail = () => {
      if (!map.hasLayer(group)) return;
      const on = map.getZoom() >= 4;
      [asiaFill, asiaCoast].forEach((l) => (on ? group.addLayer(l) : group.removeLayer(l)));
    };
    map.on('zoomend', detail);
    group.on('add', () => { map.getContainer().classList.add('offline-map'); detail(); });
    group.on('remove', () => map.getContainer().classList.remove('offline-map'));
    group.restyle = () => {
      const k = mapColors();
      world.setStyle({ color: k.coast, fillColor: k.land }); asiaFill.setStyle({ fillColor: k.land }); asiaCoast.setStyle({ color: k.coast });
    };
    return group;
  }

  // latitude / longitude grid with degree labels at the left and bottom edge
  function graticule(map) {
    const group = L.layerGroup();
    const steps = [30, 20, 10, 10, 5, 5, 2, 1, 0.5, 0.25, 0.1, 0.05, 0.02];
    const draw = () => {
      if (!map.hasLayer(group)) return;
      group.clearLayers();
      const c = mapColors(), z = map.getZoom(), st = steps[Math.min(Math.max(z, 0), steps.length - 1)];
      const b = map.getBounds(), w = Math.max(b.getWest(), -540), e = Math.min(b.getEast(), 540), s = Math.max(b.getSouth(), -85), n = Math.min(b.getNorth(), 85);
      const style = { color: c.grid, weight: 1, interactive: false };
      const dec = st < 1 ? (st < 0.1 ? 2 : 1) : 0;
      const lab = (txt, ll, cls) => L.marker(ll, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'grat-lbl ' + cls, html: txt, iconSize: null }) });
      for (let la = Math.ceil(s / st) * st; la <= n; la += st) {
        group.addLayer(L.polyline([[la, w], [la, e]], style));
        const p = map.containerPointToLatLng([4, map.latLngToContainerPoint([la, w]).y]);
        group.addLayer(lab(`${Math.abs(la).toFixed(dec)}°${la > 0 ? 'N' : la < 0 ? 'S' : ''}`, [la, p.lng], 'lat'));
      }
      const ybot = map.getSize().y - 4;
      for (let lo = Math.ceil(w / st) * st; lo <= e; lo += st) {
        group.addLayer(L.polyline([[s, lo], [n, lo]], style));
        const p = map.containerPointToLatLng([map.latLngToContainerPoint([s, lo]).x, ybot]);
        const x = ((lo + 540) % 360) - 180;
        group.addLayer(lab(`${Math.abs(x).toFixed(dec)}°${x > 0 ? 'E' : x < 0 ? 'W' : ''}`, [p.lat, lo], 'lon'));
      }
    };
    map.on('moveend zoomend resize', draw);
    group.on('add', () => setTimeout(draw));
    group.redraw = draw;
    return group;
  }

  // ports: dots from zoom 5, names from zoom 6
  function portsLayer(map) {
    const group = L.layerGroup();
    let made = false;
    const update = () => {
      if (!map.hasLayer(group)) return;
      const z = map.getZoom();
      group.eachLayer((l) => { const show = z >= 5; l.setStyle({ opacity: show ? 1 : 0, fillOpacity: show ? 1 : 0 }); if (l.getTooltip()) { if (z >= 6) l.openTooltip(); else l.closeTooltip(); } });
    };
    group.on('add', () => {
      if (made) return update();
      loadGeo().then((g) => {
        made = true;
        g.ports.forEach(([lon, lat, name]) => L.circleMarker([lat, lon], { radius: 3, weight: 1, color: '#fff', fillColor: '#5b6b82', fillOpacity: 1, interactive: false })
          .bindTooltip(esc(name), { permanent: true, direction: 'top', offset: [0, -3], className: 'port-lbl' }).addTo(group));
        update();
      }).catch(() => {});
    });
    map.on('zoomend', update);
    return group;
  }

  async function setupMap(el, opts = {}) {
    const map = L.map(el, { worldCopyJump: false, preferCanvas: true, ...opts });
    const offline = offlineBase(map), grid = graticule(map), ports = portsLayer(map);
    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' });
    const bases = { 'Offline map (coastline)': offline, 'OpenStreetMap (internet)': osm };
    const chosen = localStorage.getItem('mapBase') === 'osm' ? osm : offline;
    chosen.addTo(map);
    if (localStorage.getItem('mapGrid') !== '0') grid.addTo(map);
    if (localStorage.getItem('mapPorts') !== '0') ports.addTo(map);
    L.control.layers(bases, { 'Latitude / longitude grid': grid, Ports: ports }, { position: 'topright' }).addTo(map);
    map.on('baselayerchange', (e) => localStorage.setItem('mapBase', e.layer === osm ? 'osm' : 'offline'));
    map.on('overlayadd overlayremove', (e) => localStorage.setItem(e.layer === grid ? 'mapGrid' : 'mapPorts', e.type === 'overlayadd' ? '1' : '0'));
    map.attributionControl.addAttribution('Coastline © Natural Earth');
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
    // live coordinates of the pointer
    const coord = L.control({ position: 'bottomleft' });
    coord.onAdd = () => { const d = L.DomUtil.create('div', 'map-coord'); d.textContent = 'Lat –  Lon –'; return d; };
    coord.addTo(map);
    map.on('mousemove', (e) => { const ll = e.latlng.wrap(); coord.getContainer().textContent = `${fmtDeg(ll.lat, 'N', 'S')}  ${fmtDeg(ll.lng, 'E', 'W')}   (${ll.lat.toFixed(4)}, ${ll.lng.toFixed(4)})`; });
    window.addEventListener('themechange', () => { offline.restyle(); grid.redraw(); });
    const [region, view] = await Promise.all([api('/api/prefs/map_region').catch(() => null), api('/api/prefs/map_view').catch(() => null)]);
    map.setView([38, 122], 4);
    const b = applyRegion(map, region);
    if (view && Number.isFinite(view.lat) && (!b || b.contains([view.lat, view.lng]))) map.setView([view.lat, view.lng], Math.max(view.zoom, map.getMinZoom()));
    else if (b) map.fitBounds(b);
    map._regionData = region;
    return map;
  }

  return { api, toast, fail, init, can, lookups, opts, esc, fmt, fd, fdt, parseDate, dateFields, today, qs, download, dialog, confirm: confirmBox, tabs, NAV, icon, setTheme, setupMap, applyRegion, regionBounds, drawFleet, shipIcon, markerStyle, markerSelect, MARKERS, STATES, themeSwitch, bindThemes, get me() { return me; } };
})();
