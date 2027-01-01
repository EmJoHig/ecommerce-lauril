#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
for f in scripts/lauril scripts/deploy-lauril.sh scripts/install-lauril.sh; do bash -n "$root/$f"; done
python3 - "$root/scripts/deploy-lauril.sh" <<'PY'
import subprocess, sys, tempfile
from pathlib import Path

source = Path(sys.argv[1]).read_text()
start = source.index('import os, re, sys, tempfile\n')
end = source.index('\nPY\n', start)
program = source[start:end]
with tempfile.TemporaryDirectory() as directory:
    vhost = Path(directory) / 'vhost'
    original = '''server {
    auth_basic "Lauril restringido";
    auth_basic_user_file /etc/nginx/lauril-restricted.htpasswd;
    location = /api/payments/mercado-pago/webhook { auth_basic off; proxy_pass http://127.0.0.1:3001; }
    location / { proxy_pass http://127.0.0.1:3001; }
}
'''
    vhost.write_text(original)
    def change(action, ok=True):
        result = subprocess.run([sys.executable, '-c', program, str(vhost), action], capture_output=True)
        assert (result.returncode == 0) == ok, result.stderr
    change('abrir')
    opened = vhost.read_text()
    assert 'auth_basic off; # lauril acceso publico' in opened
    assert 'auth_basic_user_file /etc/nginx/lauril-restricted.htpasswd;' in opened
    assert 'location = /api/payments/mercado-pago/webhook { auth_basic off;' in opened
    change('abrir')
    assert vhost.read_text() == opened
    change('cerrar')
    assert vhost.read_text() == original
    vhost.write_text(original.replace('auth_basic off; proxy_pass', 'proxy_pass'))
    before = vhost.read_text()
    change('abrir', ok=False)
    assert vhost.read_text() == before
PY

# Ejercita la activación sin tocar PM2, systemd ni Nginx del runner.
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp/release/scripts" "$tmp/etc"
touch "$tmp/release/scripts/expire-pending-orders.ts" "$tmp/release/scripts/reconcile-payments.ts"
sed -n '/^activate() {$/,/^}$/p' "$root/scripts/deploy-lauril.sh" | \
  sed "s|/etc/systemd/system/|$tmp/etc/|g" >"$tmp/activate.sh"
source "$tmp/activate.sh"
APP=lauril-ecommerce EXP=lauril-expire-orders REC=lauril-reconcile-payments PORT=3001
NODE=$(command -v node) NODE_HOME=$(dirname "$(dirname "$(command -v node)")")
PMROOT="$tmp/pm2" PM2=/usr/bin/true CONFIG="$tmp/runtime.env"
systemctl() {
  printf '%s\n' "$*" >>"$tmp/systemctl"
  if [[ "$1" = is-active ]]; then return 1; fi
  return 0
}
pm() {
  if [[ "$1" = jlist ]]; then printf '%s\n' '[{"name":"lauril-ecommerce"}]'
  else printf '%s\n' "$*" >>"$tmp/pm"
  fi
}
curl() { return 0; }
ss() { return 0; }
persist_app() { printf '%s\n' persisted >"$tmp/persisted"; }
git() { printf '%s\n' test-sha; }
activate "$tmp/release"
grep -q 'stop lauril-expire-orders.timer lauril-reconcile-payments.timer' "$tmp/systemctl"
grep -q 'disable --now lauril-mp-read-relay.service' "$tmp/systemctl"
grep -q 'enable --now lauril-expire-orders.timer lauril-reconcile-payments.timer' "$tmp/systemctl"
grep -q 'delete lauril-ecommerce' "$tmp/pm"
test -f "$tmp/persisted"
for job in "$EXP" "$REC"; do
  definition="$tmp/etc/$job.service.d/90-lauril-release.conf"
  grep -Fq "DOTENV_CONFIG_PATH=$CONFIG $NODE --require" "$definition"
  if grep -Eq 'mp-scope|mp-read-only|guarded' "$definition"; then exit 1; fi
done
