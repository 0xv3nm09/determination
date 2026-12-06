#!/usr/bin/env bash
# Determination — one-shot VM install (Ubuntu/Debian, run as root).
#
#   sudo bash deploy/vm.sh 139.84.166.142
#
# The argument is this machine's public IPv4, or a real domain. An IPv4
# becomes a free TLS name through sslip.io — 139.84.166.142 becomes
# determination.139-84-166-142.sslip.io — the same pattern the seance box
# uses. Pass a domain instead if one is pointed at the box.
#
# What this does: installs node if missing, clones or updates the repo to
# /opt/determination, installs dependencies (the web app has its own
# package.json), builds, seeds on the first run only, writes .env, installs
# a systemd unit, and appends a caddy site block when caddy is present.
# Idempotent: safe to re-run after every push to pick up new commits.
#
# The server never signs and never spends — .env carries no keys. Only the
# two operator CLIs can, and they run from the operator's machine, not here.
set -euo pipefail

APP=/opt/determination
REPO=https://github.com/0xv3nm09/determination.git
SERVICE=/etc/systemd/system/determination.service
RUN_USER=determination
PUBLIC_ADDR="${1:-}"

say() { printf '\n== %s\n' "$*"; }

[ "$(id -u)" -eq 0 ] || { echo "run as root: sudo bash deploy/vm.sh <ip|domain>"; exit 1; }

say "packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates build-essential python3 git >/dev/null

say "node (>= 20)"
need_node=0
if command -v node >/dev/null 2>&1; then
  [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ] && need_node=1
else
  need_node=1
fi
if [ "$need_node" -eq 1 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
node --version

say "code"
if [ -d "$APP/.git" ]; then
  git -C "$APP" pull --ff-only
else
  git clone "$REPO" "$APP"
fi

say "dependencies (root + web — two package.json files, two lockfiles)"
npm ci --silent
npm ci --silent --prefix web

say "build"
npm run build:web --silent

say "seed (first run only — never wipes a ledger that already has entries)"
mkdir -p "$APP/data"
if [ ! -s "$APP/data/determination.db" ]; then
  npm run seed
else
  echo "  data/determination.db exists — leaving the ledger exactly as it is"
fi

say ".env (the deployment values only; the key fields do not exist here at all)"
if [ ! -f "$APP/.env" ]; then
  cat > "$APP/.env" <<'EOF'
# Written by deploy/vm.sh. The server never signs; it needs no key.
HOST=127.0.0.1
PORT=19600
PUBLIC_DEMO=1
TRUST_PROXY=1
EOF
else
  echo "  .env exists — leaving it alone"
fi

say "service user + ownership"
id -u "$RUN_USER" >/dev/null 2>&1 || useradd --system --home-dir "$APP" --shell /usr/sbin/nologin "$RUN_USER"
chown -R "$RUN_USER:$RUN_USER" "$APP"

say "systemd unit"
cat > "$SERVICE" <<'EOF'
[Unit]
Description=Determination — frozen decision rules on X Layer
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=determination
Group=determination
WorkingDirectory=/opt/determination
EnvironmentFile=/opt/determination/.env
ExecStart=/opt/determination/node_modules/.bin/tsx src/server/index.ts
Restart=always
RestartSec=3
# the server never signs; no key is ever needed here
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now determination
systemctl restart determination

say "caddy"
if [ -n "$PUBLIC_ADDR" ] && command -v caddy >/dev/null 2>&1; then
  if [[ "$PUBLIC_ADDR" =~ ^[0-9][0-9.]*[0-9]$ ]]; then
    host="determination.${PUBLIC_ADDR//./-}.sslip.io"
  else
    host="$PUBLIC_ADDR"
  fi
  if grep -q "reverse_proxy 127.0.0.1:19600" /etc/caddy/Caddyfile 2>/dev/null; then
    echo "  caddy already proxies to :19600"
  else
    cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.pre-determination
    cat >> /etc/caddy/Caddyfile <<EOF

# determination — added by deploy/vm.sh
$host {
	reverse_proxy 127.0.0.1:19600
}
EOF
    if caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
      systemctl reload caddy
      echo "  caddy now serves https://$host"
    else
      cp /etc/caddy/Caddyfile.pre-determination /etc/caddy/Caddyfile
      echo "  caddy validate FAILED — Caddyfile restored, nothing reloaded. Add the block by hand."
      exit 1
    fi
  fi
else
  echo "  caddy not found, or no address given — put TLS + a proxy on 127.0.0.1:19600 yourself"
fi

say "health check"
sleep 2
curl -fsS http://127.0.0.1:19600/api/health | head -c 300; echo
echo
systemctl --no-pager status determination | head -4
