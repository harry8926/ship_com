// Keygen window: issue, check and list licence keys; manage the signing key.
const K = window.keygen;
const $ = (id) => document.getElementById(id);
const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fd = (s) => (s ? String(s).slice(0, 10).replace(/-0?/g, '.') : '');
const clean = (ex) => String(ex.message || ex).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const PRODUCT = { server: 'Server', client: 'Client' };
const f = $('f');
let st = null, last = null;

// yyyy.m.d → yyyy-mm-dd
function parseDay(t) {
  const m = /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/.exec(String(t).trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}
const info = (l) => `<dt>Product</dt><dd>${PRODUCT[l.p] || E(l.p)}</dd><dt>Customer</dt><dd>${E(l.c)}</dd><dt>Machine</dt><dd class="mono">${l.m === '*' ? 'any computer' : E(l.m)}</dd>
  <dt>Valid until</dt><dd>${l.e ? fd(l.e) : 'no expiry'}</dd>${l.p === 'server' ? `<dt>Users</dt><dd>${l.u || 'no limit'}</dd>` : ''}<dt>Issued</dt><dd>${fd(l.i)}</dd><dt>Id</dt><dd class="mono">${E(l.id)}</dd>${l.n ? `<dt>Note</dt><dd>${E(l.n)}</dd>` : ''}`;

async function refresh() {
  st = await K.status();
  $('nokey').hidden = st.hasKey;
  $('fp').textContent = st.hasKey ? 'Key ' + st.fingerprint : 'no signing key';
  $('kState').textContent = st.hasKey ? 'A signing key is in use.' : 'There is no signing key yet.';
  $('kFp').textContent = st.fingerprint || '–';
  $('kDir').textContent = st.dir;
  $('kMid').textContent = st.machineId;
  $('kCreate').textContent = st.hasKey ? 'Create a new key…' : 'Create signing key';
  ['kBackup', 'kExport'].forEach((id) => ($(id).disabled = !st.hasKey));
  $('go').disabled = !st.hasKey;
}

// tabs
$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-t]'); if (!b) return;
  document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('main > section').forEach((s) => (s.hidden = s.id !== 't-' + b.dataset.t));
  if (b.dataset.t === 'list') list();
});

// issue
const sync = () => {
  const server = f.product.value === 'server';
  $('usersFld').style.visibility = server ? 'visible' : 'hidden';
  f.machine.disabled = f.any.checked;
  f.expires.disabled = f.never.checked;
};
f.addEventListener('change', sync);
$('quick').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-m]'); if (!b) return;
  const d = new Date(); d.setMonth(d.getMonth() + Number(b.dataset.m));
  f.never.checked = false; sync();
  f.expires.value = `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
});
f.addEventListener('submit', async (e) => {
  e.preventDefault(); $('err').textContent = '';
  try {
    let expires = null;
    if (!f.never.checked) { expires = parseDay(f.expires.value); if (!expires) throw new Error('Valid until: enter a date as yyyy.m.d, or tick No expiry'); }
    const machine = f.any.checked ? '*' : f.machine.value.trim();
    if (!machine) throw new Error('Enter the Machine ID, or tick Any computer');
    last = await K.issue({ product: f.product.value, customer: f.customer.value, machine, expires, users: f.users.value, note: f.note.value });
    $('outInfo').innerHTML = info(last.license);
    $('outKey').value = last.key;
    $('out').hidden = false; $('msg').textContent = '';
    $('outKey').focus(); $('outKey').select();
  } catch (ex) { $('err').textContent = clean(ex); }
});
$('copy').onclick = async () => { await K.copy(last.key); $('msg').textContent = 'Copied to the clipboard'; };
$('save').onclick = async () => { const p = await K.saveLic(last.key, `${last.license.c}-${last.license.p}-${last.license.id}`); if (p) $('msg').textContent = 'Saved: ' + p; };

// verify
$('vGo').onclick = async () => {
  const r = await K.verify($('vKey').value);
  $('vOut').innerHTML = `<p class="${r.ok ? 'ok' : 'bad'}">${r.ok ? 'Valid – signed with this signing key.' : 'Not valid: ' + E(r.error)}</p>${r.license ? `<dl>${info(r.license)}</dl>` : ''}`;
};

// issued keys
let rows = [];
async function list() { rows = await K.history(); draw(); }
function draw() {
  const q = $('lq').value.trim().toLowerCase();
  const show = rows.filter((r) => !q || [r.c, r.m, r.id, r.n, r.p].some((x) => String(x || '').toLowerCase().includes(q)));
  $('lcount').textContent = `${show.length} of ${rows.length}`;
  $('lbody').innerHTML = show.map((r, i) => `<tr><td>${fd(r.at)}</td><td class="mono">${E(r.id)}</td><td>${PRODUCT[r.p] || E(r.p)}</td><td>${E(r.c)}</td>
    <td class="mono">${r.m === '*' ? 'any' : E(r.m)}</td><td>${r.e ? fd(r.e) : 'never'}</td><td>${r.p === 'server' ? (r.u || '–') : ''}</td><td>${E(r.n || '')}</td>
    <td><button data-i="${rows.indexOf(r)}">Copy key</button></td></tr>`).join('') || '<tr><td colspan="9" class="muted">No keys issued yet</td></tr>';
}
$('lq').addEventListener('input', draw);
$('lbody').addEventListener('click', async (e) => { const b = e.target.closest('button[data-i]'); if (b) { await K.copy(rows[b.dataset.i].key); b.textContent = 'Copied'; } });

// signing key
const act = (fn) => async () => { try { const r = await fn(); if (r && typeof r === 'string') alert('Saved: ' + r); await refresh(); } catch (ex) { alert(clean(ex)); } };
$('kCreate').onclick = act(() => K.create());
$('kImport').onclick = act(() => K.import());
$('kBackup').onclick = act(() => K.backup());
$('kExport').onclick = act(() => K.exportPublic());
$('kFolder').onclick = () => K.openFolder();

sync();
refresh();
