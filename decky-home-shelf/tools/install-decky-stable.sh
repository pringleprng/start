#!/usr/bin/env bash
# Installs Decky Loader v3.3.1, the current stable release, whatever an installer or Decky's own
# update channel would pick. Decky's v4 prereleases only work on Steam's new beta interface; on
# regular Steam they install fine but never appear in Game Mode.
# Your plugins, themes and their settings are kept. Run as your normal user (it asks for sudo).
set -euo pipefail
V=v3.3.1
SIZE=35277600
SHA256=7bb73b0502c49e7194f34f9ce4ddb6777764e9277d7a5e54665f66460d50c315
H="$HOME/homebrew"

[ "$(id -u)" -ne 0 ] || { echo "Run this as your normal user, not with sudo."; exit 1; }
[ "$(uname -m)" = x86_64 ] || { echo "This installs the x86_64 build; this machine is $(uname -m)."; exit 1; }
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT

echo "Downloading Decky Loader $V..."
curl -fL --progress-bar -o "$T/PluginLoader" "https://github.com/SteamDeckHomebrew/decky-loader/releases/download/$V/PluginLoader"
if [ "$(stat -c %s "$T/PluginLoader")" != "$SIZE" ] || ! echo "$SHA256  $T/PluginLoader" | sha256sum -c --quiet - >/dev/null 2>&1; then
  echo "The download doesn't match the official $V file. Nothing was changed."
  exit 1
fi

echo "Installing $V..."
sudo systemctl stop plugin_loader 2>/dev/null || true
mkdir -p "$H/services" "$H/plugins"
sudo install -m 755 "$T/PluginLoader" "$H/services/PluginLoader"
echo "$V" | sudo tee "$H/services/.loader.version" >/dev/null
# Bazzite (SELinux) won't run the file without this label; Decky's own updater doesn't set it.
sudo chcon -t bin_t "$H/services/PluginLoader" 2>/dev/null || true
touch "$HOME/.steam/steam/.cef-enable-remote-debugging" 2>/dev/null || true

# The stable service, as Decky's installer writes it (prerelease ones log at DEBUG level).
cat > "$T/plugin_loader.service" <<EOF
[Unit]
Description=SteamDeck Plugin Loader
After=network.target
[Service]
Type=simple
User=root
Restart=always
KillMode=process
TimeoutStopSec=15
ExecStart=$H/services/PluginLoader
WorkingDirectory=$H/services
Environment=UNPRIVILEGED_PATH=$H
Environment=PRIVILEGED_PATH=$H
Environment=LOG_LEVEL=INFO
[Install]
WantedBy=multi-user.target
EOF
sudo install -m 644 "$T/plugin_loader.service" /etc/systemd/system/plugin_loader.service

# Decky's update channel: Stable, so it stops offering the prerelease.
F="$H/settings/loader.json"
if [ -f "$F" ] && command -v jq >/dev/null; then
  sudo jq '.branch = 0' "$F" > "$T/loader.json" && sudo tee "$F" < "$T/loader.json" >/dev/null
fi

sudo systemctl daemon-reload
sudo systemctl enable plugin_loader >/dev/null 2>&1
sudo systemctl restart plugin_loader
sleep 2
echo "Decky now: $(cat "$H/services/.loader.version"), service $(systemctl is-active plugin_loader)"
echo "Update channel: $(jq -r '.branch // "not set"' "$F" 2>/dev/null) (0 = stable)"
echo "Go back to Game Mode. If Decky isn't there within a minute, reboot."
