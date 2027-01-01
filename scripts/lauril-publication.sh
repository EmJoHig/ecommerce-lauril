# Solo se ejecuta bajo el bloqueo de la ventana. No abre el perímetro comercial.
publication_note() {
  printf '%s\n' "$*" >&2
  printf '%s\n' "$*" >>"$RUN/publication.log"
}

publication_probe() {
  local channel=$1 method=$2 route=$3 base=$SITE result
  if [[ "$channel" = app ]]; then base="http://127.0.0.1:$PORT"; fi
  result=$(python3 "$ROOT/scripts/lauril-https-probe.py" "$channel" "$method" "$base$route") ||
    { publication_note "No se pudo ejecutar la sonda $channel."; return 1; }
  read -r HTTP BASIC CLOUDFLARE EDGE_ERROR CACHE BODY CURL_ERROR <<<"$result"
  publication_note "$channel $method $route: HTTP $HTTP; Basic=$BASIC; Cloudflare=$CLOUDFLARE; error-borde=$EDGE_ERROR; cache=$CACHE; curl=$CURL_ERROR."
}

publication_vhost_loaded() {
  local candidate expected files
  expected=$(realpath -e -- "$VHOST") || { publication_note 'No se encontró el archivo del vhost de Lauril.'; return 1; }
  files=$(nginx -T 2>/dev/null | awk '/^# configuration file /{sub(/^# configuration file /,""); sub(/:$/,""); print}') ||
    { publication_note 'nginx -T no pudo validar la configuración local.'; return 1; }
  while IFS= read -r candidate; do
    if [[ -n "$candidate" && "$(realpath -e -- "$candidate" 2>/dev/null)" = "$expected" ]]; then
      return 0
    fi
  done <<<"$files"
  publication_note 'La configuración de nginx -T no incluye el vhost de Lauril.'
  return 1
}

publication_templates() {
  local log
  for log in publication.log publication-timers.log; do
    if [[ -e "$RUN/$log" || -L "$RUN/$log" ]]; then
      private_file "$RUN/$log" || { printf 'Log privado inválido: %s\n' "$log" >&2; return 1; }
    fi
  done
  same_boot || { publication_note 'El VPS se reinició durante el corte.'; return 1; }
  cmp -s "$PAUSE" "$RUNTIME_RUN/nginx-pause" &&
    cmp -s "$RESTRICTED" "$RUNTIME_RUN/nginx-restricted" ||
    { publication_note 'Las plantillas no coinciden con las copias aprobadas.'; return 1; }
  if ! cmp -s "$VHOST" "$PAUSE" && ! cmp -s "$VHOST" "$RESTRICTED"; then
    publication_note 'El vhost difiere de ambas plantillas. No se sobrescribió.'
    return 1
  fi
  publication_vhost_loaded || return 1
  if [[ "${FINANCIAL_MODE:-restricted}" = restricted ]]; then
    systemctl is-active --quiet "$RELAY" ||
      { publication_note 'El relay financiero no está activo.'; return 1; }
  fi
}

publication_commercial() {
  local channel=$1 route
  for route in / /productos /carrito /checkout /admin /uploads/; do
    publication_probe "$channel" GET "$route" || return 1
    if [[ "$HTTP" != 401 && "$HTTP" != 403 ]]; then
      publication_note "Falló la restricción comercial en $channel $route (se esperaba 401 o 403)."
      return 1
    fi
  done
}

publication_webhook() {
  publication_probe "$1" POST "$HOOK" || return 1
  if [[ "${FINANCIAL_MODE:-restricted}" = normal && ( -e "$CONTROL/pending" || -L "$CONTROL/pending" ) ]]; then
    [[ "$HTTP" = 503 && "$BASIC" = 0 && "$EDGE_ERROR" = 0 && "$CURL_ERROR" = 0 && "$BODY" != - ]] || return 1
    if [[ "$1" = app ]]; then FINANCIAL_GUARD_BODY=$BODY; return 0; fi
    [[ "$BODY" = "${FINANCIAL_GUARD_BODY:-}" && "$CACHE" != hit && "$CACHE" != stale && "$CACHE" != updating ]]
    return
  fi
  if [[ "$HTTP" = 401 && "$BASIC" = 0 ]]; then return 0; fi
  return 1
}

