#!/usr/bin/env bash
# Comando manual del propietario. Usa el perímetro restringido ya instalado.
set +x
set -Eeuo pipefail
umask 077
ROOT=$(cd -- "$(dirname -- "$0")/.." && pwd)
source "$ROOT/docs/lauril-window.sh"
source "$ROOT/scripts/lauril-schema.sh"
source "$ROOT/scripts/lauril-inspect.sh"
source "$ROOT/scripts/lauril-publication.sh"

fail() { printf '%s\n' "$*" >&2; exit 1; }
usage() {
  printf '%s\n' 'Uso: lauril status | deploy SHA [--schema] | resume [--window RUTA --release SHA] | rollback | doctor | logs'
}
mode=${1:-}
case "$mode:$#" in
  code:2|schema:2) [[ "$2" =~ ^[0-9a-f]{40}$ ]] || fail 'Indicá el SHA completo aprobado de main.' ;;
  resume:1|rollback:1|status:1|doctor:1|logs:1) ;;
  resume:5)
    [[ "$2" = --window && "$3" =~ ^/root/lauril-releases/deploy/run\.[A-Za-z0-9]+$ &&
       "$4" = --release && "$5" =~ ^[0-9a-f]{40}$ ]] || { usage; exit 2; } ;;
  *) usage; exit 2 ;;
esac
test "$(id -u)" = 0 || fail 'Ejecutar en la sesión del propietario que administra PM2.'
BASE=/root/lauril-releases
CONTROL=$BASE/deploy

APP=lauril-ecommerce
SITE=https://tecnoclean.shop
HOOK=/api/payments/mercado-pago/webhook
PORT=3001
VHOST=/etc/nginx/sites-available/lauril-ecommerce
RELAY=lauril-mp-read-relay.service
EXP=lauril-expire-orders
REC=lauril-reconcile-payments
PMROOT=/root/.pm2
WINDOW_MINUTES=90
REMOTE=https://github.com/EmJoHig/ecommerce-lauril.git
OLD_NODE=
if [[ -r "$PMROOT/pm2.pid" ]]; then
  read -r daemon <"$PMROOT/pm2.pid" || true
  if [[ "${daemon:-}" =~ ^[0-9]+$ ]]; then OLD_NODE=$(readlink -e "/proc/$daemon/exe" || true); fi
fi
PM2=
if test -n "$OLD_NODE"; then PM2="$(dirname "$OLD_NODE")/pm2"; fi
MONGOSH=$(type -P mongosh || true)

trap 'printf "Falló %s en la línea %s. Estado privado: %s\n" "$mode" "$LINENO" "${RUN:-$CONTROL}" >&2' ERR

private_file() {
  test -f "$1" && test ! -L "$1" && test "$(stat -c '%u:%a' "$1")" = 0:600
}

release_sha() {
  local sha
  test -s "$1/.next/BUILD_ID" && test -f "$1/.lauril-build-ready" || return 1
  test -z "$(git -C "$1" status --porcelain --untracked-files=no)" || return 1
  sha=$(git -C "$1" rev-parse HEAD) || return 1
  test "$(cat "$1/.lauril-build-ready")" = "$sha" || return 1
  printf '%s\n' "$sha"
}

