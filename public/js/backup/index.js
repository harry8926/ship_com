import { App } from '../core/app.js';

// Backup and restore (administrators): the database and the uploaded files in one zip.
async function start() {
  await App.init('backup');
  const E = App.esc,
    I = App.icon;
  const m = document.getElementById('main');
  document.querySelector('.topbar .title').textContent = 'Backup';

  const size = (b) =>
    b >= 1 << 30
      ? (b / (1 << 30)).toFixed(2) + ' GB'
      : b >= 1 << 20
      ? (b / (1 << 20)).toFixed(1) + ' MB'
      : Math.max(1, Math.round(b / 1024)) + ' KB';
  m.innerHTML = `<h1>Backup &amp; restore</h1>
    <div id="job" class="bk-job" hidden></div>
    <div class="bk-grid">
      <div class="card"><div class="card-h"><h2>Make a backup</h2></div>
        <p>One zip file with <b>the database</b> (every table) and <b>the uploaded files</b> (employee photos, certificate images, mail attachments).</p>
        <div class="bar"><a class="btn pri" id="dl" href="/api/backup/download" download title="Make a backup and download it">${I(
          'download',
        )}Download backup</a>
          <button id="save" title="Make a backup and keep it on the server">${I('save')}Save on server</button></div>
        <p class="muted">Keep a copy of the backups on another computer or disk: a backup on the server is lost with the server.</p></div>
      <div class="card"><div class="card-h"><h2>Restore from a file</h2></div>
        <p>Choose a backup zip made by Ship DevOps. <b>The database and every uploaded file are replaced</b> with the backup's.</p>
        <div class="bar"><input type="file" id="file" accept=".zip,application/zip"><button id="up" class="danger" title="Restore this backup">${I(
          'refresh',
        )}Restore</button></div>
        <label class="bk-chk"><input type="checkbox" id="safety" checked> First save a backup of the current data on the server (recommended)</label>
        <p class="muted">This server's license and logins are kept. While the restore runs (a minute or more), nobody can work in Ship DevOps.</p></div>
    </div>
    <div class="card"><div class="card-h"><h2>Backups on the server</h2><span class="sp"></span><button class="iconbtn" id="rl" title="Reload">${I(
      'refresh',
    )}</button></div>
      <p class="muted" id="where"></p>
      <div class="bk-tbl"><table class="bk"><thead><tr><th>File</th><th>Made</th><th class="r">Size</th><th></th></tr></thead><tbody id="list"></tbody></table></div></div>`;

  // ---- the list on the server
  async function list() {
    const d = await App.api('/api/backup/list');
    m.querySelector('#where').innerHTML = `Folder <code>${E(d.dir)}</code> · database <code>${E(
      d.database,
    )}</code> · uploaded files <code>${E(d.uploads)}</code>`;
    m.querySelector('#list').innerHTML =
      d.list
        .map(
          (b) => `<tr data-n="${E(b.name)}"><td class="mono">${E(b.name)}</td><td>${E(App.fdt(b.date))}</td><td class="r">${size(
            b.size,
          )}</td>
      <td class="acts"><a class="btn" href="/api/backup/file/${encodeURIComponent(b.name)}" download title="Download">${I('download')}</a>
      <button data-a="info" title="What is in it">${I(
        'file',
      )}</button><button data-a="restore" class="danger" title="Restore this backup">${I('refresh')}Restore</button>
      <button data-a="del" class="iconbtn" title="Delete">${I('trash')}</button></td></tr>`,
        )
        .join('') || '<tr><td colspan="4" class="muted">No backups on the server yet</td></tr>';
  }
  m.querySelector('#rl').onclick = () => list().catch(App.fail);
  m.querySelector('#list').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    const name = b.closest('tr').dataset.n,
      url = '/api/backup/file/' + encodeURIComponent(name);
    try {
      if (b.dataset.a === 'del') {
        if (!(await App.confirm(`Delete the backup ${name} from the server?`))) return;
        await App.api(url, { method: 'DELETE' });
        App.toast('Deleted');
        list();
      } else if (b.dataset.a === 'info') {
        const i = await App.api(url + '/info');
        const t = Object.entries(i.tables || {});
        App.dialog({
          title: name,
          body: `<p>Made ${E(App.fdt(i.created))} by Ship DevOps ${E(i.version || '')} · database <code>${E(i.database || '')}</code></p>
          <p>${t.length} tables, ${App.fmt(
            t.reduce((a, [, n]) => a + n, 0),
            0,
          )} rows · ${App.fmt(i.files, 0)} uploaded files (${size(i.bytes)})</p>
          <div class="backup-table-preview bk-tbl"><table class="bk"><thead><tr><th>Table</th><th class="r">Rows</th></tr></thead><tbody>
          ${t.map(([k, n]) => `<tr><td class="mono">${E(k)}</td><td class="r">${App.fmt(n, 0)}</td></tr>`).join('')}</tbody></table></div>`,
          buttons: [{ label: 'Close', cls: 'pri' }],
        });
      } else if (b.dataset.a === 'restore') {
        const safety = m.querySelector('#safety').checked;
        if (
          !(await App.confirm(
            `Restore ${name}?\n\nThe database and every uploaded file are replaced with this backup's.${
              safety ? ' A backup of the current data is saved first.' : ' The current data is NOT saved first.'
            }`,
          ))
        )
          return;
        watch(await App.api(url + '/restore', { method: 'POST', body: { safety } }));
      }
    } catch (ex) {
      App.fail(ex);
    }
  });

  // ---- make a backup on the server
  m.querySelector('#save').onclick = async () => {
    try {
      watch(await App.api('/api/backup/save', { method: 'POST' }));
    } catch (ex) {
      App.fail(ex);
    }
  };

  // ---- restore from an uploaded file (with upload progress)
  m.querySelector('#up').onclick = async () => {
    const f = m.querySelector('#file').files[0];
    if (!f) return App.toast('Choose a backup file (.zip) first', 'err');
    const safety = m.querySelector('#safety').checked;
    if (
      !(await App.confirm(
        `Restore ${f.name}?\n\nThe database and every uploaded file are replaced with this backup's.${
          safety ? ' A backup of the current data is saved first.' : ' The current data is NOT saved first.'
        }`,
      ))
    )
      return;
    const fd = new FormData();
    fd.append('safety', safety ? '1' : '0');
    fd.append('file', f);
    const box = m.querySelector('#job');
    box.hidden = false;
    box.className = 'bk-job';
    const x = new XMLHttpRequest();
    x.open('POST', '/api/backup/restore');
    x.upload.onprogress = (e) => {
      if (e.lengthComputable)
        box.innerHTML = `<b>Uploading ${E(f.name)}</b> · ${Math.floor((e.loaded / e.total) * 100)} % <progress max="100" value="${
          (e.loaded / e.total) * 100
        }"></progress>`;
    };
    x.onload = () => {
      let r = {};
      try {
        r = JSON.parse(x.responseText);
      } catch {
        /* ignore */
      }
      if (x.status !== 200) {
        box.className = 'bk-job bad';
        box.innerHTML = `<b>Not restored:</b> ${E(r.error || x.statusText)}`;
        return;
      }
      m.querySelector('#file').value = '';
      watch(r);
    };
    x.onerror = () => {
      box.className = 'bk-job bad';
      box.textContent = 'The upload failed (connection lost).';
    };
    x.send(fd);
  };

  // ---- follow a running job
  let timer = null;
  function show(j, busy) {
    const box = m.querySelector('#job');
    if (!j) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const what = j.kind === 'restore' ? 'Restore' : 'Backup';
    ['#save', '#up', '#dl'].forEach((s) => m.querySelector(s).classList.toggle('disabled', !j.finished));
    m.querySelector('#save').disabled = m.querySelector('#up').disabled = !j.finished;
    if (!j.finished) {
      box.className = 'bk-job';
      box.innerHTML = `<span class="spin"></span><b>${what} running</b> · ${E(j.step)}${
        busy ? ' · Ship DevOps is paused until it is done' : ''
      }`;
      return;
    }
    if (j.error) {
      box.className = 'bk-job bad';
      box.innerHTML = `<b>${what} failed:</b> ${E(j.error)}${
        j.safety ? ` · The data before the restore is in <code>${E(j.safety)}</code>.` : ''
      }`;
      return;
    }
    box.className = 'bk-job ok';
    box.innerHTML =
      j.kind === 'restore'
        ? `<b>Restore finished</b> at ${E(App.fdt(j.finished))}.${
            j.safety ? ` The data before it is saved as <code>${E(j.safety)}</code>.` : ''
          } <a href="/">Open the dashboard →</a>`
        : `<b>Backup saved</b> on the server: <code>${E(j.file)}</code>`;
  }
  async function poll() {
    clearTimeout(timer);
    let s;
    try {
      s = await fetch('/api/backup/status', { credentials: 'same-origin' }).then((r) =>
        r.status === 401 ? (location.href = '/login.html') : r.json(),
      );
    } catch {
      s = null;
    }
    if (!s) {
      timer = setTimeout(poll, 2000);
      return;
    }
    show(s.job, s.busy);
    if (s.job && !s.job.finished) timer = setTimeout(poll, 1500);
    else if (s.job) list().catch(() => {});
  }
  function watch(j) {
    show(j);
    poll();
  }

  await list();
  poll();
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
