#!/usr/bin/env node
// Builds the Windows server package (Node 18+, runs on Windows, Linux or macOS):
//   dist/ship-devops-server-<version>-win-<x86|x64>.zip
// It contains the application with its libraries, Node.js for Windows, MySQL 5.5 (port 3315), the WinSW service
// wrapper, the Visual C++ runtime MySQL needs, and install.ps1 / Install.cmd.
//
//   node installer/windows/build-server.js --arch all           build both packages
//   node installer/windows/build-server.js --no-free            licence key only
//   node installer/windows/build-server.js --mysql-zip C:\Downloads\mysql-5.5.62-win32.zip
//   node installer/windows/build-server.js --no-mysql           without MySQL: install.ps1 -ExistingMySql uses one already installed
//   options: --arch x86|x64|all  --node-version 18.20.8  --cache <folder>  --offline  --no-zip
//            --out <folder>   put one architecture's files there without zipping
//            --bundle         stage the files for the Server Manager installer
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { stageServerDependencies } = require('../node-repo');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const opt = (n, d) => { const i = argv.lastIndexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };

const NODE_VERSION = opt('node-version', '18.20.8');
const MYSQL_VERSION = '5.5.62';
const MYSQL_ARCHIVES = {
  x86: { platform: 'win32', sha256: '3165cae4dea41643338b16afd163eb3bdee3792777280bbf2105f09c09d1d301' },
  x64: { platform: 'winx64', sha256: '3e8a7e2895e7643e11d83b9033ed13a2c9354c1815c3358da3dae21d7ad60547' },
};
const CACHE = path.resolve(opt('cache', path.join(ROOT, 'dist', '.cache')));
const VERSION = require(path.join(ROOT, 'package.json')).version;
const WIN = process.platform === 'win32';

