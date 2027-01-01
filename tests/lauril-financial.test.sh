#!/usr/bin/env bash
set -Eeuo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
source "$(dirname "$0")/../scripts/lauril-publication.sh"
tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT
RUN=$tmp/run RUNTIME_RUN=$tmp/runtime CONTROL=$tmp/control FENCE=$tmp/fence
mkdir "$RUN" "$RUNTIME_RUN" "$CONTROL"
touch "$RUNTIME_RUN/mp-proof.sha256"
OLD=release RECOVERY_SHA=sha REL=release RELAY=relay
trace() { printf '%s\n' "$*" >>"$tmp/trace"; }
step() { trace "$1"; [[ "${failure:-}" != "$1" ]]; }
pause_release() { trace pause; touch "$FENCE"; }
payment_read() { step 'pending-check'; }
confirm() { step 'confirm'; }
assert_paused() { test -f "$FENCE"; }
release_sha() { printf '%s\n' "$RECOVERY_SHA"; }
write_jobs() { step "jobs-$FINANCIAL_MODE"; }
check_jobs() { step "check-jobs-$FINANCIAL_MODE"; }
check_financial_network() { step 'network-check'; }
start_app() { step "app-$FINANCIAL_MODE"; }
wait_guarded_app() { step "check-app-$FINANCIAL_MODE"; }
persist_app() { step "persist-$FINANCIAL_MODE"; }
probe_guarded_jobs() { step 'probe-jobs'; }
verify_payment_config() { step 'payment-config'; }
systemctl() {
  step "systemctl-$1" || return 1
  case "$1" in
    disable) touch "$tmp/relay-off" ;;
    enable) rm -f "$tmp/relay-off" ;;
    is-active) test ! -f "$tmp/relay-off" ;;
  esac
}
sha256sum() { return 0; }
ss() { return 0; }
eval "$(sed -n '/^wait_relay() {/,/^}/p' "$ROOT/docs/lauril-window.sh")"
code() {
  local count=0
  if [[ -f "$tmp/relay-probes" ]]; then read -r count <"$tmp/relay-probes"; fi
  count=$((count + 1))
  printf '%s\n' "$count" >"$tmp/relay-probes"
  if (( count <= ${relay_delay:-0} )); then return 7; fi
  printf '%s' "${relay_http:-401}"
}
sleep() { return 0; }
sync() { return 0; }
mark() { trace "mark-$1"; }
publish_release() { step "publish-$FINANCIAL_MODE"; }
close_release() { trace "close-$2"; }
PORT=3001

# systemd puede anunciar el servicio activo antes de abrir el puerto.
relay_delay=3
financial_recover
test "$(cat "$tmp/relay-probes")" = 4
grep -qx 'publish-restricted' "$tmp/trace"
rm "$tmp/relay-probes"
: >"$tmp/trace"
relay_delay=0 relay_http=403
if (financial_recover); then exit 1; fi
test "$(cat "$tmp/relay-probes")" = 20
if grep -qx 'publish-restricted' "$tmp/trace"; then exit 1; fi
rm "$tmp/relay-probes"
: >"$tmp/trace"
relay_http=401

failure=
financial_activate
grep -qx 'publish-normal' "$tmp/trace"
grep -qx 'close-finance' "$tmp/trace"

for failure in pending-check jobs-normal network-check app-normal probe-jobs publish-normal; do
  : >"$tmp/trace"
  FINANCIAL_MODE=restricted
  financial_activate &
  pid=$!
  if wait "$pid"; then exit 1; fi
  failure=
  financial_recover
  grep -qx 'jobs-restricted' "$tmp/trace"
  grep -qx 'app-restricted' "$tmp/trace"
  grep -qx 'persist-restricted' "$tmp/trace"
  grep -qx 'publish-restricted' "$tmp/trace"
  grep -qx 'close-rollback' "$tmp/trace"
done

# La detección usada por deploy debe conservar ambos modos tras reiniciar la CLI.
ROOT=$(cd "$(dirname "$0")/.." && pwd)
eval "$(sed -n '/^discover() {/,/^}/p' "$ROOT/scripts/deploy-lauril.sh")"
OLD_NODE=$(command -v node)
EXP=expire REC=reconcile
pm_id() { cat "$tmp/live.json"; }
sed() { printf '%s\n' /root/lauril-releases/synthetic/writers.fenced; }
cmp() { return 0; }
check_jobs() { test "$FINANCIAL_MODE" = "$expected_mode"; }
guarded_app_pid() { test "$FINANCIAL_MODE" = "$expected_mode"; }
for expected_mode in restricted normal; do
  if [[ "$expected_mode" = restricted ]]; then
    executable=/root/lauril-releases/synthetic/mp-scope.py interpreter=/usr/bin/python3
    args='["app","/root/lauril-releases/synthetic/mp-allow.txt","--","/var/lib/lauril-node-v22.23.5/bin/node","--require","/root/lauril-releases/synthetic/mp-read-only.cjs",'
  else
    executable=/usr/bin/bash interpreter=none
    args='["/root/lauril-cli/versions/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/scripts/lauril","__guarded-app","/root/lauril-releases/deploy/run.abc/app.def","/var/lib/lauril-node-v22.23.5/bin/node",'
  fi
  printf '%s\n' '[{"name":"lauril-ecommerce","pm2_env":{"status":"online","exec_mode":"fork_mode","exec_interpreter":"'"$interpreter"'","pm_exec_path":"'"$executable"'","pm_cwd":"/var/lib/lauril-build-abcd/release","env":{"DOTENV_CONFIG_PATH":"/root/lauril-releases/synthetic/runtime.env","LAURIL_FINANCIAL_GUARD":"/root/lauril-releases/deploy/pending"},"args":'"$args"'"--require","/var/lib/lauril-build-abcd/release/node_modules/dotenv/config.js","/var/lib/lauril-build-abcd/release/node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port","3001"]}}]' >"$tmp/live.json"
  discover
  test "$FINANCIAL_MODE" = "$expected_mode"
done
# Rechaza un bloqueo IP heredado sin cambiar la configuración de systemd.
eval "$(command sed -n '/^check_financial_network() {/,/^}/p' "$ROOT/docs/lauril-window.sh")"
systemctl() { if [[ "${ip_block:-no}" = yes && "$*" = *pm2-root.service* ]]; then printf '%s\n' any; fi; return 0; }
ip_block=no
check_financial_network
ip_block=yes
if check_financial_network 2>/dev/null; then exit 1; fi
printf '%s\n' 'Transición y recuperación financieras simuladas.'
