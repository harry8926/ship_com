const q = new URLSearchParams(location.search);
const a = document.getElementById('a'), err = document.getElementById('err'), go = document.getElementById('go');
a.value = q.get('server') || '';
err.textContent = q.get('error') || '';
window.shipClient.recent().then((list) => {
  const box = document.getElementById('recent');
  list.forEach((u) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = u;
    b.onclick = () => { a.value = u; a.focus(); };
    box.appendChild(b);
  });
});
document.getElementById('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  err.textContent = '';
  go.disabled = true; go.textContent = 'Connecting…';
  try { await window.shipClient.connect(a.value); }
  catch (ex) { err.textContent = String(ex.message || ex).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); go.disabled = false; go.textContent = 'Connect'; }
});
