// Build switch: is "Free mode" (a trial without a key) offered on the licence screen of the server and the client?
// The package builders rewrite this file:  --free (default) or --no-free.
// dev: true only in the source tree. There `npm run dev` (node src/server.js --dev) runs without a licence;
// every package builder writes dev: false, so --dev does nothing in an installed server.
module.exports = { freeMode: true, trialDays: 30, dev: true };
