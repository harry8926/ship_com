// Copies the licence code (and the public key) into the desktop client and the keygen before they run or are built:
//   node license/sync.js             (the client and keygen npm scripts call it)
//   node license/sync.js --no-free   build without Free mode (only a licence key opens the program)
'use strict';
const fs = require('fs');
const path = require('path');
const here = __dirname;
const targets = [
  { dir: path.join(here, '..', 'installer', 'client', 'license'), files: ['license.js', 'public-key.js', 'edition.js'] },
  { dir: path.join(here, '..', 'installer', 'keygen', 'license'), files: ['license.js'] },
];
if (!fs.existsSync(path.join(here, 'public-key.js'))) {
  console.error('license/public-key.js is missing. Create the keys first:  node installer/keygen/cli.js init');
  process.exit(1);
}
for (const t of targets) {
  fs.mkdirSync(t.dir, { recursive: true });
  for (const f of t.files) fs.copyFileSync(path.join(here, f), path.join(t.dir, f));
  if (t.files.includes('edition.js')) {
    const ed = { ...require('./edition') };
    if (process.argv.includes('--no-free')) ed.freeMode = false;
    delete ed.dev; // the client has no development switch
    if (process.argv.includes('--free')) ed.freeMode = true;
    fs.writeFileSync(path.join(t.dir, 'edition.js'), `// written by license/sync.js\nmodule.exports = ${JSON.stringify(ed)};\n`);
    console.log('   edition: ' + (ed.freeMode ? `Free mode offered (${ed.trialDays} days)` : 'licence key only'));
  }
  console.log('license →', path.relative(path.join(here, '..'), t.dir));
}
