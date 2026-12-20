const fs = require('fs');
const path = require('path');

const FORMAT = 1;
const APP = 'ship-devops';
const VERSION = require('../../package.json').version;

let UPLOAD_DIR, BACKUP_DIR, TMP;
function setup(uploadDir) {
  UPLOAD_DIR = uploadDir;
  BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(UPLOAD_DIR, '.backups'));
  TMP = path.join(UPLOAD_DIR, '.restore-tmp');
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  // left over from an interrupted restore or upload
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.rmSync(path.join(BACKUP_DIR, '.incoming'), { recursive: true, force: true });
}
// names inside the upload folder that are not data (only if the backups are kept there)
function skipNames() {
  const s = new Set(['.restore-tmp']);
  const rel = path.relative(UPLOAD_DIR, BACKUP_DIR);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) s.add(rel.split(path.sep)[0]);
  return s;
}

module.exports = {
  APP, FORMAT, VERSION, setup, skipNames,
  get uploads() { return UPLOAD_DIR; },
  get backups() { return BACKUP_DIR; },
  get temp() { return TMP; },
};
