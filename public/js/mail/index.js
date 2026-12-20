import { App } from '../core/app.js';
import { createComposer } from './compose.js';
import { createRecipientPicker } from './recipients.js';

// Mail between users of the site: folders, message list, reading pane, compose with recipients and attachments.
async function start() {
  const { MAIL_FOLDERS: FOLDERS } = Constants;
  const me = await App.init('mail');
  const E = App.esc,
    I = App.icon;
  const m = document.getElementById('main');
  const contacts = await App.api('/api/mail/contacts');
  const name = (u) => (u && (u.full_name || u.username)) || '(deleted user)';
  const initial = (s) =>
    E(
      String(s || '?')
        .trim()
        .charAt(0)
        .toUpperCase() || '?',
    );
  const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const when = (t) => {
    const d = new Date(String(t).replace(' ', 'T')),
      now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toTimeString().slice(0, 5);
    return App.fd(t);
  };
  let box = location.hash.slice(1) || 'inbox',
    cur = null,
    list = [];
  if (!FOLDERS.some((f) => f[0] === box)) box = 'inbox';
  m.innerHTML = `<div class="mail">
    <div class="folders"><button class="pri compose" id="compose">${I('edit')}Compose</button>
      ${FOLDERS.map(([k, l, ic]) => `<a data-b="${k}">${I(ic)}${l}<b data-c="${k}"></b></a>`).join('')}</div>
    <div class="card list"><div class="search">${I(
      'search',
    )}<input id="q" placeholder="Search mail"></div><div class="items" id="items"></div></div>
    <div class="card read" id="read"></div></div>`;
  const items = m.querySelector('#items'),
    read = m.querySelector('#read');
  const empty = () => (read.innerHTML = `<div class="empty"><div>${I('mail')}Select a message to read it</div></div>`);
  empty();

  window.addEventListener('mailcounts', (e) => {
    const c = e.detail;
    m.querySelector('[data-c=inbox]').textContent = c.unread ? c.unread : '';
    m.querySelector('[data-c=inbox]').classList.toggle('un', !!c.unread);
    m.querySelector('[data-c=starred]').textContent = c.starred || '';
    m.querySelector('[data-c=trash]').textContent = c.trash || '';
  });

  async function load() {
    m.querySelectorAll('.folders a').forEach((a) => a.classList.toggle('on', a.dataset.b === box));
    list = await App.api('/api/mail?' + App.qs({ box, q: m.querySelector('#q').value.trim() }));
    items.innerHTML =
      list
        .map((x) => {
          const who = x.side === 'out' ? 'To: ' + (x.recipients || '') : x.sender;
          return `<div class="it ${x.is_read ? '' : 'unread'} ${cur === x.id ? 'on' : ''}" data-id="${x.id}">
        <span class="avatar">${initial(x.side === 'out' ? x.recipients : x.sender)}</span><span class="who">${E(
            who,
          )}</span><span class="when">${x.starred ? `<span class="star">${I('star')}</span> ` : ''}${when(x.created_at)}</span>
        <span class="sub">${E(x.subject)}</span><span class="snip">${x.att ? I('clip') : ''}${E(
            (x.snippet || '').replace(/\s+/g, ' '),
          )}</span></div>`;
        })
        .join('') || `<div class="mail-empty muted">No messages</div>`;
  }
  items.onclick = (e) => {
    const it = e.target.closest('.it');
    if (it) open(Number(it.dataset.id)).catch(App.fail);
  };
  m.querySelector('.folders').onclick = (e) => {
    const a = e.target.closest('a[data-b]');
    if (a) {
      box = a.dataset.b;
      history.replaceState(null, '', '#' + box);
      cur = null;
      empty();
      load().catch(App.fail);
    }
  };
  let qt;
  m.querySelector('#q').oninput = () => {
    clearTimeout(qt);
    qt = setTimeout(() => load().catch(App.fail), 250);
  };
  m.querySelector('#compose').onclick = () => compose();

  async function open(id) {
    const x = await App.api('/api/mail/' + id);
    cur = id;
    items.querySelectorAll('.it').forEach((el) => {
      el.classList.toggle('on', Number(el.dataset.id) === id);
      if (Number(el.dataset.id) === id) el.classList.remove('unread');
    });
    const to = x.recipients.filter((r) => r.kind === 'to'),
      cc = x.recipients.filter((r) => r.kind === 'cc');
    const rlist = (rs) =>
      rs
        .map(
          (r) =>
            `${E(name(r))}${
              x.is_sender
                ? r.read_at
                  ? ` <span class="pos" title="Read ${E(r.read_at)}">✓</span>`
                  : ' <span class="muted" title="Not read yet">·</span>'
                : ''
            }`,
        )
        .join(', ');
    const inTrash = x.state === 1;
    read.innerHTML = `<div class="acts">
        <button data-a="reply">${I('reply')}Reply</button>${
      x.recipients.length > 1 || x.is_sender ? `<button data-a="all">${I('reply')}Reply all</button>` : ''
    }
        <button data-a="fwd">${I('forward')}Forward</button><span class="spacer"></span>
        <button data-a="star" class="iconbtn${x.starred ? ' starred' : ''}" title="${x.starred ? 'Remove star' : 'Star'}">${I(
      'star',
    )}</button>
        ${x.is_sender ? '' : `<button data-a="unread" class="iconbtn" title="Mark as unread">${I('mail')}</button>`}
        ${
          inTrash
            ? `<button data-a="restore">${I('inbox')}Restore</button><button data-a="kill" class="danger">${I(
                'trash',
              )}Delete forever</button>`
            : `<button data-a="trash" class="iconbtn danger" title="Move to trash">${I('trash')}</button>`
        }</div>
      <h2>${E(x.subject)}</h2>
      <div class="from"><span class="avatar">${initial(name(x.sender))}</span><div><b>${E(name(x.sender))}</b>
        <small>To: ${rlist(to)}${cc.length ? ` · Cc: ${rlist(cc)}` : ''}</small></div><span class="mail-date muted">${E(
      App.fdt(x.created_at),
    )}</span></div>
      <div class="body">${E(x.body || '')}</div>
      ${
        x.attachments.length
          ? `<div class="attachment-heading muted">${I('clip')} ${x.attachments.length} attachment(s)</div><div class="atts">${x.attachments
              .map(
                (a) => `<a class="att" href="/api/mail/att/${a.id}" title="Download ${E(a.orig_name)}">
        ${
          /^image\//.test(a.mime || '') ? `<img src="/api/mail/att/${a.id}?inline=1" alt="">` : `<span class="fi">${I('file')}</span>`
        }<span><b>${E(a.orig_name)}</b><small>${size(a.size || 0)}</small></span></a>`,
              )
              .join('')}</div>`
          : ''
      }`;
    read.querySelector('.acts').onclick = async (e) => {
      const b = e.target.closest('button[data-a]');
      if (!b) return;
      const put = (body) => App.api('/api/mail/' + id, { method: 'PUT', body });
      try {
        switch (b.dataset.a) {
          case 'reply':
            return compose({
              to: x.is_sender ? to.map((r) => r.user_id) : [x.sender.id],
              subject: re('Re', x.subject),
              quote: x,
              reply_to_id: x.id,
            });
          case 'all':
            return compose({
              to: [...new Set([...(x.is_sender ? [] : [x.sender.id]), ...to.map((r) => r.user_id)])].filter((u) => u && u !== me.id),
              cc: cc.map((r) => r.user_id).filter((u) => u !== me.id),
              subject: re('Re', x.subject),
              quote: x,
              reply_to_id: x.id,
            });
          case 'fwd':
            return compose({ subject: re('Fwd', x.subject), quote: x, forward: x });
          case 'star':
            await put({ starred: !x.starred });
            break;
          case 'unread':
            await put({ read: false });
            cur = null;
            empty();
            break;
          case 'trash':
            await put({ state: 1 });
            App.toast('Moved to trash');
            cur = null;
            empty();
            break;
          case 'restore':
            await put({ state: 0 });
            App.toast('Restored', 'ok');
            cur = null;
            empty();
            break;
          case 'kill':
            if (!(await App.confirm('Delete this message forever?'))) return;
            await put({ state: 2 });
            cur = null;
            empty();
            break;
        }
        await load();
        App.refreshMail();
        if (cur) open(cur);
      } catch (er) {
        App.fail(er);
      }
    };
    App.refreshMail();
  }
  const re = (p, s) => (new RegExp('^' + p + ':', 'i').test(s || '') ? s : `${p}: ${s || ''}`);

  const picker = createRecipientPicker({ contacts, initial, name });
  const compose = createComposer({
    name,
    picker,
    size,
    onSent() {
      if (box === 'sent') load().catch(App.fail);
    },
  });
  const qp = new URLSearchParams(location.search);
  if (qp.get('to')) compose({ to: qp.get('to').split(',').map(Number) });
  await load();
  if (Number(qp.get('id'))) open(Number(qp.get('id'))).catch(App.fail);
  setInterval(() => {
    if (!document.hidden) load().catch(() => {});
  }, Constants.MAIL_REFRESH_MS);
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
