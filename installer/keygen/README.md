# Ship DevOps Keygen

Issues license keys for the Ship DevOps **server** and **client**. Keep this program and its signing key to yourself; customers never get them.

## How licensing works

- A license key is signed with your **signing key** (Ed25519). The server and the client hold only the matching **public key** (`license/public-key.js` in the source). They accept a key only if its signature is valid.
- A key is for one product (server or client) and one customer. It can be bound to one computer through its **Machine ID**, have an expiry date, and (server) limit the number of active users.
- **Free mode:** if the build offers it, a 30-day trial can be started once per server or per computer without a key. Builds made with `--no-free` (server) or `npm run dist:win:nofree` (client) show only the key choice.

## Windows program

```bat
cd installer\keygen
npm install
npm start                 rem run it
npm run dist:win          rem build dist\ShipDevOps-Keygen-1.0.0.exe (portable, no installation)
```

The program has four tabs:

- **Signing key:** create the key once, or import your backup. **Back up** the key. **Save public-key.js** into the `license` folder of the source, then build the server and the client.
- **Issue key:** choose Server or Client, then enter the customer and the Machine ID (or tick *Any computer*). Set the expiry date (or *No expiry*) and, for the server, the maximum users (0 = no limit). Then copy the key or save it as a `.lic` file.
- **Check key:** paste a key to see what it contains and whether your signing key signed it.
- **Issued keys:** every key you issued, with search and copy.

The keys are kept in `%APPDATA%\Ship DevOps Keygen`:

- `private-key.pem` is the signing key.
- `issued.jsonl` lists every key you issued.

## Command line (Node 18+)

The command line uses the same folder:

```
node installer/keygen/cli.js init
node installer/keygen/cli.js issue --product server --customer "Ocean Ltd" --machine 3F2A-9C01-77BE-0D4E-A1C2 --expires 2027.12.31 --users 20
node installer/keygen/cli.js issue --product client --customer "Ocean Ltd" --machine any --out ocean-client.lic
node installer/keygen/cli.js verify SDV1-…
node installer/keygen/cli.js list
node installer/keygen/cli.js import my-backup.pem
node installer/keygen/cli.js export-public
```

## Important

- **Back up `private-key.pem`.** If you lose it, you cannot make keys that existing installations accept.
- **Never commit it.** `.gitignore` excludes `*.pem`.
- **A new signing key** means building the server and the client again with the new `public-key.js`. Old installations keep working with their existing keys, but they reject keys signed with the new signing key.
- **Limits of the protection:** the server and the client are JavaScript. Someone with administrator rights and some skill can patch the check out. The license stops normal copying and use, not a determined attacker.
