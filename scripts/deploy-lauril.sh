#!/usr/bin/env bash
set +x
set -Eeuo pipefail
umask 077

APP=lauril-ecommerce
BASE=/root/lauril-releases
CONTROL=$BASE/deploy
PMROOT=/root/.pm2
VHOST=/etc/nginx/sites-available/lauril-ecommerce
AUTH=/etc/nginx/lauril-restricted.htpasswd
REMOTE=https://github.com/EmJoHig/ecommerce-lauril.git
EXP=lauril-expire-orders
REC=lauril-reconcile-payments
PORT=3001
mode=${1:-}
fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ $(id -u) = 0 ]] || fail 'Ejecutar como root, en la sesión que administra Lauril.'
[[ ! -e "$CONTROL/pending" ]] || fail 'Hay una operación anterior pendiente; no se modificó Lauril.'
mkdir -p "$CONTROL"
exec 9>"$CONTROL/lock"
flock -n 9 || fail 'Hay otra operación de Lauril en curso.'

site() {
  local action=$1 backup
  [[ -f "$VHOST" && -f "$AUTH" ]] || fail 'Falta el vhost o el archivo de credenciales existente.'
  backup=$(mktemp "$CONTROL/nginx.XXXXXXXX")
  cp -p -- "$VHOST" "$backup"
  if ! python3 - "$VHOST" "$action" <<'PY'
import os, re, sys, tempfile
from pathlib import Path
p, action = Path(sys.argv[1]), sys.argv[2]
s = p.read_text()
closed = 'auth_basic "Lauril restringido";'
opened = 'auth_basic off; # lauril acceso publico'
hook = r'location\s*=\s*/api/payments/mercado-pago/webhook\s*\{[^}]*auth_basic\s+off\s*;'
if not re.search(hook, s, re.S) or s.count(closed) + s.count(opened) != 1:
    sys.exit('No se reconoció el vhost o la excepción del webhook.')
old, new = (closed, opened) if action == 'abrir' else (opened, closed)
if new in s:
    sys.exit(0)
s = s.replace(old, new, 1)
fd, name = tempfile.mkstemp(dir=p.parent, prefix='.lauril-')
try:
    st = p.stat()
    os.fchown(fd, st.st_uid, st.st_gid)
    os.fchmod(fd, st.st_mode & 0o7777)
    with os.fdopen(fd, 'w') as f:
        f.write(s)
    os.replace(name, p)
finally:
    if os.path.exists(name): os.unlink(name)
PY
  then rm -f -- "$backup"; fail 'No se modificó el acceso.'; fi
  if ! nginx -t || ! systemctl reload nginx; then
    cp -p -- "$backup" "$VHOST"
    nginx -t && systemctl reload nginx || true
    rm -f -- "$backup"
    fail 'No se pudo aplicar Nginx; se restauró la configuración anterior.'
  fi
  rm -f -- "$backup"
  printf 'Acceso actualizado: %s.\n' "$action"
}

discover() {
  local daemon definition
  daemon=$(cat "$PMROOT/pm2.pid")
  NODE=$(readlink -e "/proc/$daemon/exe")
  NODE_HOME=$(dirname "$(dirname "$NODE")")
  PM2="$(dirname "$NODE")/pm2"
  [[ -x "$PM2" && -x "$NODE" ]] || fail 'No se encontró el runtime de PM2.'
  definition=$(env -i HOME=/root PM2_HOME="$PMROOT" PATH="$NODE_HOME/bin:/usr/bin:/bin" "$PM2" jlist | "$NODE" -e '
    const fs = require("fs");
    const apps = JSON.parse(fs.readFileSync(0,"utf8")).filter(a => a.name === "lauril-ecommerce");
    if (apps.length !== 1) process.exit(1);
    const e = apps[0].pm2_env, env = e.env || {};
    const config = env.DOTENV_CONFIG_PATH || e.DOTENV_CONFIG_PATH;
    if (typeof config !== "string" || !/^\/root\/lauril-releases\/[A-Za-z0-9._/-]+\/runtime\.env$/.test(config) ||
        !/^\/var\/lib\/lauril-build-[0-9a-f]+\/release$/.test(e.pm_cwd)) process.exit(1);
    if (["MONGODB_URI","MERCADO_PAGO_ACCESS_TOKEN","MERCADO_PAGO_WEBHOOK_SECRET"].some(k => k in env || k in e)) process.exit(1);
    console.log(e.pm_cwd + "\n" + config);
  ') || {
    [[ "$mode" = rollback && -f "$CONTROL/runtime" && -f "$CONTROL/previous" ]] || fail 'No se pudo identificar la definición de Lauril en PM2.'
    definition="$(cat "$CONTROL/previous")"$'\n'"$(cat "$CONTROL/runtime")"
  }
  mapfile -t values <<<"$definition"
  OLD=${values[0]}; CONFIG=${values[1]}
  [[ -f "$CONFIG" && -f "$OLD/.next/BUILD_ID" ]] || fail 'Falta el entorno privado o el build activo.'
}

