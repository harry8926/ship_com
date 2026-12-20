import { App } from '../core/app.js';

const E = App.esc;
const I = App.icon;

export function createComposer({ name, picker, size, onSent }) {
  function compose(o = {}) {
    const f = document.createElement('div');
    f.className = 'compose-f';
    const quote = o.quote
      ? `\n\n\n—— ${o.forward ? 'Forwarded message' : `On ${App.fdt(o.quote.created_at)}, ${name(o.quote.sender)} wrote`} ——\n` +
        (o.forward
          ? `From: ${name(o.quote.sender)}\nDate: ${App.fdt(o.quote.created_at)}\nSubject: ${o.quote.subject}\n\n${o.quote.body || ''}`
          : String(o.quote.body || '')
              .split('\n')
              .map((l) => '> ' + l)
              .join('\n'))
      : '';
    f.innerHTML = `<label>To</label><div class="to"></div><label>Cc</label><div class="cc"></div>
      <label>Subject</label><input class="subj" value="${E(
        o.subject || '',
      )}"><textarea class="body" placeholder="Write your message…"></textarea>
      <div class="atts"></div><div class="drop" tabindex="0">${I(
        'clip',
      )}<b>Attach files</b> — drag &amp; drop here or click (max 10 files, 25 MB each)<input type="file" multiple hidden></div>`;
    f.querySelector('.body').value = quote;
    const getTo = picker(f.querySelector('.to'), o.to),
      getCc = picker(f.querySelector('.cc'), o.cc);
    const files = [];
    let fwdAtt = o.forward ? [...o.forward.attachments] : [];
    const attEl = f.querySelector('.atts');
    const drawAtt = () => {
      attEl.innerHTML =
        fwdAtt
          .map(
            (a) =>
              `<span class="att"><span class="fi">${I('file')}</span><span><b>${E(a.orig_name)}</b><small>${size(
                a.size || 0,
              )} · forwarded</small></span><button type="button" class="rm" data-f="${a.id}">${I('x')}</button></span>`,
          )
          .join('') +
        files
          .map(
            (fl, i) =>
              `<span class="att"><span class="fi">${I(/^image\//.test(fl.type) ? 'image' : 'file')}</span><span><b>${E(
                fl.name,
              )}</b><small>${size(fl.size)}</small></span><button type="button" class="rm" data-i="${i}">${I('x')}</button></span>`,
          )
          .join('');
    };
    attEl.onclick = (e) => {
      const b = e.target.closest('.rm');
      if (!b) return;
      if (b.dataset.i !== undefined) files.splice(Number(b.dataset.i), 1);
      else fwdAtt = fwdAtt.filter((a) => a.id !== Number(b.dataset.f));
      drawAtt();
    };
    const addFiles = (fl) => {
      for (const x of fl) {
        if (x.size > 25 * 1048576) {
          App.toast(`${x.name} is larger than 25 MB`, 'err');
          continue;
        }
        if (files.length >= 10) {
          App.toast('At most 10 files', 'err');
          break;
        }
        files.push(x);
      }
      drawAtt();
    };
    const drop = f.querySelector('.drop'),
      inp = drop.querySelector('input');
    drop.onclick = (e) => {
      if (e.target !== inp) inp.click();
    };
    inp.onchange = () => {
      addFiles(inp.files);
      inp.value = '';
    };
    drop.ondragover = (e) => {
      e.preventDefault();
      drop.classList.add('over');
    };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      addFiles(e.dataTransfer.files);
    };
    f.addEventListener('dragover', (e) => e.preventDefault());
    f.addEventListener('drop', (e) => {
      if (!drop.contains(e.target)) {
        e.preventDefault();
        addFiles(e.dataTransfer.files);
      }
    });
    drawAtt();
    const send = async () => {
      if (!getTo().length) {
        App.toast('Choose at least one recipient', 'err');
        return false;
      }
      const fd = new FormData();
      fd.append('to', getTo().join(','));
      fd.append('cc', getCc().join(','));
      fd.append('subject', f.querySelector('.subj').value);
      fd.append('body', f.querySelector('.body').value);
      if (o.reply_to_id) fd.append('reply_to_id', o.reply_to_id);
      if (o.forward) {
        fd.append('forward_id', o.forward.id);
        fd.append('forward_att', fwdAtt.map((a) => a.id).join(','));
      }
      files.forEach((x) => fd.append('files', x));
      await App.api('/api/mail', { method: 'POST', body: fd });
      App.toast('Message sent', 'ok');
      onSent();
      App.refreshMail();
    };
    const d = App.dialog({
      title: o.forward ? 'Forward' : o.reply_to_id ? 'Reply' : 'New message',
      body: f,
      buttons: [{ label: 'Discard' }, { label: 'Send', cls: 'pri', onClick: send }],
    });
    d.el.querySelector('.df .pri').insertAdjacentHTML('afterbegin', I('send'));
    d.el.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        d.el.querySelector('.df .pri').click();
      }
    });
    setTimeout(() => (o.to && o.to.length ? f.querySelector('.body') : f.querySelector('.chips input')).focus(), 50);
    if (o.to && o.to.length) f.querySelector('.body').setSelectionRange(0, 0);
  }

  return compose;
}
