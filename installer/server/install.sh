#!/usr/bin/env bash
# Ship DevOps – server installer for Ubuntu / Debian.
# Installs MySQL (or MariaDB), creates the database and its user, installs the application as a
# systemd service and prints the address to open in a web browser or in the desktop client.
#
#   sudo ./install.sh                              # MySQL root password is generated
#   sudo ./install.sh --root-password 'MyPass#1'   # MySQL root password is the one you give (static)
#   sudo ./install.sh --help
set -euo pipefail

APP_NAME="ship-devops"
PREFIX="/opt/ship-devops"
DATA_DIR="/var/lib/ship-devops"
SERVICE_USER="shipdevops"
PORT=3000
DB_NAME="ship_devops"
DB_USER="ship"
DB_PORT=3315          # port MySQL listens on (local only)
ROOT_PW=""            # empty = generate
ADMIN_PW=""           # empty = generate (used only when the users table is still empty)
CRED_FILE="/root/ship-devops-credentials.txt"
OPEN_FIREWALL=1
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<EOF
Usage: sudo $0 [options]

  --root-password PW   use this MySQL root password (static). Without it a random password is generated.
                       If MySQL is already installed and root already has a password, give that password here.
  --admin-password PW  password of the first web user "admin" (default: generated)
  --port N             web port (default: $PORT)
  --db-name NAME       database name (default: $DB_NAME)
  --db-user NAME       database user of the application (default: $DB_USER)
  --db-port N          port MySQL listens on (default: $DB_PORT; MySQL stays reachable from this server only)
  --prefix DIR         install directory (default: $PREFIX)
  --data-dir DIR       photos, certificates and mail attachments (default: $DATA_DIR)
  --no-firewall        do not open the port in ufw
  -h, --help           show this help

Passwords may contain letters, digits and  ! # % & * + , - . : ; = ? @ ^ _ ~  (8 to 64 characters).
All passwords are written to $CRED_FILE (readable by root only).
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --root-password) ROOT_PW="${2:?}"; shift 2 ;;
    --admin-password) ADMIN_PW="${2:?}"; shift 2 ;;
    --port) PORT="${2:?}"; shift 2 ;;
    --db-name) DB_NAME="${2:?}"; shift 2 ;;
    --db-user) DB_USER="${2:?}"; shift 2 ;;
    --db-port) DB_PORT="${2:?}"; shift 2 ;;
    --prefix) PREFIX="${2:?}"; shift 2 ;;
    --data-dir) DATA_DIR="${2:?}"; shift 2 ;;
    --no-firewall) OPEN_FIREWALL=0; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1"; usage; exit 1 ;;
  esac
done

say()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Run the installer as root: sudo $0"
command -v apt-get >/dev/null || die "This installer supports Ubuntu and Debian (apt-get not found)."
[[ -f "$SRC_DIR/app/package.json" ]] || die "Application files not found in $SRC_DIR/app – run the installer from the unpacked package."
[[ "$PORT" =~ ^[0-9]+$ && "$PORT" -ge 1 && "$PORT" -le 65535 ]] || die "Invalid port: $PORT"
[[ "$DB_PORT" =~ ^[0-9]+$ && "$DB_PORT" -ge 1 && "$DB_PORT" -le 65535 && "$DB_PORT" != "$PORT" ]] || die "Invalid MySQL port: $DB_PORT"
[[ "$DB_NAME" =~ ^[A-Za-z0-9_]{1,64}$ ]] || die "Invalid database name"
[[ "$DB_USER" =~ ^[A-Za-z0-9_]{1,32}$ ]] || die "Invalid database user"