verify_payment_config() {
  run_env "$RUNTIME_RUN/runtime.env" "$1" -e '
    if (process.env.MERCADO_PAGO_ENABLED !== "true" || !process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim() ||
        !process.env.MERCADO_PAGO_WEBHOOK_SECRET?.trim()) process.exit(1);
  ' || { printf '%s\n' 'La configuración de Mercado Pago está incompleta.' >&2; return 1; }
}

publication_retry() {
  local attempts=$1 delay=$2 timeout=$3 rc
  shift 3
  while :; do
    if "$@"; then return 0; else rc=$?; fi
    if [[ "$rc" != 2 ]]; then return 1; fi
    if (( --attempts == 0 )); then
      publication_note "$timeout"
      return 1
    fi
    sleep "$delay" || return 1
  done
}

publication_origin_ready() {
  local pause_body=$1
  if publication_webhook origin; then return 0; fi
  if [[ "$HTTP" != 503 || "$BODY" = - || "$BODY" != "$pause_body" ]]; then
    publication_note "HTTPS directo de Nginx no verificó el webhook. Si es 503, el fallo ya se reproduce en el origen local."
    return 1
  fi
  publication_note "El HTTPS directo todavía devuelve el mismo cuerpo 503 de la pausa. Esperando la recarga."
  return 2
}

publication_wait_origin() {
  publication_retry 5 1 "Se agotó la espera de publicación del webhook en el HTTPS directo de Nginx." publication_origin_ready "$1"
}

maintenance_response() {
  local channel=$1 method=$2 route=$3
  publication_probe "$channel" "$method" "$route" || return 1
  if [[ "$HTTP" = 503 && "$EDGE_ERROR" = 0 && "$CURL_ERROR" = 0 ]]; then return 0; fi
  return 2
}

maintenance_wait() {
  local channel timeout
  for channel in origin public; do
    timeout="Se agotó la espera de mantenimiento en $channel. Se esperaba HTTP 503 de Lauril"
    publication_retry 5 1 "$timeout para el webhook." maintenance_response "$channel" POST "$HOOK" || return 1
    publication_retry 4 2 "$timeout para /productos." maintenance_response "$channel" GET /productos || return 1
  done
}

pause_release() {
  local fallback=$RESTRICTED
  test ! -L "$FENCE"
  arm_fence
  if cmp -s "$PAUSE" "$VHOST"; then
    # Una interrupción anterior puede haber dejado trabajadores de la configuración precedente.
    fallback=$PAUSE
  else
    cmp -s "$RESTRICTED" "$VHOST" || fail "El perímetro activo cambió."
  fi
  drain_workers "$fallback" maintenance_wait ||
    fail "No se acreditó la pausa de Nginx. La ventana sigue pendiente. Consultá lauril logs y usá lauril rollback para recuperar."
  stop_timers
  stop_lauril
  assert_paused
}

