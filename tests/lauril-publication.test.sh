#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
ROOT=$(cd "$(dirname "$0")/.." && pwd)
source "$ROOT/docs/lauril-window.sh"
source "$ROOT/scripts/lauril-publication.sh"

tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT
RUN=$tmp/run
RUNTIME_RUN=$tmp/runtime
CONTROL=$tmp/control
mkdir "$RUN" "$RUNTIME_RUN" "$CONTROL"
VHOST=$tmp/vhost
PAUSE=$RUN/nginx-pause
RESTRICTED=$RUN/nginx-restricted
HOOK=/api/payments/mercado-pago/webhook
SITE=https://tecnoclean.shop
PORT=3001
EXP=expire
REC=reconcile
RELAY=relay
FENCE=$tmp/fence
printf 'pause\n' >"$PAUSE"
printf 'restricted\n' >"$RESTRICTED"
cp "$PAUSE" "$RESTRICTED" "$RUNTIME_RUN"

mark() { printf '%s\n' "$1" >"$RUN/window.state"; }
state() { cat "$RUN/window.state"; }
same_boot() { return 0; }
private_file() { [[ -f "$1" && ! -L "$1" ]]; }
publication_vhost_loaded() { return 0; }
publication_correlate() { events+=("correlation"); }
sleep() { events+=("wait"); }
nginx_file() { cp "$1" "$VHOST"; events+=("nginx:$(cat "$1")"); }
stop_timers() { events+=("stop"); timers=off; }
systemctl() {
  case "$1" in
    enable) events+=("enable"); timers=on ;;
    is-active) [[ "${@: -1}" = "$RELAY" || "$timers" = on ]] ;;
    is-enabled) [[ "$timers" = on ]] ;;
    *) return 1 ;;
  esac
}
publication_probe() {
  local channel=$1 method=$2 route=$3
  HTTP=401 BASIC=0 EDGE_ERROR=0 CACHE=none BODY=healthy
  events+=("$channel $method $route")
  if [[ "$method" = GET ]]; then
    HTTP=403
    return
  fi
  if cmp -s "$VHOST" "$PAUSE" && [[ "$channel" != app ]]; then
    HTTP=503 BODY=paused
  elif [[ "$channel" = origin && "$origin_delay" = yes ]]; then
    HTTP=503 BODY=paused origin_delay=no
  elif [[ "$channel" = public ]]; then
    case "$public_result" in
      delay) HTTP=503 BODY=paused public_result=ok ;;
      cf) HTTP=503 EDGE_ERROR=1 BODY=other ;;
      unexplained) HTTP=503 BODY=other ;;
      basic) BASIC=1 ;;
      *) ;;
    esac
  fi
}
reset_case() {
  cp "$PAUSE" "$VHOST"
  mark active-paused
  events=()
  timers=off origin_delay=no public_result=ok
  : >"$RUN/publication.log"
}
count_event() { printf '%s\n' "${events[@]}" | awk -v e="$1" '$0==e { n++ } END{print n+0}'; }
assert_paused_after_failure() {
  test "$(state)" = active-paused
  test "$timers" = off
  test "$(count_event enable)" = 0
  cmp -s "$VHOST" "$PAUSE"
}

reset_case
origin_delay=yes public_result=delay
publish_release 2>/dev/null
test "$(state)" = active-paused-published
test "$timers" = on
test "$(count_event wait)" = 2
test "$(count_event enable)" = 1

reset_case
public_result=cf
if publish_release 2>/dev/null; then exit 1; fi
assert_paused_after_failure
test "$(count_event wait)" = 0
grep -q 'atribuyen el 503 público a Cloudflare' "$RUN/publication.log"

reset_case
public_result=unexplained
if publish_release 2>/dev/null; then exit 1; fi
assert_paused_after_failure
test "$(count_event correlation)" = 1
grep -q 'origen exacto del error no acreditado' "$RUN/publication.log"

reset_case
public_result=basic
if publish_release 2>/dev/null; then exit 1; fi
assert_paused_after_failure
test "$(count_event wait)" = 0