pm() { env -i HOME=/root PM2_HOME="$PMROOT" PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" "$PM2" "$@"; }

payment_flag() {
  "$NODE" - "$OLD" "$CONFIG" <<'NODE'
const fs = require('fs');
const dotenv = require(process.argv[2] + '/node_modules/dotenv');
const value = dotenv.parse(fs.readFileSync(process.argv[3])).MERCADO_PAGO_ENABLED;
console.log(value === undefined ? 'false' : value);
NODE
}

status() {
  if grep -Fq 'auth_basic "Lauril restringido";' "$VHOST"; then echo 'Tienda: restringida'
  elif grep -Fq 'auth_basic off; # lauril acceso publico' "$VHOST"; then echo 'Tienda: pública'
  else echo 'Tienda: estado desconocido'; fi
  discover
  case "$(payment_flag)" in true) echo 'Nuevos cobros configurados: habilitados' ;; false) echo 'Nuevos cobros configurados: deshabilitados' ;; *) echo 'Nuevos cobros: configuración inválida' ;; esac
  pm status "$APP"
}

persist_app() {
  pm jlist | python3 -c '
import json, os, stat, sys, tempfile
from pathlib import Path
rows = [r for r in json.load(sys.stdin) if r.get("name") == "lauril-ecommerce"]
if len(rows) != 1 or rows[0].get("pm2_env", {}).get("status") != "online": sys.exit("Lauril no está en línea.")
live = rows[0]["pm2_env"]
for k in ("instances", "pm_id", "prev_restart_delay", "_tree_pids"): live.pop(k, None)
for name in ("dump.pm2", "dump.pm2.bak"):
    p = Path("/root/.pm2") / name
    if p.is_symlink() or not p.is_file(): sys.exit("Dump PM2 no reconocido.")
    data = json.loads(p.read_text())
    if not isinstance(data, list) or sum(x.get("name") == "lauril-ecommerce" for x in data) > 1: sys.exit("Dump PM2 ambiguo.")
    data = [x for x in data if x.get("name") != "lauril-ecommerce"] + [live]
    st = p.stat(); fd, tmp = tempfile.mkstemp(dir=p.parent, prefix=".lauril-dump-")
    with os.fdopen(fd, "w") as f:
        os.fchown(f.fileno(), st.st_uid, st.st_gid); os.fchmod(f.fileno(), stat.S_IMODE(st.st_mode))
        json.dump(data, f, indent=2); f.flush(); os.fsync(f.fileno())
    os.replace(tmp, p)
'
}