publication_wait_public() {
  local pause_body=$1 public_pause=$2 attempt
  for attempt in 1 2 3 4; do
    if publication_webhook public; then return 0; fi
    local public_http=$HTTP public_body=$BODY edge_error=$EDGE_ERROR cache=$CACHE
    if ! publication_webhook origin; then
      publication_note 'También falló el HTTPS directo al repetir la sonda. Revisar Nginx y su recarga.'
      return 1
    fi
    # Un CF-Ray solo demuestra que hay un intermediario; no identifica al emisor del 503.
    if [[ "$public_http" = 503 && "$edge_error" = 1 ]]; then
      publication_note 'Nginx directo devuelve 401; las cabeceras de diagnóstico atribuyen el 503 público a Cloudflare.'
      return 1
    fi
    if [[ "$public_http" = 503 && "$public_body" != - && ( "$public_body" = "$pause_body" || "$public_body" = "$public_pause" ) ]]; then
      if [[ "$cache" = hit || "$cache" = stale || "$cache" = updating ]]; then
        publication_note 'El 503 público coincide con la respuesta de pausa y el intermediario informa caché.'
      else
        publication_note 'El 503 público coincide con la pausa, aunque el origen local ya responde 401. No se acredita quién sirvió ese 503.'
      fi
      if [[ "$attempt" != 4 ]]; then sleep 2 || return 1; continue; fi
    fi
    publication_note "Ruta pública no verificada (HTTP $public_http) con Nginx directo en 401. Revisar el enrutamiento o el borde; origen exacto del error no acreditado."
    if [[ "$public_http" = 503 ]]; then publication_correlate; fi
    return 1
  done
}

publication_timers() {
  local job
  for job in "$EXP.timer" "$REC.timer"; do
    systemctl is-enabled --quiet "$job" && systemctl is-active --quiet "$job" ||
      { publication_note "El timer $job no quedó habilitado y activo."; return 1; }
  done
}

publication_restore_pause() {
  local rc=0
  if cmp -s "$VHOST" "$RESTRICTED"; then
    if ! nginx_file "$PAUSE" "$RESTRICTED"; then
      publication_note 'No se confirmó la recarga de la pausa en Nginx. Intervención necesaria.'
      rc=1
    fi
  elif ! cmp -s "$VHOST" "$PAUSE"; then
    publication_note 'El vhost cambió en paralelo. No se sobrescribió.'
    rc=1
  fi
  if cmp -s "$VHOST" "$PAUSE" &&
     { ! publication_probe origin POST "$HOOK" || [[ "$HTTP" != 503 ]]; }; then
    publication_note 'El vhost de pausa está en disco, pero su respuesta HTTPS no quedó acreditada.'
    rc=1
  fi
  if ! stop_timers; then
    publication_note 'No se confirmó la detención y el drenaje de ambos timers.'
    rc=1
  fi
  return "$rc"
}

publication_cycle() {
  local previous=$1 pause_body=- public_pause=-
  if ! publication_webhook app; then
    publication_note 'El webhook en loopback no respondió como corresponde durante la ventana.'
    return 1
  fi
  if cmp -s "$VHOST" "$PAUSE"; then
    publication_probe origin POST "$HOOK" || return 1
    [[ "$HTTP" = 503 ]] ||
      { publication_note 'La plantilla de pausa en disco no coincide con el HTTPS directo.'; return 1; }
    pause_body=$BODY
    publication_probe public POST "$HOOK" || return 1
    if [[ "$HTTP" = 503 ]]; then public_pause=$BODY; fi
    if ! nginx_file "$RESTRICTED" "$PAUSE"; then
      publication_note 'Falló la prueba de configuración o la recarga de Nginx. Consultá nginx-test.log.'
      return 1
    fi
  fi
  publication_wait_origin "$pause_body" &&
    publication_commercial origin &&
    publication_wait_public "$pause_body" "$public_pause" &&
    publication_commercial public || return 1

  if ! systemctl enable --now "$EXP.timer" "$REC.timer" >>"$RUN/publication-timers.log" 2>&1; then
    publication_note 'Falló la activación de los timers. Consultá publication-timers.log.'
    return 1
  fi
  publication_timers || return 1
  mark "$previous-published" ||
    { publication_note 'No se pudo registrar la publicación verificada.'; return 1; }
  publication_note 'HTTPS directo y ruta pública restringidos; ambos timers activos.'
}

publish_release() {
  local previous
  previous=$(state)
  case "$previous" in active-paused|rollback-paused) ;; *)
    publication_note 'La ventana no está en una fase que permita publicar.'
    return 1 ;;
  esac
  publication_templates || return 1
  if ! publication_cycle "$previous"; then
    publication_restore_pause || true
    return 1
  fi
}

