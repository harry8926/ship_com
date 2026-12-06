# Ship DevOps – server installation

For Ubuntu 20.04 or newer, or Debian 11 or newer (64-bit). The installer needs root and internet access for `apt` (MySQL). The package already contains the program and a Node.js runtime.

## Install

```bash
tar -xzf ship-devops-server-*.tar.gz
cd ship-devops-server-*
sudo ./install.sh                                   # MySQL root password is generated
# or
sudo ./install.sh --root-password 'Your#Root9Pass'  # MySQL root password is the one you give (static)
```

The installer does the following:

1. Installs MySQL server. If `mysql-server` is not available, it installs MariaDB. MySQL is set to listen on port **3315**, on 127.0.0.1 only (file `/etc/mysql/mysql.conf.d/zz-ship-devops.cnf`, or `mariadb.conf.d` for MariaDB). If MySQL was already installed, its port changes too, so other programs that use it must use 3315 as well.
2. Sets the MySQL root password: a generated one, or the one you gave. If MySQL was already installed and root already has a password, run the installer with `--root-password '<current password>'`. The password is then left as it is.
3. Creates the database `ship_devops` and the user `ship` with a generated password.
4. Copies the program to `/opt/ship-devops` and stores uploaded files in `/var/lib/ship-devops/uploads`.
5. Creates the `ship-devops` service, which starts at boot and restarts on failure. If `ufw` is active, it opens the port.
6. Prints the addresses to open, and saves every password in `/root/ship-devops-credentials.txt` (readable by root only).

Other options: `--db-port 3320` (another MySQL port), `--port 8080`, `--admin-password '…'` (default `admin`), `--no-firewall` and `--help`.

## Use

- **Web browser:** open `http://<server-ip>:3000` and log in as `admin` with the password `admin` (or the one given with `--admin-password`). Change it at once with 🔑 at the top right.
- **Desktop client:** install the Ship DevOps client and enter the same address on first start.

## Manage

| Task | Command |
|---|---|
| Status / restart | `sudo systemctl status ship-devops` · `sudo systemctl restart ship-devops` |
| Log | `sudo journalctl -u ship-devops -f` |
| Settings | `/opt/ship-devops/app/.env` (restart the service after a change) |
| Back up | `sudo mysqldump -uroot -p -P 3315 ship_devops > ship_devops.sql` and `/var/lib/ship-devops/uploads` |
| Update | unpack a new package and run `sudo ./install.sh --root-password '<root password>'`. The database, `.env` and uploaded files are kept. |
| Remove | `sudo ./uninstall.sh`, or `sudo ./uninstall.sh --purge --root-password '<root password>'` to also delete the data |

## HTTPS

To serve the site over HTTPS, put a reverse proxy such as nginx with a certificate in front of port 3000. Then set `COOKIE_SECURE=1` and `TRUST_PROXY=1` in `.env`.
