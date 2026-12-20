import { App } from '../core/app.js';

const E = App.esc;

export function createStock({ fv, stockRows, tableNumber }) {
  // stock
  const st = document.getElementById('tab-stock');
  st.innerHTML = `<div class="bar"><button id="sx">${App.icon(
    'download',
  )}xlsx</button><button id="sr" class="iconbtn" title="Reload">${App.icon('refresh')}</button></div><div id="sl"></div>`;
  async function stock() {
    const loc = fv().loc_id;
    const rows = await stockRows(loc);
    let cur = null;
    st.querySelector(
      '#sl',
    ).innerHTML = `<div class="card"><table class="simple"><tr><th>Store / ship</th><th>Material</th><th>Standard</th><th>Unit</th><th class="num">Remaining quantity</th></tr>
      ${
        rows
          .map((r) => {
            const first = r.location !== cur;
            cur = r.location;
            return `<tr><td>${
              first ? `<b class="material-location">${App.icon(r.kind === 'ship' ? 'ship' : 'store')}${E(r.location)}</b>` : ''
            }</td><td>${E(r.material || '')}</td>
      <td>${E(r.standard || '')}</td><td>${E(r.unit || '')}</td><td class="num ${r.quantity < 0 ? 'neg' : ''}">${tableNumber(
              r.quantity,
              3,
            )}</td></tr>`;
          })
          .join('') || '<tr><td colspan="5" class="muted">No stock</td></tr>'
      }</table>
      <p class="muted">Stock = bought + moved in − moved out − out − consumed. Negative stock means a missing purchase or move.</p></div>`;
  }
  st.querySelector('#sx').onclick = () => App.download('/api/materials/stock?' + App.qs({ loc_id: fv().loc_id, fmt: 'xlsx' }));
  st.querySelector('#sr').onclick = () => stock().catch(App.fail);

  return stock;
}