# Contrato del cierre de una ventana histórica: release activo distinto del candidato.
RECOVERY_RELEASE=previous-release
RECOVERY_SHA=previous-sha
REL=attempted-release
OLD=previous-release
confirm() { events+=("confirm"); }
runtime_checks() { return 0; }
check_jobs() { test "$1" = "$RECOVERY_RELEASE"; }
guarded_app_pid() { test "$3" = "$RECOVERY_RELEASE"; }
release_sha() { if [[ "$1" = "$RECOVERY_RELEASE" ]]; then echo "$RECOVERY_SHA"; else return 1; fi; }
fail() { printf '%s\n' "$*" >&2; exit 1; }

reset_case
printf '%s\n' "$RUN" >"$CONTROL/pending"
printf '%s\n' schema-applying >"$RUN/progress"
if (resume_publication) 2>/dev/null; then exit 1; fi
test -f "$CONTROL/pending"
rm -- "$RUN/progress"

resume_publication >/dev/null 2>&1
test ! -e "$CONTROL/pending"
test "$(cat "$CONTROL/last")" = "$RUN"
test ! -e "$CONTROL/previous"
test "$timers" = on

printf '%s\n' "$RUN" >"$CONTROL/pending"
events=()
resume_publication >/dev/null 2>&1
test ! -e "$CONTROL/pending"
test "$(count_event enable)" = 0
echo 'Publicación y recuperación: 7 escenarios pasaron.'

# La CLI solo permite llegar a A1 y DDL después de acreditar todo el corte.
case_log=$tmp/maintenance.log
trace() { printf "%s\n" "$*" >>"$case_log"; }
arm_fence() { touch "$FENCE"; trace fence; }
nginx_file() { cp "$1" "$VHOST"; trace reload; }
systemctl() { [[ "$*" = "show nginx -p MainPID --value" ]] && echo 11; }
ps() {
  case "$1" in
    -eo) printf "%s\n" "22 11 nginx: worker process" ;;
    -o) trace drain; if [[ "$maintenance_case" = worker_timeout ]]; then echo 11; else return 1; fi ;;
  esac
}
sleep() { trace wait; if [[ "$maintenance_case" = worker_timeout ]]; then SECONDS=$((SECONDS + 180)); fi; }
stop_timers() { trace timers_stopped; }
stop_lauril() { trace app_stopped; }
assert_paused() { cmp -s "$VHOST" "$PAUSE"; trace writers_verified; }
publication_probe() {
  local channel=$1 method=$2 route=$3
  trace "$channel $method $route"
  HTTP=503 EDGE_ERROR=0 CURL_ERROR=0
  if [[ "$maintenance_case" = delayed && "$method" = POST ]] &&
     [[ "$(grep -cF "$channel POST $HOOK" "$case_log")" = 1 ]]; then
    HTTP=401
  fi
  if [[ "$maintenance_case" = public_timeout && "$channel" = public ]]; then
    HTTP=503 EDGE_ERROR=1
  fi
  return 0
}
maintenance_case=delayed
cp "$RESTRICTED" "$VHOST"
pause_release
trace "A1 y DDL habilitados"
diff -u "$case_log" <(printf "%s\n" fence reload \
  "origin POST $HOOK" wait "origin POST $HOOK" "origin GET /productos" \
  "public POST $HOOK" wait "public POST $HOOK" "public GET /productos" \
  drain timers_stopped app_stopped writers_verified "A1 y DDL habilitados")

for maintenance_case in public_timeout worker_timeout; do
  cp "$RESTRICTED" "$VHOST"
  printf "%s\n" "$RUN" >"$CONTROL/pending"
  : >"$case_log"
  if (pause_release; trace "A1 y DDL habilitados") 2>"$tmp/maintenance.err"; then exit 1; fi
  test "$(cat "$CONTROL/pending")" = "$RUN"
  test -f "$FENCE"
  cmp -s "$VHOST" "$PAUSE"
  ! grep -Eq "timers_stopped|app_stopped|A1 y DDL habilitados" "$case_log"
  if [[ "$maintenance_case" = public_timeout ]]; then
    test "$(grep -cF "public POST $HOOK" "$case_log")" = 5
    ! grep -qx drain "$case_log"
    grep -Fq "Se agotó la espera de mantenimiento en public" "$tmp/maintenance.err"
  else
    grep -Fxq drain "$case_log"
    grep -Fq "Se agotó la espera de drenaje" "$tmp/maintenance.err"
  fi
done
echo "Entrada en mantenimiento: 3 escenarios pasaron."
