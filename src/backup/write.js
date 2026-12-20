const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { setTimeout: delay } = require('timers/promises');
const archiver = require('archiver'); // archiver 7: CommonJS, Node 18
const db = require('../db');
const paths = require('./config');
const { sqlStream } = require('./sql');

const { APP, FORMAT, VERSION, skipNames } = paths;

// write a backup zip to a stream
async function writeZip(out, onStep = () => {}) {
  const zip = archiver('zip', { zlib: { level: 6 } });
  const counts = {};
  const sql = sqlStream(counts);
  const completed = pipeline(zip, out);
  const fail = (error) => zip.destroy(error);
  zip.on('warning', (error) => { if (error.code !== 'ENOENT') fail(error); });
  sql.on('error', fail);
  // The manifest needs the final row counts.
  sql.once('end', () => {
    if (zip.destroyed) return;
    zip.append(JSON.stringify({ app: APP, format: FORMAT, version: VERSION, created: new Date().toISOString(), database: db.config().database, tables: counts }, null, 2), { name: 'backup.json' });
    zip.finalize().catch(fail);
  });
  try {
    onStep('Database');
    zip.append(sql, { name: 'database.sql' });
    onStep('Uploaded files');
    const skip = skipNames();
    if (fs.existsSync(paths.uploads)) zip.glob('**/*', { cwd: paths.uploads, dot: true, skip: [...skip].flatMap((s) => [s, s + '/**']), ignore: [...skip].flatMap((s) => [s, s + '/**']) }, { prefix: 'uploads/' });
  } catch (error) {
    fail(error);
  }
  try {
    await completed;
  } finally {
    if (!out.writableFinished) zip.abort();
    sql.destroy();
  }
}
const stamp = () => new Date().toISOString().slice(0, 23).replace(/[-:]/g, '').replace(/[T.]/g, '-');

async function retryBusy(operation) {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (attempt === 4 || !['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) throw error;
      await delay(100 * (attempt + 1));
    }
  }
}

async function saveOnServer(note, j) {
  const name = `ship-devops-${stamp()}${note ? '-' + note : ''}.zip`;
  const part = path.join(paths.backups, `${name}.${crypto.randomUUID()}.part`);
  const out = (await fs.promises.open(part, 'wx')).createWriteStream();
  const closed = new Promise((resolve) => out.once('close', resolve));
  try {
    await writeZip(out, (s) => { if (j) j.step = (note ? 'Backup of the current data: ' : '') + s; });
    await closed;
    await retryBusy(() => fs.promises.rename(part, path.join(paths.backups, name)));
  } catch (error) {
    out.destroy();
    await closed;
    try { await retryBusy(() => fs.promises.rm(part, { force: true })); }
    catch (cleanupError) { console.warn('Could not remove incomplete backup:', cleanupError); }
    throw error;
  }
  return name;
}

module.exports = { writeZip, saveOnServer, stamp };
