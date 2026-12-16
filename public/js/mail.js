// Mail between users of the site: folders, message list, reading pane, compose with recipients and attachments.
/* global App */
(async () => {
  const me = await App.init('mail');
  const E = App.esc, I = App.icon;
  const m = document.getElementById('main');
  const contacts = await App.api('/api/mail/contacts');
  const name = (u) => (u && (u.full_name || u.username)) || '(deleted user)';
  const initial = (s) => E(String(s || '?').trim().charAt(0).toUpperCase() || '?');
  const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const when = (t) => {
    const d = new Date(String(t).replace(' ', 'T')), now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toTimeString().slice(0, 5);
    return App.fd(t);
  };
  const FOLDERS = [['inbox', 'Inbox', 'inbox'], ['starred', 'Starred', 'star'], ['sent', 'Sent', 'send'], ['trash', 'Trash', 'trash']];
  let box = location.hash.slice(1) || 'inbox', cur = null, list = [];
  if (!FOLDERS.some((f) => f[0] === box)) box = 'inbox';
  m.innerHTML = `<div class="mail">
    <div class="folders"><button class="pri compose" id="compose">${I('edit')}Compose</button>
      ${FOLDERS.map(([k, l, ic]) => `<a data-b="${k}">${I(ic)}${l}<b data-c="${k}"></b></a>`).join('')}</div>
    <div class="card list"><div class="search">${I('search')}<input id="q" placeholder="Search mail"></div><div class="items" id="items"></div></div>
    <div class="card read" id="read"></div></div>`;
  const items = m.querySelector('#items'), read = m.querySelector('#read');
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
    items.innerHTML = list.map((x) => {
      const who = x.side === 'out' ? 'To: ' + (x.recipients || '') : x.sender;
      return `<div class="it ${x.is_read ? '' : 'unread'} ${cur === x.id ? 'on' : ''}" data-id="${x.id}">
        <span class="avatar">${initial(x.side === 'out' ? x.recipients : x.sender)}</span><span class="who">${E(who)}</span><span class="when">${x.starred ? `<span class="star">${I('star')}</span> ` : ''}${when(x.created_at)}</span>
        <span class="sub">${E(x.subject)}</span><span class="snip">${x.att ? I('clip') : ''}${E((x.snippet || '').replace(/\s+/g, ' '))}</span></div>`;
    }).join('') || `<div class="muted" style="padding:40px;text-align:center">No messages</div>`;
  }
  items.onclick = (e) => { const it = e.target.closest('.it'); if (it) open(Number(it.dataset.id)).catch(App.fail); };
  m.querySelector('.folders').onclick = (e) => { const a = e.target.closest('a[data-b]'); if (a) { box = a.dataset.b; history.replaceState(null, '', '#' + box); cur = null; empty(); load().catch(App.fail); } };
  let qt;
  m.querySelector('#q').oninput = () => { clearTimeout(qt); qt = setTimeout(() => load().catch(App.fail), 250); };
  m.querySelector('#compose').onclick = () => compose();

  async function open(id) {
    const x = await App.api('/api/mail/' + id);
    cur = id;
    items.querySelectorAll('.it').forEach((el) => { el.classList.toggle('on', Number(el.dataset.id) === id); if (Number(el.dataset.id) === id) el.classList.remove('unread'); });
    const to = x.recipients.filter((r) => r.kind === 'to'), cc = x.recipients.filter((r) => r.kind === 'cc');
    const rlist = (rs) => rs.map((r) => `${E(name(r))}${x.is_sender ? (r.read_at ? ` <span class="pos" title="Read ${E(r.read_at)}">✓</span>` : ' <span class="muted" title="Not read yet">·</span>') : ''}`).join(', ');
    const inTrash = x.state === 1;
    read.innerHTML = `<div class="acts">
        <button data-a="reply">${I('reply')}Reply</button>${x.recipients.length > 1 || x.is_sender ? `<button data-a="all">${I('reply')}Reply all</button>` : ''}
        <button data-a="fwd">${I('forward')}Forward</button><span style="flex:1"></span>
        <button data-a="star" class="iconbtn" title="${x.starred ? 'Remove star' : 'Star'}" style="${x.starred ? 'background:var(--acc-soft)' : ''}">${I('star')}</button>
        ${x.is_sender ? '' : `<button data-a="unread" class="iconbtn" title="Mark as unread">${I('mail')}</button>`}
        ${inTrash ? `<button data-a="restore">${I('inbox')}Restore</button><button data-a="kill" class="danger">${I('trash')}Delete forever</button>`
          : `<button data-a="trash" class="iconbtn danger" title="Move to trash">${I('trash')}</button>`}</div>
      <h2>${E(x.subject)}</h2>
      <div class="from"><span class="avatar">${initial(name(x.sender))}</span><div><b>${E(name(x.sender))}</b>
        <small>To: ${rlist(to)}${cc.length ? ` · Cc: ${rlist(cc)}` : ''}</small></div><span style="margin-left:auto" class="muted">${E(App.fdt(x.created_at))}</span></div>
      <div class="body">${E(x.body || '')}</div>
      ${x.attachments.length ? `<div class="muted" style="margin-top:10px">${I('clip')} ${x.attachments.length} attachment(s)</div><div class="atts">${x.attachments.map((a) => `<a class="att" href="/api/mail/att/${a.id}" title="Download ${E(a.orig_name)}">
        ${/^image\//.test(a.mime || '') ? `<img src="/api/mail/att/${a.id}?inline=1" alt="">` : `<span class="fi">${I('file')}</span>`}<span><b>${E(a.orig_name)}</b><small>${size(a.size || 0)}</small></span></a>`).join('')}</div>` : ''}`;
    read.querySelector('.acts').onclick = async (e) => {
      const b = e.target.closest('button[data-a]'); if (!b) return;
      const put = (body) => App.api('/api/mail/' + id, { method: 'PUT', body });
      try {
        switch (b.dataset.a) {
          case 'reply': return compose({ to: x.is_sender ? to.map((r) => r.user_id) : [x.sender.id], subject: re('Re', x.subject), quote: x, reply_to_id: x.id });
          case 'all': return compose({ to: [...new Set([...(x.is_sender ? [] : [x.sender.id]), ...to.map((r) => r.user_id)])].filter((u) => u && u !== me.id),
            cc: cc.map((r) => r.user_id).filter((u) => u !== me.id), subject: re('Re', x.subject), quote: x, reply_to_id: x.id });
          case 'fwd': return compose({ subject: re('Fwd', x.subject), quote: x, forward: x });
          case 'star': await put({ starred: !x.starred }); break;
          case 'unread': await put({ read: false }); cur = null; empty(); break;
          case 'trash': await put({ state: 1 }); App.toast('Moved to trash'); cur = null; empty(); break;
          case 'restore': await put({ state: 0 }); App.toast('Restored', 'ok'); cur = null; empty(); break;
          case 'kill': if (!(await App.confirm('Delete this message forever?'))) return; await put({ state: 2 }); cur = null; empty(); break;
        }
        await load(); App.refreshMail();
        if (cur) open(cur);
      } catch (er) { App.fail(er); }
    };
    App.refreshMail();
  }
  const re = (p, s) => (new RegExp('^' + p + ':', 'i').test(s || '') ? s : `${p}: ${s || ''}`);

  // recipient picker: type part of a full name or user name, pick from the suggestions (↑ ↓ Enter, or click)
  function picker(host, initialIds) {
    const sel = [...new Set(initialIds || [])].filter((id) => contacts.some((c) => c.id === id));
    host.className = 'chips';
    host.innerHTML = '<input placeholder="Type a name or user name…"><div class="sug hidden"></div>';
    const inp = host.querySelector('input');
    const sug = host.querySelector('.sug');
    let hi = 0;
    let opts = [];

    const avatar = (c) =>
      `<span class="avatar" style="width:26px;height:26px;font-size:12px">${
        c.photo ? `<img src="/uploads/${E(c.photo)}" alt="">` : initial(name(c))
      }</span>`;

    // bold the typed words inside a text
    const mark = (text, words) => {
      let out = E(text);
      words.forEach((w) => {
        const re = new RegExp(`(${E(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig');
        out = out.replace(re, '<b>$1</b>');
      });
      return out;
    };

    const draw = () => {
      host.querySelectorAll('.chip').forEach((c) => c.remove());
      sel.forEach((id) => {
        const c = contacts.find((x) => x.id === id);
        inp.insertAdjacentHTML(
          'beforebegin',
          `<span class="chip" data-id="${id}">${E(name(c))}<button type="button" title="Remove">${I('x')}</button></span>`,
        );
      });
    };

    // all = true: list everybody even with an empty field (↓ key)
    const suggest = (all) => {
      const words = inp.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      // every typed word must be found in the full name or user name; names that start with the text come first
      const score = (c) => {
        const full = String(c.full_name || '').toLowerCase();
        const user = String(c.username || '').toLowerCase();
        if (!words.every((w) => full.includes(w) || user.includes(w))) return -1;
        const q = words.join(' ');
        if (!q) return 0;
        if (full.startsWith(q) || user.startsWith(q)) return 3;
        if (full.split(/\s+/).some((p) => p.startsWith(words[0]))) return 2;
        return 1;
      };
      opts = contacts
        .filter((c) => !sel.includes(c.id))
        .map((c) => [c, score(c)])
        .filter(([, s]) => s >= 0)
        .sort((x, y) => y[1] - x[1])
        .slice(0, 8)
        .map(([c]) => c);
      hi = 0;
      sug.innerHTML = opts.length
        ? opts
            .map(
              (c, i) =>
                `<div data-id="${c.id}" class="${i === 0 ? 'on' : ''}">${avatar(c)}
                  <span>${mark(name(c), words)} <span class="muted">${mark(c.username, words)}</span></span></div>`,
            )
            .join('')
        : `<p class="muted" style="margin:0;padding:8px 12px">${words.length ? 'No user found' : 'Everybody is added'}</p>`;
      sug.classList.toggle('hidden', document.activeElement !== inp || (!words.length && all !== true));
    };

    const add = (id) => {
      if (!sel.includes(id)) sel.push(id);
      inp.value = '';
      draw();
      sug.classList.add('hidden');
      inp.focus();
    };

    host.addEventListener('click', (e) => {
      const rm = e.target.closest('.chip button');
      if (rm) {
        sel.splice(sel.indexOf(Number(rm.parentElement.dataset.id)), 1);
        draw();
        return;
      }
      const s = e.target.closest('.sug div[data-id]');
      if (s) {
        add(Number(s.dataset.id));
        return;
      }
      inp.focus();
    });
    // keep the focus in the field when a suggestion is clicked
    sug.addEventListener('mousedown', (e) => e.preventDefault());
    inp.addEventListener('input', suggest);
    inp.addEventListener('blur', () => setTimeout(() => sug.classList.add('hidden'), 150));
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && sug.classList.contains('hidden')) {
        e.preventDefault();
        suggest(true);
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opts.length) {
        e.preventDefault();
        hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
        sug.querySelectorAll('div[data-id]').forEach((d, i) => d.classList.toggle('on', i === hi));
        sug.querySelector('div.on')?.scrollIntoView({ block: 'nearest' });
      } else if ((e.key === 'Enter' || e.key === ',') && opts[hi] && !sug.classList.contains('hidden')) {
        e.preventDefault();
        add(opts[hi].id);
      } else if (e.key === 'Escape' && !sug.classList.contains('hidden')) {
        e.preventDefault();
        e.stopPropagation();
        sug.classList.add('hidden');
      } else if (e.key === 'Backspace' && !inp.value && sel.length) {
        sel.pop();
        draw();
      }
    });
    draw();
    return () => sel;
  }

  function compose(o = {}) {
    const f = document.createElement('div');
    f.className = 'compose-f';
    const quote = o.quote ? `\n\n\n—— ${o.forward ? 'Forwarded message' : `On ${App.fdt(o.quote.created_at)}, ${name(o.quote.sender)} wrote`} ——\n`
      + (o.forward ? `From: ${name(o.quote.sender)}\nDate: ${App.fdt(o.quote.created_at)}\nSubject: ${o.quote.subject}\n\n${o.quote.body || ''}` : String(o.quote.body || '').split('\n').map((l) => '> ' + l).join('\n')) : '';
    f.innerHTML = `<label>To</label><div class="to"></div><label>Cc</label><div class="cc"></div>
      <label>Subject</label><input class="subj" value="${E(o.subject || '')}"><textarea class="body" placeholder="Write your message…"></textarea>
      <div class="atts"></div><div class="drop" tabindex="0">${I('clip')}<b>Attach files</b> — drag &amp; drop here or click (max 10 files, 25 MB each)<input type="file" multiple hidden></div>`;
    f.querySelector('.body').value = quote;
    const getTo = picker(f.querySelector('.to'), o.to), getCc = picker(f.querySelector('.cc'), o.cc);
    const files = [];
    let fwdAtt = o.forward ? [...o.forward.attachments] : [];
    const attEl = f.querySelector('.atts');
    const drawAtt = () => {
      attEl.innerHTML = fwdAtt.map((a) => `<span class="att"><span class="fi">${I('file')}</span><span><b>${E(a.orig_name)}</b><small>${size(a.size || 0)} · forwarded</small></span><button type="button" class="rm" data-f="${a.id}">${I('x')}</button></span>`).join('')
        + files.map((fl, i) => `<span class="att"><span class="fi">${I(/^image\//.test(fl.type) ? 'image' : 'file')}</span><span><b>${E(fl.name)}</b><small>${size(fl.size)}</small></span><button type="button" class="rm" data-i="${i}">${I('x')}</button></span>`).join('');
    };
    attEl.onclick = (e) => {
      const b = e.target.closest('.rm'); if (!b) return;
      if (b.dataset.i !== undefined) files.splice(Number(b.dataset.i), 1); else fwdAtt = fwdAtt.filter((a) => a.id !== Number(b.dataset.f));
      drawAtt();
    };
    const addFiles = (fl) => {
      for (const x of fl) {
        if (x.size > 25 * 1048576) { App.toast(`${x.name} is larger than 25 MB`, 'err'); continue; }
        if (files.length >= 10) { App.toast('At most 10 files', 'err'); break; }
        files.push(x);
      }
      drawAtt();
    };
    const drop = f.querySelector('.drop'), inp = drop.querySelector('input');
    drop.onclick = (e) => { if (e.target !== inp) inp.click(); };
    inp.onchange = () => { addFiles(inp.files); inp.value = ''; };
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); addFiles(e.dataTransfer.files); };
    f.addEventListener('dragover', (e) => e.preventDefault());
    f.addEventListener('drop', (e) => { if (!drop.contains(e.target)) { e.preventDefault(); addFiles(e.dataTransfer.files); } });
    drawAtt();
    const send = async () => {
      if (!getTo().length) { App.toast('Choose at least one recipient', 'err'); return false; }
      const fd = new FormData();
      fd.append('to', getTo().join(',')); fd.append('cc', getCc().join(','));
      fd.append('subject', f.querySelector('.subj').value); fd.append('body', f.querySelector('.body').value);
      if (o.reply_to_id) fd.append('reply_to_id', o.reply_to_id);
      if (o.forward) { fd.append('forward_id', o.forward.id); fd.append('forward_att', fwdAtt.map((a) => a.id).join(',')); }
      files.forEach((x) => fd.append('files', x));
      await App.api('/api/mail', { method: 'POST', body: fd });
      App.toast('Message sent', 'ok');
      if (box === 'sent') load().catch(App.fail);
      App.refreshMail();
    };
    const d = App.dialog({ title: o.forward ? 'Forward' : o.reply_to_id ? 'Reply' : 'New message', body: f, buttons: [{ label: 'Discard' }, { label: 'Send', cls: 'pri', onClick: send }] });
    d.el.querySelector('.df .pri').insertAdjacentHTML('afterbegin', I('send'));
    d.el.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); d.el.querySelector('.df .pri').click(); } });
    setTimeout(() => (o.to && o.to.length ? f.querySelector('.body') : f.querySelector('.chips input')).focus(), 50);
    if (o.to && o.to.length) f.querySelector('.body').setSelectionRange(0, 0);
  }

  const qp = new URLSearchParams(location.search);
  if (qp.get('to')) compose({ to: qp.get('to').split(',').map(Number) });
  await load();
  if (Number(qp.get('id'))) open(Number(qp.get('id'))).catch(App.fail);
  setInterval(() => { if (!document.hidden) load().catch(() => {}); }, 60000);
})().catch((e) => e.message !== 'no privilege' && App.fail(e));
