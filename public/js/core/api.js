async function api(url, opts = {}) {
  const o = { credentials: 'same-origin', ...opts, headers: { ...(opts.headers || {}) } };
  if (o.body && !(o.body instanceof FormData) && typeof o.body !== 'string') {
    o.body = JSON.stringify(o.body);
    o.headers['Content-Type'] = 'application/json';
  }
  const r = await fetch(url, o);
  if (r.status === 401) {
    location.href = '/login.html';
    throw new Error('Please log in');
  }
  if (r.status === 402) {
    location.href = '/license.html';
    throw new Error('No valid license');
  }
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new Error((data && data.error) || r.statusText);
  return data;
}

function toast(msg, kind = '') {
  let box = document.getElementById('toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast';
    document.body.appendChild(box);
  }
  const d = document.createElement('div');
  d.className = kind;
  d.textContent = msg;
  box.appendChild(d);
  setTimeout(() => d.remove(), kind === 'err' ? 7000 : 3000);
}
const fail = (e) => toast(e.message || String(e), 'err');

// download through fetch so that server errors are shown instead of navigating away
async function download(url, options = {}) {
  try {
    const r = await fetch(url, { credentials: 'same-origin', ...options });
    if (!r.ok) {
      let m = r.statusText;
      try {
        m = (await r.json()).error;
      } catch {
        /* ignore */
      }
      throw new Error(m);
    }
    const cd = r.headers.get('content-disposition') || '';
    const name = decodeURIComponent((cd.match(/filename="?([^"]+)"?/) || [])[1] || 'download');
    const blob = await r.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  } catch (e) {
    fail(e);
  }
}

export { api, toast, fail, download };
