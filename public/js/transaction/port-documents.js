import { App } from '../core/app.js';

const E = App.esc;

export function createPortDocuments({ id, t }) {
  const { PORT_FIELDS } = Constants;
  // port-entry documents (China / Russia), see src/portdocs.js and docs/port-entry-examples
  const po = document.getElementById('tab-port');
  const PORT_KEY = `portdocs.${id}`;
  const DOC_HINT = {
    entry: () => 'MSA form',
    gd: () => 'ship, voyage, attached documents',
    cargo: (i) => `${i.cargo.length} cargo line(s) from goods “in”`,
    stores: (i) => `${i.stores} item(s) in stock on board`,
    effects: (i) => `${i.crew} crew`,
    crew: (i) => `${i.crew} crew`,
  };
  let portInfo = null;

  async function portTab() {
    if (portInfo) return;
    po.innerHTML = '<p class="muted">Loading…</p>';
    portInfo = await App.api(`/api/sailing/${id}/port-docs/info`);
    drawPort();
  }

  function portDefaults(i) {
    const saved = JSON.parse(localStorage.getItem(PORT_KEY) || 'null');
    if (saved) return saved;
    return {
      country: 'cn',
      direction: 'arrival',
      port: t.destination || '',
      eta: t.end_date ? `${t.end_date}T08:00` : '',
      etd: '',
      last_port: t.origin || '',
      agent: localStorage.getItem('portdocs.agent') || '',
      master: i.master || '',
      passengers: 0,
      cargo: t.cargo || i.cargo.map((c) => c.name).join(', '),
      dangerous: i.dangerous,
      reference: false,
    };
  }

  function drawPort() {
    const i = portInfo;
    const v = portDefaults(i);
    v.sign_date = App.today();
    const field = ([name, label, type, only]) => {
      const val = v[name] ?? '';
      let input;
      if (type === 'direction') {
        input = `<select name="direction"><option value="arrival">Arrival / 抵港 / Приход</option>
          <option value="departure"${val === 'departure' ? ' selected' : ''}>Departure / 离港 / Отход</option></select>`;
      } else if (type === 'checkbox') {
        input = `<input type="checkbox" name="${name}"${val ? ' checked' : ''} class="form-checkbox">`;
      } else {
        const fromSpec = { name_cn: i.spec.NAME_CN, air_draft: i.spec.AIR_DRAFT }[name];
        const ph = fromSpec !== undefined && fromSpec !== '' ? ` placeholder="${E(`${fromSpec} (from the specification)`)}"` : '';
        input = `<input type="${type}" name="${name}" value="${E(val)}"${type === 'number' ? ' step="any" min="0"' : ''}${ph}>`;
      }
      return `<label data-only="${only}">${E(label)}</label><span data-only="${only}" class="port-field">${input}</span>`;
    };
    po.innerHTML = `<div class="port-columns grid2">
      <div class="card">
        <div class="card-h"><h2>Port-entry documents</h2></div>
        <div class="tabs" id="pcountry">
          <button data-c="cn">China 中国</button><button data-c="ru">Russia Россия</button>
        </div>
        <form id="pform" class="form" onsubmit="return false">
          ${PORT_FIELDS.map(field).join('')}
        </form>
      </div>
      <div>
        <div class="card">
          <h2 class="card-title-flush">Documents</h2>
          <div id="pdocs"></div>
          <div class="document-format">Format
            <label class="format-option"><input type="radio" name="pfmt" value="docx"${
              v.format === 'xlsx' ? '' : ' checked'
            }> Word (.docx)</label>
            <label class="format-option"><input type="radio" name="pfmt" value="xlsx"${
              v.format === 'xlsx' ? ' checked' : ''
            }> Excel (.xlsx)</label>
          </div>
          <label class="document-option">
            <input type="checkbox" id="pref"${
              v.reference ? ' checked' : ''
            }> Add blank reference forms from <code>docs</code> (<span id="prefn"></span>)
          </label>
          <details class="document-files"><summary class="muted">Files</summary><ul id="preflist" class="muted"></ul></details>
          <p class="document-actions"><button class="pri" id="pmake">${App.icon('download')}Make documents</button></p>
          <p class="muted">Word: one .docx per document (several come as a .zip). Excel: one .xlsx with a sheet per document.
            Reference forms are added to a .zip. Labels are bilingual
            (Chinese + English or Russian + English) and follow the IMO FAL forms and the examples in <code>docs/port-entry-examples</code>.</p>
        </div>
        <div class="card" id="pwarn"${i.warnings.length ? '' : ' hidden'}>
          <h2 class="card-title-flush">Check before sending</h2>
          <ul class="document-warnings">${i.warnings.map((w) => `<li>${E(w)}</li>`).join('')}</ul>
          <p class="muted">Crew data comes from the <a href="/employees.html">Employees</a> page, ship data from <a href="/certificates.html#spec">Certificates → Ship technical specification</a>,
            cargo from “Goods &amp; cash” (direction in) and stores from the stock on board (<a href="/materials.html">Materials</a>).</p>
        </div>
      </div>
    </div>`;

    const form = po.querySelector('#pform');
    // ticked documents per country; the saved choice is used for the saved country
    const chosen = { cn: null, ru: null };
    if (v.docs && chosen[v.country] === null) chosen[v.country] = new Set(v.docs);
    let country = v.country;

    const setCountry = (c) => {
      country = c;
      po.querySelectorAll('#pcountry button').forEach((b) => b.classList.toggle('on', b.dataset.c === c));
      form.querySelectorAll('[data-only]').forEach((el) => {
        const show = el.dataset.only === '' || el.dataset.only === c;
        el.classList.toggle('hidden', !show);
      });
      if (!chosen[c]) chosen[c] = new Set(i.docs[c].map((d) => d.key));
      po.querySelector('#pdocs').innerHTML = i.docs[c]
        .map(
          (d) => `<label class="document-file">
        <input type="checkbox" value="${d.key}"${chosen[c].has(d.key) ? ' checked' : ''}>
        <b>${E(d.title)}</b> ${E(d.en)}${d.fal ? ` <span class="muted">(FAL ${d.fal})</span>` : ''}
        <span class="muted">· ${E(DOC_HINT[d.key](i))}</span></label>`,
        )
        .join('');
      po.querySelectorAll('#pdocs input').forEach((cb) => {
        cb.onchange = () => (cb.checked ? chosen[c].add(cb.value) : chosen[c].delete(cb.value));
      });
      const refs = i.reference[c];
      po.querySelector('#prefn').textContent = `${refs.length} file${refs.length === 1 ? '' : 's'}`;
      po.querySelector('#preflist').innerHTML =
        refs.map((f) => `<li>${E(f)}</li>`).join('') || '<li>docs/port-entry-examples was not found</li>';
    };
    po.querySelectorAll('#pcountry button').forEach((b) => {
      b.onclick = () => setCountry(b.dataset.c);
    });
    setCountry(country);

    const collect = () => {
      const o = { country };
      PORT_FIELDS.forEach(([name, , type]) => {
        const el = form.elements[name];
        o[name] = type === 'checkbox' ? el.checked : el.value.trim();
      });
      o.docs = [...po.querySelectorAll('#pdocs input:checked')].map((c) => c.value);
      o.reference = po.querySelector('#pref').checked;
      o.format = po.querySelector('[name=pfmt]:checked').value;
      return o;
    };

    po.querySelector('#pmake').onclick = () => {
      const o = collect();
      if (!o.docs.length && !o.reference) {
        App.toast('Select at least one document', 'err');
        return;
      }
      const { sign_date: _s, ...keep } = o;
      localStorage.setItem(PORT_KEY, JSON.stringify(keep));
      if (o.agent) localStorage.setItem('portdocs.agent', o.agent);
      App.download(
        `/api/sailing/${id}/port-docs?` +
          App.qs({
            ...o,
            docs: o.docs.join(','),
            dangerous: o.dangerous ? 1 : '',
            reference: o.reference ? 1 : '',
          }),
      );
    };
  }

  return portTab;
}
