import { setupOwnPicture } from '../users/photos.js';
import { applyFont } from './fonts.js';
import { createThemeMenu } from './theme-menu.js';
import { api, toast, fail, download } from './api.js';
import { dateFields } from './date-fields.js';
import { changePassword, dialog, confirmBox, tabs } from './dialogs.js';
import { Util } from './util.js';

// Shared page framework: API calls, navigation, lookups, dialogs, shortcuts, downloads.
export const App = (() => {
  const { NAV, SHIP_STATES: STATES, SHIP_MARKERS: MARKERS } = Constants;
  const { escapeHtml: esc, formatNumber: fmt, formatDate: fd, formatDateTime: fdt, parseDate, today, queryString: qs } = Util;
  const icon = (name, cls = '') => {
    const id = Constants.ICON_ALIASES[name] || name;
    return `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="/assets/svg/${esc(id)}.svg#icon"/></svg>`;
  };
  let me = null,
    lk = null;

  const { setTheme, themeSwitch, bindThemes } = createThemeMenu(icon, () => !!me);
  async function init(page) {
    const [profile, font] = await Promise.all([api('/api/me'), api('/api/prefs/font').catch(() => null)]);
    me = profile.user;
    App.font = applyFont(font);
    const main = document.querySelector('main');
    const cur = NAV.find(([k]) => k === page);
    document.body.classList.add('app');
    if (localStorage.getItem('sideMini') === '1') document.body.classList.add('mini');
    const aside = document.createElement('aside');
    aside.className = 'side';
    let sec = '';
    aside.innerHTML = `<div class="logo"><span class="mark">${icon('ship')}</span><span class="txt">Ship DevOps</span></div>
      <nav>${NAV.filter(([m]) => can(m))
        .map(([m, url, t, s]) => {
          const h = s !== sec ? `<div class="sec">${esc(s)}</div>` : '';
          sec = s;
          return `${h}<a href="${url}" class="${m === page ? 'on' : ''}" title="${esc(t)}">${icon(m)}<span class="txt">${esc(
            t,
          )}</span></a>`;
        })
        .join('')}</nav>
      <div class="foot"><div class="me"><button class="avatar" type="button" title="Change profile picture" aria-label="Change profile picture"><img alt=""></button>
        <div><b>${esc(me.full_name || me.username)}</b><small>${
      me.is_admin ? 'Administrator' : esc(me.username)
    }</small></div></div></div>`;
    setupOwnPicture(aside.querySelector('.me .avatar'), me);
    const content = document.createElement('div');
    content.className = 'content';
    content.innerHTML = `<header class="topbar"><button class="iconbtn" id="miniBtn" title="Collapse menu">${icon('menu')}</button>
      <span class="title">${esc(cur ? cur[2] : '')}</span><span class="sp"></span>${themeSwitch()}
      <a class="btn iconbtn" id="mailBtn" href="/mail.html" title="Mail">${icon('mail')}</a>
      <button class="iconbtn" id="pwBtn" title="Change password">${icon(
        'key',
      )}</button><button class="iconbtn" id="logoutBtn" title="Log out">${icon('logout')}</button></header>`;
    document.body.prepend(aside, content);
    content.appendChild(main);
    bindThemes(content);
    content.querySelector('#miniBtn').onclick = () => {
      const on = document.body.classList.toggle('mini');
      localStorage.setItem('sideMini', on ? '1' : '0');
      window.dispatchEvent(new Event('resize'));
    };
    content.querySelector('#logoutBtn').onclick = async () => {
      await api('/api/auth/logout', { method: 'POST' });
      location.href = '/login.html';
    };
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
      } catch {
        /* ignore */
      }
    };
    unread();
    setInterval(unread, Constants.MAIL_REFRESH_MS);
    App.refreshMail = unread;
    // Free mode or a licence close to its end: a banner on every page; administrators get a License link in the menu
    if (me.is_admin)
      aside
        .querySelector('nav')
        .insertAdjacentHTML(
          'beforeend',
          `<div class="sec">Server</div><a href="/backup.html" title="Backup and restore"${page === 'backup' ? ' class="on"' : ''}>${icon(
            'backup',
          )}<span class="txt">Backup</span></a>` +
            `<a href="/license.html" title="License">${icon('key')}<span class="txt">License</span></a>`,
        );
    api('/api/license')
      .then((l) => {
        const near = l.mode === 'license' && l.days_left != null && l.days_left <= 30;
        if (l.mode !== 'trial' && !near) return;
        const msg =
          l.mode === 'trial'
            ? `<b>Free mode</b> · ${l.days_left} day${l.days_left === 1 ? '' : 's'} left. Enter a license key to keep using Ship DevOps.`
            : `The license ends on ${fd(l.expires)} (${l.days_left} days). Ask your supplier for a new key.`;
        main.insertAdjacentHTML(
          'afterbegin',
          `<div class="lic-banner${l.days_left <= 7 ? ' warn' : ''}">${icon('key')}<span>${msg}</span>${
            me.is_admin || l.mode === 'trial' ? '<a href="/license.html">Enter license →</a>' : ''
          }</div>`,
        );
      })
      .catch(() => {});
    // the theme follows the user to other computers
    api('/api/prefs/theme')
      .then((p) => {
        if (p && p.theme && p.theme !== document.documentElement.getAttribute('data-theme')) setTheme(p.theme, false);
      })
      .catch(() => {});
    if (page && !can(page)) {
      main.innerHTML = '<div class="card">You have no privilege for this page.</div>';
      throw new Error('no privilege');
    }
    return me;
  }
  const can = (m, edit) => !!(me && me.perms[m] && (edit ? me.perms[m].edit : me.perms[m].view));

  async function lookups(force) {
    if (!lk || force) lk = await api('/api/lookups');
    return lk;
  }
  // option list helpers for select cells: [{v, l}]
  const opts = (list, label = 'name') => (list || []).map((x) => ({ v: x.id, l: x[label] }));

  return {
    api,
    toast,
    fail,
    init,
    can,
    lookups,
    opts,
    esc,
    fmt,
    fd,
    fdt,
    parseDate,
    dateFields,
    today,
    qs,
    download,
    dialog,
    confirm: confirmBox,
    tabs,
    NAV,
    icon,
    setTheme,
    MARKERS,
    STATES,
    themeSwitch,
    bindThemes,
    get me() {
      return me;
    },
  };
})();
