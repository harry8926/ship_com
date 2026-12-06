#!/usr/bin/env bash
# Ship DevOps – remove the server. MySQL itself is not removed.
#   sudo ./uninstall.sh                 # remove the service and program, keep database and uploaded files
#   sudo ./uninstall.sh --purge --root-password PW   # also drop the database, its user and the uploaded files
set -euo pipefail
APP_NAME="ship-devops"; PREFIX="/opt/ship-devops"; DATA_DIR="/var/lib/ship-devops"; SERVICE_USER="shipdevops"
DB_NAME="ship_devops"; DB_USER="ship"; PURGE=0; ROOT_PW=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --purge) PURGE=1; shift ;;
    --root-password) ROOT_PW="${2:?}"; shift 2 ;;
    --prefix) PREFIX="${2:?}"; shift 2 ;;
    --data-dir) DATA_DIR="${2:?}"; shift 2 ;;
    --db-name) DB_NAME="${2:?}"; shift 2 ;;
    --db-user) DB_USER="${2:?}"; shift 2 ;;
    -h|--help) sed -n '2,4p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done
[[ $EUID -eq 0 ]] || { echo "Run as root: sudo $0"; exit 1; }
if [[ $PURGE -eq 1 ]]; then
  [[ -n "$ROOT_PW" ]] || { echo "--purge needs --root-password (see /root/ship-devops-credentials.txt)"; exit 1; }
  read -r -p "This deletes database '$DB_NAME' and all uploaded files for good. Type DELETE to continue: " a
  [[ "$a" == "DELETE" ]] || { echo "Cancelled."; exit 1; }
fi
systemctl disable --now "$APP_NAME" >/dev/null 2>&1 || true
rm -f "/etc/systemd/system/$APP_NAME.service"; systemctl daemon-reload
rm -rf "$PREFIX"
echo "Service and program removed."
if [[ $PURGE -eq 1 ]]; then
  CNF="$(mktemp)"; chmod 600 "$CNF"; trap 'rm -f "$CNF"' EXIT
  printf '[client]\nuser=root\npassword="%s"\n' "$ROOT_PW" > "$CNF"
  mysql --defaults-extra-file="$CNF" -e "DROP DATABASE IF EXISTS \`${DB_NAME}\`; DROP USER IF EXISTS '${DB_USER}'@'localhost'; DROP USER IF EXISTS '${DB_USER}'@'127.0.0.1';"
  rm -rf "$DATA_DIR"
  userdel "$SERVICE_USER" >/dev/null 2>&1 || true
  rm -f /root/ship-devops-credentials.txt
  echo "Database, database user and uploaded files removed."
else
  echo "Database '$DB_NAME' and files in $DATA_DIR were kept."
fi
