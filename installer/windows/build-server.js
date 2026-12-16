#!/usr/bin/env node
// Builds the Windows server package (Node 18+, runs on Windows, Linux or macOS):
//   dist/ship-devops-server-<version>-win-x64.zip
// It contains the application with its libraries, Node.js 18 for Windows, MySQL 8.4 (port 3315), the WinSW service
// wrapper, the Visual C++ runtime MySQL needs, and install.ps1 / Install.cmd.
//
//   node installer/windows/build-server.js                      Free mode offered on the licence screen
//   node installer/windows/build-server.js --no-free            licence key only
//   node installer/windows/build-server.js --mysql-zip C:\Downloads\mysql-8.4.11-winx64.zip
//   node installer/windows/build-server.js --no-mysql           without MySQL: install.ps1 -ExistingMySql uses one already installed
//   options: --mysql-version 8.4.11  --node-version 18.20.8  --cache <folder for downloads>  --no-zip
//            --out <folder>   put the files there (the Server Manager setup uses dist/server-bundle) – implies --no-zip
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };

const NODE_VERSION = opt('node-version', '18.20.8');
const MYSQL_VERSION = opt('mysql-version', '8.4.11');
const WINSW_URL = 'https://github.com/winsw/winsw/releases/download/v2.12.0/WinSW-x64.exe';
const VCREDIST_URL = 'https://aka.ms/vs/17/release/vc_redist.x64.exe';
const CACHE = path.resolve(opt('cache', path.join(ROOT, 'dist', '.cache')));
const VERSION = require(path.join(ROOT, 'package.json')).version;
const NAME = `ship-devops-server-${VERSION}-win-x64`;
const OUT = opt('out') ? path.resolve(opt('out')) : path.join(ROOT, 'dist', NAME);
const WIN = process.platform === 'win32';

