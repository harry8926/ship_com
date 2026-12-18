'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');

const ROOT = path.resolve(__dirname, '..');
const REPO = path.join(ROOT, 'node_repo');
const SERVER = path.join(REPO, 'server');
const DESKTOP = path.join(REPO, 'electron');
const APPS = ['client', 'keygen', 'server-manager'].map((app) => path.join(__dirname, app));
const MANIFESTS = ['package.json', 'package-lock.json'];
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const WINDOWS = process.platform === 'win32';
const remove = (entry) => fs.rmSync(entry, { recursive: true, force: true });
const readJson = (project, name) => JSON.parse(fs.readFileSync(path.join(project, name), 'utf8'));

function readLock(project) {
  const lock = readJson(project, 'package-lock.json');
  const manifest = readJson(project, 'package.json');
  for (const field of DEPENDENCY_FIELDS) {
    if (!isDeepStrictEqual(manifest[field] || {}, lock.packages[''][field] || {})) {
      throw new Error(`The dependency lock is out of sync in ${path.relative(ROOT, project)}`);
    }
  }
  delete lock.packages[''];
  return lock.packages;
}

function replace(destination, write) {
  const previous = fs.mkdtempSync(path.join(REPO, '.previous-'));
  const backup = path.join(previous, 'original');
  try {
    if (fs.lstatSync(destination, { throwIfNoEntry: false })) fs.renameSync(destination, backup);
    write();
  } catch (error) {
    if (fs.lstatSync(backup, { throwIfNoEntry: false })) fs.renameSync(backup, destination);
    remove(previous);
    throw error;
  }
  remove(previous);
}

function link(project, profile) {
  const destination = path.join(project, 'node_modules');
  const target = path.join(profile, 'node_modules');
  if (fs.lstatSync(destination, { throwIfNoEntry: false })?.isSymbolicLink() &&
      fs.existsSync(destination) && fs.realpathSync(destination) === fs.realpathSync(target)) return;
  replace(destination, () => {
    fs.symlinkSync(WINDOWS ? target : path.relative(project, target), destination, WINDOWS ? 'junction' : 'dir');
  });
}

function install(project, stage, args, offline) {
  fs.mkdirSync(stage);
  for (const file of MANIFESTS) fs.copyFileSync(path.join(project, file), path.join(stage, file));
  const npm = process.env.npm_execpath;
  const result = spawnSync(npm ? process.execPath : (WINDOWS ? 'npm.cmd' : 'npm'),
    [...(npm ? [npm] : []), 'ci', '--no-audit', '--no-fund', ...args], {
      cwd: stage,
      shell: WINDOWS && !npm,
      stdio: 'inherit',
      env: {
        ...process.env,
        npm_config_cache: path.join(ROOT, 'dist', '.cache', 'npm'),
        ...(offline ? { ELECTRON_SKIP_BINARY_DOWNLOAD: '1' } : {}),
      },
    });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`npm ci failed for ${path.relative(ROOT, project) || 'server'}`);
}

function keepElectronRuntime(stage) {
  const target = path.join(stage, 'node_modules', 'electron');
  if (fs.existsSync(path.join(target, 'path.txt'))) return;
  const version = require(path.join(target, 'package.json')).version;
  for (const project of [DESKTOP, ...APPS]) {
    const source = path.join(project, 'node_modules', 'electron');
    const executable = path.join(source, 'path.txt');
    if (!fs.existsSync(executable) || require(path.join(source, 'package.json')).version !== version) continue;
    if (!fs.existsSync(path.join(source, 'dist', fs.readFileSync(executable, 'utf8').trim()))) continue;
    fs.cpSync(path.join(source, 'dist'), path.join(target, 'dist'), { recursive: true, verbatimSymlinks: true });
    fs.copyFileSync(executable, path.join(target, 'path.txt'));
    break;
  }
}

function setup(offline) {
  const [desktop] = APPS;
  const lock = readLock(desktop);
  for (const app of APPS.slice(1)) {
    if (!isDeepStrictEqual(lock, readLock(app))) throw new Error(`${path.relative(ROOT, app)} has a different Electron dependency lock`);
  }
  fs.mkdirSync(REPO, { recursive: true });
  const stage = fs.mkdtempSync(path.join(REPO, '.install-'));
  const server = path.join(stage, 'server');
  const electron = path.join(stage, 'electron');
  const args = offline ? ['--offline'] : [];
  try {
    install(ROOT, server, [...args, '--include=dev'], offline);
    install(desktop, electron, [...args, '--include=dev'], offline);
    keepElectronRuntime(electron);
    replace(SERVER, () => fs.renameSync(server, SERVER));
    replace(DESKTOP, () => fs.renameSync(electron, DESKTOP));
    link(ROOT, SERVER);
    for (const app of APPS) link(app, DESKTOP);
  } finally {
    remove(stage);
  }
  console.log('Dependency folders now link to node_repo.');
}

function stageServerDependencies(app) {
  const modules = path.join(SERVER, 'node_modules');
  const savedLock = path.join(SERVER, 'package-lock.json');
  if (!fs.existsSync(modules) || !fs.existsSync(savedLock) ||
      !fs.readFileSync(savedLock).equals(fs.readFileSync(path.join(app, 'package-lock.json')))) return false;
  const manifest = readJson(app, 'package.json');
  const installed = readJson(SERVER, 'package.json');
  if (![...DEPENDENCY_FIELDS, 'overrides'].every((field) => isDeepStrictEqual(manifest[field] || {}, installed[field] || {}))) return false;

  const { packages } = readJson(SERVER, 'package-lock.json');
  fs.cpSync(modules, path.join(app, 'node_modules'), {
    recursive: true,
    dereference: true,
    // The application calls Node directly; npm launchers are specific to the build host.
    filter: (source) => {
      const local = path.relative(modules, source);
      if (['.bin', '.package-lock.json'].includes(local)) return false;
      const lockPath = path.relative(SERVER, source).split(path.sep).join('/');
      return !packages[lockPath]?.dev;
    },
  });
  return true;
}

module.exports = { stageServerDependencies };

if (require.main === module) {
  try {
    const [command, ...args] = process.argv.slice(2);
    if (command === 'install' && args.every((arg) => arg === '--offline')) setup(args.includes('--offline'));
    else if (command === 'stage-server' && args.length === 1) {
      if (!stageServerDependencies(path.resolve(args[0]))) process.exitCode = 1;
    } else throw new Error('Use npm run deps:install [-- --offline]');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
