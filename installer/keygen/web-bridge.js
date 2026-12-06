// Web mode: gives the keygen screen (ui/app.js) the same window.keygen calls as the Electron program, over HTTP (web.js).
'use strict';
(function () {
  async function call(name, body) {
    const r = await fetch('/api/' + name, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Keygen': '1' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({ error: 'Keygen server error ' + r.status }));
    if (r.status === 401) { location.reload(); throw new Error('Signed out'); }
    if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
    return j.result;
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/octet-stream' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return name + ' (Downloads folder)';
  }
  function pickFile(accept) {
    return new Promise((resolve) => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = accept;
      i.onchange = () => { const f = i.files[0]; if (!f) return resolve(null); f.text().then(resolve); };
      i.click();
    });
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(String(text)); return true; } catch (e) { /* not a secure page: old way */ }
    const t = document.createElement('textarea'); t.value = String(text); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove();
    if (!ok) throw new Error('Copy failed: select the key and press Ctrl+C');
    return true;
  }
  window.keygen = {
    status: () => call('status'),
    async create() {
      const st = await call('status');
      if (st.hasKey && !confirm('Replace the signing key?\n\nServers and clients built with the old public key will not accept keys signed with a new one. The old key is kept as a .bak file.')) return st;
      return call('create', { force: st.hasKey });
    },
    async import() {
      const pem = await pickFile('.pem');
      if (pem == null) return call('status');
      if (!confirm('Use this file as the signing key? The current key (if any) is kept as a .bak file.')) return call('status');
      return call('import', { pem });
    },
    async backup() { const r = await call('backup'); return download(r.name, r.text, 'application/x-pem-file'); },
    async exportPublic() { const r = await call('public-key'); return download(r.name, r.text, 'text/javascript'); },
    issue: (fields) => call('issue', { fields }),
    verify: (key) => call('verify', { key }),
    history: () => call('history'),
    copy,
    saveLic: async (key, name) => download(String(name || 'license').replace(/[^\w.-]+/g, '_') + '.lic', key + '\r\n', 'text/plain'),
    async openFolder() { const st = await call('status'); alert('The keys are kept on the keygen computer in:\n' + st.dir); },
  };
})();
