# Ship DevOps Keygen

Issues license keys for the Ship DevOps **server** and **client**. Keep this program and its signing key to yourself; customers never get them.

## How licensing works

- A license key is signed with your **signing key** (Ed25519). The server and the client hold only the matching **public key** (`license/public-key.js` in the source). They accept a key only if its signature is valid.
- A key is for one product (server or client) and one customer. It can be bound to one computer through its **Machine ID**, have an expiry date, and (server) limit the number of active users.
- **Free mode:** if the build offers it, a 30-day trial can be started once per server or per computer without a key. Builds made with `--no-free` (server) or `npm run dist:win:nofree` (client) show only the key choice.

## Windows program

The portable Windows build uses Electron 22.3.27, which supports Windows 7 and Windows 10.

```bat
npm run deps:install
cd installer\keygen
npm start                 rem run it
npm run dist:win          rem build separate portable Windows x86 (ia32) and x64 EXEs in dist
npm run dist:win:x86      rem 32-bit portable EXE
npm run dist:win:x64      rem 64-bit portable EXE
```

The program has four tabs:

- **Signing key:** create the key once, or import your backup. **Back up** the key. **Save public-key.js** into the `license` folder of the source, then build the server and the client.
- **Issue key:** choose Server or Client, then enter the customer and the Machine ID (or tick *Any computer*). Set the expiry date (or *No expiry*) and, for the server, the maximum users (0 = no limit). Then copy the key or save it as a `.lic` file.
- **Check key:** paste a key to see what it contains and whether your signing key signed it.
- **Issued keys:** every key you issued, with search and copy.

The keys are kept in `%APPDATA%\Ship DevOps Keygen`:

- `private-key.pem` is the signing key.
- `issued.jsonl` lists every key you issued.

## Web mode (in a browser)

The same screen, in a browser instead of a window. Only Node 18+ is needed (no Electron):

```bat
cd installer\keygen
npm run web                       rem or, from the project folder: npm run keygen:web
```

It prints a link such as `http://127.0.0.1:3399/?t=<access token>` and opens it. To issue a key for a machine:

1. **Issue key** tab: choose **Server** or **Client**.
2. Enter the customer, and paste the **Machine ID** from the license page of that server or client (or tick *Any computer*).
3. Set **Valid until** (or *No expiry*) and, for a server, **Max. active users**. Click **Issue key**.
4. **Copy key**, or **Save .lic file** (it goes to your Downloads folder). Send it to the customer, who pastes it or opens it on the license page.

Options:

| Option | Meaning |
|---|---|
| `--port 4000` | another port (default 3399) |
| `--dir <folder>` | another key folder (default: the same as the program, also `SHIP_KEYGEN_DIR`) |
| `--token <secret>` | a fixed access token, at least 12 characters (also `SHIP_KEYGEN_TOKEN`); otherwise a new one at each start |
| `--host 0.0.0.0 --tls-cert cert.pem --tls-key key.pem` | open it from other computers, over HTTPS |
| `--no-open` | do not open the browser |

Safety:

- By default only this computer can open it.
- Every page and call needs the access token. The browser keeps it in a cookie until the keygen stops.
- **Back up key** works only on the keygen computer itself.
- Never run it on the Ship DevOps server you sell, or on any computer the customer can reach. Whoever has the token can issue keys.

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
