#!/usr/bin/env bash
# Comando manual del propietario. Usa el perímetro restringido ya instalado.
set +x
set -Eeuo pipefail
umask 077
ROOT=$(cd -- "$(dirname -- "$0")/.." && pwd)
source "$ROOT/docs/lauril-window.sh"

fail() { printf '%s\n' "$*" >&2; exit 1; }
usage() {
  printf '%s\n' 'Uso: scripts/deploy-lauril.sh code SHA | schema SHA /ruta/ddl.env | rollback'
}
mode=${1:-}
case "$mode:$#" in
  code:2|schema:3) [[ "$2" =~ ^[0-9a-f]{40}$ ]] || fail 'Indicá el SHA completo aprobado de main.' ;;
  rollback:1) ;;
  *) usage; exit 2 ;;
esac
test "$(id -u)" = 0 || fail 'Ejecutar en la sesión del propietario que administra PM2.'
BASE=/root/lauril-releases
CONTROL=$BASE/deploy
test ! -L "$CONTROL"
install -d -m 700 "$CONTROL"
test "$(stat -c '%u:%a' "$CONTROL")" = 0:700
exec 9>"$CONTROL/lock"
flock -n 9 || fail 'Ya hay un despliegue en curso.'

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
OLD_NODE=$(readlink -e "/proc/$(cat "$PMROOT/pm2.pid")/exe")
PM2="$(dirname "$OLD_NODE")/pm2"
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

# La credencial de DDL sólo puede empezar desde la misma DB y sin privilegios destructivos.
validate_ddl() {
  private_file "$DDL"
  test -x "$MONGOSH"
  run_env "$DDL" "$REL" - "$RUNTIME_RUN/runtime.env" "$MONGOSH" <<'DDL_CHECK'
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
try {
  const runtime = new URL(require("dotenv").parse(fs.readFileSync(process.argv[2])).MONGODB_URI);
  const ddl = new URL(process.env.MONGODB_URI);
  if (ddl.protocol !== "mongodb+srv:" || ddl.host !== runtime.host || ddl.pathname !== "/lauril_ecommerce" ||
      ddl.pathname !== runtime.pathname || !ddl.username ||
      decodeURIComponent(ddl.username) === decodeURIComponent(runtime.username)) throw Error();
  const script = "const c = new Mongo(process.env.MONGODB_URI).getDB('lauril_ecommerce'); print(EJSON.stringify(c.runCommand({connectionStatus:1, showPrivileges:true})));";
  const result = spawnSync(process.argv[3], ["--nodb", "--quiet", "--eval", script], {
    encoding: "utf8", timeout: 20000,
  });
  if (result.status !== 0) throw Error();
  const { ok, authInfo } = JSON.parse(result.stdout);
  const allowed = new Set(["listCollections", "listIndexes", "createCollection", "createIndex", "find", "insert", "update"]);
  if (ok !== 1 || authInfo.authenticatedUsers.length !== 1 || !authInfo.authenticatedUserPrivileges.length ||
      authInfo.authenticatedUserPrivileges.some(({ resource, actions }) =>
        resource.db !== "lauril_ecommerce" || typeof resource.collection !== "string" ||
        actions.some(action => !allowed.has(action) ||
          (["insert", "update"].includes(action) && resource.collection !== "sequences")))) throw Error();
} catch {
  console.error("Identidad DDL inválida, con privilegios ajenos al alcance o destino diferente.");
  process.exitCode = 1;
}
DDL_CHECK
}

