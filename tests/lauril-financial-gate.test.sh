#!/usr/bin/env bash
set -Eeuo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT
mkdir "$tmp/window"
permit="$tmp/window/app.token"
printf '%s\n' "$tmp/window" >"$tmp/pending"
chmod 600 "$tmp/pending"
owner_mode=$(stat -c '%u:%a' "$tmp/pending")
sed -e "s|^pending=.*|pending='$tmp/pending'|" \
  -e "s|/proc/sys/kernel/random/boot_id|$tmp/boot|g" \
  -e 's#^    \[\[ "\$permit" =~ .*#    [[ "$permit" = "$TEST_PERMIT" ]] || exit 75#' \
  -e "s/0:600/$owner_mode/g" "$ROOT/scripts/lauril" >"$tmp/lauril"

if bash "$tmp/lauril" __guarded-job /usr/bin/true 2>"$tmp/job.err"; then exit 1; fi
grep -Fxq 'lauril.financial_window_guard' "$tmp/job.err"

if [[ -r /proc/$$/stat ]]; then
  export TEST_PERMIT=$permit
  printf '%s\n' 'arranque-actual' >"$tmp/boot"
  boot=$(cat "$tmp/boot")
  started=$(awk '{print $22}' "/proc/$$/stat")
  printf '%s %s %s\n' "$boot" "$$" "$started" >"$permit"
  chmod 600 "$permit"
  bash "$tmp/lauril" __guarded-app "$permit" /usr/bin/true
  test ! -e "$permit"
  if bash "$tmp/lauril" __guarded-app "$permit" /usr/bin/true; then exit 1; fi
  printf 'arranque-anterior %s %s\n' "$$" "$started" >"$permit"
  chmod 600 "$permit"
  if bash "$tmp/lauril" __guarded-app "$permit" /usr/bin/true; then exit 1; fi
fi

rm "$tmp/pending"
bash "$tmp/lauril" __guarded-job /usr/bin/true

# La sonda no acepta una omisión por flock ni una ejecución sin la guarda.
eval "$(sed -n '/^probe_guarded_jobs() {/,/^}/p' "$ROOT/docs/lauril-window.sh")"
eval "$(sed -n '/^probe_guard_failure() {/,/^}/p' "$ROOT/docs/lauril-window.sh")"
CONTROL=$tmp/control RUN=$tmp/window EXP=expire REC=reconcile
mkdir "$CONTROL"
printf '%s\n' "$RUN" >"$CONTROL/pending"
private_file() { [[ -f "$1" && ! -L "$1" ]]; }
flock() { return 0; }
sleep() { return 0; }
journalctl() {
  [[ "${suppress_marker:-no}" = yes ]] && return 0
  printf '%s\n' 'lauril.financial_window_guard'
  for ((n=0;n<10000;n++)); do printf '%s\n' 'synthetic'; done
}
systemctl() {
  case "$1" in
    start) touch "$tmp/$2.started" ;;
    reset-failed) return 0 ;;
    show)
      case "$4" in
        Type) printf '%s\n' oneshot ;;
        Restart) printf '%s\n' no ;;
        RemainAfterExit) printf '%s\n' no ;;
        ActiveState) printf '%s\n' inactive ;;
        ExecStart) printf '%s\n' '{ path=/usr/bin/flock ; argv[]=... }' ;;
        ExecMainStatus) printf '%s\n' 75 ;;
        InvocationID) [[ -f "$tmp/$2.started" ]] && printf '%s\n' aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa || printf '%s\n' bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb ;;
      esac ;;
  esac
}
probe_guarded_jobs
rm "$tmp/expire.service.started" "$tmp/reconcile.service.started"
suppress_marker=yes
if probe_guarded_jobs; then exit 1; fi
grep -Fxq 'job=expire comprobacion=journal-marca' "$RUN/guard-diagnostics.log"

# Durante la ventana solo se acepta la respuesta 503 de la aplicación,
# no una página de pausa distinta ni un desafío Basic del proxy.
source "$ROOT/scripts/lauril-publication.sh"
FINANCIAL_MODE=normal HOOK=/webhook SITE=https://example.invalid PORT=3001
publication_probe() {
  HTTP=503 BASIC=0 EDGE_ERROR=0 CURL_ERROR=0 CACHE=none BODY=guard-body
  if [[ "${guarded:-yes}" = no ]]; then HTTP=401 BODY=ordinary; return 0; fi
  [[ "${bad_body:-no}" = yes && "$1" = public ]] && BODY=other-body
  return 0
}
publication_webhook app
publication_webhook origin
publication_webhook public
bad_body=yes
if publication_webhook public; then exit 1; fi
guarded=no FINANCIAL_MODE=restricted
publication_webhook app
rm "$CONTROL/pending"
FINANCIAL_MODE=normal
publication_webhook app
# Una vez retirada la marca, un fallo posterior de sincronización no debe
# iniciar una recuperación que volvería a interrumpir operaciones liberadas.
printf '%s\n' "$RUN" >"$CONTROL/pending"
sync() { [[ -e "$CONTROL/pending" ]]; }
close_release synthetic finance >/dev/null 2>"$tmp/sync.err"
test ! -e "$CONTROL/pending"
grep -Fq 'no se pudo confirmar su sincronización' "$tmp/sync.err"
state() { printf '%s\n' active-paused-published; }
financial_window_committed
printf '%s\n' "$RUN" >"$CONTROL/pending"
if financial_window_committed; then exit 1; fi
printf '%s\n' 'Arranque y jobs bloqueados durante una ventana pendiente.'
