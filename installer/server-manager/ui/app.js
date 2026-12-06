// Control panel: status of the two services, start / stop / restart, logs.
const M = window.manager;
const $ = (id) => document.getElementById(id);
const WORD = { running: 'Running', stopped: 'Stopped', missing: 'Not installed', none: 'External MySQL', start_pending: 'Starting…', stop_pending: 'Stopping…', unknown: 'Unknown' };
let busy = false, logWhich = 'web';

function draw(s) {
  for (const k of ['mysql', 'web']) {
    const el = $('st-' + k), v = s[k];
    el.textContent = WORD[v] || v;
    el.className = 'st ' + (v === 'running' || v === 'none' ? 'ok' : /pending/.test(v) ? 'wait' : 'bad');
    const row = document.querySelector(`tr[data-k="${k}"]`);
    row.querySelector('[data-a=start]').disabled = busy || v === 'running' || v === 'missing' || v === 'none';
    row.querySelector('[data-a=stop]').disabled = busy || v !== 'running';
    row.querySelector('[data-a=restart]').disabled = busy || v !== 'running';
  }
  if (s.web === 'running' && !s.http) $('st-web').textContent = 'Running (not answering yet)';
  $('port').textContent = s.port; $('dbPort').textContent = s.dbPort;
  const up = ['mysql', 'web'].filter((k) => s[k] === 'running' || s[k] === 'none').length;
  $('overall').textContent = up === 2 ? (s.http ? 'All running' : 'Starting…') : up === 0 ? 'Stopped' : 'Partly running';
  $('overall').className = 'pill ' + (up === 2 ? 'ok' : up === 0 ? 'bad' : 'wait');
  document.querySelectorAll('[data-o=site],[data-o=license]').forEach((b) => (b.disabled = s.web !== 'running'));
  document.querySelectorAll('[data-all]').forEach((b) => (b.disabled = busy));
}
async function doAct(what, action) {
  busy = true; draw(await M.status());
  try { draw(await M.act(what, action)); } catch (e) { alert(String(e.message || e)); }
  busy = false; draw(await M.status()); loadLog();
}
document.querySelector('.mods').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const k = b.closest('tr').dataset.k;
  if (b.dataset.a) doAct(k, b.dataset.a);
  if (b.dataset.log) { logWhich = b.dataset.log; markLog(); loadLog(); }
});
document.querySelectorAll('[data-all]').forEach((b) => (b.onclick = () => doAct('all', b.dataset.all)));
document.querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => M.open(b.dataset.o)));

function markLog() { document.querySelectorAll('#logsel button').forEach((b) => b.classList.toggle('on', b.dataset.l === logWhich)); }
async function loadLog() {
  const r = await M.log(logWhich);
  $('logfile').textContent = r.file;
  const pre = $('log'); const atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 20;
  pre.textContent = r.text;
  if (atEnd) pre.scrollTop = pre.scrollHeight;
}
$('logsel').addEventListener('click', (e) => { const b = e.target.closest('button[data-l]'); if (b) { logWhich = b.dataset.l; markLog(); loadLog(); } });
$('logref').onclick = loadLog;

$('auto').onchange = () => M.autostart($('auto').checked);
M.autostart().then((on) => ($('auto').checked = on));
M.version().then((v) => ($('ver').textContent = 'Version ' + v));
M.onStatus(draw);
M.status().then(draw);
loadLog();
setInterval(() => { if (!document.hidden) loadLog(); }, 5000);
