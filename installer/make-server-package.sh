#!/usr/bin/env bash
# Builds the server installation package: dist/ship-devops-server-<version>-linux-<arch>.tar.gz
# It contains the application with its libraries, a Node.js runtime and the installer, so the server
# only needs internet access for apt (MySQL).
#
#   ./installer/make-server-package.sh                 # Node.js runtime = the node of this machine
#   ./installer/make-server-package.sh --download-node # download the official Node.js runtime
#   ./installer/make-server-package.sh --no-free       # licence key only (no Free mode on the licence page)
# The Windows package is built with:  node installer/windows/build-server.js
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE_VERSION="20.19.1"
DOWNLOAD=0; NOFREE=0
for a in "$@"; do case "$a" in --download-node) DOWNLOAD=1 ;; --no-free) NOFREE=1 ;; esac; done
VERSION="$(node -p "require('$ROOT/package.json').version")"
case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64|arm64) ARCH=arm64 ;; *) echo "unsupported CPU $(uname -m)"; exit 1 ;; esac
NAME="ship-devops-server-${VERSION}-linux-${ARCH}"
BUILD="$(mktemp -d)"; trap 'rm -rf "$BUILD"' EXIT
OUT="$BUILD/$NAME"
mkdir -p "$OUT/app" "$OUT/runtime" "$ROOT/dist"

echo "==> application files"
rsync -a "$ROOT/src" "$ROOT/db" "$ROOT/public" "$ROOT/package.json" "$ROOT/package-lock.json" "$ROOT/README.md" "$ROOT/.env.example" "$OUT/app/"
echo "==> licence (public key and edition)"
[[ -f "$ROOT/license/public-key.js" ]] || { echo "license/public-key.js is missing – run: node installer/keygen/cli.js init"; exit 1; }
mkdir -p "$OUT/app/license"
cp "$ROOT/license/license.js" "$ROOT/license/public-key.js" "$OUT/app/license/"
node -e "const e={...require('$ROOT/license/edition.js')}; if ($NOFREE) e.freeMode=false; e.dev=false; require('fs').writeFileSync('$OUT/app/license/edition.js', '// written by make-server-package.sh\nmodule.exports = '+JSON.stringify(e)+';\n'); console.log('   edition: '+(e.freeMode?'Free mode offered':'licence key only'))"
echo "==> libraries (production only)"
if node "$ROOT/installer/node-repo.js" stage-server "$OUT/app"; then
  echo "   copied from node_repo/server"
elif ! (cd "$OUT/app" && npm ci --omit=dev --no-audit --no-fund --loglevel=error --cache "$ROOT/dist/.cache/npm"); then
  if [[ "$ROOT/node_modules" -ef "$ROOT/node_repo/server/node_modules" ]]; then
    echo "Install the current dependency lock with npm run deps:install before packaging." >&2
    exit 1
  fi
  echo "   npm ci failed (offline?) – copying node_modules of this checkout instead"
  rsync -a "$ROOT/node_modules/" "$OUT/app/node_modules/"
fi

echo "==> Node.js runtime"
if [[ $DOWNLOAD -eq 1 ]]; then
  T="node-v${NODE_VERSION}-linux-${ARCH}"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/${T}.tar.xz" -o "$BUILD/node.tar.xz"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt" -o "$BUILD/SHASUMS256.txt"
  (cd "$BUILD" && grep " ${T}.tar.xz\$" SHASUMS256.txt | sed "s|${T}.tar.xz|node.tar.xz|" | sha256sum -c -)
  tar -xJf "$BUILD/node.tar.xz" -C "$BUILD" "${T}/bin/node"
  install -m 755 "$BUILD/${T}/bin/node" "$OUT/runtime/node"
else
  install -m 755 "$(readlink -f "$(command -v node)")" "$OUT/runtime/node"
fi
echo "   $("$OUT/runtime/node" -v)"

install -m 755 "$ROOT/installer/server/install.sh" "$ROOT/installer/server/uninstall.sh" "$OUT/"
install -m 644 "$ROOT/installer/server/INSTALL.md" "$OUT/"
tar -C "$BUILD" -czf "$ROOT/dist/$NAME.tar.gz" "$NAME"
echo "==> dist/$NAME.tar.gz ($(du -h "$ROOT/dist/$NAME.tar.gz" | cut -f1))"
