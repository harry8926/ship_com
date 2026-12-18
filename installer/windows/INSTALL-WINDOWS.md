# Ship DevOps server – installation on Windows

There is also a single **Setup.exe** with a tray control panel: see [../server-manager/README.md](../server-manager/README.md). This page describes the zip package.

For Windows 10 (32-bit or 64-bit), Windows 11, or Windows Server 2016 or newer. The x86 and x64 packages contain the program, Node.js 18.20.8, MySQL 5.5.62, WinSW and the Visual C++ 2008 SP1 redistributable for their respective architectures. No internet access is needed during the installation.

## Install

1. Unpack `ship-devops-server-<version>-win-x86.zip` for 32-bit Windows or `ship-devops-server-<version>-win-x64.zip` for 64-bit Windows, for example to `C:\Setup\ShipDevOps`.
2. Double-click **Install.cmd** and allow it to run as administrator.

To choose the MySQL root password yourself, open a command prompt as administrator in the unpacked folder:

```bat
Install.cmd -RootPassword "Your#Root9Pass"
```

Without it, a random password is generated.

The installer does the following:

1. Installs the Microsoft Visual C++ runtime if it is missing (MySQL needs it).
2. Copies the program to `C:\Program Files\ShipDevOps`. Data goes to `C:\ProgramData\ShipDevOps`: the database, uploaded files, logs and `credentials.txt`.
3. Sets up MySQL as the service **ShipDevOpsMySQL** on port **3315**, reachable from this computer only. It then sets the root password, creates the database `ship_devops` and the user `ship`.
4. Installs the web server as the service **ShipDevOps**. It starts with Windows (after MySQL) and restarts if it fails.
5. Opens port 3000 in Windows Firewall for domain and private networks.
6. Opens `http://localhost:3000/license.html` in the browser.

Other options: `-Port 8080`, `-DbPort 3320`, `-AdminPassword "..."` (default `admin`), `-InstallDir "D:\ShipDevOps"`, `-DataDir "D:\ShipDevOpsData"`, `-NoFirewall`, `-NoBrowser`.

**Using a MySQL server that is already installed** instead of the bundled one:

```bat
Install.cmd -ExistingMySql -RootPassword "current root password" -DbPort 3306
```

Add `-MySqlBin "C:\Program Files\MySQL\MySQL Server 8.4\bin"` if `mysql.exe` is not found.

An existing MySQL 8 data directory requires the existing MySQL 8 server. To move to the bundled MySQL 5.5, use a separate data directory and migrate the data through a logical export.

## Activate (license)

The license page opens after the installation. It is also at `http://<server>:3000/license.html`, where administrators find it in the menu under **License**.

- **License key:** send the **Machine ID** shown on the page to your supplier, paste the key you receive (or open the `.lic` file) and click **Activate**.
- **Free mode:** if your edition offers it, every function works for 30 days without a key. It can be started once per server. Enter a license key at any time to continue after that.

Then log in as `admin` with the password `admin` (or the one given with `-AdminPassword`), and change it at once with 🔑 at the top right. The passwords are also saved in `C:\ProgramData\ShipDevOps\credentials.txt`, which only administrators can read.

## Use

- **Web browser:** `http://<server-ip>:3000`
- **Desktop client:** install *Ship DevOps Setup.exe* on each PC. Activate the client with its own key or Free mode, then enter the server address.

## Manage

| Task | How |
|---|---|
| Start / stop / restart | Services app: **Ship DevOps Server** and **ShipDevOpsMySQL**, or `Restart-Service ShipDevOps` |
| Logs | `C:\ProgramData\ShipDevOps\logs` (`ShipDevOps.out.log`, `ShipDevOps.err.log`, `mysql.err`) |
| Settings | `C:\ProgramData\ShipDevOps\server.env` (restart the service after a change) |
| Back up | `"C:\Program Files\ShipDevOps\mysql\bin\mysqldump.exe" -h 127.0.0.1 -P 3315 -u root -p ship_devops > ship_devops.sql`, and copy `C:\ProgramData\ShipDevOps\uploads` |
| Update | unpack the new package and run its **Install.cmd**. The database, settings, uploads and license are kept, and the passwords are read from `credentials.txt`. |
| Remove | **Uninstall.cmd** in `C:\Program Files\ShipDevOps` keeps the data. `Uninstall.cmd -Purge` also deletes the database and uploads. |