verify_publication() {
  publication_templates &&
    cmp -s "$VHOST" "$RESTRICTED" &&
    publication_webhook app && publication_webhook origin &&
    publication_webhook public && publication_commercial origin &&
    publication_commercial public && publication_timers ||
    { publication_note 'No se confirmó la publicación registrada. Se conserva la ventana.'; return 1; }
}

publication_correlate() {
  local token files file result probe_http
  token="lauril-publish-$$-${RANDOM}-${RANDOM}"
  publication_probe public POST "$HOOK?lauril_probe=$token" || return 0
  probe_http=$HTTP
  files=$(nginx -T 2>/dev/null | awk '$1=="access_log" && $2 ~ /^\/var\/log\/nginx\/[A-Za-z0-9._/-]+;?$/ {sub(/;$/, "", $2); print $2}') || files=
  files=$(printf '%s\n' /var/log/nginx/access.log "$files" | sort -u)
  while IFS= read -r file; do
    [[ -f "$file" && -r "$file" ]] || continue
    result=$(tail -n 500 -- "$file" | awk -F'"' -v token="$token" '
      index($2, "lauril_probe=" token) && $3 ~ /^ [1-5][0-9][0-9] / {
        split($3, status, " "); found=status[1]
      }
      END { if (found != "") print found }
    ') || continue
    if [[ "$result" =~ ^[1-5][0-9]{2}$ ]]; then
      publication_note "Sonda correlacionada: Nginx registró HTTP $result para la solicitud que recibió HTTP $probe_http en la ruta pública."
      return 0
    fi
  done <<<"$files"
  publication_note 'No se encontró la sonda en el log de acceso legible de Nginx. Esto no prueba que la solicitud no haya llegado.'
}

close_release() {
  local target=$1 kind=$2
  if test "$kind" = deploy; then
    printf '%s\n' "$OLD" >"$CONTROL/previous.new"
    mv -T "$CONTROL/previous.new" "$CONTROL/previous"
  fi
  printf '%s\n' "$RUN" >"$CONTROL/last.new"
  mv -T "$CONTROL/last.new" "$CONTROL/last"
  sync -f "$CONTROL"
  test "$(cat "$CONTROL/pending")" = "$RUN"
  rm -- "$CONTROL/pending"
  if ! sync -f "$CONTROL"; then
    if [[ "${FINANCIAL_MODE:-restricted}" = normal ]]; then
      printf '%s\n' 'Ventana liberada, pero no se pudo confirmar su sincronización en disco; revisá lauril status después de reiniciar.' >&2 || true
    else
      return 1
    fi
  fi
  if [[ "${FINANCIAL_MODE:-restricted}" = normal ]]; then
    printf 'Release activo: %s. Ventana cerrada con acceso restringido.\n' "$target" || true
    return 0
  fi
  printf 'Release activo: %s. Ventana cerrada con acceso restringido.\n' "$target"
}

# La transición usa la misma ventana, barrera de escritores y recuperación del deploy.
financial_window_committed() {
  [[ ! -e "$CONTROL/pending" && ! -L "$CONTROL/pending" ]] || return 1
  private_file "$CONTROL/last" && [[ "$(cat "$CONTROL/last")" = "$RUN" ]] || return 1
  [[ "$(state)" = active-paused-published ]]
}
financial_activate() {
  local relay_listeners
  pause_release
  payment_read close history
  printf 'Cotejá %s/payment-cases.json en privado con el panel: intentos anteriores, entregas del corte y devoluciones pendientes.\n' "$RUN"
  printf '%s\n' 'Las notificaciones de pagos tardíos pueden iniciar reembolsos automáticos. Continuá solo si aprobaste el tratamiento de todos los casos revisados.'
  confirm 'AUTORIZO OPERACION Y REEMBOLSOS DE CASOS REVISADOS'
  payment_read close history
  assert_paused
  test "$(release_sha "$OLD")" = "$RECOVERY_SHA"
  FINANCIAL_MODE=normal
  FINANCIAL_LAUNCHER="$ROOT/scripts/lauril"
  write_jobs "$OLD" "$RUNTIME_RUN/runtime.env"
  check_jobs "$OLD"
  check_financial_network
  start_app "$OLD" "$RUNTIME_RUN/runtime.env"
  wait_guarded_app "$PORT" app "$OLD"
  persist_app "$OLD"
  systemctl disable --now "$RELAY"
  if systemctl is-active --quiet "$RELAY"; then return 1; fi
  relay_listeners=$(ss -Hln 'sport = :43101') || return 1
  test -z "$relay_listeners" || return 1
  rm -- "$FENCE"
  sync -f "$(dirname "$FENCE")"
  probe_guarded_jobs
  verify_payment_config "$OLD"
  mark active-paused
  publish_release
  close_release "$RECOVERY_SHA" finance
}

financial_recover() {
  # Aun tras una interrupción a mitad del cambio, no reabrir hasta verificar
  # los tres consumidores con el control previo y persistir ambos dumps.
  pause_release
  test "$(release_sha "$OLD")" = "$RECOVERY_SHA"
  (cd "$RUNTIME_RUN"; sha256sum --status -c mp-proof.sha256)
  systemctl enable --now "$RELAY"
  systemctl is-active --quiet "$RELAY"
  test "$(code 'http://127.0.0.1:43101/v1/orders/SYNTH_PROBE')" = 401
  FINANCIAL_MODE=restricted
  write_jobs "$OLD" "$RUNTIME_RUN/runtime.env"
  check_jobs "$OLD"
  start_app "$OLD" "$RUNTIME_RUN/runtime.env"
  wait_guarded_app "$PORT" app "$OLD"
  persist_app "$OLD"
  rm -- "$FENCE"
  sync -f "$(dirname "$FENCE")"
  mark rollback-paused
  publish_release
  close_release "$RECOVERY_SHA" rollback
}

resume_publication() {
  local saved active kind=rollback target expected_window=${1:-} expected_release=${2:-}
  [[ -z "$expected_window" || "$RUN" = "$expected_window" ]] ||
    fail 'La ventana pendiente no coincide con la indicada.'
  saved=$(state)
  case "$saved" in
    active-paused|rollback-paused|active-paused-published|rollback-paused-published) ;;
    *) fail 'La activación todavía no quedó registrada. No se puede continuar solo la publicación.' ;;
  esac
  if [[ -e "$RUN/progress" || -L "$RUN/progress" ]]; then
    private_file "$RUN/progress" && grep -qx schema-applied "$RUN/progress" ||
      fail 'El DDL no figura como verificado. La continuación de publicación queda bloqueada.'
  fi
  [[ ! -e "$FENCE" && ! -L "$FENCE" ]] || fail 'La activación todavía tiene el bloqueo de escritores.'
  runtime_checks
  if guarded_app_pid "$PORT" app "$RECOVERY_RELEASE" >/dev/null 2>&1; then
    active=$RECOVERY_RELEASE
    target=$(release_sha "$active")
    test "$target" = "$RECOVERY_SHA" || fail 'Cambió el build de recuperación.'
  else
    case "$saved" in rollback-paused|rollback-paused-published)
      fail 'El release de recuperación ya no está activo.' ;;
    esac
    active=$REL
    kind=deploy
    guarded_app_pid "$PORT" app "$active" >/dev/null
    target=$(release_sha "$active")
  fi
  [[ -z "$expected_release" || "$target" = "$expected_release" ]] ||
    fail 'El release activo no coincide con el indicado.'
  check_jobs "$active"
  PAUSE=$RUN/nginx-pause
  RESTRICTED=$RUN/nginx-restricted
  printf 'Ventana privada: %s. Release comprobado: %s.\n' "$RUN" "$target"
  confirm 'REANUDO PUBLICACION RESTRINGIDA'
  case "$saved" in
    *-published) verify_publication ;;
    *) publish_release ;;
  esac
  close_release "$target" "$kind"
}
