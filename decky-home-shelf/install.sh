#!/usr/bin/env bash
# Install Home Shelf on a Bazzite / SteamOS machine over SSH.
#
#   ./install.sh user@bazzite.local          install or update
#   ./install.sh user@192.168.1.50 -p 2222   any extra args go to ssh
#   ./install.sh --zip                       just build home-shelf.zip (for Decky's "Install from ZIP")
#
# Needs: Decky Loader already installed on the machine, and SSH enabled there.
# You'll be asked for your password (for sudo: Decky's plugin folder belongs to root).
set -euo pipefail

NAME="home-shelf"                      # folder name under ~/homebrew/plugins
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }
[ $# -ge 1 ] || usage 1
case "$1" in -h|--help) usage 0 ;; esac

# Use the prebuilt bundle; rebuild only if it's missing (needs Node.js).
if [ ! -f "$HERE/dist/index.js" ]; then
  echo "==> dist/index.js missing, building (needs Node.js)"
  (cd "$HERE" && npm install --no-audit --no-fund && npm run build)
fi

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/$NAME/dist"
cp "$HERE/plugin.json" "$HERE/package.json" "$HERE/main.py" "$HERE/README.md" "$HERE/LICENSE" "$STAGE/$NAME/"
cp "$HERE/dist/index.js" "$STAGE/$NAME/dist/"

if [ "$1" = "--zip" ]; then
  rm -f "$HERE/$NAME.zip"
  (cd "$STAGE" && zip -qr "$HERE/$NAME.zip" "$NAME")
  echo "==> Wrote $HERE/$NAME.zip"
  exit 0
fi

HOST="$1"; shift
ARCHIVE="/tmp/$NAME-$$.tar.gz"

echo "==> Copying Home Shelf to $HOST"
tar -czf - -C "$STAGE" "$NAME" | ssh "$@" "$HOST" "cat > '$ARCHIVE'"

# Runs on the machine. Passed inside the ssh command (not on stdin) so sudo can
# still read your password from the terminal.
read -r -d '' REMOTE <<'EOF_REMOTE' || true
set -euo pipefail
NAME="$1"; ARCHIVE="$2"
PLUGINS="$HOME/homebrew/plugins"
if [ ! -d "$PLUGINS" ]; then
  rm -f "$ARCHIVE"
  echo "!! $PLUGINS doesn't exist: Decky Loader isn't installed for $(whoami)."
  echo "   On Bazzite run:  ujust setup-decky install   then run this installer again."
  exit 1
fi
sudo rm -rf "$PLUGINS/$NAME"
sudo tar -xzf "$ARCHIVE" -C "$PLUGINS" --no-same-owner
rm -f "$ARCHIVE"
if sudo systemctl restart plugin_loader 2>/dev/null; then
  echo "==> Restarted Decky Loader"
else
  echo "!! Couldn't restart plugin_loader; reboot or restart Steam to load the plugin."
fi
echo "==> Installed to $PLUGINS/$NAME"
echo "    Go to Home. Settings and the hidden list: Quick Access (...) > Decky > Home Shelf."
EOF_REMOTE

echo "==> Installing (sudo will ask for your password on $HOST)"
B64="$(printf '%s\n' "$REMOTE" | base64 | tr -d '\n')"
ssh -t "$@" "$HOST" "echo $B64 | base64 -d | bash -s -- '$NAME' '$ARCHIVE'"
