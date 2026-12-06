#!/usr/bin/env node
// Ship DevOps licence keygen – command line (Node 18+). The Windows program (npm run dist:win) does the same with a window.
//
//   node cli.js init                       create the signing key and write license/public-key.js for the build
//   node cli.js export-public [file]       write public-key.js again (default: ../../license/public-key.js)
//   node cli.js import <private-key.pem>   use an existing signing key (e.g. a backup)
//   node cli.js issue --product server --customer "Ocean Ltd" --machine 3F2A-9C01-77BE-0D4E-A1C2 --expires 2027.12.31 --users 20
//   node cli.js issue --product client --customer "Ocean Ltd" --machine any
//   node cli.js verify <key>
//   node cli.js list
//   node cli.js machine-id                 the id of this computer
// Options: --dir <folder> keeps the keys somewhere else than the default (also SHIP_KEYGEN_DIR).
'use strict';
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); if (i < 0) return def; const v = args[i + 1]; args.splice(i, 2); return v; };
const dirOpt = opt('dir');
if (dirOpt) process.env.SHIP_KEYGEN_DIR = path.resolve(dirOpt);

const { store, L } = require('./store');
const s = store();
const REPO_PUBLIC = path.join(__dirname, '..', '..', 'license', 'public-key.js');

// 2027.12.31 / 2027-12-31 → 2027-12-31; never/none/'' → null
function day(v) {
  if (v === undefined || /^(never|none|no|permanent|)$/i.test(v)) return null;
  const m = /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/.exec(v);
  if (!m) throw new Error('Date as yyyy.m.d, e.g. 2027.12.31');
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}
const show = (l) => [
  ['License id', l.id], ['Product', L.PRODUCTS[l.p] || l.p], ['Customer', l.c], ['Machine', l.m === '*' ? 'any computer' : l.m],
  ['Expires', l.e ? l.e.replace(/-0?/g, '.') : 'never'], ...(l.p === 'server' ? [['Users', l.u ? l.u : 'no limit']] : []), ['Issued', String(l.i).replace(/-0?/g, '.')], ...(l.n ? [['Note', l.n]] : []),
].map(([k, v]) => `  ${k.padEnd(11)} ${v}`).join('\n');

function main() {
  const cmd = args.shift();
  switch (cmd) {
    case 'init': {
      s.create(args.includes('--force'));
      fs.writeFileSync(REPO_PUBLIC, s.publicKeyJs());
      console.log(`Signing key created in ${s.dir}\nFingerprint ${s.fingerprint()}\nPublic key written to ${REPO_PUBLIC}\n\nBack up private-key.pem: without it no new keys can be made for installations built with this public key.`);
      break;
    }
    case 'import': {
      const f = args[0]; if (!f) throw new Error('Give the private key file');
      s.savePrivate(fs.readFileSync(f, 'utf8'));
      console.log(`Signing key imported. Fingerprint ${s.fingerprint()}`);
      break;
    }
    case 'export-public': {
      const out = args[0] ? path.resolve(args[0]) : REPO_PUBLIC;
      fs.writeFileSync(out, s.publicKeyJs());
      console.log(`Public key (fingerprint ${s.fingerprint()}) written to ${out}`);
      break;
    }
    case 'issue': {
      const product = opt('product'); const customer = opt('customer'); const machine = opt('machine', 'any');
      const r = s.issue({ product, customer, machine: /^(any|\*)$/i.test(machine) ? '*' : machine, expires: day(opt('expires')), users: opt('users', 0), note: opt('note') });
      console.log(show(r.license) + '\n\n' + r.key + '\n');
      const out = opt('out'); if (out) { fs.writeFileSync(out, r.key + '\n'); console.log('Saved to ' + out); }
      break;
    }
    case 'verify': {
      const key = args.join('') || fs.readFileSync(0, 'utf8');
      const r = s.verify(key);
      if (r.license) console.log(show(r.license));
      console.log(r.ok ? '\nValid – signed with this keygen\'s key.' : '\nNOT valid: ' + r.error);
      process.exitCode = r.ok ? 0 : 2;
      break;
    }
    case 'list':
      for (const l of s.history()) console.log(`${l.at.slice(0, 10)}  ${l.id}  ${l.p.padEnd(6)}  ${l.m === '*' ? 'any'.padEnd(24) : l.m}  ${l.e || 'never'}  ${l.c}`);
      break;
    case 'machine-id':
      console.log(L.machineId());
      break;
    default:
      console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 14).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  }
}
try { main(); } catch (e) { console.error('Error: ' + e.message); process.exit(1); }