prepare_release() {
  local sha=$1 state=lauril-build-$1
  REL=/var/lib/$state/release
  if [[ ! -f "$REL/.lauril-build-ready" ]]; then
    (
    # The isolated builder cannot traverse /root, where NVM is installed.
    toolchain=$(mktemp -d /opt/lauril-node.XXXXXXXX)
    trap 'rm -rf -- "$toolchain"' EXIT
    install -d -m 755 "$toolchain/bin" "$toolchain/lib/node_modules"
    install -m 755 "$NODE" "$toolchain/bin/node"
    cp -a -- "$NODE_HOME/lib/node_modules/npm" "$toolchain/lib/node_modules/"
    ln -s ../lib/node_modules/npm/bin/npm-cli.js "$toolchain/bin/npm"
    ln -s ../lib/node_modules/npm/bin/npx-cli.js "$toolchain/bin/npx"
    chmod -R a+rX "$toolchain"
    npm="$toolchain/lib/node_modules/npm/bin/npm-cli.js"
    systemd-run --quiet --wait --pipe --collect --unit="lauril-build-$$" \
      -p DynamicUser=yes -p ProtectSystem=strict -p ProtectHome=yes -p PrivateTmp=yes \
      -p NoNewPrivileges=yes -p UMask=0077 -p "StateDirectory=$state" -p StateDirectoryMode=0700 \
      -p 'InaccessiblePaths=/etc/nginx /etc/systemd/system -/run/credentials' \
      env -i "HOME=/var/lib/$state" "PATH=$toolchain/bin:/usr/bin:/bin" \
      MONGODB_URI='mongodb://127.0.0.1:1/lauril_build?serverSelectionTimeoutMS=500' \
      NEXT_TELEMETRY_DISABLED=1 bash -se -- "$REL" "$sha" "$toolchain/bin/node" "$npm" "$REMOTE" <<'BUILD'
set -euo pipefail
test ! -e "$1"
staging=$(mktemp -d "$HOME/clone.XXXXXXXX")
trap 'rm -rf -- "$staging"' EXIT
git clone --no-checkout --single-branch --branch main "$5" "$staging/release"
git -C "$staging/release" checkout --detach "$2"
cd "$staging/release"
"$3" "$4" ci --include=dev
"$3" "$4" run build
git restore -- next-env.d.ts
test -s .next/BUILD_ID
printf '%s\n' "$2" > .lauril-build-ready
mv -T -- "$staging/release" "$1"
BUILD
    )
  fi
  [[ $(git -C "$REL" rev-parse HEAD) = "$sha" && $(cat "$REL/.lauril-build-ready") = "$sha" ]] || fail 'Build inválido.'
}

activate() {
  local dir=$1 job script target entry i
  # No se modifica Nginx. Los webhooks reciben un error temporal mientras reinicia la aplicación.
  systemctl stop "$EXP.timer" "$REC.timer"
  for job in "$EXP" "$REC"; do
    for i in {1..60}; do systemctl is-active --quiet "$job.service" || break; sleep 1; done
    systemctl is-active --quiet "$job.service" && fail "$job sigue en ejecución; volver a habilitar los timers y reintentar."
  done
  if pm jlist | "$NODE" -e 'let s="";process.stdin.on("data",x=>s+=x).on("end",()=>process.exit(JSON.parse(s).some(a=>a.name==="lauril-ecommerce")?0:1))'; then
    pm stop "$APP"
    pm delete "$APP"
  fi
  [[ -z $(ss -Hln "sport = :$PORT") ]] || fail 'El puerto de Lauril sigue ocupado; verificá el proceso anterior antes del rollback.'
  for job in "$EXP" "$REC"; do
    case "$job" in "$EXP") script=expire-pending-orders.ts ;; *) script=reconcile-payments.ts ;; esac
    entry=$(realpath -e "$dir/scripts/$script")
    target="/etc/systemd/system/$job.service.d"
    install -d -m 755 "$target"
    cat >"$target/90-lauril-release.conf" <<EOF
[Service]
WorkingDirectory=$dir
ExecStart=
ExecStart=/usr/bin/flock -n -E 75 /run/$job.lock /usr/bin/env -i HOME=/root PATH=$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH=$CONFIG $NODE --require $dir/node_modules/dotenv/config.js --import tsx $entry
EOF
    rm -f -- "$target/85-lauril-fence.conf"
  done
  systemctl daemon-reload
  env -i HOME=/root PM2_HOME="$PMROOT" PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" \
    NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH="$CONFIG" \
    "$PM2" start "$NODE" --name "$APP" --cwd "$dir" --interpreter none --kill-timeout 15000 -- \
    --require "$dir/node_modules/dotenv/config.js" "$dir/node_modules/next/dist/bin/next" start --hostname 127.0.0.1 --port "$PORT"
  for i in {1..30}; do
    if curl -fsS --max-time 3 "http://127.0.0.1:$PORT/api/health" >/dev/null; then break; fi
    sleep 1
  done
  curl -fsS --max-time 3 "http://127.0.0.1:$PORT/api/health" >/dev/null || fail 'La aplicación no respondió. Usá lauril rollback.'
  persist_app
  if systemctl is-enabled --quiet lauril-mp-read-relay.service || systemctl is-active --quiet lauril-mp-read-relay.service; then
    systemctl disable --now lauril-mp-read-relay.service
    rm -f -- /etc/systemd/system/lauril-mp-read-relay.service
    systemctl daemon-reload
  fi
  rm -f -- "${CONFIG%/runtime.env}/mp-scope.py" "${CONFIG%/runtime.env}/mp-read-only.cjs" \
    "${CONFIG%/runtime.env}/mp-allow.txt" "${CONFIG%/runtime.env}/mp-proof.sha256"
  systemctl enable --now "$EXP.timer" "$REC.timer"
  printf 'Aplicación activa: %s\n' "$(git -C "$dir" rev-parse HEAD)"
}