const say = (m) => console.log('==> ' + m);
const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function run(cmd, args, o = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: WIN, ...o });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status})`);
}
const has = (cmd) => spawnSync(WIN ? 'where' : 'which', [cmd], { stdio: 'ignore' }).status === 0;

// download with redirects into the cache (kept between builds)
function download(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) { console.log('   cached ' + path.basename(file)); return Promise.resolve(file); }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return new Promise((resolve, reject) => {
    const get = (u, n) => https.get(u, { headers: { 'User-Agent': 'ship-devops-build' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && n < 8) { res.resume(); return get(new URL(res.headers.location, u).toString(), n + 1); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`${u}: HTTP ${res.statusCode}`)); }
      const total = Number(res.headers['content-length']) || 0;
      let got = 0, shown = 0;
      const tmp = file + '.part';
      const out = fs.createWriteStream(tmp);
      res.on('data', (c) => { got += c.length; if (total && got - shown > total / 4) { shown = got; process.stdout.write(`   ${Math.round((got / total) * 100)}%`); } });
      res.pipe(out);
      out.on('finish', () => { process.stdout.write('\n'); fs.renameSync(tmp, file); resolve(file); });
      out.on('error', reject);
    }).on('error', reject);
    console.log('   download ' + url);
    get(url, 0);
  });
}
function extractZip(zip, dest) {
  fs.mkdirSync(dest, { recursive: true });
  if (!WIN && has('unzip')) run('unzip', ['-q', '-o', zip, '-d', dest]);
  else run('tar', ['-xf', zip, '-C', dest]); // Windows 10+ tar (bsdtar) reads zip files
}
function copyDir(src, dst, skip = () => false) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (skip(s, e)) continue;
    if (e.isDirectory()) copyDir(s, d, skip); else fs.copyFileSync(s, d);
  }
}
const rm = (p) => fs.rmSync(p, { recursive: true, force: true });

async function main() {
  if (!fs.existsSync(path.join(ROOT, 'license', 'public-key.js'))) throw new Error('license/public-key.js is missing – run: node installer/keygen/cli.js init (or save it from the keygen)');
  rm(OUT); fs.mkdirSync(OUT, { recursive: true });

  say('application');
  const app = path.join(OUT, 'app');
  for (const d of ['src', 'db', 'public', 'docs']) copyDir(path.join(ROOT, d), path.join(app, d));
  for (const f of ['package.json', 'package-lock.json', 'README.md', '.env.example']) fs.copyFileSync(path.join(ROOT, f), path.join(app, f));
  fs.mkdirSync(path.join(app, 'license'));
  for (const f of ['license.js', 'public-key.js']) fs.copyFileSync(path.join(ROOT, 'license', f), path.join(app, 'license', f));
  const edition = { ...require(path.join(ROOT, 'license', 'edition.js')) };
  if (flag('no-free')) edition.freeMode = false;
  edition.dev = false; // --dev (no licence) only works in the source tree
  fs.writeFileSync(path.join(app, 'license', 'edition.js'), `// written by build-server.js\nmodule.exports = ${JSON.stringify(edition)};\n`);
  console.log('   edition: ' + (edition.freeMode ? `Free mode offered (${edition.trialDays} days)` : 'licence key only'));

  say('libraries (production only; all are plain JavaScript, so they run on Windows whatever builds them)');
  const ci = spawnSync(WIN ? 'npm.cmd' : 'npm', ['ci', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: app, stdio: 'inherit', shell: WIN });
  if (ci.status !== 0) { console.log('   npm ci failed (offline?) – copying node_modules of this checkout'); copyDir(path.join(ROOT, 'node_modules'), path.join(app, 'node_modules')); }
  const native = [];
  (function scan(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) scan(p); else if (e.name.endsWith('.node')) native.push(p); } })(path.join(app, 'node_modules'));
  if (native.length) throw new Error('Native modules found; build on Windows instead:\n' + native.join('\n'));

  say(`Node.js ${NODE_VERSION} for Windows`);
  const nz = `node-v${NODE_VERSION}-win-x64`;
  const sums = await download(`https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt`, path.join(CACHE, `node-${NODE_VERSION}-SHASUMS256.txt`));
  const zip = await download(`https://nodejs.org/dist/v${NODE_VERSION}/${nz}.zip`, path.join(CACHE, `${nz}.zip`));
  const want = (fs.readFileSync(sums, 'utf8').split('\n').find((l) => l.endsWith(`  ${nz}.zip`)) || '').split(/\s+/)[0];
  if (!want || want !== sha256(zip)) { rm(zip); throw new Error('Node.js download failed the checksum check – run again'); }
  console.log('   checksum ok');
  const tmpNode = path.join(CACHE, 'node-x'); rm(tmpNode); extractZip(zip, tmpNode);
  fs.mkdirSync(path.join(OUT, 'runtime'));
  fs.copyFileSync(path.join(tmpNode, nz, 'node.exe'), path.join(OUT, 'runtime', 'node.exe'));
  fs.copyFileSync(path.join(tmpNode, nz, 'LICENSE'), path.join(OUT, 'runtime', 'LICENSE-node.txt'));
  rm(tmpNode);

  say('service wrapper (WinSW 2.12, MIT licence)');
  const winsw = await download(WINSW_URL, path.join(CACHE, 'WinSW-x64-2.12.0.exe'));
  fs.mkdirSync(path.join(OUT, 'service'));
  fs.copyFileSync(winsw, path.join(OUT, 'service', 'ShipDevOps.exe'));
  console.log('   sha256 ' + sha256(winsw));

  if (!flag('no-mysql')) {
    say(`MySQL ${MYSQL_VERSION} (GPL) – about 280 MB the first time`);
    const mz = `mysql-${MYSQL_VERSION}-winx64`;
    let mzip = opt('mysql-zip');
    if (!mzip) {
      const minor = MYSQL_VERSION.split('.').slice(0, 2).join('.');
      mzip = path.join(CACHE, mz + '.zip');
      try { await download(`https://cdn.mysql.com/Downloads/MySQL-${minor}/${mz}.zip`, mzip); }
      catch { await download(`https://cdn.mysql.com/archives/mysql-${minor}/${mz}.zip`, mzip); }
    }
    console.log('   sha256 ' + sha256(mzip) + '  (compare with the MD5/SHA on dev.mysql.com if you want to be sure)');
    const tmpMy = path.join(CACHE, 'mysql-x'); rm(tmpMy); extractZip(mzip, tmpMy);
    const top = fs.readdirSync(tmpMy).find((d) => d.startsWith('mysql-'));
    if (!top) throw new Error('Unexpected MySQL zip layout');
    // keep what the server needs; drop tests, headers, debug files
    copyDir(path.join(tmpMy, top), path.join(OUT, 'mysql'), (p, e) => {
      const rel = path.relative(path.join(tmpMy, top), p).replace(/\\/g, '/');
      return /^(include|docs|mysql-test|lib\/.*\.lib$)/.test(rel) || /\.pdb$/i.test(e.name) || /debug/i.test(rel);
    });
    rm(tmpMy);
    say('Visual C++ runtime for MySQL (Microsoft, redistributable)');
    fs.mkdirSync(path.join(OUT, 'prereq'));
    fs.copyFileSync(await download(VCREDIST_URL, path.join(CACHE, 'vc_redist.x64.exe')), path.join(OUT, 'prereq', 'vc_redist.x64.exe'));
  }

  say('installer scripts');
  for (const f of ['install.ps1', 'uninstall.ps1', 'Install.cmd', 'Uninstall.cmd', 'INSTALL-WINDOWS.md']) {
    let t = fs.readFileSync(path.join(__dirname, f), 'utf8');
    // Windows line ends, and a BOM for PowerShell 5.1 so it reads the scripts as UTF-8
    t = t.replace(/\r?\n/g, '\r\n');
    fs.writeFileSync(path.join(OUT, f), (f.endsWith('.ps1') ? '\ufeff' : '') + t);
  }

  if (!flag('no-zip') && !opt('out')) {
    say('zip');
    const z = path.join(ROOT, 'dist', NAME + '.zip');
    rm(z);
    if (WIN) run('tar', ['-a', '-c', '-f', z, '-C', path.dirname(OUT), NAME]);
    else run('zip', ['-q', '-r', '-X', z, NAME], { cwd: path.dirname(OUT) });
    console.log(`   ${path.relative(ROOT, z)} (${Math.round(fs.statSync(z).size / 1048576)} MB)`);
  }
  console.log(`\nDone. Copy the zip to the Windows server, unpack it and run Install.cmd (as administrator).`);
}
main().catch((e) => { console.error('\nERROR: ' + e.message); process.exit(1); });
