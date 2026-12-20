const fs = require('fs');
const path = require('path');
const db = require('../db');
const { HttpError } = require('../http/error');
const specs = require('../services/specs');
const { isMaster, isChinese } = require('./format');
const { DOCS, REFERENCE } = require('./catalog');

const DOCS_DIR = path.join(__dirname, '..', '..', 'docs', 'port-entry-examples');

// data
async function load(id) {
  const t = await db.one('SELECT * FROM transactions WHERE id = ?', [id]);
  if (!t) throw new HttpError(404, 'Transaction not found');
  const ship = (await db.one('SELECT * FROM ships WHERE id = ?', [t.ship_id])) || {};
  ship.spec = specs.parse(ship.specs); // technical specification by abbreviation (GT, NT, LOA …)
  const crew = await db.q(`
    SELECT e.id, e.name, e.gender, e.nationality, e.birthday, e.birthplace, e.passport_no, e.seaman_book_no,
           COALESCE(r.name, e.job_role) rank_name
    FROM transaction_crew c
    JOIN employees e ON e.id = c.employee_id
    LEFT JOIN marine_roles r ON r.id = c.role_id
    WHERE c.transaction_id = ?
    ORDER BY COALESCE(r.sort_order, 999), c.sort_order, e.name`, [id]);
  // cargo = goods coming in on this transaction
  const cargo = await db.q(`
    SELECT good_name name, standard, unit, SUM(quantity) quantity
    FROM transaction_items
    WHERE transaction_id = ? AND direction = 'in' AND COALESCE(good_name, '') <> ''
    GROUP BY good_name, standard, unit
    ORDER BY MIN(seq), MIN(id)`, [id]);
  // ship's stores = material stock at the ship's location
  const stores = await db.q(`
    SELECT m.material name, m.standard, m.unit, SUM(m.q) quantity
    FROM (SELECT to_loc_id loc, material, standard, unit, quantity q FROM material_moves
            WHERE kind IN ('buy', 'move') AND to_loc_id IS NOT NULL
          UNION ALL
          SELECT from_loc_id, material, standard, unit, -quantity FROM material_moves
            WHERE kind IN ('move', 'out', 'consume') AND from_loc_id IS NOT NULL) m
    JOIN locations l ON l.id = m.loc
    WHERE l.ship_id = ?
    GROUP BY m.material, m.standard, m.unit
    HAVING SUM(m.q) > 0.0000001
    ORDER BY m.material`, [t.ship_id]);
  const master = crew.find((c) => isMaster(c.rank_name));
  return { t, ship, crew, cargo, stores, master: master ? master.name : '' };
}

function referenceFiles(country) {
  const out = [];
  for (const spec of [...REFERENCE[country], ...REFERENCE.both]) {
    const [folder, prefix = ''] = spec.split('/');
    const dir = path.join(DOCS_DIR, folder);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      if (/\.(docx|xlsx)$/i.test(f) && f.startsWith(prefix)) out.push({ folder, name: f, file: path.join(dir, f) });
    }
  }
  return out;
}

function crewCounts(crew) {
  const c = { cn_m: 0, cn_f: 0, fo_m: 0, fo_f: 0, unknown: 0 };
  for (const m of crew) {
    if (m.gender !== 'M' && m.gender !== 'F') { c.unknown++; continue; }
    c[(isChinese(m.nationality) ? 'cn_' : 'fo_') + m.gender.toLowerCase()]++;
  }
  return c;
}

// what the tab shows before making the documents: defaults, counts and missing data
async function info(id) {
  const d = await load(id);
  const warn = [];
  const missing = (k) => d.crew.filter((c) => !c[k]).map((c) => c.name);
  if (!d.crew.length) warn.push('No crew in “Crew & salary”: the crew list and crew counts will be empty.');
  if (d.crew.length && !d.master) warn.push('No crew member has the role Master / Captain: type the master’s name.');
  for (const s of ['imo', 'call_sign', 'flag']) if (!d.ship[s]) warn.push(`The ship has no ${s.replace('_', ' ')} (Certificates → Ship technical specification).`);
  // specification items the documents print; NAME_CN and AIR_DRAFT can also be typed on the tab
  const needed = specs.DOC_SPECS.filter((k) => !['NAME_CN', 'AIR_DRAFT'].includes(k) && (d.ship.spec[k] === undefined || d.ship.spec[k] === ''));
  if (needed.length) warn.push(`The ship's specification has no ${needed.join(', ')} (Certificates → Ship technical specification).`);
  const noDoc = d.crew.filter((c) => !c.passport_no && !c.seaman_book_no).map((c) => c.name);
  const checks = [
    [noDoc, 'no passport or seaman’s book number'],
    [missing('nationality'), 'no nationality'],
    [missing('birthday'), 'no date of birth'],
    [missing('gender'), 'no gender'],
  ];
  for (const [names, what] of checks) if (names.length) warn.push(`${names.length} crew member(s) have ${what}: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ', …' : ''}`);
  if (!d.cargo.length) warn.push('No goods with direction “in”: the cargo declaration uses the cargo text of the transaction.');
  const ref = (c) => referenceFiles(c).map((f) => `${f.folder}/${f.name}`);
  return {
    master: d.master,
    spec: { NAME_CN: d.ship.spec.NAME_CN || '', AIR_DRAFT: d.ship.spec.AIR_DRAFT ?? '' },
    crew: d.crew.length,
    counts: crewCounts(d.crew),
    cargo: d.cargo,
    stores: d.stores.length,
    dangerous: /tanker|oil|chemical|lpg|lng|油|танкер/i.test(`${d.ship.spec.TYPE || ''} ${d.t.cargo || ''}`),
    docs: { cn: DOCS.cn.map(({ key, title, en, fal }) => ({ key, title, en, fal })), ru: DOCS.ru.map(({ key, title, en, fal }) => ({ key, title, en, fal })) },
    reference: { cn: ref('cn'), ru: ref('ru') },
    warnings: warn,
  };
}

module.exports = { load, referenceFiles, crewCounts, info };
