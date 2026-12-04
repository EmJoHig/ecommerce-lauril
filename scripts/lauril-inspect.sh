# Consultas de operación. No crean una ventana ni contactan al proveedor de pagos.
lauril_window() {
  local marker run
  for marker in pending last; do
    private_file "$CONTROL/$marker" || continue
    read -r run <"$CONTROL/$marker" || continue
    [[ "$run" =~ ^/root/lauril-releases/deploy/run\.[A-Za-z0-9]+$ && -d "$run" && ! -L "$run" ]] || continue
    printf '%s\n' "$run"
    return
  done
  return 1
}

lauril_status() {
  local run service result health
  if [[ -x "$PM2" && -x "$OLD_NODE" ]]; then
    if ! pm_id jlist 2>/dev/null | "$OLD_NODE" -e '
      const fs = require("node:fs");
      const {spawnSync} = require("node:child_process");
      const apps = JSON.parse(fs.readFileSync(0, "utf8")).filter(a => a.name === "lauril-ecommerce");
      if (apps.length !== 1) process.exit(1);
      const app = apps[0], state = app.pm2_env;
      const status = ["online", "stopped", "stopping", "launching", "errored"].includes(state.status) ? state.status : "desconocido";
      const live = status === "online" && Number.isInteger(app.pid) && app.pid > 0;
      const git = live ? spawnSync("git", ["-C", "/proc/" + app.pid + "/cwd", "rev-parse", "HEAD"], {encoding:"utf8"}) : null;
      const sha = git?.stdout?.trim();
      console.log("PM2 Lauril: " + status);
      console.log("SHA activo: " + (git?.status === 0 && /^[0-9a-f]{40}$/.test(sha) ? sha : "sin verificar"));
    ' 2>/dev/null; then printf '%s\n' 'PM2 Lauril: no se encontró una entrada única.'; fi
  else
    printf '%s\n' 'PM2 Lauril: runtime no disponible.'
  fi
  health=$(code "http://127.0.0.1:$PORT/api/health" 2>/dev/null) || health=sin-respuesta
  printf 'Health local: %s\n' "$health"
  for service in "$EXP.timer" "$REC.timer" "$RELAY"; do
    result=$(systemctl is-active "$service" 2>/dev/null || true)
    printf '%s: %s\n' "$service" "${result:-sin verificar}"
  done
  if [[ -e "$CONTROL/pending" || -L "$CONTROL/pending" ]]; then
    printf '%s\n' 'Ventana pendiente. Consultá lauril logs antes de operar.'
    run=$(lauril_window) || return 0
    if test -f "$run/window.state"; then
      case "$(cat "$run/window.state")" in
        active-paused|rollback-paused) printf '%s\n' 'Activación registrada; publicación pendiente (lauril resume).' ;;
        active-paused-published|rollback-paused-published) printf '%s\n' 'Publicación registrada; cierre pendiente (lauril resume).' ;;
      esac
    fi
    return
  fi
  run=$(lauril_window) || return 0
  printf 'Última ventana: %s\n' "$run"
}

lauril_doctor() {
  local missing=0 tool timer
  for tool in git curl ss nginx systemctl systemd-run python3 flock mongosh; do
    if command -v "$tool" >/dev/null; then printf '%s: disponible\n' "$tool"
    else printf '%s: no disponible\n' "$tool"; missing=1
    fi
  done
  if [[ ! -x "$PM2" || ! -x "$OLD_NODE" ]]; then
    printf '%s\n' 'Runtime de PM2: no disponible.'
    missing=1
  fi
  if private_file "$BASE/ddl.env"; then
    printf '%s\n' 'Archivo privado de migración: disponible.'
  else
    printf '%s\n' 'Archivo privado de migración: ausente o con permisos incorrectos. Se necesita si hay DDL.'
  fi
  test "$missing" = 0 || return 1
  lauril_status
  if [[ -e "$CONTROL/pending" || -L "$CONTROL/pending" ]]; then return 1; fi
  discover
  runtime_checks
  if ! cmp -s "$VHOST" "$RUNTIME_RUN/nginx-restricted"; then
    printf '%s\n' 'Nginx: el perímetro activo no coincide con el restringido.'
    missing=1
  fi
  if test "$(code "http://127.0.0.1:$PORT/api/health" 2>/dev/null || true)" != 200; then
    printf '%s\n' 'Health local: se esperaba HTTP 200.'
    missing=1
  fi
  for timer in "$EXP.timer" "$REC.timer"; do
    if ! systemctl is-enabled --quiet "$timer" || ! systemctl is-active --quiet "$timer"; then
      printf '%s\n' "$timer no está habilitado y activo."
      missing=1
    fi
  done
  printf '%s\n' 'Runtime y confinamiento financiero: verificados.'
  REL=$OLD
  FROM_SCHEMA=$(schema_version "$REL")
  TO_SCHEMA=$FROM_SCHEMA
  run_migration verify
  return "$missing"
}

lauril_log_filter() {
  "$OLD_NODE" -e '
    const fs = require("node:fs");
    for (const line of fs.readFileSync(0,"utf8").split("\n")) {
      let row;
      try { row = JSON.parse(line.slice(line.indexOf("{"))); } catch {}
      if (row && typeof row === "object") {
        const safe = {};
        if (["ok", "error", "pending", "skipped"].includes(row.status)) safe.status = row.status;
        if (["info", "warn", "error", "debug"].includes(row.level)) safe.level = row.level;
        if (["expire-pending-orders", "reconcile-payments"].includes(row.job)) safe.job = row.job;
        if (/^(security|order|orders|payment|payments|auth|checkout|catalog|inventory)\.[a-z_]+(\.[a-z_]+)?$/.test(row.event ?? "")) safe.event = row.event;
        if (Number.isSafeInteger(row.expired) && row.expired >= 0) safe.expired = row.expired;
        if (Object.keys(safe).length) console.log(JSON.stringify(safe));
      } else if (/error|fatal|failed|fall[oó]|detenerse/i.test(line)) {
        console.log("Error registrado. Detalle reservado en el log privado.");
      }
    }
  '
}

lauril_logs() {
  local run file service
  test -x "$OLD_NODE" || fail 'No se encontró Node para filtrar las salidas.'
  run=$(lauril_window) || run=
  if test -n "$run"; then
    printf 'Ventana: %s\n' "$run"
    if test -r "$run/progress" && grep -qx 'schema-applying' "$run/progress"; then
      printf '%s\n' 'La ventana inició la aplicación del esquema.'
    fi
    if private_file "$run/publication.log"; then
      printf '%s\n' '[publication.log]'
      tail -n 45 -- "$run/publication.log"
    fi
    for file in publication-timers.log build.log target-db-verify.log nginx-test.log pm2-stop.log migrations.log; do
      if private_file "$run/$file"; then
        printf '[%s]\n' "$file"
        tail -n 30 "$run/$file" | lauril_log_filter
      fi
    done
  fi
  printf '%s\n' '[PM2 Lauril]'
  { pm_id logs "$APP" --nostream --lines 30 --raw 2>/dev/null || true; } | lauril_log_filter
  for service in "$EXP.service" "$REC.service"; do
    printf '[%s]\n' "$service"
    { journalctl -u "$service" -n 30 --no-pager -o cat 2>/dev/null || true; } | lauril_log_filter
  done
}
