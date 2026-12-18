# Ship DevOps – desktop client (Electron)

The client is a desktop window on the Ship DevOps server. On first start it asks for the server address, for example `http://192.168.1.10:3000`, and remembers it. Everything else works exactly as in a web browser: the same pages, the same login, downloads and printing.

## Build the installers

You need Node.js 18 or newer and internet access, to download Electron.

```bash
npm run deps:install
cd installer/client
npm start               # try it without building
npm run dist:win        # separate Windows x86 (ia32) and x64 installers in dist/
npm run dist:win:x86    # 32-bit Windows installer
npm run dist:win:x64    # 64-bit Windows installer
npm run dist:linux      # Linux:              dist/Ship DevOps-1.0.0.AppImage and dist/ship-devops-client_1.0.0_amd64.deb
npm run dist:mac        # macOS (build on a Mac): dist/Ship DevOps-1.0.0.dmg
```

- Build the Windows installer on Windows. Building it on Linux needs Wine.
- The installers are not code-signed, so Windows SmartScreen and macOS Gatekeeper show a warning the first time. Choose "More info → Run anyway", or right-click → Open on macOS.

## Using the client

- **File → Change server…** switches to another server. The last 5 addresses are offered as shortcuts.
- **File → Open in web browser** opens the same server in your normal browser.
- **File → Print** (Ctrl+P), View → zoom and full screen, Alt+← and Alt+→ for back and forward.
- The table shortcuts Ctrl+I, Ctrl+S and Ctrl+O work as in the browser.
- Links to other sites open in your normal browser.
- The client asks before leaving a page with unsaved table changes.

## License

- On first start the client shows its **Machine ID** and two choices:
  - **License key:** paste the key from your supplier, or open the `.lic` file.
  - **Free mode:** 30 days without a key, once per computer. Builds made with `npm run dist:win:nofree` offer only the key.
- Help → **License…** shows the state and takes a new key.
- The license and Free mode are stored in the client's settings (`%APPDATA%\Ship DevOps\config.json`).

## Building with Node 18

The client uses electron-builder 25, which runs on Node 18. The root setup installs it into the shared `node_repo/electron` folder.

The Windows builds use Electron 22.3.27 for Windows 7 and Windows 10 compatibility. Electron 22 has reached end of support.

`npm start`, `npm run dist:win` and the other build scripts first copy the license code and the public key from `../../license` (`license/sync.js`).

## Tray icon and alerts

- The client puts a ship icon in the system tray (notification area). A red dot on the icon means there is unread mail or an expired certificate. The tooltip shows the counts.
- It checks the server every minute and after each page load, with the user who is logged in in the window:
  - **Arrived mail:** a pop-up for each new mail ("From …: subject"). Clicking it opens the message. After start or login, one pop-up says how many mails are unread.
  - **Expired certificate alarm:** a pop-up with the number of expired certificates and those expiring within 30 days, and the first one by name. It appears at start, again when the numbers change, and once a day. Clicking it opens the dashboard with the alarm list. Only users with the certificates privilege get it.
- Closing the window keeps the client running in the tray, so alerts still arrive. Click the tray icon to open it again; right-click → **Quit** (or File → Quit, Ctrl+Q) to end it.
- Tray menu: open Mail or Certificates, **Check now**, turn the pop-up alerts off or on, and choose whether closing the window keeps the client in the tray.
- Windows also shows the red dot on the taskbar button; macOS shows the unread count on the Dock icon.
- On Linux the tray needs a desktop with tray / AppIndicator support (GNOME needs the "AppIndicator" extension).