case "$mode" in
  abrir|cerrar) [[ $# = 1 ]] || exit 2; site "$mode" ;;
  status) [[ $# = 1 ]] || exit 2; status ;;
  recargar) [[ $# = 1 ]] || exit 2; discover; pm restart "$APP"; curl -fsS --retry 10 --retry-delay 1 --retry-connrefused --max-time 3 "http://127.0.0.1:$PORT/api/health" >/dev/null ;;
  logs) [[ $# = 1 ]] || exit 2; discover; pm logs "$APP" --lines 100 --nostream ;;
  deploy|rollback)
    [[ $# = 1 || ( "$mode" = deploy && $# = 2 && "$2" = --no-ddl ) ]] || exit 2
    discover
    printf '%s\n' "$CONFIG" >"$CONTROL/runtime"
    if [[ "$mode" = deploy ]]; then
      if systemctl is-active --quiet lauril-mp-read-relay.service; then
        [[ $(payment_flag) = false ]] || fail 'Antes de retirar el relay, configurá MERCADO_PAGO_ENABLED=false en el entorno privado.'
      fi
      sha=$(git ls-remote --exit-code "$REMOTE" refs/heads/main | cut -f1)
      [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || fail 'No se pudo obtener main.'
      curl -fsS --max-time 15 "https://api.github.com/repos/EmJoHig/ecommerce-lauril/actions/workflows/ci.yml/runs?branch=main&event=push&head_sha=$sha&per_page=1" | "$NODE" -e '
        let s=""; process.stdin.on("data",x=>s+=x).on("end",()=>{
          const r=JSON.parse(s).workflow_runs?.[0];
          if (!r || r.head_sha !== process.argv[1] || r.status !== "completed" || r.conclusion !== "success") process.exitCode=1;
        });
      ' "$sha" || fail 'CI de main todavía no aprobó este SHA.'
      if [[ $(git -C "$OLD" rev-parse HEAD) = "$sha" ]] && ! systemctl is-active --quiet lauril-mp-read-relay.service; then
        printf 'Main ya está activo: %s\n' "$sha"
        exit 0
      fi
      prepare_release "$sha"
      if ! cmp -s "$OLD/prisma/schema.prisma" "$REL/prisma/schema.prisma" || ! cmp -s "$OLD/scripts/ensure-mongodb-indexes.ts" "$REL/scripts/ensure-mongodb-indexes.ts"; then
        fail 'El esquema o los índices cambiaron. Se requiere una migración explícita; no se ejecutó DDL.'
      fi
      printf '%s\n' "$OLD" >"$CONTROL/previous"
    else
      [[ -f "$CONTROL/previous" ]] || fail 'No hay un release anterior registrado.'
      read -r REL <"$CONTROL/previous"
      [[ "$REL" =~ ^/var/lib/lauril-build-[0-9a-f]+/release$ && -f "$REL/.next/BUILD_ID" ]] || fail 'Release anterior inválido.'
      cmp -s "$OLD/prisma/schema.prisma" "$REL/prisma/schema.prisma" || fail 'El esquema del release anterior difiere.'
      cmp -s "$OLD/scripts/ensure-mongodb-indexes.ts" "$REL/scripts/ensure-mongodb-indexes.ts" || fail 'Los índices del release anterior difieren.'
      printf '%s\n' "$OLD" >"$CONTROL/previous"
    fi
    activate "$REL" ;;
  *) exit 2 ;;
esac
