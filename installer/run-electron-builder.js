'use strict';
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const shared = path.join(root, 'node_repo', 'electron');
const cache = path.join(root, 'dist', '.cache');
let cli;
try {
  cli = require.resolve('electron-builder/cli.js', { paths: [shared, process.cwd()] });
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
  console.error('Electron Builder is missing. Run npm run deps:install from the ship_devops root (add -- --offline to use the local cache).');
  process.exitCode = 1;
  return;
}

const electronCache = path.resolve(process.env.ELECTRON_CACHE || path.join(cache, 'electron'));
const args = [cli, `-c.electronDownload.cache=${electronCache}`, ...process.argv.slice(2)];
const result = spawnSync(process.execPath, args, {
  stdio: 'inherit',
  env: {
    ...process.env,
    ELECTRON_CACHE: electronCache,
    ELECTRON_BUILDER_CACHE: process.env.ELECTRON_BUILDER_CACHE || path.join(cache, 'electron-builder'),
  },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
