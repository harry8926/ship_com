'use strict';
const path = require('node:path');

const root = path.join(__dirname, '..');
const shared = path.join(root, 'node_repo', 'server');
let cli;
try {
  cli = require.resolve('nodemon/bin/nodemon.js', { paths: [shared, root] });
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
  console.error('Nodemon is missing. Run npm run deps:install from the ship_devops root (add -- --offline to use the local cache).');
  process.exitCode = 1;
  return;
}

// Nodemon passes this fallback to the server even when the root junction is missing.
process.env.NODE_PATH = [path.join(shared, 'node_modules'), process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
require(cli);