discover() {
  local config fence definition
  local -a live
  definition=$(pm_id jlist | "$OLD_NODE" -e '
    const fs = require("node:fs");
    const rows = JSON.parse(fs.readFileSync(0, "utf8")).filter(a => a.name === "lauril-ecommerce");
    if (rows.length !== 1) process.exit(1);
    const e = rows[0].pm2_env;
    const runtime = e.env?.DOTENV_CONFIG_PATH ?? "";
    if (e.status !== "online" || e.exec_mode !== "fork_mode" || e.exec_interpreter !== "/usr/bin/python3" ||
        !/^\/root\/lauril-releases\/[A-Za-z0-9._/-]+\/runtime\.env$/.test(runtime)) process.exit(1);
    const dir = runtime.slice(0, -"/runtime.env".length);
    const cwd = e.pm_cwd;
    const node = e.args?.[3];
    if (!/^\/var\/lib\/lauril-build-[0-9a-f]+\/release$/.test(cwd) ||
        !/^\/var\/lib\/lauril-node-v[0-9.]+\/bin\/node$/.test(node) ||
        e.pm_exec_path !== dir + "/mp-scope.py") process.exit(1);
    const expected = ["app", dir + "/mp-allow.txt", "--", node, "--require", dir + "/mp-read-only.cjs",
      "--require", cwd + "/node_modules/dotenv/config.js", cwd + "/node_modules/next/dist/bin/next",
      "start", "--hostname", "127.0.0.1", "--port", "3001"];
    if (JSON.stringify(e.args) !== JSON.stringify(expected)) process.exit(1);
    console.log([cwd, dir, node].join("\n"));
  ')
  mapfile -t live <<< "$definition"
  test "${#live[@]}" = 3
  OLD=${live[0]}
  RUNTIME_RUN=${live[1]}
  NODE=${live[2]}
  NODE_HOME=$(dirname "$(dirname "$NODE")")
  NPM=$NODE_HOME/lib/node_modules/npm/bin/npm-cli.js
  config="/etc/systemd/system/$EXP.service.d/85-lauril-fence.conf"
  fence=$(sed -n 's/^ConditionPathExists=!\(\/root\/lauril-releases\/[^[:space:]]*\/writers\.fenced\)$/\1/p' "$config")
  [[ "$fence" == /root/lauril-releases/*/writers.fenced ]]
  cmp -s "$config" "/etc/systemd/system/$REC.service.d/85-lauril-fence.conf"
  FENCE=$fence
  test ! -e "$FENCE"
  check_jobs "$OLD"
  guarded_app_pid "$PORT" app "$OLD" >/dev/null
}

runtime_checks() {
  private_file "$RUNTIME_RUN/runtime.env"
  test -x "$NODE" && test -f "$NPM"
  (cd "$RUNTIME_RUN"; sha256sum --status -c mp-proof.sha256)
  systemctl is-active --quiet "$RELAY"
}

prepare_release() {
  local approval=$1 state_dir=lauril-build-$1 log ready
  REL=/var/lib/$state_dir/release
  read -r ready _ < <(git ls-remote --exit-code "$REMOTE" refs/heads/main)
  test "$ready" = "$approval" || fail 'main no apunta al SHA aprobado.'
  if test ! -f "$REL/.lauril-build-ready"; then
    if test -e "$REL"; then
      test "$(realpath -e "$REL")" = "/var/lib/private/$state_dir/release"
      test "$(git -C "$REL" rev-parse HEAD)" = "$approval"
    fi
    log=$RUN/build.log
    systemd-run --quiet --wait --pipe --collect --unit="lauril-build-$$" \
      -p DynamicUser=yes -p ProtectSystem=strict -p ProtectHome=yes -p PrivateTmp=yes \
      -p NoNewPrivileges=yes -p UMask=0077 -p "StateDirectory=$state_dir" -p StateDirectoryMode=0700 \
      -p 'InaccessiblePaths=/etc/nginx /etc/systemd/system -/run/credentials' \
      env -i "HOME=/var/lib/$state_dir" "PATH=$NODE_HOME/bin:/usr/bin:/bin" \
      MONGODB_URI='mongodb://127.0.0.1:1/lauril_build?serverSelectionTimeoutMS=500' \
      NEXT_TELEMETRY_DISABLED=1 bash -se -- "$REL" "$approval" "$NODE" "$NPM" "$REMOTE" \
      >"$log" 2>&1 <<'BUILD'
set -euo pipefail
test "$(id -u)" != 0
test ! -x /root && test ! -x /etc/nginx && test ! -x /etc/systemd/system
if test ! -e "$1"; then
  staging=$(mktemp -d "$HOME/clone.XXXXXXXX")
  git clone --no-checkout --single-branch --branch main "$5" "$staging"
  test "$(git -C "$staging" rev-parse origin/main)" = "$2"
  git -C "$staging" switch --detach "$2"
  mv -T "$staging" "$1"
fi
cd "$1"
test "$(git rev-parse HEAD)" = "$2"
test -z "$(git status --porcelain --untracked-files=no -- . ':(top,exclude)next-env.d.ts')"
for file in .env .env.local .env.production .env.production.local; do test ! -e "$file"; done
"$3" "$4" ci --include=dev
"$3" "$4" run build
test -z "$(git status --porcelain --untracked-files=no -- . ':(top,exclude)next-env.d.ts')"
git restore -- next-env.d.ts
test -s .next/BUILD_ID
printf '%s\n' "$2" > .lauril-build-ready
BUILD
    test "$(realpath -e "$REL")" = "/var/lib/private/$state_dir/release"
    chown -hR root:root -- "$REL"
    chmod 700 "$REL"
  fi
  test "$(realpath -e "$REL")" = "/var/lib/private/$state_dir/release"
  test "$(stat -c '%u:%a' "$REL")" = 0:700
  for file in .env .env.local .env.production .env.production.local; do test ! -e "$REL/$file"; done
  test "$(release_sha "$REL")" = "$approval"
}

pause_release() {
  test ! -L "$FENCE"
  arm_fence
  if ! cmp -s "$PAUSE" "$VHOST"; then
    cmp -s "$RESTRICTED" "$VHOST" || fail 'El perímetro activo cambió.'
    drain_workers "$RESTRICTED"
  fi
  stop_timers
  stop_lauril
  assert_paused
}

activate_release() {
  assert_paused
  if test "$MIGRATIONS" = yes; then
    run_migration verify
    if test "$TO_SCHEMA" = combos; then read_legacy_cart; fi
  fi
  verify_db "$REL" target
  write_jobs "$REL" "$RUNTIME_RUN/runtime.env"
  check_jobs "$REL"
  start_app "$REL" "$RUNTIME_RUN/runtime.env"
  wait_guarded_app "$PORT" app "$REL"
  for route in / /productos /carrito; do
    test "$(code "http://127.0.0.1:$PORT$route")" = 200
  done
  persist_app "$REL"
  rm -- "$FENCE"
  sync -f "$(dirname "$FENCE")"
  if test "$mode" = rollback; then mark rollback-paused
  else mark active-paused
  fi
  publish_release
}

case "$mode" in
  status) lauril_status; exit ;;
  doctor) lauril_doctor; exit ;;
  logs) lauril_logs; exit ;;
esac

test -x "$PM2" || fail 'No se detectó el PM2 del runtime.'
test ! -L "$CONTROL"
install -d -m 700 "$CONTROL"
test "$(stat -c '%u:%a' "$CONTROL")" = 0:700
exec 9>"$CONTROL/lock"
flock -n 9 || fail 'Ya hay un despliegue en curso.'

recovering=no
MIGRATIONS=no
FROM_SCHEMA=
TO_SCHEMA=
if [[ -e "$CONTROL/pending" || -L "$CONTROL/pending" ]]; then
  [[ "$mode" = rollback || "$mode" = resume ]] || fail 'Hay una ventana pendiente. Consultá lauril status y lauril logs.'
  private_file "$CONTROL/pending" || fail 'Archivo de ventana pendiente inválido.'
  read -r RUN <"$CONTROL/pending"
  [[ "$RUN" =~ ^/root/lauril-releases/deploy/run\.[A-Za-z0-9]+$ ]] || fail 'Ventana inválida.'
  private_file "$RUN/context" || fail 'Falta el contexto privado de la ventana.'
  source "$RUN/context"
  test "${CONTEXT_VERSION:-}" = 1 || fail 'La ventana pertenece a una versión anterior del lanzador.'
  same_boot || fail 'Cambió el arranque del VPS. Mantener la pausa y revisar los escritores antes de recuperar.'
  if test "$mode" = resume; then resume_publication "${3:-}" "${5:-}"; exit; fi
  recovering=yes
  REL=$RECOVERY_RELEASE
  test "$(release_sha "$REL")" = "$RECOVERY_SHA" || fail 'El punto de recuperación no coincide con el build registrado.'
  if test "$MIGRATIONS" = yes; then TO_SCHEMA=$(schema_version "$REL"); fi
else
  test "$mode" != resume || fail 'No hay una ventana pendiente.'
  discover
  runtime_checks
  RUN=$(mktemp -d "$CONTROL/run.XXXXXXXX")
  current=$(release_sha "$OLD")
  RECOVERY_RELEASE=$OLD
  if test "$mode" = rollback; then
    if private_file "$CONTROL/previous"; then
      read -r REL <"$CONTROL/previous"
    else
      mapfile -t builds <"$RUNTIME_RUN/builds.sha256"
      test "${#builds[@]}" = 2 || fail 'No hay un release anterior registrado.'
      read -r _ active_build <<<"${builds[0]}"
      read -r _ previous_build <<<"${builds[1]}"
      test "$active_build" = "$OLD/.next/BUILD_ID"
      [[ "$previous_build" =~ ^/var/lib/lauril-build-[0-9a-f]+/release/\.next/BUILD_ID$ ]]
      sha256sum --status -c "$RUNTIME_RUN/builds.sha256"
      REL=${previous_build%/.next/BUILD_ID}
    fi
    [[ "$REL" =~ ^/var/lib/lauril-build-[0-9a-f]+/release$ ]] || fail 'Ruta de rollback inesperada.'
    test "$(release_sha "$REL")" != "$current" || fail 'El release de recuperación ya está activo.'
    RECOVERY_RELEASE=$REL
    if ! cmp -s "$OLD/prisma/schema.prisma" "$REL/prisma/schema.prisma" ||
       ! cmp -s "$OLD/scripts/ensure-mongodb-indexes.ts" "$REL/scripts/ensure-mongodb-indexes.ts"; then
      MIGRATIONS=yes
    fi
  else
    test "$2" != "$current" || fail 'El SHA aprobado ya está en servicio.'
    prepare_release "$2"
    if test "$mode" = code; then
      cmp -s "$OLD/prisma/schema.prisma" "$REL/prisma/schema.prisma" &&
        cmp -s "$OLD/scripts/ensure-mongodb-indexes.ts" "$REL/scripts/ensure-mongodb-indexes.ts" ||
        fail 'Cambió el esquema. Usá lauril deploy SHA --schema.'
    else
      MIGRATIONS=yes
    fi
  fi

  if test "$MIGRATIONS" = yes; then
    FROM_SCHEMA=$(schema_version "$OLD")
    TO_SCHEMA=$(schema_version "$REL")
    if [[ "$mode" = schema && "$FROM_SCHEMA" = combos && "$TO_SCHEMA" != combos ]] ||
       [[ "$mode" = schema && "$FROM_SCHEMA" = promotions && "$TO_SCHEMA" = base ]]; then
      fail 'El deploy no puede retroceder el esquema. Usá rollback con el release registrado.'
    fi
    plan=$(run_migration plan)
    printf '%s\n' "$plan"
    if grep -qx 'DDL pendiente.' <<<"$plan"; then run_migration authorize; fi
  fi
  if test "$mode" = rollback; then confirm 'AUTORIZO ROLLBACK DE CODIGO'; fi

  test "$(release_sha "$OLD")" = "$current"
  guarded_app_pid "$PORT" app "$OLD" >/dev/null
  check_jobs "$OLD"
  install -m 600 "$RUNTIME_RUN/nginx-pause" "$RUN/nginx-pause"
  install -m 600 "$RUNTIME_RUN/nginx-restricted" "$RUN/nginx-restricted"
  cmp -s "$RUN/nginx-restricted" "$VHOST"
  for timer in "$EXP.timer" "$REC.timer"; do
    systemctl is-enabled --quiet "$timer"
    systemctl is-active --quiet "$timer"
  done
  CONTEXT_VERSION=1
  RECOVERY_SHA=$(release_sha "$RECOVERY_RELEASE")
  cat /proc/sys/kernel/random/boot_id >"$RUN/cut-boot-id"
  declare -p CONTEXT_VERSION OLD REL NODE NODE_HOME NPM FENCE RUNTIME_RUN \
    MIGRATIONS FROM_SCHEMA TO_SCHEMA RECOVERY_RELEASE RECOVERY_SHA >"$RUN/context"
  printf '%s\n' "$RUN" >"$CONTROL/pending.new"
  mv -T "$CONTROL/pending.new" "$CONTROL/pending"
  sync -f "$CONTROL"
fi

PAUSE=$RUN/nginx-pause
RESTRICTED=$RUN/nginx-restricted
runtime_checks
target=$(release_sha "$REL")
printf 'Ventana privada: %s\n' "$RUN"
if test "$recovering" = yes; then confirm 'AUTORIZO ROLLBACK DE CODIGO'; fi
pause_release

if test "$MIGRATIONS" = yes; then
  plan_operation=plan
  if test "$recovering" = yes; then plan_operation=recover; fi
  plan=$(run_migration "$plan_operation")
  printf '%s\n' "$plan"
  if grep -qx 'DDL pendiente.' <<<"$plan"; then
    run_migration authorize
    backup_cut
    assert_paused
    printf '%s\n' 'schema-applying' >"$RUN/progress"
    run_migration apply 2>&1 | tee -a "$RUN/migrations.log"
  fi
  run_migration verify
  printf '%s\n' schema-applied >"$RUN/progress.new"
  mv -T "$RUN/progress.new" "$RUN/progress"
  sync -f "$RUN"
fi

activate_release
if test "$mode" = rollback; then close_release "$target" rollback
else close_release "$target" deploy
fi
