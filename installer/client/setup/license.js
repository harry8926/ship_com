// Licence screen of the desktop client: machine id, licence key or Free mode. Talks to main through window.shipClient.license.
const $ = (id) => document.getElementById(id);
const fd = (s) => (s ? String(s).slice(0, 10).replace(/-0?/g, '.') : '');
const clean = (ex) => String(ex.message || ex).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const lic = window.shipClient.license;
let info;
const mode = () => document.querySelector('input[name=mode]:checked').value;
function show() {
  const i = info;
  $('mid').textContent = i.machine_id;
  $('status').textContent = i.mode === 'license' ? `Licensed to ${i.customer}${i.expires ? `, valid until ${fd(i.expires)} (${i.days_left} days)` : ', no expiry'}.`
    : i.mode === 'trial' ? `Free mode: ${i.days_left} day${i.days_left === 1 ? '' : 's'} left (started ${fd(i.trial_start)}).`
      : `Not activated. ${i.error || ''}`;
  $('status').className = 'sub ' + (i.mode === 'license' ? 'ok' : i.mode === 'trial' ? 'soon' : 'bad');
  const freeOk = i.free_mode && i.mode !== 'license';
  $('choice').hidden = !freeOk;
  if (!freeOk) document.querySelector('input[value=key]').checked = true;
  $('freeText').textContent = i.mode === 'trial' ? `Running – ${i.days_left} days left.` : i.trial_available ? `Try it for ${i.trial_days} days.` : 'Already used here.';
  $('freeInfo').textContent = i.mode === 'trial' ? `Free mode is running: ${i.days_left} days left. After that a license key is needed.`
    : i.trial_available ? `All functions for ${i.trial_days} days from today, no key needed. Free mode can be started once on this computer.` : `Free mode was already used on this computer (started ${fd(i.trial_start)}). Enter a license key.`;
  $('goFree').disabled = !i.trial_available && i.mode !== 'trial';
  $('goFree').textContent = i.mode === 'trial' ? 'Continue in Free mode' : 'Start Free mode';
  $('pKey').hidden = mode() !== 'key';
  $('pFree').hidden = mode() !== 'free';
  $('next').hidden = !(i.licensed && mode() === 'key');
}
async function load() { info = await lic.status(); show(); }
document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', () => { $('err').textContent = ''; show(); }));
$('copy').onclick = () => { navigator.clipboard.writeText(info.machine_id).then(() => { $('copy').textContent = 'Copied'; setTimeout(() => ($('copy').textContent = 'Copy'), 1500); }, () => {}); };
$('file').onclick = async () => { const t = await lic.openFile(); if (t) $('key').value = t.trim(); };
$('f').addEventListener('submit', async (e) => {
  e.preventDefault(); $('err').textContent = '';
  const key = $('key').value.trim();
  if (!key) { $('err').textContent = 'Paste the license key first.'; return; }
  $('go').disabled = true; $('go').textContent = 'Checking…';
  try { info = await lic.activate(key); $('key').value = ''; show(); await lic.proceed(); }
  catch (ex) { $('err').textContent = clean(ex); }
  finally { $('go').disabled = false; $('go').textContent = 'Activate'; }
});
$('goFree').onclick = async () => {
  $('err').textContent = '';
  try { info = await lic.trial(); show(); if (info.licensed) await lic.proceed(); } catch (ex) { $('err').textContent = clean(ex); }
};
$('next').onclick = () => lic.proceed();
load().catch((ex) => { $('err').textContent = clean(ex); });
