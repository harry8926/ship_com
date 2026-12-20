// Licence page of the server: shows the machine id and the state; enter a key, or start Free mode.
(function () {
  const $ = (id) => document.getElementById(id);
  const fd = (s) => (s ? String(s).slice(0, 10).replace(/-0?/g, '.') : '');
  let info = null;
  const call = async (url, body) => {
    const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || r.statusText);
    return d;
  };
  function mode() {
    return document.querySelector('input[name=mode]:checked').value;
  }
  function show() {
    const i = info;
    $('mid').textContent = i.machine_id;
    let st;
    if (i.mode === 'license') {
      st = `<b class="pos">Licensed</b> to ${esc(i.customer)}${
        i.expires ? ` · valid until ${fd(i.expires)} (${i.days_left} days)` : ' · no expiry'
      }${i.max_users ? ` · up to ${i.max_users} users` : ''}`;
    } else if (i.mode === 'trial') {
      st = `<b class="soon-t">Free mode</b> · ${i.days_left} day${i.days_left === 1 ? '' : 's'} left (started ${fd(
        i.trial_start,
      )}). Enter a license key to keep using the server.`;
    } else if (i.mode === 'dev') {
      st =
        '<b class="soon-t">Development mode</b> · started with <code>npm run dev</code>, no license needed. Installed servers always need a license or Free mode.';
    } else st = `<b class="neg">Not activated</b> · ${esc(i.error || '')}`;
    $('status').innerHTML = st;
    // Free mode choice: only if the edition offers it and it has not been used up
    const freeOk = i.free_mode && i.mode !== 'license';
    $('optFree').classList.toggle('hidden', !freeOk);
    $('choice').classList.toggle('hidden', !freeOk);
    if (!freeOk) document.querySelector('input[value=key]').checked = true;
    $('freeText').textContent =
      i.mode === 'trial'
        ? `Running – ${i.days_left} days left.`
        : i.trial_available
        ? `Try every function for ${i.trial_days} days.`
        : 'Already used on this server.';
    $('freeInfo').textContent =
      i.mode === 'trial'
        ? `Free mode is running: ${i.days_left} days left. After that a license key is needed.`
        : i.trial_available
        ? `All functions, no key needed, for ${i.trial_days} days from today. Free mode can be started once per server; enter a license key at any time.`
        : `Free mode was already used on this server (started ${fd(i.trial_start)}). Enter a license key to continue.`;
    $('goFree').disabled = !i.trial_available && i.mode !== 'trial';
    $('goFree').textContent = i.mode === 'trial' ? 'Continue in Free mode' : 'Start Free mode';
    const keyLocked = !i.can_change;
    $('key').disabled = keyLocked;
    $('go').disabled = keyLocked;
    $('file').disabled = keyLocked;
    if (keyLocked) $('err').textContent = 'Log in as an administrator to replace the license key.';
    $('fKey').classList.toggle('hidden', mode() !== 'key');
    $('fFree').classList.toggle('hidden', mode() !== 'free');
    $('next').classList.toggle('hidden', !i.licensed);
  }
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function load() {
    try {
      info = await call('/api/license');
      show();
    } catch (e) {
      $('status').textContent = e.message;
    }
  }

  document.querySelectorAll('input[name=mode]').forEach((r) =>
    r.addEventListener('change', () => {
      $('err').textContent = '';
      show();
    }),
  );
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(info.machine_id);
      $('copy').textContent = 'Copied';
    } catch {
      const r = document.createRange();
      r.selectNode($('mid'));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    }
    setTimeout(() => ($('copy').textContent = 'Copy'), 1500);
  };
  $('file').onclick = () => $('fileIn').click();
  $('fileIn').onchange = async () => {
    const f = $('fileIn').files[0];
    if (f) $('key').value = (await f.text()).trim();
  };
  $('fKey').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('err').textContent = '';
    const key = $('key').value.trim();
    if (!key) {
      $('err').textContent = 'Paste the license key first.';
      return;
    }
    $('go').disabled = true;
    $('go').textContent = 'Checking…';
    try {
      info = await call('/api/license', { key });
      $('key').value = '';
      show();
    } catch (ex) {
      $('err').textContent = ex.message;
    } finally {
      $('go').textContent = 'Activate';
      $('go').disabled = !info.can_change;
    }
  });
  $('fFree').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('err').textContent = '';
    try {
      info = await call('/api/license/trial', {});
      if (info.licensed) location.href = '/';
      else show();
    } catch (ex) {
      $('err').textContent = ex.message;
    }
  });
  load();
})();