schema_push() {
  local ready
  # El ticket acredita una copia nueva tras el drenaje, no un backup previo.
  issue_a1_ticket
  printf 'Ejecutá A1 desde el equipo de backup con la ventana %s.\n' "$RUN"
  confirm 'A1 VERIFICADO'
  verify_a1
  assert_paused
  validate_ddl
  run_env "$DDL" "$REL" "$RUNTIME_RUN/indexes.cjs" "$MONGOSH" "$RUNTIME_RUN/indexes.mongosh.js" >"$RUN/indexes.before.json"
  printf '%s\n' 'schema-applying' >"$RUN/progress"
  run_env "$DDL" "$REL" "$NPM" run db:push >"$RUN/db-push.log" 2>&1
  run_env "$DDL" "$REL" "$RUNTIME_RUN/indexes.cjs" "$MONGOSH" "$RUNTIME_RUN/indexes.mongosh.js" >"$RUN/indexes.after.json"
  "$NODE" - "$RUN/indexes.before.json" "$RUN/indexes.after.json" <<'INDEXES'
const { readFileSync } = require("node:fs");
const { isDeepStrictEqual } = require("node:util");
const [before, after] = process.argv.slice(2).map((path) => JSON.parse(readFileSync(path, "utf8")));
for (const [collection, indexes] of Object.entries(before)) {
  const current = after[collection] ?? [];
  for (const index of indexes) {
    const match = current.find(({ name }) => name === index.name);
    if (!match || !isDeepStrictEqual(Object.entries(index.key), Object.entries(match.key))
        || !isDeepStrictEqual(index, match)) {
      console.error("Se alteraron índices preexistentes: " + collection);
      process.exit(1);
    }
  }
}
INDEXES
  printf '%s\n' 'schema-applied' >"$RUN/progress"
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
  verify_db "$REL" target
  assert_paused
  write_jobs "$REL" "$RUNTIME_RUN/runtime.env"
  check_jobs "$REL"
  start_app "$REL" "$RUNTIME_RUN/runtime.env"
  wait_guarded_app "$PORT" app "$REL"
  for route in / /productos; do
    test "$(code "http://127.0.0.1:$PORT$route")" = 200
  done
  persist_app "$REL"
  rm -- "$FENCE"
  sync -f "$(dirname "$FENCE")"
  mark active-paused
  publish
}

if test -f "$CONTROL/pending"; then
  test "$mode" = rollback || fail 'Hay una ventana pendiente. Revisá sus logs y usá rollback.'
  private_file "$CONTROL/pending"
  read -r RUN <"$CONTROL/pending"
  [[ "$RUN" =~ ^/root/lauril-releases/deploy/run\.[A-Za-z0-9]+$ ]] || fail 'Ventana inválida.'
  private_file "$RUN/context"
  source "$RUN/context"
  rollback_target=$OLD
  # Un fallo de db:push puede dejar cambios aditivos. El operador revisa su log antes de recuperar.
  if test -f "$RUN/progress" && grep -qx schema-applying "$RUN/progress"; then
    printf 'DDL interrumpido. Revisá %s antes de confirmar la recuperación del código.\n' "$RUN/db-push.log" >&2
    confirm 'CONFIRMO RECUPERACION DE CODIGO'
  fi
  same_boot || fail 'Cambió el arranque del VPS. Mantener la pausa y revisar los escritores antes de recuperar.'
  REL=$rollback_target
else
  discover
  runtime_checks
  RUN=$(mktemp -d "$CONTROL/run.XXXXXXXX")
  current=$(release_sha "$OLD")
  if test "$mode" = rollback; then
    if private_file "$CONTROL/previous"; then
      read -r REL <"$CONTROL/previous"
    else
      # El último lanzador por versión conserva los hashes de ambos builds.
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
    test "$(release_sha "$REL")" != "$current"
  else
    test "$2" != "$current" || fail 'El SHA aprobado ya está en servicio.'
    prepare_release "$2"
    if test "$mode" = code; then
      git -C "$REL" cat-file -e "$current^{commit}" &&
        git -C "$REL" diff --quiet "$current" "$2" -- prisma/schema.prisma scripts/ensure-mongodb-indexes.ts ||
        fail 'Cambió el esquema o el script de índices. Revisá el delta y usá schema si es aditivo.'
    else
      DDL=$(realpath -e -- "$3")
      validate_ddl
    fi
  fi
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
  cat /proc/sys/kernel/random/boot_id >"$RUN/cut-boot-id"
  declare -p OLD REL NODE NODE_HOME NPM FENCE RUNTIME_RUN >"$RUN/context"
  printf '%s\n' "$RUN" >"$CONTROL/pending.new"
  mv -T "$CONTROL/pending.new" "$CONTROL/pending"
  sync -f "$CONTROL"
fi

PAUSE=$RUN/nginx-pause
RESTRICTED=$RUN/nginx-restricted
runtime_checks
target=$(release_sha "$REL")
printf 'Ventana privada: %s\n' "$RUN"
pause_release
if test "$mode" = schema; then
  schema_push
  verify_db "$OLD" rollback
fi
activate_release
if test "$REL" != "$OLD"; then
  printf '%s\n' "$OLD" >"$CONTROL/previous.new"
  mv -T "$CONTROL/previous.new" "$CONTROL/previous"
fi
rm -- "$CONTROL/pending"
sync -f "$CONTROL"
printf 'Release activo: %s. Acceso comercial y confinamiento financiero conservados.\n' "$target"
