# Carta de esquemas aprobados. Las huellas cubren también cambios futuros de Prisma.
schema_version() {
  local schema indexes
  schema=$(git -C "$1" rev-parse 'HEAD:prisma/schema.prisma') || return
  indexes=$(git -C "$1" rev-parse 'HEAD:scripts/ensure-mongodb-indexes.ts') || return
  if [[ "$indexes" != 5693e2cc853627c3e1f9409a3e56589caf000114 ]]; then
    fail 'El script de índices cambió y necesita una migración versionada.'
  fi
  case "$schema" in
    2314121fc3b879a7fd5d25c7210ef3f009418323) printf '%s\n' base ;;
    5f324a2625c6e0f9f1d1c321f81981194fcf9ebc) printf '%s\n' promotions ;;
    f948b79c7cd9ae3fbcf9836f81962e742d7cd352) printf '%s\n' combos ;;
    3dcc3b6a190a3c44c13fd286c24cbd0b69d67871) printf '%s\n' combos ;;
    *) fail 'El esquema no tiene una migración versionada en Lauril CLI.' ;;
  esac
}

run_migration() {
  local operation=$1 env_file=$RUNTIME_RUN/runtime.env
  test -x "$MONGOSH" || fail 'mongosh no está disponible en PATH.'
  case "$operation" in
    authorize|apply)
      env_file=$BASE/ddl.env
      private_file "$env_file" || fail 'Falta ddl.env privado (root:600) para la identidad de migración.'
      ;;
  esac
  run_env "$env_file" "$REL" "$ROOT/scripts/lauril-migrate.mjs" \
    "$MONGOSH" "$operation" "$FROM_SCHEMA" "$TO_SCHEMA" "$RUNTIME_RUN/runtime.env"
}

ddl_pending() { grep -Eq "^DDL (aditivo )?pendiente\.$" <<<"$1"; }
cart_replacement() { grep -Fxq "DDL pendiente." <<<"$1"; }

guard_same_schema_plan() {
  if [[ "${NO_DDL:-no}" = yes || "$FROM_SCHEMA" = "$TO_SCHEMA" ]] && ! grep -Fxq 'Sin DDL pendiente.' <<<"$1"; then
    fail 'Hay diferencias de índices. No se aplicará DDL; revisar Atlas antes de continuar.'
  fi
}

backup_preflight() {
  local tool
  private_file "$BASE/backup.env" || fail "El reemplazo de índice requiere $BASE/backup.env privado (root:600)."
  for tool in mongodump rclone; do
    PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" type -P "$tool" >/dev/null ||
      fail "El respaldo previo requiere $tool en la ruta de herramientas del VPS."
  done
  run_env "$BASE/backup.env" "$REL" "$ROOT/scripts/backup-window.mjs" --check "$RUNTIME_RUN/runtime.env" "$BASE/ddl.env"
}

backup_cut() {
  issue_a1_ticket local
  printf "%s\n" "Verificando respaldo cifrado desde el VPS."
  run_env "$BASE/backup.env" "$REL" "$ROOT/scripts/backup-window.mjs" --local "$RUN"
  verify_a1
}

read_legacy_cart() {
  run_env "$RUNTIME_RUN/runtime.env" "$REL" --import tsx --input-type=module - <<'CART'
import { PrismaClient } from "./src/generated/prisma/client.ts";
const prisma = new PrismaClient();
try {
  const item = await prisma.cartItem.findFirst({
    where: { OR: [{ comboKey: null }, { comboKey: { isSet: false } }] },
    select: { comboKey: true, cart: { select: { id: true } }, variant: { select: { id: true } } },
  });
  if (item && (item.comboKey !== null || !item.cart || !item.variant)) throw new Error();
  console.log(item ? "Lectura de un carrito anterior: correcta." : "No hay líneas anteriores para comprobar.");
} catch {
  console.error("El cliente nuevo no pudo comprobar la lectura de carritos anteriores.");
  process.exitCode = 1;
} finally { await prisma.$disconnect(); }
CART
}
