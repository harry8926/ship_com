const yauzl = require('yauzl');
const { APP, FORMAT, skipNames } = require('./config');

// read a backup zip
const openZip = (file) => new Promise((res, rej) => yauzl.open(file, { lazyEntries: true, autoClose: false }, (e, z) => (e ? rej(e) : res(z))));
function entries(z) {
  return new Promise((res, rej) => {
    const list = [];
    z.on('entry', (e) => { list.push(e); z.readEntry(); });
    z.on('end', () => res(list));
    z.on('error', rej);
    z.readEntry();
  });
}
const entryStream = (z, e) => new Promise((res, rej) => z.openReadStream(e, (err, s) => (err ? rej(err) : res(s))));
async function entryText(z, e, max = 1 << 20) {
  if (e.uncompressedSize > max) throw new Error(e.fileName + ' is too large');
  const s = await entryStream(z, e); const parts = [];
  for await (const c of s) parts.push(c);
  return Buffer.concat(parts).toString('utf8');
}
// a path inside uploads/ that stays inside the folder
function safeRel(name) {
  const rel = name.slice('uploads/'.length);
  if (!rel || rel.includes('\\') || rel.includes('\0') || /^[a-z]:/i.test(rel) || rel.startsWith('/')) return null;
  const parts = rel.replace(/\/$/, '').split('/');
  if (parts.some((p) => !p || p === '.' || p === '..')) return null;
  if (skipNames().has(parts[0])) return null;
  return parts.join('/');
}
// check a zip and tell what is in it
async function inspect(file) {
  const z = await openZip(file);
  try {
    const list = await entries(z);
    const man = list.find((e) => e.fileName === 'backup.json');
    const sql = list.find((e) => e.fileName === 'database.sql');
    if (!man || !sql) throw new Error('This is not a Ship DevOps backup (backup.json or database.sql is missing)');
    let m; try { m = JSON.parse(await entryText(z, man)); } catch { throw new Error('backup.json cannot be read'); }
    if (m.app !== APP) throw new Error('This is not a Ship DevOps backup');
    if (!(m.format <= FORMAT)) throw new Error('This backup was made by a newer version of Ship DevOps; update the server first');
    for (const e of list) {
      if (e.fileName === 'backup.json' || e.fileName === 'database.sql' || e.fileName === 'uploads/') continue;
      if (!e.fileName.startsWith('uploads/') || !safeRel(e.fileName)) throw new Error('The backup contains a file in a wrong place: ' + e.fileName);
    }
    const up = list.filter((e) => e.fileName.startsWith('uploads/') && !e.fileName.endsWith('/'));
    return { ...m, files: up.length, bytes: up.reduce((a, e) => a + e.uncompressedSize, 0), sql_bytes: sql.uncompressedSize };
  } finally { z.close(); }
}

module.exports = { inspect, openZip, entries, entryStream, safeRel };
