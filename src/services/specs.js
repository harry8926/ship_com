// Ship specification items and the specification of each ship.
//
// spec_items (Settings → Specification items) lists the items: abbrev (unique key), name, unit, type, group.
// ships.specs (TEXT) holds the values of one ship as JSON keyed by abbrev, e.g. {"GT":29500,"LOA":183.2,"ME":"MAN B&W"}.
// Empty values are left out, numbers are stored as numbers.
const { HttpError } = require('../http/error');

const ABBREV_RE = /^[A-Za-z0-9_-]{1,30}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// starting items: [abbrev, name, unit, type, group, legacy column of the ships table]
const SEED = [
  ['TYPE', 'Ship type', '', 'text', 'General', 'ship_type'],
  ['NAME_CN', 'Ship name in Chinese', '', 'text', 'General', null],
  ['CLASS', 'Classification society', '', 'text', 'General', 'class_society'],
  ['BUILT', 'Year of build', '', 'number', 'General', 'build_year'],
  ['BUILDER', 'Builder', '', 'text', 'General', 'builder'],
  ['OWNER', 'Owner', '', 'text', 'Management', 'owner'],
  ['MANAGER', 'Manager', '', 'text', 'Management', 'manager'],
  ['GT', 'Gross tonnage', '', 'number', 'Tonnage', 'gross_tonnage'],
  ['NT', 'Net tonnage', '', 'number', 'Tonnage', 'net_tonnage'],
  ['DWT', 'Deadweight', 't', 'number', 'Tonnage', 'dwt'],
  ['LOA', 'Length overall', 'm', 'number', 'Dimensions', 'loa'],
  ['B', 'Breadth', 'm', 'number', 'Dimensions', 'breadth'],
  ['D', 'Depth', 'm', 'number', 'Dimensions', 'depth'],
  ['DRAFT', 'Summer draft', 'm', 'number', 'Dimensions', 'draft'],
  ['AIR_DRAFT', 'Max. height above water', 'm', 'number', 'Dimensions', null],
  ['CARGO_CAP', 'Cargo capacity', 'm³', 'number', 'Cargo', 'cargo_capacity_m3'],
  ['ME', 'Main engine', '', 'text', 'Machinery', 'main_engine'],
  ['POWER', 'Engine power', 'kW', 'number', 'Machinery', 'engine_power_kw'],
  ['SPEED', 'Service speed', 'kn', 'number', 'Machinery', 'speed_kn'],
];

// items read by the port-entry documents: their abbreviation cannot be changed or deleted
const DOC_SPECS = ['TYPE', 'NAME_CN', 'BUILT', 'OWNER', 'GT', 'NT', 'DWT', 'LOA', 'B', 'AIR_DRAFT', 'SPEED'];

// JSON text of a ship → object (bad or empty text gives {})
function parse(text) {
  if (!text) return {};
  if (typeof text === 'object') return { ...text };
  try {
    const o = JSON.parse(text);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
}

// check and tidy the values of one ship against the items; returns the JSON text or null.
// Unknown abbreviations are dropped, numbers become numbers, empty values are left out.
function normalize(input, items, shipLabel = '') {
  const o = parse(input);
  const out = {};
  for (const it of items) {
    if (!(it.abbrev in o)) continue;
    let v = o[it.abbrev];
    if (v === null || v === undefined || String(v).trim() === '') continue;
    const where = `${shipLabel ? shipLabel + ': ' : ''}${it.name} (${it.abbrev})`;
    if (it.kind === 'number') {
      const n = Number(String(v).replace(/,/g, '').trim());
      if (!Number.isFinite(n)) throw new HttpError(400, `${where}: "${v}" is not a number`);
      v = n;
    } else if (it.kind === 'date') {
      v = String(v).trim().slice(0, 10);
      if (!DATE_RE.test(v)) throw new HttpError(400, `${where}: "${o[it.abbrev]}" is not a date (YYYY-MM-DD)`);
    } else {
      v = String(v).trim().slice(0, 1000);
    }
    out[it.abbrev] = v;
  }
  return Object.keys(out).length ? JSON.stringify(out) : null;
}

const items = (conn) => conn.query('SELECT id, abbrev, name, unit, kind FROM spec_items ORDER BY sort_order, id').then(([r]) => r);

// before ships are saved: tidy the specs of every changed row
async function beforeShipsSave(conn, body) {
  const list = await items(conn);
  for (const [i, row] of (body.rows || []).entries()) {
    if (row.specs !== undefined) row.specs = normalize(row.specs, list, row.name || `Row ${i + 1}`);
  }
}

// before specification items are saved: check abbreviations, carry renames into every ship,
// refuse to delete an item that still has values or that the documents use
async function beforeItemsSave(conn, body) {
  const [old] = await conn.query('SELECT id, abbrev, name FROM spec_items');
  const byId = new Map(old.map((x) => [x.id, x]));
  const rename = {};
  for (const [i, row] of (body.rows || []).entries()) {
    if (row.abbrev === undefined) continue;
    row.abbrev = String(row.abbrev ?? '').trim().toUpperCase();
    if (!ABBREV_RE.test(row.abbrev)) {
      throw new HttpError(400, `Row ${i + 1}: abbreviation "${row.abbrev}" may use only letters, digits, _ and - (up to 30)`);
    }
    const was = row.id ? byId.get(Number(row.id)) : null;
    if (was && was.abbrev !== row.abbrev) {
      if (DOC_SPECS.includes(was.abbrev)) {
        throw new HttpError(400, `${was.abbrev} is used by the port-entry documents: its abbreviation cannot be changed (the name and unit can)`);
      }
      rename[was.abbrev] = row.abbrev;
    }
  }
  const seen = new Set();
  for (const row of body.rows || []) {
    if (!row.abbrev) continue;
    if (seen.has(row.abbrev)) throw new HttpError(409, `Abbreviation ${row.abbrev} is used twice`);
    seen.add(row.abbrev);
  }

  const [ships] = await conn.query('SELECT id, name, specs FROM ships WHERE specs IS NOT NULL');
  const deleted = (body.deleted || []).map(Number).map((id) => byId.get(id)).filter(Boolean);
  for (const it of deleted) {
    if (DOC_SPECS.includes(it.abbrev)) throw new HttpError(400, `${it.abbrev} is used by the port-entry documents and cannot be deleted`);
    const users = ships.filter((s) => it.abbrev in parse(s.specs)).map((s) => s.name);
    if (users.length) throw new HttpError(409, `${it.abbrev} (${it.name}) still has values on ${users.join(', ')}: clear them first`);
  }

  if (!Object.keys(rename).length) return;
  for (const s of ships) {
    const o = parse(s.specs);
    const out = {};
    let changed = false;
    for (const [k, v] of Object.entries(o)) {
      const nk = rename[k] || k;
      if (nk !== k) changed = true;
      out[nk] = v;
    }
    if (changed) await conn.query('UPDATE ships SET specs = ? WHERE id = ?', [JSON.stringify(out), s.id]);
  }
}

module.exports = { SEED, DOC_SPECS, parse, normalize, beforeShipsSave, beforeItemsSave };
