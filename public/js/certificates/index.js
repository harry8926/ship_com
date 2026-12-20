import { App } from '../core/app.js';
import { Grid } from '../grid/grid.js';
import { certPanel } from './panel.js';
import { createSpecification } from './specification.js';

// Certificates: ship technical specification, ship certificates, marine certificates (list or grid view, photos, zip by type).
async function start() {
  await App.init('certificates');
  const lk = await App.lookups();
  const E = App.esc;
  const qp = new URLSearchParams(location.search);
  const m = document.getElementById('main');
  m.innerHTML = `<h1>Certificates</h1><div class="tabs" id="tabs"><button data-tab="spec">Ship technical specification</button>
    <button data-tab="ship">Ship certificates</button><button data-tab="marine">Marine certificates</button></div>
    <div id="tab-spec"></div><div id="tab-ship"></div><div id="tab-marine"></div>`;
  const today = App.today();
  const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const expCls = (r) => (!r.expire_date ? '' : r.expire_date < today ? 'warn' : r.expire_date <= soon ? 'soon' : '');
  const isImg = (p) => p && /\.(jpe?g|png|gif|webp|bmp)$/i.test(p);
  const shipOpts = lk.ships.map((s) => `<option value="${s.id}">${E(s.name)}</option>`).join('');

  const context = { lk, shipOpts, qp, expCls, isImg, today };
  const panels = {
    spec: createSpecification({ lk }),
    ship: certPanel('ship', context),
    marine: certPanel('marine', context),
  };
  const loaded = new Set();
  App.tabs(m.querySelector('#tabs'), (n) => {
    Grid.active = panels[n];
    if (!loaded.has(n)) {
      loaded.add(n);
      panels[n].load();
    }
  });
}

start().catch((e) => e.message !== 'no privilege' && App.fail(e));