const say = (m) => console.log('==> ' + m);
const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function run(cmd, args, o = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...o });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status})`);
}
const has = (cmd) => spawnSync(WIN ? 'where' : 'which', [cmd], { stdio: 'ignore' }).status === 0;

// download with redirects into the cache (kept between builds)
function download(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) { console.log('   cached ' + path.basename(file)); return Promise.resolve(file); }
  if (flag('offline')) return Promise.reject(new Error('Missing cached download: ' + file));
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
      res.on('error', (err) => out.destroy(err));
      res.pipe(out);
      out.on('close', () => {
        if (!out.writableFinished || (total && got !== total)) return reject(new Error('Incomplete download: ' + u));
        process.stdout.write('\n');
        fs.renameSync(tmp, file);
        resolve(file);
      });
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

async function build(arch, out, zipName) {
  say(`Preparing Windows ${arch}`);
  rm(out); fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'architecture.txt'), arch + '\n');

  say('application');
  const app = path.join(out, 'app');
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
  if (stageServerDependencies(app)) console.log('   copied from node_repo/server');
  else {
    const npmArgs = ['ci', '--omit=dev', '--no-audit', '--no-fund'];
    if (flag('offline')) npmArgs.push('--offline');
    run(WIN ? 'npm.cmd' : 'npm', npmArgs, {
      cwd: app,
      shell: WIN,
      env: { ...process.env, npm_config_cache: path.join(CACHE, 'npm') },
    });
  }
  const native = [];
  (function scan(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) scan(p); else if (e.name.endsWith('.node')) native.push(p); } })(path.join(app, 'node_modules'));
  if (native.length) throw new Error('Native modules found; build on Windows instead:\n' + native.join('\n'));

  say(`Node.js ${NODE_VERSION} for Windows`);
  const nz = `node-v${NODE_VERSION}-win-${arch}`;
  const sums = await download(`https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt`, path.join(CACHE, `node-${NODE_VERSION}-SHASUMS256.txt`));
  const zip = await download(`https://nodejs.org/dist/v${NODE_VERSION}/${nz}.zip`, path.join(CACHE, `${nz}.zip`));
  const want = (fs.readFileSync(sums, 'utf8').split('\n').find((l) => l.endsWith(`  ${nz}.zip`)) || '').split(/\s+/)[0];
  if (!want || want !== sha256(zip)) { rm(zip); throw new Error('Node.js download failed the checksum check – run again'); }
  console.log('   checksum ok');
  const tmpNode = path.join(CACHE, `node-extract-${arch}`); rm(tmpNode); extractZip(zip, tmpNode);
  fs.mkdirSync(path.join(out, 'runtime'));
  fs.copyFileSync(path.join(tmpNode, nz, 'node.exe'), path.join(out, 'runtime', 'node.exe'));
  fs.copyFileSync(path.join(tmpNode, nz, 'LICENSE'), path.join(out, 'runtime', 'LICENSE-node.txt'));
  rm(tmpNode);

  say('service wrapper (WinSW 2.12, MIT licence)');
  const winsw = await download(`https://github.com/winsw/winsw/releases/download/v2.12.0/WinSW-${arch}.exe`, path.join(CACHE, `WinSW-${arch}-2.12.0.exe`));
  fs.mkdirSync(path.join(out, 'service'));
  fs.copyFileSync(winsw, path.join(out, 'service', 'ShipDevOps.exe'));
  console.log('   sha256 ' + sha256(winsw));

  if (!flag('no-mysql')) {
    say(`MySQL ${MYSQL_VERSION} (GPL)`);
    const archive = MYSQL_ARCHIVES[arch];
    const mz = `mysql-${MYSQL_VERSION}-${archive.platform}`;
    const mzip = opt('mysql-zip') || await download(`https://cdn.mysql.com/archives/mysql-5.5/${mz}.zip`, path.join(CACHE, mz + '.zip'));
    if (sha256(mzip) !== archive.sha256) throw new Error(`Expected the original ${mz}.zip archive: ${mzip}`);
    const tmpMy = path.join(CACHE, `mysql-extract-${arch}`); rm(tmpMy); extractZip(mzip, tmpMy);
    const top = path.join(tmpMy, mz);
    if (!fs.existsSync(path.join(top, 'data', 'mysql', 'user.frm'))) throw new Error('MySQL system table template is missing');
    // keep what the server needs; drop tests, headers, debug files
    copyDir(top, path.join(out, 'mysql'), (p, e) => {
      const rel = path.relative(top, p).replace(/\\/g, '/');
      return /^(include|docs|mysql-test|sql-bench)(\/|$)/.test(rel) || /\.(lib|pdb)$/i.test(e.name) || /debug/i.test(rel);
    });
    rm(tmpMy);
    say('Visual C++ runtime for MySQL (Microsoft, redistributable)');
    const redist = `vcredist-2008-${arch}.exe`;
    const redistUrl = `https://download.microsoft.com/download/5/D/8/5D8C65CB-C849-4025-8E95-C3966CAFD8AE/vcredist_${arch}.exe`;
    fs.mkdirSync(path.join(out, 'prereq'));
    fs.copyFileSync(await download(redistUrl, path.join(CACHE, redist)), path.join(out, 'prereq', redist));
  }

  say('installer scripts');
  for (const f of ['install.ps1', 'uninstall.ps1', 'Install.cmd', 'Uninstall.cmd', 'INSTALL-WINDOWS.md']) {
    let t = fs.readFileSync(path.join(__dirname, f), 'utf8');
    // Windows line ends, and a BOM for PowerShell 5.1 so it reads the scripts as UTF-8
    t = t.replace(/\r?\n/g, '\r\n');
    fs.writeFileSync(path.join(out, f), (f.endsWith('.ps1') ? '\ufeff' : '') + t);
  }

  if (zipName) {
    say('zip');
    const z = path.join(ROOT, 'dist', zipName + '.zip');
    rm(z);
    if (WIN) run('tar', ['-a', '-c', '-f', z, '-C', path.dirname(out), zipName]);
    else run('zip', ['-q', '-r', '-X', z, zipName], { cwd: path.dirname(out) });
    console.log(`   ${path.relative(ROOT, z)} (${Math.round(fs.statSync(z).size / 1048576)} MB)`);
  }
  console.log(`Done. Windows ${arch} files staged at ${path.relative(ROOT, out)}.`);
}

async function main() {
  if (!fs.existsSync(path.join(ROOT, 'license', 'public-key.js'))) throw new Error('license/public-key.js is missing – run: node installer/keygen/cli.js init (or save it from the keygen)');
  const target = opt('arch', 'x86');
  if (!['x86', 'x64', 'all'].includes(target)) throw new Error('Use --arch x86, --arch x64 or --arch all');
  const customOut = opt('out');
  if (target === 'all' && (customOut || opt('mysql-zip'))) throw new Error('Select one architecture with --out or --mysql-zip');
  const bundle = flag('bundle');
  for (const arch of target === 'all' ? ['x86', 'x64'] : [target]) {
    const name = `ship-devops-server-${VERSION}-win-${arch}`;
    const dir = bundle ? `server-bundle-${arch === 'x86' ? 'ia32' : 'x64'}` : name;
    await build(arch, customOut ? path.resolve(customOut) : path.join(ROOT, 'dist', dir),
      bundle || customOut || flag('no-zip') ? null : name);
  }
}
main().catch((e) => { console.error('\nERROR: ' + e.message); process.exit(1); });