# random password: 16 random letters/digits plus one of each kind, so that MySQL password policies accept it
genpw() {
  local r
  r="$(head -c 96 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')"
  printf '%s' "${r:0:16}Aa7_"
}
checkpw() {
  [[ ${#1} -ge 8 && ${#1} -le 64 ]] || die "$2 must have 8 to 64 characters"
  [[ "$1" =~ ^[A-Za-z0-9\!\#%\&\*+,.:\;=?@^_~-]+$ ]] || die "$2 contains a character that is not allowed (allowed: letters, digits and ! # % & * + , - . : ; = ? @ ^ _ ~)"
}
ROOT_PW_GIVEN=0
if [[ -n "$ROOT_PW" ]]; then checkpw "$ROOT_PW" "MySQL root password"; ROOT_PW_GIVEN=1; fi
if [[ -n "$ADMIN_PW" ]]; then checkpw "$ADMIN_PW" "Admin password"; else ADMIN_PW="$(genpw)"; fi

# ---------------------------------------------------------------- 1. packages
say "Installing packages (MySQL server, curl) …"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
if ! command -v mysqld >/dev/null && ! command -v mariadbd >/dev/null; then
  if apt-cache show mysql-server >/dev/null 2>&1 && [[ -n "$(apt-cache policy mysql-server | awk '/Candidate:/ {print $2}' | grep -v none)" ]]; then
    apt-get install -y -qq mysql-server curl ca-certificates >/dev/null
  else
    say "mysql-server is not available here, installing MariaDB instead"
    apt-get install -y -qq mariadb-server curl ca-certificates >/dev/null
  fi
else
  apt-get install -y -qq curl ca-certificates >/dev/null
  say "A MySQL/MariaDB server is already installed – it will be used."
fi

DB_SERVICE=""
for s in mysql mariadb mysqld; do
  if systemctl list-unit-files "$s.service" >/dev/null 2>&1 && systemctl list-unit-files "$s.service" | grep -q "^$s.service"; then DB_SERVICE="$s"; break; fi
done
[[ -n "$DB_SERVICE" ]] || die "Could not find the MySQL/MariaDB service"

# MySQL port: a config file read after the distribution's own files, so it wins over them
if [[ -d /etc/mysql/mysql.conf.d ]]; then DB_CNF=/etc/mysql/mysql.conf.d/zz-ship-devops.cnf
elif [[ -d /etc/mysql/mariadb.conf.d ]]; then DB_CNF=/etc/mysql/mariadb.conf.d/zz-ship-devops.cnf
else mkdir -p /etc/mysql/conf.d; DB_CNF=/etc/mysql/conf.d/zz-ship-devops.cnf; fi
NEW_CNF="$(printf '# written by the Ship DevOps installer\n[mysqld]\nport = %s\nbind-address = 127.0.0.1\n\n[client]\nport = %s\n' "$DB_PORT" "$DB_PORT")"
if [[ ! -f "$DB_CNF" ]] || [[ "$(cat "$DB_CNF")" != "$NEW_CNF" ]]; then
  if mysqladmin ping --silent >/dev/null 2>&1 && ! [[ -f "$DB_CNF" ]]; then
    warn "MySQL was already running. Its port changes to $DB_PORT – other programs that use MySQL must use port $DB_PORT too."
  fi
  printf '%s\n' "$NEW_CNF" > "$DB_CNF"; chmod 644 "$DB_CNF"
  say "MySQL port: $DB_PORT ($DB_CNF)"
  systemctl enable "$DB_SERVICE" >/dev/null 2>&1 || true
  systemctl restart "$DB_SERVICE"
else
  systemctl enable --now "$DB_SERVICE" >/dev/null 2>&1 || systemctl start "$DB_SERVICE"
fi
for i in $(seq 1 30); do mysqladmin ping --silent >/dev/null 2>&1 && break; sleep 1; done
mysqladmin ping --silent >/dev/null 2>&1 || { journalctl -u "$DB_SERVICE" -n 30 --no-pager || true; die "MySQL did not start (port $DB_PORT in use?)"; }

# ---------------------------------------------------------------- 2. MySQL root password
TMP_CNF="$(mktemp)"; chmod 600 "$TMP_CNF"
trap 'rm -f "$TMP_CNF"' EXIT
root_cnf() { printf '[client]\nuser=root\npassword="%s"\n' "$1" > "$TMP_CNF"; }
sql_root() { mysql --defaults-extra-file="$TMP_CNF" -N -B "$@"; }

ROOT_STATUS=""
if mysql -uroot -N -B -e 'SELECT 1' >/dev/null 2>&1; then
  # fresh installation: root logs in through the unix socket – set its password now
  [[ $ROOT_PW_GIVEN -eq 1 ]] || ROOT_PW="$(genpw)"
  if mysql --version | grep -qi mariadb; then
    mysql -uroot -e "ALTER USER 'root'@'localhost' IDENTIFIED VIA unix_socket OR mysql_native_password USING PASSWORD('${ROOT_PW}');" 2>/dev/null \
      || mysql -uroot -e "ALTER USER 'root'@'localhost' IDENTIFIED BY '${ROOT_PW}';"
  else
    mysql -uroot -e "ALTER USER 'root'@'localhost' IDENTIFIED WITH caching_sha2_password BY '${ROOT_PW}';"
  fi
  root_cnf "$ROOT_PW"
  sql_root -e 'SELECT 1' >/dev/null || die "Could not log in to MySQL with the new root password"
  if [[ $ROOT_PW_GIVEN -eq 1 ]]; then ROOT_STATUS="set to the password you gave (static)"; else ROOT_STATUS="generated"; fi
else
  [[ $ROOT_PW_GIVEN -eq 1 ]] || die "MySQL root already has a password. Run again with: --root-password 'the current root password'"
  root_cnf "$ROOT_PW"
  sql_root -e 'SELECT 1' >/dev/null 2>&1 || die "The MySQL root password you gave is not correct"
  ROOT_STATUS="unchanged (existing password)"
fi
say "MySQL root password: $ROOT_STATUS"

# ---------------------------------------------------------------- 3. application database and user
ENV_FILE="$PREFIX/app/.env"
DB_PW=""
if [[ -f "$ENV_FILE" ]]; then
  DB_PW="$(grep -E '^DB_PASSWORD=' "$ENV_FILE" | head -1 | cut -d= -f2- || true)"
  DB_PW="${DB_PW//\'/}"; DB_PW="${DB_PW//\"/}"
  say "Existing installation found – keeping its settings and database password."
fi
[[ -n "$DB_PW" ]] || DB_PW="$(genpw)"
say "Creating database '$DB_NAME' and user '$DB_USER' …"
sql_root <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PW}';
CREATE USER IF NOT EXISTS '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${DB_PW}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PW}';
ALTER USER '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${DB_PW}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'127.0.0.1';
FLUSH PRIVILEGES;
SQL
FIRST_INSTALL=1
if [[ "$(sql_root -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='${DB_NAME}' AND TABLE_NAME='users'")" != "0" ]]; then
  [[ "$(sql_root -e "SELECT COUNT(*) FROM \`${DB_NAME}\`.users")" == "0" ]] || FIRST_INSTALL=0
fi

# ---------------------------------------------------------------- 4. application files and Node.js runtime
say "Installing the application to $PREFIX …"
id -u "$SERVICE_USER" >/dev/null 2>&1 || useradd --system --home-dir "$DATA_DIR" --shell /usr/sbin/nologin "$SERVICE_USER"
mkdir -p "$PREFIX" "$DATA_DIR/uploads"
systemctl stop "$APP_NAME" >/dev/null 2>&1 || true
rsync -a --delete --exclude '.env' --exclude 'uploads' "$SRC_DIR/app/" "$PREFIX/app/"
if [[ -x "$SRC_DIR/runtime/node" ]]; then
  mkdir -p "$PREFIX/runtime"; install -m 755 "$SRC_DIR/runtime/node" "$PREFIX/runtime/node"
  NODE_BIN="$PREFIX/runtime/node"
elif command -v node >/dev/null && [[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ]]; then
  NODE_BIN="$(command -v node)"
else
  die "No Node.js runtime: the package has no runtime/node and the system node is missing or older than 18."
fi
"$NODE_BIN" -e 'process.exit(0)' || die "The Node.js runtime does not run on this system"

if [[ -f "$ENV_FILE" ]]; then
  # update the values the installer controls, keep everything else
  sed -i -E "s|^PORT=.*|PORT=${PORT}|; s|^DB_PORT=.*|DB_PORT=${DB_PORT}|; s|^DB_NAME=.*|DB_NAME=${DB_NAME}|; s|^DB_USER=.*|DB_USER=${DB_USER}|; s|^DB_PASSWORD=.*|DB_PASSWORD='${DB_PW}'|; s|^UPLOAD_DIR=.*|UPLOAD_DIR=${DATA_DIR}/uploads|" "$ENV_FILE"
  grep -q '^DB_PORT=' "$ENV_FILE" || echo "DB_PORT=${DB_PORT}" >> "$ENV_FILE"
  # the first web user is created from ADMIN_PASSWORD only while the database has no users
  if [[ $FIRST_INSTALL -eq 1 ]]; then
    if grep -q '^ADMIN_PASSWORD=' "$ENV_FILE"; then sed -i -E "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD='${ADMIN_PW//&/\\&}'|" "$ENV_FILE"
    else echo "ADMIN_PASSWORD='${ADMIN_PW}'" >> "$ENV_FILE"; fi
  fi
else
  cat > "$ENV_FILE" <<EOF
# written by the Ship DevOps installer
PORT=${PORT}
HOST=0.0.0.0
DB_HOST=127.0.0.1
DB_PORT=${DB_PORT}
DB_USER=${DB_USER}
DB_PASSWORD='${DB_PW}'
DB_NAME=${DB_NAME}
ADMIN_PASSWORD='${ADMIN_PW}'
UPLOAD_DIR=${DATA_DIR}/uploads
# set to 1 when the site is served over HTTPS (e.g. behind nginx)
COOKIE_SECURE=0
EOF
fi
chown -R root:root "$PREFIX"
chown root:"$SERVICE_USER" "$ENV_FILE"; chmod 640 "$ENV_FILE"
chown -R "$SERVICE_USER":"$SERVICE_USER" "$DATA_DIR"; chmod 750 "$DATA_DIR"

# ---------------------------------------------------------------- 5. systemd service
say "Creating the service '$APP_NAME' …"
CAPS=""
[[ "$PORT" -lt 1024 ]] && CAPS="AmbientCapabilities=CAP_NET_BIND_SERVICE"
cat > "/etc/systemd/system/$APP_NAME.service" <<EOF
[Unit]
Description=Ship DevOps fleet management server
After=network-online.target ${DB_SERVICE}.service
Wants=network-online.target ${DB_SERVICE}.service

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${PREFIX}/app
Environment=NODE_ENV=production
ExecStart=${NODE_BIN} src/server.js
Restart=on-failure
RestartSec=5
${CAPS}
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=true
PrivateTmp=true
ReadWritePaths=${DATA_DIR}

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now "$APP_NAME" >/dev/null 2>&1

if [[ $OPEN_FIREWALL -eq 1 ]] && command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow "${PORT}/tcp" >/dev/null && say "Firewall: port $PORT opened"
fi

say "Waiting for the server to start …"
OK=0
for i in $(seq 1 40); do
  if curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/login.html"; then OK=1; break; fi
  sleep 1
done
[[ $OK -eq 1 ]] || { journalctl -u "$APP_NAME" -n 30 --no-pager || true; die "The server did not start – see the log above (journalctl -u $APP_NAME)."; }

# ---------------------------------------------------------------- 6. credentials and summary
umask 077
{
  echo "Ship DevOps – installed $(date '+%Y-%m-%d %H:%M')"
  echo
  echo "MySQL root password  : ${ROOT_PW}   ($ROOT_STATUS)"
  echo "Database             : ${DB_NAME}   (MySQL port ${DB_PORT}, 127.0.0.1 only)"
  echo "Database user        : ${DB_USER}"
  echo "Database password    : ${DB_PW}"
  if [[ $FIRST_INSTALL -eq 1 ]]; then echo "Web user             : admin"; echo "Web password         : ${ADMIN_PW}"
  else echo "Web users            : unchanged (the database already had users)"; fi
  echo
  echo "Service              : systemctl status|restart ${APP_NAME}   ·   log: journalctl -u ${APP_NAME} -f"
  echo "Settings             : ${ENV_FILE}"
  echo "Uploaded files       : ${DATA_DIR}/uploads"
} > "$CRED_FILE"
chmod 600 "$CRED_FILE"

IPS="$(hostname -I 2>/dev/null || true)"
MACHINE_ID="$(cd "$PREFIX/app" && "$NODE_BIN" -e "console.log(require('./license/license').machineId())" 2>/dev/null || echo '?')"
echo "Machine ID           : ${MACHINE_ID}" >> "$CRED_FILE"
echo
echo "────────────────────────────────────────────────────────────"
echo " Ship DevOps is running."
echo
echo " 1. Activate: open http://<this server>:${PORT}/license.html and enter the license key,"
echo "    or choose Free mode if your edition offers it. Machine ID: ${MACHINE_ID}"
echo
echo " 2. Open in a web browser or in the desktop client:"
echo "   http://localhost:${PORT}"
for ip in $IPS; do [[ "$ip" == *:* ]] || echo "   http://${ip}:${PORT}"; done
echo
if [[ $FIRST_INSTALL -eq 1 ]]; then echo " Log in as admin / ${ADMIN_PW}"; else echo " Log in with your existing users."; fi
echo " MySQL root password: ${ROOT_PW}  ($ROOT_STATUS)"
echo
echo " All passwords are saved in ${CRED_FILE} (root only)."
echo "────────────────────────────────────────────────────────────"
