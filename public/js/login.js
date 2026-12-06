// Login page: sign in, show password, theme switcher.
(function () {
  const f = document.getElementById('f'), err = document.getElementById('err'), go = document.getElementById('go');
  const T = [['light', 'Light', '#ffffff'], ['dark', 'Dark', '#181c25'], ['blue', 'Blue', '#1e6fd9'], ['cobalt', 'Cobalt', '#193549']];
  const box = document.getElementById('themes');
  const draw = () => {
    const cur = document.documentElement.getAttribute('data-theme');
    box.innerHTML = T.map(([k, l, c]) => `<button type="button" data-t="${k}" class="${k === cur ? 'on' : ''}"><i style="background:${c}"></i>${l}</button>`).join('');
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-t]');
    if (!b) return;
    document.documentElement.setAttribute('data-theme', b.dataset.t);
    localStorage.setItem('theme', b.dataset.t);
    draw();
  });
  draw();
  document.getElementById('eye').onclick = () => { const p = document.getElementById('p'); p.type = p.type === 'password' ? 'text' : 'password'; };
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    go.disabled = true; go.textContent = 'Signing in…';
    try {
      const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: f.username.value.trim(), password: f.password.value }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
      location.href = '/';
    } catch (ex) { err.textContent = ex.message; go.disabled = false; go.textContent = 'Sign in'; }
  });
})();
