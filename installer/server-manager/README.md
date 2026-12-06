# Ship DevOps Server – Setup.exe and control panel (Windows)

`ShipDevOps-Server-Setup-<version>.exe` installs everything in one step, like XAMPP:

- **MySQL 8.4** with its own `my.ini` and data folder (`C:\ProgramData\ShipDevOps\mysql-data`), as the Windows service **ShipDevOpsMySQL**. It listens on port 3315, on this computer only.
- **The web server** (backend and frontend, Node.js 18) as the Windows service **ShipDevOps**, on port 3000.
- **The control panel** with a **tray icon**. The icon is green when both services run, orange when one runs and red when both are stopped. The panel can start, stop and restart each service or both, show the logs, open Ship DevOps and its license page, and open the data and log folders.

Both services start with Windows. The control panel starts with Windows too (hidden in the tray); you can switch that off in the panel. Quitting the panel does not stop the services.

## Build Setup.exe (on Windows, Node 18+)

```bat
cd installer\server-manager
npm install
npm run dist:win          rem Free mode offered on the license page
npm run dist:win:nofree   rem license key only
```

This first runs `installer/windows/build-server.js --out dist/server-bundle`. That step downloads Node.js 18, MySQL 8.4 (about 280 MB, kept in `dist/.cache`), the service wrapper and the Visual C++ runtime. electron-builder then packs everything into `installer\server-manager\dist\ShipDevOps-Server-Setup-1.0.0.exe` (about 200 MB).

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

**Update:** run the new Setup.exe. It stops the services, replaces the program, and keeps the database, settings, ports, passwords and license.

**Uninstall:** use Windows Settings → Apps → *Ship DevOps Server*. It removes both services and the firewall rule, then asks whether to delete the data. The default is to keep it.

## Develop the control panel

```bat
set SHIP_SERVER_DIR=C:\Program Files\Ship DevOps Server\resources\server
npm start
```

## MSI instead of Setup.exe

Setup.exe is built with NSIS. An MSI would need the WiX toolset, which only runs on Windows, and MSI custom actions for the MySQL setup. If you need an MSI for Group Policy deployment, the zip package (`node installer/windows/build-server.js`) plus `install.ps1` can be pushed with your deployment tool instead.
