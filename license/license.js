// Ship DevOps licence keys. No dependencies; runs on Node 18+ and in Electron.
//
// A key is   SDV1-<payload>.<signature>   (base64url). The payload is JSON:
//   { v: 1, id, p: 'server' | 'client', c: customer, m: machine id or '*', e: last valid day 'yyyy-mm-dd' or null,
//     u: max active users (server, 0 = no limit), i: issue day, n: note }
// The keygen signs it with its Ed25519 private key; the server and the client check it with the public key in
// public-key.js. A key bound to a machine works only where machineId() gives the same id.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');

const PREFIX = 'SDV1';
const PRODUCTS = { server: 'Ship DevOps Server', client: 'Ship DevOps Client' };

const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// ---------------------------------------------------------------- machine id
function rawMachineId() {
  try {
    if (process.platform === 'win32') {
      // MachineGuid is created when Windows is installed; /reg:64 reads the 64-bit view from any process
      const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
      const m = /MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{20,})/.exec(out);
      if (m) return 'win:' + m[1].toLowerCase();
    } else if (process.platform === 'darwin') {
      const out = execFileSync('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], { encoding: 'utf8', timeout: 10000 });
      const m = /"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(out);
      if (m) return 'mac:' + m[1].toLowerCase();
    } else {
      for (const f of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
        try { const v = fs.readFileSync(f, 'utf8').trim(); if (v) return 'linux:' + v.toLowerCase(); } catch { /* next */ }
      }
    }
  } catch { /* fall back below */ }
  const macs = Object.values(os.networkInterfaces()).flat().filter((n) => n && !n.internal && n.mac && n.mac !== '00:00:00:00:00:00').map((n) => n.mac).sort();
  return 'host:' + os.hostname().toLowerCase() + '|' + (macs[0] || '');
}
let cachedId = null;
// 20 hex digits in groups of 4, e.g. 3F2A-9C01-77BE-0D4E-A1C2
function machineId() {
  if (!cachedId) {
    const h = crypto.createHash('sha256').update('ship-devops-machine:' + rawMachineId()).digest('hex').slice(0, 20).toUpperCase();
    cachedId = h.match(/.{4}/g).join('-');
  }
  return cachedId;
}
const normId = (s) => String(s || '').toUpperCase().replace(/[^0-9A-F*]/g, '');

// ---------------------------------------------------------------- keys
function generateKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    publicPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
}
const publicFromPrivate = (privatePem) => crypto.createPublicKey(crypto.createPrivateKey(privatePem)).export({ type: 'spki', format: 'pem' }).toString();
const keyFingerprint = (publicPem) => crypto.createHash('sha256').update(crypto.createPublicKey(publicPem).export({ type: 'spki', format: 'der' })).digest('hex').slice(0, 16).toUpperCase().match(/.{4}/g).join(' ');

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));

// ---------------------------------------------------------------- issue (keygen only)
function issue(fields, privatePem) {
  const p = {
    v: 1,
    id: fields.id || crypto.randomBytes(6).toString('hex').toUpperCase(),
    p: fields.product,
    c: String(fields.customer || '').trim(),
    m: fields.machine && fields.machine !== '*' ? normId(fields.machine).match(/.{1,4}/g).join('-') : '*',
    e: fields.expires || null,
    u: fields.product === 'server' ? Math.max(0, Number(fields.users) || 0) : 0,
    i: fields.issued || today(),
    n: fields.note ? String(fields.note).slice(0, 200) : undefined,
  };
  if (!PRODUCTS[p.p]) throw new Error('Product must be server or client');
  if (!p.c) throw new Error('Enter the customer name');
  if (p.m !== '*' && normId(p.m).length !== 20) throw new Error('A machine id has 20 characters (5 groups of 4)');
  if (p.e !== null && !isDay(p.e)) throw new Error('The expiry date must be yyyy-mm-dd');
  const body = Buffer.from(JSON.stringify(p), 'utf8');
  const sig = crypto.sign(null, Buffer.concat([Buffer.from(PREFIX + ':'), body]), crypto.createPrivateKey(privatePem));
  return { key: `${PREFIX}-${b64u(body)}.${b64u(sig)}`, license: p };
}

// ---------------------------------------------------------------- read and check
// decode without checking (to show what a key contains)
function decode(key) {
  const k = String(key || '').replace(/\s+/g, '');
  const m = /^SDV1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(k);
  if (!m) return null;
  try { return { key: k, body: unb64u(m[1]), sig: unb64u(m[2]), license: JSON.parse(unb64u(m[1]).toString('utf8')) }; } catch { return null; }
}

// → { ok, license, error, daysLeft }
function verify(key, publicPem, { product, machine = machineId(), on = today() } = {}) {
  const d = decode(key);
  if (!d) return { ok: false, error: 'This is not a Ship DevOps license key' };
  let good = false;
  try { good = crypto.verify(null, Buffer.concat([Buffer.from(PREFIX + ':'), d.body]), crypto.createPublicKey(publicPem), d.sig); } catch { good = false; }
  const l = d.license;
  if (!good) return { ok: false, error: 'The license key is not valid (signature check failed)', license: l };
  if (product && l.p !== product) return { ok: false, error: `This key is for the ${PRODUCTS[l.p] || l.p}, not the ${PRODUCTS[product]}`, license: l };
  if (l.m !== '*' && normId(l.m) !== normId(machine)) return { ok: false, error: `This key is for another computer (machine id ${l.m})`, license: l };
  let daysLeft = null;
  if (l.e) {
    daysLeft = Math.round((Date.parse(l.e + 'T00:00:00Z') - Date.parse(on + 'T00:00:00Z')) / 86400000);
    if (daysLeft < 0) return { ok: false, error: `The license expired on ${l.e.replace(/-0?/g, '.')}`, license: l, daysLeft };
  }
  return { ok: true, license: l, daysLeft };
}

module.exports = { PRODUCTS, machineId, generateKeyPair, publicFromPrivate, keyFingerprint, issue, decode, verify, today };
