# Ship DevOps Server – Setup.exe and control panel (Windows)

Server Setup installs everything offline. Choose `ShipDevOps-Server-Setup-<version>-ia32.exe` for 32-bit Windows 10 or `ShipDevOps-Server-Setup-<version>-x64.exe` for 64-bit Windows 10, Windows 11, or Windows Server 2016 and later.

The control panel uses Electron 22.3.27, which supports Windows 7 and 10. The full server installer targets Windows 10 or later for its standalone Node.js 18.20.8 runtime and Windows service setup.

- **MySQL 5.5.62** with its own `my.ini` and data folder (`C:\ProgramData\ShipDevOps\mysql-data`), as the Windows service **ShipDevOpsMySQL**. It listens on port 3315, on this computer only.
- **The web server** (backend and frontend, Node.js 18.20.8) as the Windows service **ShipDevOps**, on port 3000.
- **The control panel** with a **tray icon**. The icon is green when both services run, orange when one runs and red when both are stopped. The panel can start, stop and restart each service or both, show the logs, open Ship DevOps and its license page, and open the data and log folders.

Both services start with Windows. The control panel starts with Windows too (hidden in the tray); you can switch that off in the panel. Quitting the panel does not stop the services.

## Build Setup.exe on Windows

```bat
npm run deps:install
cd installer\server-manager
npm run dist:win          rem Free mode offered on the license page
npm run dist:win:x86      rem 32-bit installer
npm run dist:win:x64      rem 64-bit installer
npm run dist:win:nofree   rem license key only
```

Setup installs the shared dependencies in `node_repo` and saves the npm packages in `dist/.cache`. The build caches Node.js, MySQL, WinSW, the Visual C++ runtime, Electron and the NSIS tools in the same cache. Keep both folders for offline rebuilds on the same host. In the same command prompt, use:

```bat
npm run bundle -- --offline
npm run pack:win
```

The build commands use `dist/.cache/electron` and `dist/.cache/electron-builder` automatically. For a Windows build with Electron 22.3.27, place `electron-v22.3.27-win32-ia32.zip` and `electron-v22.3.27-win32-x64.zip` directly in the Electron cache directory. Each build reuses the archive for its target architecture. A missing archive is downloaded into the cache. Set `ELECTRON_CACHE` or `ELECTRON_BUILDER_CACHE` to use different directories.

Both EXEs are written to `installer\server-manager\dist`. The client and keygen also build separate x86 (`ia32`) and x64 EXEs with `npm run dist:win` and share the Electron and packaging caches.

### Prepare a fresh Windows checkout offline

Use the local `dist/.cache` from a completed build. On a fresh checkout, copy that cache from a build machine or extract an offline developer ZIP at the repository root. Use your existing Node.js installation or unpack the Node.js 18.20.8 ZIP for your Windows architecture from `dist\.cache` and add its directory to `PATH`. From the repository root in Command Prompt:

```bat
npm run deps:install -- --offline
npm run bundle --prefix installer/server-manager -- --offline
npm run pack:win --prefix installer/server-manager
npm run dist:win --prefix installer/client
npm run dist:win --prefix installer/keygen
```

To run an Electron project from source after a fresh offline setup, extract the cached Windows Electron ZIP for your architecture into `node_repo\electron\node_modules\electron\dist` and write `electron.exe` to `node_repo\electron\node_modules\electron\path.txt` without a trailing newline.

## What Setup asks and does

1. **Folder:** the default is `C:\Program Files\Ship DevOps Server`.
2. **MySQL root password:** generated, or your own (typed twice). Then the **web port** (3000) and the **MySQL port** (3315).
3. It installs the files, then runs `resources\server\install.ps1`. That script:
   - installs the Visual C++ runtime if it is missing;
   - writes `my.ini` and initialises MySQL;
   - registers both services;
   - creates the database and its user;
   - opens the web port in Windows Firewall (domain and private networks);
   - lets the logged-in user start and stop the two services from the control panel without an administrator prompt.

   The log is in `C:\ProgramData\ShipDevOps\logs\install.log`.
4. On the last page, **Run Ship DevOps Server** opens the control panel. Click **License…** to activate the server, or choose Free mode.

Passwords are saved in `C:\ProgramData\ShipDevOps\credentials.txt`, which only administrators can read. Settings are in `C:\ProgramData\ShipDevOps\server.env`.

**Update:** run the new Setup.exe for the installed architecture to keep the database, settings, ports, passwords and license. To switch architectures, uninstall the current Server Manager, keep the data when prompted, then install the other build. MySQL 8 data files require a separate installation and a logical data migration.

**Uninstall:** use Windows Settings → Apps → *Ship DevOps Server*. It removes both services and the firewall rule, then asks whether to delete the data. The default is to keep it.

## Develop the control panel

```bat
set SHIP_SERVER_DIR=C:\Program Files\Ship DevOps Server\resources\server
npm start
```

## MSI instead of Setup.exe

Setup.exe is built with NSIS. An MSI would need the WiX toolset, which only runs on Windows, and MSI custom actions for the MySQL setup. If you need an MSI for Group Policy deployment, the zip package (`node installer/windows/build-server.js`) plus `install.ps1` can be pushed with your deployment tool instead.
