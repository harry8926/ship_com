// Where the keygen keeps its keys and the list of issued licences. The GUI and cli.js use the same folder:
//   Windows: %APPDATA%\Ship DevOps Keygen    macOS: ~/Library/Application Support/Ship DevOps Keygen    Linux: ~/.config/Ship DevOps Keygen
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
// ./license in the built program, ../../license in the source tree
let L;
try { L = require('./license/license'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; L = require('../../license/license'); }

const NAME = 'Ship DevOps Keygen';
function defaultDir() {
  if (process.env.SHIP_KEYGEN_DIR) return process.env.SHIP_KEYGEN_DIR;
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), NAME);
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', NAME);
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), NAME);
}

function store(dir = defaultDir()) {
  const PRIV = path.join(dir, 'private-key.pem');
  const LOG = path.join(dir, 'issued.jsonl');
  const s = {
    dir,
    hasKey: () => fs.existsSync(PRIV),
    privatePem: () => { if (!fs.existsSync(PRIV)) throw new Error('No signing key yet: create or import one first'); return fs.readFileSync(PRIV, 'utf8'); },
    publicPem: () => L.publicFromPrivate(s.privatePem()),
    fingerprint: () => L.keyFingerprint(s.publicPem()),
    create(force) {
      if (s.hasKey() && !force) throw new Error('A signing key already exists in ' + dir);
      const k = L.generateKeyPair();
      s.savePrivate(k.privatePem);
      return k;
    },
    savePrivate(pem) {
      L.publicFromPrivate(pem); // throws if it is not a private key
      fs.mkdirSync(dir, { recursive: true });
      if (fs.existsSync(PRIV)) fs.copyFileSync(PRIV, PRIV + '.' + Date.now() + '.bak');
      fs.writeFileSync(PRIV, pem, { mode: 0o600 });
    },
    // the file the server and the client are built with
    publicKeyJs: () => `// Public key of the Ship DevOps licence keygen (fingerprint ${s.fingerprint()}). Created by the keygen; safe to share.\nmodule.exports = ${JSON.stringify(s.publicPem())};\n`,
    issue(fields) {
      const r = L.issue(fields, s.privatePem());
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...r.license, key: r.key }) + '\n');
      return r;
    },
    history() {
      try { return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse(); } catch { return []; }
    },
    verify: (key) => L.verify(key, s.publicPem(), { machine: (L.decode(key) || { license: {} }).license.m || '*' }),
  };
  return s;
}
module.exports = { store, defaultDir, L };
