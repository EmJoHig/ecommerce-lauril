#!/usr/bin/env bash
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
set +x
set -Eeuo pipefail
umask 077
RUN=/root/lauril-releases/prep-e96929b84753880d737810330fa8b3e999ac1981
source "$RUN/prepared.sh"
test "$(id -u)" = 0
phase=${1:-}
trap 'printf "Falló %s en línea %s. Estado y logs privados: %s\n" "$phase" "$LINENO" "$RUN" >&2' ERR
exec 9>"$RUN/window.lock"; flock -n 9
APP=lauril-ecommerce
SITE=https://tecnoclean.shop
HOOK=/api/payments/mercado-pago/webhook
AUTH=/etc/nginx/lauril-restricted.htpasswd
PAUSE="$RUN/nginx-pause"
RESTRICTED="$RUN/nginx-restricted"
RELAY=lauril-mp-read-relay.service
FENCE="$RUN/writers.fenced"
PM2="$(dirname "$OLD_NODE")/pm2"
WINDOW_MINUTES=${LAURIL_WINDOW_MINUTES:-90}
MONGOSH=$(type -P mongosh)
fi
mark() { printf '%s\n' "$1" >"$RUN/window.state.new" && mv -T "$RUN/window.state.new" "$RUN/window.state"; }
state() { if test -f "$RUN/window.state"; then cat "$RUN/window.state"; fi; }
expect() { test "$(state)" = "$1"; }
boot_matches() {
  local actual expected
  actual=$(cat /proc/sys/kernel/random/boot_id) &&
    expected=$(cat -- "$1") &&
    [[ -n "$actual" && "$actual" == "$expected" ]]
}
same_boot() { boot_matches "$RUN/cut-boot-id"; }
confirm() {
  local answer
  printf 'Escribí %s para continuar: ' "$1" >/dev/tty
  IFS= read -r answer </dev/tty
  test "$answer" = "$1"
}
pm_id() {
  test -S "$PMROOT/rpc.sock" && kill -0 "$(cat "$PMROOT/pm2.pid")" 2>/dev/null || return 1
  env -i HOME=/root PM2_HOME="$PMROOT" PATH="$(dirname "$OLD_NODE"):/usr/bin:/bin" "$PM2" "$@"
}
code() { curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$@"; }
nginx_file() {
  local candidate=$1 fallback=$2 oldmode olduid oldgid file
  read -r oldmode olduid oldgid < <(stat -c '%a %u %g' "$VHOST")
  file=$(mktemp "$(dirname "$VHOST")/.lauril-vhost.XXXXXXXX") || return 1
  install -m "$oldmode" -o "$olduid" -g "$oldgid" "$candidate" "$file" && mv -T "$file" "$VHOST" || return 1
  if nginx -t >"$RUN/nginx-test.log" 2>&1 && systemctl reload nginx >>"$RUN/nginx-test.log" 2>&1; then return 0; fi
  file=$(mktemp "$(dirname "$VHOST")/.lauril-vhost.XXXXXXXX") || return 1
  install -m "$oldmode" -o "$olduid" -g "$oldgid" "$fallback" "$file" && mv -T "$file" "$VHOST" &&
    nginx -t >>"$RUN/nginx-test.log" 2>&1 && systemctl reload nginx >>"$RUN/nginx-test.log" 2>&1 || return 2
  return 1
}
run_env() (
  config=$1; dir=$2; shift 2
  cd "$dir"
  env -i HOME=/root PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" \
    NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH="$config" \
    "$NODE" --require "$dir/node_modules/dotenv/config.js" "$@"
)
private_env() {
  local credential
  printf 'URI privada de %s (oculta): ' "$2" >/dev/tty
  IFS= read -rs credential </dev/tty || return 1
  printf '\n' >&2
  printf '%s' "$credential" | "$NODE" "$RUN/write-env.cjs" "$REL" "$RUN/previous.env" "$1" "$2"
}
indexes() { run_env "$RUN/maintenance.env" "$REL" "$RUN/indexes.cjs" "$MONGOSH" "$RUN/indexes.mongosh.js"; }
atlas_read() { run_env "${1:-$RUN/maintenance.env}" "$REL" "$RUN/indexes.cjs" "$MONGOSH" "$RUN/check-atlas.js"; }
payment_read() {
  local config="$RUN/maintenance.env"
  if test ! -f "$config"; then config="${RUNTIME_RUN:-$RUN}/runtime.env"; fi
  run_env "$config" "$REL" --import tsx "$RUN/payment-cut.cjs" "$WINDOW_MINUTES" "$RUN" "$@"
}
provider_read() {
  local id
  payment_read
  printf 'ID de recurso del informe privado (oculto): ' >/dev/tty
  IFS= read -rs id </dev/tty
  printf '\n' >/dev/tty
  printf '%s' "$id" | run_env "$RUN/runtime.env" "$REL" "$RUN/provider-read.cjs" "$RUN"
}
assert_paused() {
  same_boot
  test -f "$FENCE"
  dumps_fenced check
  cmp -s "$PAUSE" "$VHOST"
  test "$(code -X POST "$SITE$HOOK")" = 503
  test -z "$(ss -Hln "sport = :$PORT")"
  for job in "$EXP" "$REC"; do
    test "$(systemctl is-enabled "$job.timer" 2>/dev/null || true)" = disabled
    cmp -s "$RUN/fence.unit" "/etc/systemd/system/$job.service.d/85-lauril-fence.conf"
    systemctl show "$job.service" -p DropInPaths --value | grep -Fq "/etc/systemd/system/$job.service.d/85-lauril-fence.conf"
    test "$(systemctl show "$job.service" -p ActiveState --value)" = inactive
    flock -n "/run/$job.lock" true
  done
}
dumps_fenced() {
  python3 - "$PMROOT" "$1" <<'FENCE_PY'
import json, os, stat, sys, tempfile
from pathlib import Path
root, mode = Path(sys.argv[1]), sys.argv[2]
for name in ('dump.pm2.bak', 'dump.pm2'):
    p = root / name
    if p.is_symlink(): sys.exit('Dump PM2 inesperado.')
    raw = p.read_bytes()
    rows = json.loads(raw)
    if not isinstance(rows,list) or not all(isinstance(x,dict) and isinstance(x.get('name'),str) for x in rows):
        sys.exit('Formato de dump PM2 inesperado.')
    others = [row for row in rows if row['name'] != 'lauril-ecommerce']
    if mode == 'check' and rows != others:
        sys.exit('PM2 todavía podría restaurar Lauril durante la pausa.')
    if mode == 'seal' and rows != others:
        meta = p.stat()
        fd, tmp = tempfile.mkstemp(prefix='.lauril-fence.', dir=root)
        with os.fdopen(fd,'w') as f:
            os.fchown(f.fileno(),meta.st_uid,meta.st_gid)
            os.fchmod(f.fileno(),stat.S_IMODE(meta.st_mode))
            json.dump(others,f,indent=2)
            f.flush()
            os.fsync(f.fileno())
        if p.read_bytes() != raw: sys.exit('El dump cambió en paralelo.')
        os.replace(tmp,p)
        fd = os.open(root,os.O_RDONLY|os.O_DIRECTORY)
        try: os.fsync(fd)
        finally: os.close(fd)
        if json.loads(p.read_bytes()) != others: sys.exit('Verificación de la barrera PM2 falló.')
FENCE_PY
}
arm_fence() {
  local job dir file
  : >"$FENCE"
  sync -f "$FENCE"
  for job in "$EXP" "$REC"; do
    dir="/etc/systemd/system/$job.service.d"
    install -d -m 755 "$dir"
    file="$dir/85-lauril-fence.conf"
    printf '[Unit]\nConditionPathExists=!%s\n' "$FENCE" >"$RUN/fence.unit"
    if test -e "$file"; then cmp -s "$RUN/fence.unit" "$file"; else install -m 644 "$RUN/fence.unit" "$file"; fi
    sync -f "$file"
  done
  systemctl daemon-reload
  dumps_fenced seal
  dumps_fenced check
}
stop_lauril() {
  local exists
  exists=$(pm_id jlist | "$NODE" -e 'const a=JSON.parse(require("fs").readFileSync(0)); console.log(a.filter(x=>x.name==="lauril-ecommerce").length)')
  case "$exists" in
    1) pm_id stop "$APP" >"$RUN/pm2-stop.log" 2>&1 ;;
    0) ;;
    *) return 1 ;;
  esac
  test -z "$(ss -Hln "sport = :$PORT")"
}
write_helpers() {
cat > "$RUN/write-env.cjs" <<'JS'
const fs = require('node:fs');
const path = require('node:path');
const [rel, source, target, user] = process.argv.slice(2);
try {
  const parse = require(path.join(rel, 'node_modules/dotenv')).parse;
  const original = fs.readFileSync(source, 'utf8');
  const raw = fs.readFileSync(0, 'utf8').trim();
  if (!raw || /[\s'"`#]/u.test(raw)) throw Error();
  const prior = new URL(parse(original).MONGODB_URI);
  const uri = new URL(raw);
  if (uri.protocol !== 'mongodb+srv:' || uri.host !== prior.host ||
      uri.pathname !== '/lauril_ecommerce' || prior.pathname !== uri.pathname ||
      decodeURIComponent(uri.username) !== user || !uri.password) throw Error();
  const line = /^\s*(?:export[ \t]+)?MONGODB_URI[ \t]*=[^\r\n]*$/gm;
  if ([...original.matchAll(line)].length !== 1) throw Error();
  const data = user === 'lauril_prod_maintenance' ? { MONGODB_URI: raw } : { ...parse(original), MONGODB_URI: raw };
  const body = user === 'lauril_prod_maintenance' ? `MONGODB_URI='${raw}'\n` :
    original.replace(line, () => `MONGODB_URI='${raw}'`);
  const parsed = parse(body);
  if (JSON.stringify(Object.entries(parsed).sort()) !== JSON.stringify(Object.entries(data).sort())) throw Error();
  fs.writeFileSync(`${target}.new`, body, { mode: 0o600, flag: 'wx' });
  fs.renameSync(`${target}.new`, target);
} catch {
  console.error('Configuración privada inválida. Revisar en el VPS.');
  process.exitCode = 1;
}
JS
cat > "$RUN/payment-cut.cjs" <<'JS'
const fs = require('node:fs');
const path = require('node:path');
const { PrismaClient } = require(process.cwd() + '/src/generated/prisma/client');
const client = new PrismaClient();
const minutes = Number(process.argv[2]);
const run = process.argv[3];
const close = process.argv[4] === 'close';
const includeHistory = process.argv[5] === 'history';
const now = new Date();
const end = new Date(now.getTime() + minutes * 60000);
const mp = { provider: 'MERCADO_PAGO' };
const unsettled = { in: ['CREATED', 'PENDING', 'REQUIRES_REVIEW'] };
const pendingOrder = { status: 'PENDING_PAYMENT' };
(async () => {
  if (!Number.isSafeInteger(minutes) || minutes <= 0) throw Error();
  const [orders, attempts, refunds, events] = await Promise.all([
    client.order.findMany({where:pendingOrder, select:{id:true, number:true, customerId:true,
      status:true, paymentExpiresAt:true, reservationReleasedAt:true}}),
    client.paymentAttempt.findMany({where:{...mp, status:unsettled}, select:{id:true, orderId:true, status:true,
      providerResourceId:true, providerStatus:true, providerStatusDetail:true, updatedAt:true}}),
    client.paymentRefund.findMany({where:{...mp, status:{in:['CREATED','SUBMITTED','REQUIRES_REVIEW']}},
      select:{id:true, paymentAttemptId:true, providerResourceId:true, status:true, updatedAt:true}}),
    client.paymentEvent.findMany({where:{...mp, processingStatus:{in:['RECEIVED','FAILED']}},
      select:{id:true, providerEventId:true, providerResourceId:true, paymentAttemptId:true, action:true, processingStatus:true, receivedAt:true}}),
  ]);
  const historicalAttempts = includeHistory ? await client.paymentAttempt.findMany({
    where:{...mp, status:{in:['REJECTED','CANCELLED']}, providerResourceId:{not:null}},
    select:{id:true, orderId:true, status:true, providerResourceId:true, providerStatus:true, providerStatusDetail:true, updatedAt:true},
  }) : [];
  const linked = [...new Set([...refunds,...events].map(x=>x.paymentAttemptId).filter(Boolean))];
  const references = [...new Set(events.map(x=>x.providerResourceId).filter(Boolean))];
  const filters = [];
  if (linked.length) filters.push({id:{in:linked}});
  if (references.length) filters.push({providerResourceId:{in:references}});
  const related = filters.length ? await client.paymentAttempt.findMany({where:{...mp, OR:filters},
    select:{id:true, orderId:true, status:true, providerResourceId:true}}) : [];
  const orderIds = [...new Set([...attempts,...related,...historicalAttempts].map(x=>x.orderId))];
  const relatedOrders = orderIds.length ? await client.order.findMany({where:{id:{in:orderIds}},
    select:{id:true, number:true, status:true, reservationReleasedAt:true, paymentExpiresAt:true}}) : [];
  const safeOrders = orders.map(({customerId,...entry}) => ({...entry,guest:!customerId}));
  const report = {at:now, end, orders:safeOrders, attempts, refunds, events, related, relatedOrders, historicalAttempts};
  const file = path.join(run,'payment-cases.json');
  fs.writeFileSync(file+'.new', JSON.stringify(report,(_,v)=>typeof v==='bigint'?String(v):v,2)+'\n',{mode:0o600});
  fs.renameSync(file+'.new',file);
  console.log(JSON.stringify({at:now, end, pendingOrders:orders.length,
    activeGuests:safeOrders.filter(x=>x.guest && x.paymentExpiresAt>now).length,
    expiringOrders:orders.filter(x=>x.paymentExpiresAt<=end).length,
    activeAttempts:attempts.length, openRefunds:refunds.length, openEvents:events.length,
    historicalAttempts:historicalAttempts.length}));
  if (close && (orders.length || attempts.length || refunds.length || events.length)) {
    console.error('Cierre bloqueado por casos pendientes. Consultá payment-cases.json en privado.');
    process.exitCode = 2;
  }
})().catch(() => { console.error('Falló la lectura del corte.'); process.exitCode = 1; })
  .finally(() => client.$disconnect());
JS
  cat >"$RUN/provider-read.cjs" <<'PROVIDER'
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
(async () => {
  const run = process.argv[2];
  const id = fs.readFileSync(0,'utf8').trim();
  const data = JSON.parse(fs.readFileSync(path.join(run,'payment-cases.json'),'utf8'));
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(id) ||
      ![...data.attempts,...data.refunds,...data.events,...data.related].some(x=>x.providerResourceId===id) ||
      !process.env.MERCADO_PAGO_ACCESS_TOKEN) throw Error();
  const response = await fetch('https://api.mercadopago.com/v1/orders/'+id,{
    method:'GET', redirect:'error', signal:AbortSignal.timeout(10000),
    headers:{authorization:'Bearer '+process.env.MERCADO_PAGO_ACCESS_TOKEN}
  });
  if (!response.ok) {
    console.error('Consulta GET no concluyente. HTTP '+response.status);
    process.exitCode = 1;
    return;
  }
  const order = await response.json();
  if (order.id !== id || typeof order.status !== 'string') throw Error();
  const item = {at:new Date(),resourceId:id,status:order.status,statusDetail:order.status_detail,
    payments:order.transactions?.payments?.map(p=>({id:p.id,status:p.status,statusDetail:p.status_detail})),
    refunds:order.transactions?.refunds?.map(r=>({id:r.id,status:r.status}))};
  const leaf = 'provider-'+createHash('sha256').update(id).digest('hex').slice(0,16)+'.json';
  fs.writeFileSync(path.join(run,leaf),JSON.stringify(item,null,2)+'\n',{mode:0o600});
  console.log('Consulta de solo lectura guardada en el archivo privado '+leaf);
})().catch(() => { console.error('No se pudo cotejar ese recurso. Usá el panel de solo lectura.'); process.exitCode=1; });
PROVIDER
cat > "$RUN/indexes.mongosh.js" <<'JS'
try {
  const target = new Mongo(process.env.MONGODB_URI).getDB('lauril_ecommerce');
  const entries = target.getCollectionInfos().sort((a,b) => a.name.localeCompare(b.name));
  const result = {};
  for (const entry of entries) {
    if (entry.type !== 'collection' || entry.name.startsWith('system.')) continue;
    result[entry.name] = target.getCollection(entry.name).getIndexes()
      .map(({ ns, ...index }) => index).sort((a,b) => a.name.localeCompare(b.name));
  }
  print(EJSON.stringify(result, { relaxed: true }));
} catch {
  quit(2);
}
JS
cat > "$RUN/indexes.cjs" <<'JS'
const { spawnSync } = require('node:child_process');
const [shell, script] = process.argv.slice(2);
try {
  const result = spawnSync(shell, ['--nodb', '--quiet', '--file', script], {
    encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  });
  if (result.status !== 0) throw Error();
  const indexes = JSON.parse(result.stdout);
  if (!indexes || (!Array.isArray(indexes.orders) && typeof indexes.status !== 'string')) throw Error();
  console.log(JSON.stringify(indexes));
} catch {
  console.error('No se pudo inventariar los índices.');
  process.exitCode = 1;
}
JS
cat > "$RUN/check-permissions.cjs" <<'JS'
const { PrismaClient } = require(process.cwd() + '/src/generated/prisma/client');
const prisma = new PrismaClient();
(async () => {
  const allowed = ['admin.access', 'withdrawals.read', 'withdrawals.write'];
  for (const roleCode of ['ADMIN', 'WITHDRAWAL_OPERATOR']) {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const links = await prisma.rolePermission.findMany({ where: { roleId: role.id }, select: { permissionId: true } });
    const codes = (await prisma.permission.findMany({ where: { id: { in: links.map(link => link.permissionId) } },
      select: { code: true } })).map(permission => permission.code);
    if (!allowed.every(code => codes.includes(code)) ||
        (roleCode === 'WITHDRAWAL_OPERATOR' && codes.length !== allowed.length)) throw Error();
  }
  console.log('Permisos de arrepentimiento verificados.');
})().catch(() => { console.error('Permisos de arrepentimiento inesperados.'); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
JS
  cat >"$RUN/check-runtime.js" <<'RUNTIME'
try {
  const target = new Mongo(process.env.MONGODB_URI).getDB('lauril_ecommerce');
  const info = target.runCommand({connectionStatus: 1, showPrivileges: true}).authInfo;
  const [user] = info.authenticatedUsers, [role] = info.authenticatedUserRoles;
  const privileges = info.authenticatedUserPrivileges;
  if (info.authenticatedUsers.length !== 1 || user.user !== 'lauril_prod_runtime_v2' || user.db !== 'admin' ||
      info.authenticatedUserRoles.length !== 1 || role.role !== 'readWrite' || role.db !== 'lauril_ecommerce' ||
      !Array.isArray(privileges) || !privileges.length ||
      privileges.some(p => p.resource.db !== 'lauril_ecommerce' || p.resource.cluster || p.resource.anyResource) ||
      target.runCommand({find:'orders', limit:1, projection:{_id:1}}).ok !== 1) quit(2);
  print(JSON.stringify({status:'Runtime v2 autenticado. readWrite limitado y lectura correcta.'}));
} catch { quit(3); }
RUNTIME
  cat >"$RUN/check-atlas.js" <<'ATLAS'
try {
  const target = new Mongo(process.env.MONGODB_URI).getDB('lauril_ecommerce');
  const info = target.runCommand({connectionStatus: 1, showPrivileges: true}).authInfo;
  const expected = new Map();
  const add = (spaces, actions) => {
    for (const c of spaces) expected.set(c, [...(expected.get(c) ?? []), ...actions].sort());
  };
  add([''], ['listCollections', 'listIndexes']);
  add(['withdrawal_requests','withdrawal_activities'], ['createCollection','createIndex']);
  add(['product_variants','customer_addresses','carts','orders','payment_attempts','payment_refunds','inventory_movements'], ['createIndex']);
  add(['sequences','permissions'], ['find','insert','update']);
  add(['roles','role_permissions'], ['find','insert']);
  add(['orders','payment_attempts','payment_refunds','payment_events'], ['find']);
  const [u] = info.authenticatedUsers, [r] = info.authenticatedUserRoles;
  if (info.authenticatedUsers.length !== 1 || u.user !== 'lauril_prod_maintenance' || u.db !== 'admin' ||
      info.authenticatedUserRoles.length !== 1 || r.role !== 'lauril_prod_maintenance_additive') quit(2);
  const seen = new Map();
  for (const {resource, actions} of info.authenticatedUserPrivileges) {
    if (resource.db !== 'lauril_ecommerce' || typeof resource.collection !== 'string' ||
        Object.keys(resource).some(k => !['db','collection'].includes(k)) ||
        !expected.has(resource.collection)) quit(3);
    seen.set(resource.collection, [...new Set([...(seen.get(resource.collection) ?? []), ...actions])].sort());
  }
  for (const [key, value] of expected)
    if (JSON.stringify(seen.get(key)) !== JSON.stringify(value)) quit(4);
  if (target.runCommand({find:'orders', limit:1, projection:{_id:1}}).ok !== 1) quit(5);
  print(JSON.stringify({status:'Identidad, rol y privilegios efectivos exactos. Lectura correcta.'}));
} catch { quit(5); }
ATLAS
}

runtime_read() {
  run_env "$1" "$REL" "$RUN/indexes.cjs" "$MONGOSH" "$RUN/check-runtime.js"
}

configure_runtime() {
  local pending="$RUN/runtime.candidate.env"
  if test -s "$RUN/runtime.env" && runtime_read "$RUN/runtime.env"; then return; fi
  while true; do
    if private_env "$pending" lauril_prod_runtime_v2 && runtime_read "$pending"; then
      mv -T "$pending" "$RUN/runtime.env"
      return
    fi
    rm -f -- "$pending" "$pending.new"
    printf 'Runtime v2 no verificado. Ingresá la URI correcta o salí con Ctrl+C.\n' >&2
    confirm 'REINTENTAR URI V2' || return 1
  done
}

compare() {
  python3 - "$@" <<'INDEX'
import json, sys
from pathlib import Path
mode, old, new = sys.argv[1:]
def load(file):
    result = {}
    for coll, indexes in json.loads(Path(file).read_text()).items():
        result[coll] = {i['name']: (list(i['key'].items()), {k: v for k,v in i.items() if k != 'key'}) for i in indexes}
    return result
a, b = load(old), load(new)
if mode == 'before':
    for name in sorted(set(a) | set(b)):
        if a.get(name) != b.get(name): print('Deriva de índices:', name)
    if a != b: sys.exit(2)
else:
    expected = {
        'withdrawal_requests': {('_id',): False, ('request_key',): True, ('code',): True,
            ('created_at',): False, ('status','created_at'): False, ('order_number',): False},
        'withdrawal_activities': {('_id',): False, ('request_id','created_at'): False},
    }
    if set(b) - set(a) != set(expected) or any(b.get(k) != v for k,v in a.items()):
        sys.exit('Cambió el inventario base o el conjunto de colecciones nuevas.')
    for collection, specs in expected.items():
        actual = {}
        for keys, options in b[collection].values():
            if any(direction != 1 for _, direction in keys):
                sys.exit('Dirección de índice no prevista.')
            actual[tuple(k for k,_ in keys)] = bool(options.get('unique', False))
        if len(b[collection]) != len(specs) or actual != specs:
            sys.exit('Índices de arrepentimientos inesperados.')
print('Inventario conforme:', mode)
INDEX
}

make_nginx() {
  python3 - "$VHOST" "$PAUSE" "$RESTRICTED" "$AUTH" "$RUN/upload-alias" <<'NGINX'
import re, sys
from pathlib import Path
src, pause, normal, auth, alias_file = map(Path, sys.argv[1:])
s = src.read_text()
lex = re.compile(r"""#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[{};]|[^\s{};#"']+""")
stack, blocks, words = [], [], []
for m in lex.finditer(s):
    x = m.group()
    if x.startswith('#'):
        continue
    if x == '{':
        stack.append((words, m, []))
        words = []
    elif x == '}':
        head, brace, directives = stack.pop()
        blocks.append((head, brace, m, directives, stack[-1][1] if stack else None))
        words = []
    elif x == ';':
        if stack: stack[-1][2].append(words)
        words = []
    else:
        words.append(x)
if stack: sys.exit('Contexto Nginx desconocido.')
target = [b for b in blocks if b[0] == ['server'] and ['server_name','tecnoclean.shop'] in b[3] and
          any(d[0] == 'listen' and d[1].split(':')[-1] == '443' for d in b[3] if len(d)>1)]
if len(target)!=1: sys.exit('Vhost HTTPS ambiguo.')
_, left, right, direct, _ = target[0]
children = [b for b in blocks if b[4] is left]
if {tuple(b[0]) for b in children} != {('location','/'),('location','/uploads/')} or len(children)!=2:
    sys.exit('Las ubicaciones difieren del inventario aprobado.')
root = next(b for b in children if b[0]==['location','/'])
uploads = next(b for b in children if b[0]==['location','/uploads/'])
aliases = [d[1] for d in uploads[3] if len(d)==2 and d[0]=='alias']
if len(aliases)!=1 or not re.fullmatch(r'/[A-Za-z0-9_./-]+/', aliases[0]):
    sys.exit('Alias de archivos persistentes inesperado.')
if not any(d in (['proxy_pass','http://127.0.0.1:3001'], ['proxy_pass','http://127.0.0.1:3001/']) for d in root[3]) or any(b[4] is root[1] for b in blocks):
    sys.exit('Upstream inesperado.')
safe = {'proxy_pass','proxy_http_version','proxy_set_header','proxy_read_timeout','proxy_send_timeout',
        'proxy_connect_timeout','proxy_buffering','proxy_request_buffering','proxy_redirect','proxy_pass_request_headers'}
if any(not d or d[0] not in safe for d in root[3]):
    sys.exit('La ruta raíz tiene directivas que requieren cotejo privado.')
guarded = {'auth_basic','auth_basic_user_file','return','rewrite','satisfy','auth_request',
           'allow','deny','error_page','include'}
certbot = '/etc/letsencrypt/options-ssl-nginx.conf'
tls_directives = {'ssl_session_cache','ssl_session_timeout','ssl_session_tickets',
                  'ssl_protocols','ssl_prefer_server_ciphers','ssl_ciphers'}
def certbot_tls_only():
    try:
        source = Path(certbot).read_text()
    except (OSError, UnicodeError):
        return False
    pending = []
    seen = False
    for token in lex.findall(source):
        if token.startswith('#'):
            continue
        if token in ('{','}'):
            return False
        if token == ';':
            if len(pending) < 2 or pending[0] not in tls_directives:
                return False
            seen = True
            pending = []
        else:
            pending.append(token)
    return seen and not pending

blocked = []
for context, rules in [('servidor HTTPS', direct), ('location /uploads/', uploads[3])]:
    for d in rules:
        if not d or d[0] not in guarded:
            continue
        if (context == 'servidor HTTPS' and len(d) == 2 and d[0] == 'include' and
            d[1].strip("\"'") == certbot):
            if certbot_tls_only():
                print('Causa de la guarda anterior: include ' + certbot + ' (solo TLS; se conserva).')
                continue
            blocked.append(context + ': include de Certbot no comprobado como solo TLS')
        else:
            blocked.append(context + ': ' + d[0])
if blocked:
    sys.exit('Barrera o reglas de acceso preexistentes: ' + '; '.join(blocked))
proxy = re.sub(r'(proxy_pass\s+http://127\.0\.0\.1:3001)/(?=\s*;)', r'\1', s[root[1].end():root[2].start()])
hook = '\n    location = /api/payments/mercado-pago/webhook {\n        auth_basic off;\n        proxy_cache off;\n        proxy_intercept_errors off;\n' + proxy + '    }\n'
pause.write_text(s[:left.end()] + '\n    return 503;\n' + s[left.end():])
normal.write_text(s[:left.end()] + f'\n    auth_basic "Lauril restringido";\n    auth_basic_user_file {auth};\n' +
                  s[left.end():right.start()] + hook + s[right.start():])
alias_file.write_text(aliases[0] + '\n')
NGINX
  local pass again
  if test ! -s "$RUN/basic-auth"; then
    printf 'Contraseña de lauril-operator (mínimo 16, oculta): ' >/dev/tty
    IFS= read -rs pass </dev/tty
    printf '\nRepetí la contraseña: ' >/dev/tty
    IFS= read -rs again </dev/tty
    printf '\n' >/dev/tty
    test "$pass" = "$again"
    test "${#pass}" -ge 16
    (printf 'lauril-operator:'; printf '%s\n' "$pass" | openssl passwd -apr1 -stdin) >"$RUN/basic-auth.new"
    mv -T "$RUN/basic-auth.new" "$RUN/basic-auth"
  fi
}

verify_storage() {
  cat >"$RUN/storage-check.cjs" <<'STORAGE'
const fs = require('node:fs');
const path = require('node:path');
const [old, rel, run, mode] = process.argv.slice(2);
const parse = require(path.join(rel, 'node_modules/dotenv')).parse;
const keys = ['OBJECT_STORAGE_DRIVER','LOCAL_UPLOAD_ROOT'];
try {
  const previous = parse(fs.readFileSync(path.join(run,'previous.env')));
  for (const dir of [old, rel]) for (const name of ['.env.local','.env.production','.env.production.local', ...(dir === rel ? ['.env'] : [])]) {
    const file = path.join(dir, name);
    if (fs.existsSync(file) && keys.some(k => k in parse(fs.readFileSync(file)))) throw Error();
  }
  if (mode === 'prepare') {
    const apps = JSON.parse(fs.readFileSync(0,'utf8')).filter(app => app.name === 'lauril-ecommerce');
    if (apps.length !== 1) throw Error();
    for (const source of [apps[0].pm2_env, apps[0].pm2_env.env ?? {}])
      if (keys.some(k => k in source && source[k] !== previous[k])) throw Error();
  }
  if ((previous.OBJECT_STORAGE_DRIVER?.trim() || 'local') !== 'local') throw Error();
  const root = fs.realpathSync(path.resolve(old, previous.LOCAL_UPLOAD_ROOT?.trim() || 'public/uploads'));
  const alias = fs.realpathSync(fs.readFileSync(path.join(run,'upload-alias'),'utf8').trim());
  if (root !== alias || !/^\/[A-Za-z0-9_./-]+$/.test(root) || !fs.statSync(root).isDirectory() ||
      !fs.statSync(path.join(root,'catalog')).isDirectory()) throw Error();
  const file = path.join(run,'runtime.env');
  const content = fs.readFileSync(file,'utf8');
  const runtime = parse(content);
  if ((runtime.OBJECT_STORAGE_DRIVER?.trim() || 'local') !== 'local') throw Error();
  if (mode === 'prepare' && runtime.LOCAL_UPLOAD_ROOT !== root) {
    const line = /^[ \t]*(?:export[ \t]+)?LOCAL_UPLOAD_ROOT[ \t]*=[^\r\n]*$/gm;
    const count = [...content.matchAll(line)].length;
    if (count > 1) throw Error();
    const setting = "LOCAL_UPLOAD_ROOT='" + root + "'";
    const next = count === 1 ? content.replace(line, () => setting) : content + '\n' + setting + '\n';
    const parsed = parse(next);
    if (JSON.stringify(Object.entries(parsed).sort()) !==
        JSON.stringify(Object.entries({...runtime, LOCAL_UPLOAD_ROOT:root}).sort())) throw Error();
    fs.writeFileSync(file+'.storage-new',next,{mode:0o600,flag:'wx'});
    fs.renameSync(file+'.storage-new',file);
  } else if (runtime.LOCAL_UPLOAD_ROOT !== root) throw Error();
  console.log('Almacenamiento local y alias conservan el mismo directorio persistente.');
} catch {
  console.error('No se pudo confirmar la continuidad del almacenamiento. Revisar las rutas en privado.');
  process.exitCode = 1;
}
STORAGE
  if test "$1" = prepare; then
    pm_id jlist | "$NODE" "$RUN/storage-check.cjs" "$OLD" "$REL" "$RUN" "$1"
  else
    "$NODE" "$RUN/storage-check.cjs" "$OLD" "$REL" "$RUN" "$1"
  fi
}

prepare() {
  expect ''
  sha256sum --status -c "$RUN/mp-proof.sha256"
  boot_matches "$RUN/mp-proof.boot-id"
  sha256sum --status -c "$RUN/release-build.sha256"
  sha256sum --status -c "$RUN/rollback.sha256"
  cmp -s "$OLD/.env" "$RUN/previous.env"
  printf '%s  %s\n' 8386da38f3ad94f6376d6711c303524aa9302517fd38ec9e10483810059ddaca "$RUN/indexes-runbook-baseline.json" | sha256sum --status -c
  write_helpers
  configure_runtime
  if test ! -s "$RUN/maintenance.env"; then private_env "$RUN/maintenance.env" lauril_prod_maintenance; fi
  if ! atlas_read; then
    mv -T "$RUN/maintenance.env" "$RUN/maintenance.rejected.env"
    printf 'Atlas no confirmó el usuario y sus privilegios efectivos exactos.\n' >&2
    exit 1
  fi
  indexes >"$RUN/indexes.prepare.json"
  compare before "$RUN/indexes-runbook-baseline.json" "$RUN/indexes.prepare.json"
  prepare_nginx
}
prepare_nginx() {
  expect ''
  boot_matches "$RUN/mp-proof.boot-id"
  local artifact candidate
  for artifact in runtime.env indexes.prepare.json; do
    if ! test -s "$RUN/$artifact"; then
      printf 'No se puede retomar prepare: falta o está vacío %s.\n' "$artifact" >&2
      return 1
    fi
  done
  if ! test -s "$RUN/payment-cut.cjs"; then
    printf '%s\n' 'Regenerando los auxiliares privados de lectura.'
    write_helpers
  fi
  if ! test -s "$RUN/maintenance.env"; then
    candidate=$(mktemp "$RUN/.maintenance-resume.XXXXXXXX")
    if private_env "$candidate" lauril_prod_maintenance && atlas_read "$candidate"; then
      mv -T "$candidate" "$RUN/maintenance.env"
    else
      rm -f -- "$candidate" "$candidate.new"
      printf '%s\n' 'No se pudo recuperar maintenance.env. Verificá en Atlas que el usuario temporal siga vigente y que la URI sea correcta.' >&2
      return 1
    fi
  fi
  make_nginx
  verify_storage prepare
  install -m 600 "$VHOST" "$RUN/nginx-original"
  payment_read
  mark prepared
}
stop_timers() {
  local job deadline=$((SECONDS + 1800))
  systemctl disable --now "$EXP.timer" "$REC.timer" || return 1
  for job in "$EXP" "$REC"; do
    while test "$(systemctl show "$job.service" -p ActiveState --value)" != inactive; do
      test "$(systemctl show "$job.service" -p ActiveState --value)" != failed || return 1
      test "$SECONDS" -lt "$deadline" || return 1
      sleep 3 || return 1
    done
    flock -n "/run/$job.lock" true || return 1
  done
}
drain_workers() {
  local fallback=$1 verify=${2:-} master pid ppid workers deadline=$((SECONDS + 180))
  master=$(systemctl show nginx -p MainPID --value) || return 1
  test "$master" -gt 1 || return 1
  workers=$(ps -eo pid=,ppid=,args= | awk -v m="$master" '$2==m && $3=="nginx:" && $4=="worker" {print $1}') || return 1
  nginx_file "$PAUSE" "$fallback" || return 1
  if [[ -n "$verify" ]]; then
    "$verify" || return 1
  else
    test "$(code -X POST "$SITE$HOOK")" = 503 || return 1
    test "$(code "$SITE/productos")" = 503 || return 1
  fi
  while IFS= read -r pid; do
    [[ -n "$pid" ]] || continue
    while ppid=$(ps -o ppid= -p "$pid") && test "${ppid// /}" = "$master"; do
      if [[ "$SECONDS" -ge "$deadline" ]]; then
        printf "%s\n" "Se agotó la espera de drenaje de los trabajadores de Nginx." >&2
        return 1
      fi
      sleep 2 || return 1
    done
  done <<<"$workers"
}

install_cut_auth() {
  local master group
  local -a users
  if test -e "$AUTH"; then cmp -s "$RUN/basic-auth" "$AUTH"; return; fi
  master=$(systemctl show nginx -p MainPID --value)
  mapfile -t users < <(ps -eo euser=,ppid=,args= | awk -v m="$master" '$2==m && $3=="nginx:" && $4=="worker" {print $1}' | sort -u)
  test "${#users[@]}" = 1
  group=$(id -gn "${users[0]}")
  install -m 640 -o root -g "$group" "$RUN/basic-auth" "$AUTH"
}

issue_a1_ticket() {
  assert_paused
  date -u +%FT%TZ >"$RUN/drained-at"
  run_env "${RUNTIME_RUN:-$RUN}/runtime.env" "$REL" -e '
    const fs=require("node:fs"), {createHash,randomUUID}=require("node:crypto");
    const dir=process.argv[1], db="lauril_ecommerce";
    const uri=new URL(process.env.MONGODB_URI);
    if (uri.protocol!=="mongodb+srv:" || uri.pathname!=="/"+db || !uri.hostname.endsWith(".mongodb.net")) process.exit(1);
    const digest=createHash("sha256").update(uri.hostname.toLowerCase()+"/"+db).digest("hex");
    fs.writeFileSync(dir+"/a1-ticket.json.new",JSON.stringify({
      nonce:randomUUID(), sourceSha256:digest, database:db,
      drainedAt:fs.readFileSync(dir+"/drained-at","utf8").trim(),
      bootId:fs.readFileSync(dir+"/cut-boot-id","utf8").trim()
    })+"\n",{mode:0o600});
    fs.renameSync(dir+"/a1-ticket.json.new",dir+"/a1-ticket.json");
  ' "$RUN"
  mark drained
  if [[ "${1:-}" != local ]]; then
    printf '%s\n' 'Descargá a1-ticket.json y ejecutá el bloque A1 ligado a esta ventana.'
  fi
}

cut() {
  expect prepared
  cmp -s "$RUN/nginx-original" "$VHOST"
  boot_matches "$RUN/mp-proof.boot-id"
  sha256sum --status -c "$RUN/mp-proof.sha256"
  test ! -e "$AUTH"
  test ! -e "/etc/systemd/system/$RELAY"
  for job in "$EXP" "$REC"; do
    systemctl is-enabled --quiet "$job.timer"
    test ! -e "/etc/systemd/system/$job.service.d/90-lauril-release.conf"
  done
  confirm 'AUTORIZO CORTE'
  mark sealing
  arm_fence
  cat /proc/sys/kernel/random/boot_id >"$RUN/cut-boot-id"
  date -u +%FT%TZ >"$RUN/cut-started"
  mark cutting
  install_cut_auth
  drain_workers "$RUN/nginx-original"
  stop_timers
  stop_lauril
  assert_paused
  payment_read
  printf '%s\n' 'Cotejá los casos vigentes por panel/GET y confirmá el drenaje de los demás escritores.'
  confirm 'PAGOS Y ESCRITORES REVISADOS'
  issue_a1_ticket
}

verify_a1() {
  python3 - "$RUN/a1-window-result.json" "$RUN/a1-ticket.json" "$RUN/cut-boot-id" <<'A1'
import json, re, sys
from pathlib import Path
from datetime import datetime, timezone
proof = json.loads(Path(sys.argv[1]).read_text())
ticket = json.loads(Path(sys.argv[2]).read_text())
r = proof['result']
parse = lambda t: datetime.fromisoformat(t.replace('Z', '+00:00'))
matches = (proof.get('nonce') == ticket.get('nonce') and
    proof.get('sourceSha256') == ticket.get('sourceSha256') and
    proof.get('database') == ticket.get('database') == 'lauril_ecommerce' and
    ticket.get('bootId') == Path(sys.argv[3]).read_text().strip())
if not (matches and (r.get('stage'),r.get('result')) in {('integrity_verified','restore_pending'),('restore_verified','complete')} and
        r.get('sourceStable') is True and isinstance(r.get('bytes'),int) and r['bytes'] > 0 and
        re.fullmatch(r'[0-9a-fA-F]{64}',r.get('sha256','')) and
        re.fullmatch(r'lauril/mongodb/[0-9TZ-]+-[0-9a-f-]{36}\.archive\.gz',r.get('key','')) and
        parse(ticket['drainedAt']) <= parse(r['startedAt']) <= parse(r['finishedAt']) <= datetime.now(timezone.utc)):
    sys.exit('A1 no acredita la base, el origen y el corte de esta ventana.')
print('A1 de la base y del corte vigentes, verificado.')
A1
}

apply_db() {
  expect drained
  assert_paused
  verify_a1
  indexes >"$RUN/indexes.before.json"
  compare before "$RUN/indexes-runbook-baseline.json" "$RUN/indexes.before.json"
  confirm 'AUTORIZO ESCRITURAS ATLAS'
  assert_paused
  atlas_read
  mark applying
  run_env "$RUN/maintenance.env" "$REL" "$NPM" run db:push >"$RUN/db-push.log" 2>&1
  same_boot
  indexes >"$RUN/indexes.after.json"
  compare after "$RUN/indexes.before.json" "$RUN/indexes.after.json"
  run_env "$RUN/maintenance.env" "$REL" "$NPM" run db:sync:withdrawal-permissions >"$RUN/permissions.log" 2>&1
  same_boot
  mark migrated
}

recover_cut() {
  local previous fallback
  previous=$(state)
  case "$previous" in sealing|cutting|drained|applying|migrated|activating|recovery-partial) ;; *) return 1 ;; esac
  confirm 'AUTORIZO RECUPERAR PAUSA'
  arm_fence
  install_cut_auth
  fallback="$RUN/nginx-original"
  if cmp -s "$PAUSE" "$VHOST" || cmp -s "$RESTRICTED" "$VHOST"; then fallback="$VHOST"; fi
  install -m 600 "$fallback" "$RUN/nginx-recovery-fallback"
  drain_workers "$RUN/nginx-recovery-fallback"
  stop_timers
  stop_lauril
  cat /proc/sys/kernel/random/boot_id >"$RUN/cut-boot-id"
  if test ! -f "$RUN/cut-started"; then date -u +%FT%TZ >"$RUN/cut-started"; fi
  assert_paused
  case "$previous" in
    applying|recovery-partial)
      mark recovery-partial
      printf '%s\n' 'DDL de resultado incierto. Conservar pausa. Revisar inventario y logs; apply queda bloqueado.'
      ;;
    migrated|activating)
      mark recovery-partial
      indexes >"$RUN/indexes.recovered.json"
      compare after "$RUN/indexes.before.json" "$RUN/indexes.recovered.json"
      run_env "$RUN/runtime.env" "$REL" --import tsx "$RUN/check-permissions.cjs"
      mark migrated
      printf '%s\n' 'Esquema y permisos comprobados por lectura. Podés retomar activate.'
      ;;
    *)
      mark cutting
      payment_read
      confirm 'PAGOS Y ESCRITORES REVISADOS'
      issue_a1_ticket
      ;;
  esac
}

verify_db() {
  run_env "${RUNTIME_RUN:-$RUN}/runtime.env" "$1" "$NPM" run db:verify >"$RUN/$2-db-verify.log" 2>&1
}
check_financial_network() {
  local unit denied
  for unit in pm2-root.service "$EXP.service" "$REC.service" system.slice -.slice; do
    denied=$(systemctl show -p IPAddressDeny --value -- "$unit") || return 1
    if [[ -n "$denied" ]]; then
      printf 'Hay una restricción IP adicional en %s; revisar antes de habilitar pagos.\n' "$unit" >&2
      return 1
    fi
  done
}
guarded_app_pid() {
  local port=$1 name=$2 dir=$3 listeners pid
  listeners=$(ss -Hlnpt "sport = :$port") || return 1
  pid=$(awk '{
    while (match($0, /pid=[0-9]+/)) {
      pid = substr($0, RSTART+4, RLENGTH-4)
      if (!seen[pid]++) print pid
      $0 = substr($0, RSTART+RLENGTH)
    }
  }' <<<"$listeners") || return 1
  [[ "$pid" =~ ^[0-9]+$ ]] || { printf 'PID ausente o ambiguo en %s.\n' "$port" >&2; return 1; }
  test "$(readlink -f "/proc/$pid/exe")" = "$NODE" ||
    { printf '%s\n' 'El listener no usa el Node esperado.' >&2; return 1; }
  test "$(readlink -f "/proc/$pid/cwd")" = "$(readlink -f "$dir")" ||
    { printf '%s\n' 'El listener no usa el directorio esperado.' >&2; return 1; }
  if [[ "${FINANCIAL_MODE:-restricted}" = restricted ]]; then
    grep -Eq "/lauril-financial-$name-[a-f0-9]{12}\.scope$" "/proc/$pid/cgroup" ||
      { printf '%s\n' 'El listener no está en el scope financiero esperado.' >&2; return 1; }
  else
    ! grep -Eq '/lauril-financial-(app|probe|expire|reconcile)-[a-f0-9]{12}\.scope$' "/proc/$pid/cgroup" ||
      { printf '%s\n' 'El listener aún está bajo el scope financiero.' >&2; return 1; }
    grep -Eq '^[0-9]+:[^:]*:/system\.slice/pm2-root\.service$' "/proc/$pid/cgroup" ||
      { printf '%s\n' 'El listener no pertenece al servicio PM2 esperado.' >&2; return 1; }
    grep -zFxq -- 'LAURIL_FINANCIAL_GUARD=/root/lauril-releases/deploy/pending' "/proc/$pid/environ" ||
      { printf '%s\n' 'El listener no tiene la guarda financiera.' >&2; return 1; }
  fi
  grep -zFxq -- "DOTENV_CONFIG_PATH=${RUNTIME_RUN:-$RUN}/runtime.env" "/proc/$pid/environ" ||
    { printf '%s\n' 'El listener no usa el entorno privado esperado.' >&2; return 1; }
  printf '%s\n' "$pid"
}
wait_guarded_app() {
  local port=$1 name=$2 dir=$3 deadline=$((SECONDS + 35))
  local log="$RUN/$name.pid-check.log"
  printf '%s\n' 'El health no llegó a responder.' >"$log"
  while test "$SECONDS" -lt "$deadline"; do
    if curl -fsS --max-time 2 "http://127.0.0.1:$port/api/health" >/dev/null 2>&1 &&
       guarded_app_pid "$port" "$name" "$dir" >/dev/null 2>"$log"; then
      return 0
    fi
    sleep 1
  done
  cat "$log" >&2
  return 1
}
write_jobs() {
  local dir=$1 config=$2 job script entry target stage scope_name
  for job in "$EXP" "$REC"; do
    case "$job" in
      "$EXP") script=expire-pending-orders.ts; scope_name=expire ;;
      "$REC") script=reconcile-payments.ts; scope_name=reconcile ;;
    esac
    entry="$dir/scripts/$script"
    # El conciliador compara import.meta.url con la ruta recibida en argv.
    if test "$job" = "$REC"; then entry=$(realpath -e -- "$entry") || return 1; fi
    target="/etc/systemd/system/$job.service.d"
    install -d -m 755 "$target" || return 1
    stage=$(mktemp "$target/.lauril.XXXXXXXX") || return 1
    local command
    if [[ "${FINANCIAL_MODE:-restricted}" = restricted ]]; then
      command="/usr/bin/python3 ${RUNTIME_RUN:-$RUN}/mp-scope.py $scope_name ${RUNTIME_RUN:-$RUN}/mp-allow.txt -- $NODE --require ${RUNTIME_RUN:-$RUN}/mp-read-only.cjs"
    else
      command="/usr/bin/bash $FINANCIAL_LAUNCHER __guarded-job $NODE"
    fi
    cat > "$stage" <<EOF || return 1
[Service]
WorkingDirectory=$dir
ExecStart=
ExecStart=/usr/bin/flock -n -E 75 /run/$job.lock /usr/bin/env -i HOME=/root PATH=$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH=$config $command --require $dir/node_modules/dotenv/config.js --import tsx $entry
EOF
    chmod 644 "$stage" && mv -T "$stage" "$target/90-lauril-release.conf" || return 1
  done
  systemctl daemon-reload
}
financial_guard_compatible() {
  git -C "$1" grep -q isFinancialWindowPending HEAD -- src/app/api/payments/mercado-pago/webhook/route.ts || return 1
  git -C "$1" grep -q isFinancialWindowPending HEAD -- src/modules/payments/infrastructure/mercado-pago-orders-gateway.ts || return 1
}
start_app() {
  local dir=$1 config=$2 count
  count=$(pm_id jlist | "$NODE" -e 'const apps=JSON.parse(require("node:fs").readFileSync(0,"utf8")); const found=apps.filter(app=>app.name===process.argv[1]); if(found.some(app=>app.pm2_env.status!=="stopped")) process.exit(1); console.log(found.length)' "$APP") || return 1
  case "$count" in
    0) ;;
    1) pm_id delete "$APP" >"$RUN/pm2-delete.log" 2>&1 || return 1 ;;
    *) return 1 ;;
  esac
  if [[ "${FINANCIAL_MODE:-restricted}" = normal ]]; then
    local permit
    [[ "$FINANCIAL_LAUNCHER" =~ ^/root/lauril-cli/versions/[0-9a-f]{40}/scripts/lauril$ ]] || return 1
    [[ -f "$FINANCIAL_LAUNCHER" && -x "$FINANCIAL_LAUNCHER" && ! -L "$FINANCIAL_LAUNCHER" ]] || return 1
    financial_guard_compatible "$dir" || return 1
    permit=$(mktemp "$RUN/app.XXXXXXXX") || return 1
    printf '%s %s %s\n' "$(cat /proc/sys/kernel/random/boot_id)" "$$" "$(awk '{print $22}' "/proc/$$/stat")" >"$permit"
    env -i HOME=/root PM2_HOME="$PMROOT" PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" \
      NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH="$config" LAURIL_FINANCIAL_GUARD="$CONTROL/pending" \
      "$PM2" start /usr/bin/bash --name "$APP" --cwd "$dir" --interpreter none --kill-timeout 15000 \
        -- "$FINANCIAL_LAUNCHER" __guarded-app "$permit" "$NODE" --require "$dir/node_modules/dotenv/config.js" "$dir/node_modules/next/dist/bin/next" \
        start --hostname 127.0.0.1 --port "$PORT" >"$RUN/pm2-start.log" 2>&1
    return
  fi
  env -i HOME=/root PM2_HOME="$PMROOT" PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" \
    NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH="$config" \
    "$PM2" start "${RUNTIME_RUN:-$RUN}/mp-scope.py" --name "$APP" --cwd "$dir" --interpreter /usr/bin/python3 --kill-timeout 15000 \
      -- app "${RUNTIME_RUN:-$RUN}/mp-allow.txt" -- "$NODE" --require "${RUNTIME_RUN:-$RUN}/mp-read-only.cjs" \
      --require "$dir/node_modules/dotenv/config.js" "$dir/node_modules/next/dist/bin/next" \
      start --hostname 127.0.0.1 --port "$PORT" >"$RUN/pm2-start.log" 2>&1
}
wait_relay() {
  local attempt
  for attempt in {1..20}; do
    if systemctl is-active --quiet "$RELAY" &&
       test "$(code http://127.0.0.1:43101/v1/orders/SYNTH_PROBE 2>/dev/null || true)" = 401; then
      return 0
    fi
    sleep 1
  done
  printf '%s\n' 'El relay no alcanzó el estado de lectura esperado.' >&2
  return 1
}
start_relay() {
  local unit="/etc/systemd/system/$RELAY"
  sha256sum --status -c "$RUN/mp-proof.sha256"
  if test ! -e "$unit"; then
    cat >"$RUN/relay.unit" <<EOF
[Unit]
Description=Lauril temporary read-only Orders relay
After=network-online.target
Wants=network-online.target
[Service]
ExecStart=$NODE $RUN/mp-read-only.cjs
Restart=on-failure
[Install]
WantedBy=multi-user.target
EOF
    install -m 644 "$RUN/relay.unit" "$unit"
    systemctl daemon-reload
  fi
  cmp -s "$RUN/relay.unit" "$unit"
  systemctl enable --now "$RELAY"
  wait_relay
}
probe_rollback() {
PROBE_PORT=43001
test "$PROBE_PORT" != "$PORT"
test -z "$(ss -Hln "sport = :$PROBE_PORT")"
(
  cd "$OLD"
  exec env -i HOME=/root PATH="$NODE_HOME/bin:/usr/local/bin:/usr/bin:/bin" \
    NODE_ENV=production DOTENV_CONFIG_QUIET=true DOTENV_CONFIG_PATH="${RUNTIME_RUN:-$RUN}/runtime.env" \
    /usr/bin/python3 "${RUNTIME_RUN:-$RUN}/mp-scope.py" probe "${RUNTIME_RUN:-$RUN}/mp-allow.txt" -- \
    "$NODE" --require "${RUNTIME_RUN:-$RUN}/mp-read-only.cjs" --require "$OLD/node_modules/dotenv/config.js" \
    "$OLD/node_modules/next/dist/bin/next" start --hostname 127.0.0.1 --port "$PROBE_PORT"
) >"$RUN/rollback-start.log" 2>&1 &
probe=$!
if ! wait_guarded_app "$PROBE_PORT" probe "$OLD"; then
  kill "$probe" 2>/dev/null || true
  wait "$probe" 2>/dev/null || true
  printf '%s\n' 'Falló el arranque anterior con el entorno restringido.' >&2
  exit 1
fi
kill "$probe"
wait "$probe" 2>/dev/null || true
test -z "$(ss -Hln "sport = :$PROBE_PORT")"
}
persist_app() {
  local dir=$1
  cat >"$RUN/persist-pm2.py" <<'PERSIST'
import json, os, stat, sys, tempfile
from pathlib import Path
run, pm, node, cwd, port, financial_mode, launcher, window = sys.argv[1:]
app = 'lauril-ecommerce'
data = json.load(sys.stdin)
rows = [r for r in data if r.get('name') == app]
if len(rows) != 1: sys.exit('Entrada PM2 de Lauril ambigua.')
live = rows[0]['pm2_env']
env = live.get('env',{})
args = [*live.get('args', [])]
expected = ['app',run+'/mp-allow.txt','--',node,'--require',run+'/mp-read-only.cjs',
            '--require',cwd+'/node_modules/dotenv/config.js',cwd+'/node_modules/next/dist/bin/next',
            'start','--hostname','127.0.0.1','--port',port]
executable, interpreter = run+'/mp-scope.py', '/usr/bin/python3'
if financial_mode == 'normal':
    if env.get('LAURIL_FINANCIAL_GUARD') != '/root/lauril-releases/deploy/pending' or live.get('LAURIL_FINANCIAL_GUARD', env.get('LAURIL_FINANCIAL_GUARD')) != env.get('LAURIL_FINANCIAL_GUARD'):
        sys.exit('Falta la guarda financiera de la aplicación.')
    permit = args[2] if len(args) > 2 else ''
    if not permit.startswith(window+'/app.') or '/' in permit[len(window)+1:] or os.path.lexists(permit):
        sys.exit('Permiso de arranque no consumido o inválido.')
    expected = [launcher, '__guarded-app', permit, node, '--require',cwd+'/node_modules/dotenv/config.js',cwd+'/node_modules/next/dist/bin/next',
                'start','--hostname','127.0.0.1','--port',port]
    executable, interpreter = '/usr/bin/bash', 'none'
elif financial_mode != 'restricted': sys.exit('Modo financiero inválido.')
if (live.get('name')!=app or args != expected or live.get('status')!='online' or live.get('pmx_module') or
    live.get('pm_cwd')!=cwd or live.get('exec_mode')!='fork_mode' or
    live.get('pm_exec_path')!=executable or live.get('exec_interpreter')!=interpreter or
    env.get('DOTENV_CONFIG_PATH')!=run+'/runtime.env' or any(k in env or k in live for k in
      ('MONGODB_URI','MERCADO_PAGO_ENABLED','MERCADO_PAGO_ACCESS_TOKEN','MERCADO_PAGO_WEBHOOK_SECRET','NODE_OPTIONS'))):
    sys.exit('Definición persistible de Lauril no conforme.')
for k in ('instances','pm_id','prev_restart_delay','_tree_pids'):
    live.pop(k,None)
paths = [Path(pm)/name for name in ('dump.pm2.bak','dump.pm2')]
plans = []
for p in paths:
    if p.is_symlink(): sys.exit('Dump inesperado.')
    original = p.read_bytes()
    saved = json.loads(original)
    if not isinstance(saved,list) or len([r for r in saved if r.get('name')==app]) > 1:
        sys.exit('Formato o entrada Lauril no reconocidos en el dump.')
    edited = [r for r in saved if r.get('name')!=app] + [live]
    plans.append((p,original,saved,edited))
for p, original, saved, edited in plans:
    if p.read_bytes()!=original: sys.exit('El dump cambió en paralelo.')
    current = p.stat()
    fd, temporary = tempfile.mkstemp(prefix='.lauril-dump.',dir=p.parent)
    with os.fdopen(fd,'w') as f:
        os.fchown(f.fileno(),current.st_uid,current.st_gid)
        os.fchmod(f.fileno(),stat.S_IMODE(current.st_mode))
        json.dump(edited,f,indent=2)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temporary,p)
    fd = os.open(p.parent,os.O_RDONLY|os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)
    verified=json.loads(p.read_bytes())
    if (verified!=edited or [r for r in verified if r.get('name')!=app] != [r for r in saved if r.get('name')!=app]):
        sys.exit('Verificación del dump falló.')
print('Arranque persistido verificado en dump principal y alternativo; otras entradas intactas.')
PERSIST
  pm_id jlist | python3 "$RUN/persist-pm2.py" "${RUNTIME_RUN:-$RUN}" "$PMROOT" "$NODE" "$dir" "$PORT" "${FINANCIAL_MODE:-restricted}" "${FINANCIAL_LAUNCHER:--}" "$RUN"
  systemctl is-enabled --quiet pm2-root.service
}
check_jobs() {
  local dir=$1 job scope file entry definition
  for job in "$EXP" "$REC"; do
    case "$job" in
      "$EXP") scope=expire; file=expire-pending-orders.ts ;;
      "$REC") scope=reconcile; file=reconcile-payments.ts ;;
    esac
    test "$(realpath "$(systemctl show "$job.service" -p WorkingDirectory --value)")" = "$(realpath "$dir")"
    entry="$dir/scripts/$file"
    if test "$job" = "$REC"; then entry=$(realpath -e -- "$entry") || return 1; fi
    definition=$(systemctl show "$job.service" -p ExecStart --value)
    if [[ "${FINANCIAL_MODE:-restricted}" = restricted ]]; then
      [[ "$definition" == *"DOTENV_CONFIG_PATH=${RUNTIME_RUN:-$RUN}/runtime.env /usr/bin/python3 ${RUNTIME_RUN:-$RUN}/mp-scope.py $scope ${RUNTIME_RUN:-$RUN}/mp-allow.txt -- $NODE --require ${RUNTIME_RUN:-$RUN}/mp-read-only.cjs --require $dir/node_modules/dotenv/config.js --import tsx $entry"* ]] || return 1
    else
      [[ "$definition" == *"DOTENV_CONFIG_PATH=${RUNTIME_RUN:-$RUN}/runtime.env /usr/bin/bash $FINANCIAL_LAUNCHER __guarded-job $NODE --require $dir/node_modules/dotenv/config.js --import tsx $entry"* ]] || return 1
      [[ "$definition" != *mp-scope.py* && "$definition" != *mp-read-only.cjs* ]] || return 1
    fi
  done
}
probe_guard_failure() {
  printf 'job=%s comprobacion=%s\n' "$1" "$2" >>"$RUN/guard-diagnostics.log"
  printf 'Falló la comprobación %s de %s. Diagnóstico privado: %s/guard-diagnostics.log\n' "$2" "$1" "$RUN" >&2
  return 1
}
probe_guarded_jobs() {
  local job invocation previous result attempt property value definition journal_check
  private_file "$CONTROL/pending" && [[ "$(cat "$CONTROL/pending")" = "$RUN" ]] || { probe_guard_failure ventana pending; return 1; }
  for job in "$EXP" "$REC"; do
    [[ "$(systemctl show "$job.service" -p Type --value)" = oneshot ]] || { probe_guard_failure "$job" Type; return 1; }
    [[ "$(systemctl show "$job.service" -p Restart --value)" = no ]] || { probe_guard_failure "$job" Restart; return 1; }
    [[ "$(systemctl show "$job.service" -p RemainAfterExit --value)" = no ]] || { probe_guard_failure "$job" RemainAfterExit; return 1; }
    for property in ExecStartPre ExecStartPost ExecCondition; do
      value=$(systemctl show "$job.service" -p "$property" --value) || { probe_guard_failure "$job" "lectura-$property"; return 1; }
      [[ -z "$value" ]] || { probe_guard_failure "$job" "$property"; return 1; }
    done
    definition=$(systemctl show "$job.service" -p ExecStart --value) || { probe_guard_failure "$job" lectura-ExecStart; return 1; }
    [[ "$(grep -o 'path=' <<<"$definition" | wc -l)" -eq 1 ]] || { probe_guard_failure "$job" ExecStart; return 1; }
    flock -n "/run/$job.lock" true || { probe_guard_failure "$job" flock; return 1; }
    previous=$(systemctl show "$job.service" -p InvocationID --value) || { probe_guard_failure "$job" lectura-InvocationID-previo; return 1; }
    systemctl start "$job.service" >"$RUN/$job-guard-probe.log" 2>&1 || true
    result=$(systemctl show "$job.service" -p ExecMainStatus --value) || { probe_guard_failure "$job" lectura-ExecMainStatus; return 1; }
    invocation=$(systemctl show "$job.service" -p InvocationID --value) || { probe_guard_failure "$job" lectura-InvocationID; return 1; }
    printf 'job=%s estado=%s invocacion=%s previa=%s\n' "$job" "$result" "$invocation" "$previous" >>"$RUN/guard-diagnostics.log"
    [[ "$result" = 75 ]] || { probe_guard_failure "$job" ExecMainStatus; return 1; }
    [[ "$invocation" =~ ^[0-9a-f]{32}$ && "$invocation" != "$previous" ]] || { probe_guard_failure "$job" InvocationID; return 1; }
    for attempt in 1 2 3 4 5; do
      journal_check=journal-lectura
      if journalctl -b --no-pager -o cat "_SYSTEMD_INVOCATION_ID=$invocation" >"$RUN/$job-guard-journal.log" 2>"$RUN/$job-guard-journal.err"; then
        journal_check=journal-marca
        if grep -Fxq 'lauril.financial_window_guard' "$RUN/$job-guard-journal.log"; then break; fi
      fi
      [[ "$attempt" != 5 ]] || { probe_guard_failure "$job" "$journal_check"; return 1; }
      sleep 1
    done
    systemctl reset-failed "$job.service" || { probe_guard_failure "$job" reset-failed; return 1; }
    for attempt in 1 2 3 4 5; do
      value=$(systemctl show "$job.service" -p ActiveState --value) || { probe_guard_failure "$job" lectura-ActiveState; return 1; }
      [[ "$value" = inactive ]] && break
      [[ "$value" = deactivating && "$attempt" != 5 ]] || { probe_guard_failure "$job" "ActiveState-$value"; return 1; }
      sleep 1
    done
  done
}
job_cycle_evidence() {
  local job=$1 name scope since
  case "$job" in
    "$EXP") name=expire-pending-orders; scope=expire ;;
    "$REC") name=mercado-pago-reconciliation; scope=reconcile ;;
    *) return 1 ;;
  esac
  since=$(stat -c %Y "/etc/systemd/system/$job.service.d/90-lauril-release.conf") || return 1
  journalctl -b -u "$job.service" -u "lauril-financial-$scope-*.scope" \
    --since="@$since" --no-pager -o json >"$RUN/$job-cycle.journal" || return 1
  python3 - "$job.service" "$name" "$scope" "$RUN/$job-cycle.journal" <<'CYCLE'
import json, re, sys
from pathlib import Path

unit, name, scope, log = sys.argv[1:]
rows = [json.loads(line) for line in Path(log).read_text().splitlines() if line]
manager = [r for r in rows if r.get('_PID') == '1' and r.get('UNIT') == unit]
starting = '7d4958e842da4a758f6c1cdc7b36dcc5'
completed = '39f53479d3a045ac8e11786248231fbf'
failed = 'be02cf6855d2428ba40df7e9d022f03d'
skipped = '0e4284a0caca4bfc81c0bb67972673'
starts = [r for r in manager if r.get('MESSAGE_ID') == starting]
if not starts:
    if any(r.get('MESSAGE_ID') in {completed, failed, skipped} for r in manager):
        sys.exit(2)
    sys.exit(10)

latest = starts[-1]
invocation = latest.get('INVOCATION_ID')
if not invocation:
    sys.exit(2)
outcomes = [r for r in manager if r.get('INVOCATION_ID') == invocation and
            r.get('MESSAGE_ID') in {completed, failed, skipped}]
if not outcomes or outcomes[-1].get('MESSAGE_ID') != completed or outcomes[-1].get('JOB_RESULT') != 'done':
    sys.exit(2)

start = int(latest['__MONOTONIC_TIMESTAMP'])
end = int(outcomes[-1]['__MONOTONIC_TIMESTAMP'])
scopes = {
    (r['UNIT'], r.get('INVOCATION_ID')) for r in rows
    if r.get('_PID') == '1' and r.get('MESSAGE_ID') == completed and r.get('JOB_RESULT') == 'done'
    and re.fullmatch(rf'lauril-financial-{scope}-[0-9a-f]{{12}}\.scope', r.get('UNIT', ''))
    and start <= int(r['__MONOTONIC_TIMESTAMP']) <= end
}
if len(scopes) != 1 or not next(iter(scopes))[1]:
    sys.exit(2)
results = []
for row in rows:
    if row.get('_TRANSPORT') != 'stdout' or (row.get('_SYSTEMD_UNIT'), row.get('_SYSTEMD_INVOCATION_ID')) not in scopes:
        continue
    if not start <= int(row['__MONOTONIC_TIMESTAMP']) <= end:
        continue
    try:
        payload = json.loads(row.get('MESSAGE', ''))
    except (ValueError, TypeError):
        continue
    if isinstance(payload, dict) and payload.get('job') == name:
        results.append(payload)
if not results or results[-1].get('status') != 'ok':
    sys.exit(2)
result = results[-1]
if name == 'mercado-pago-reconciliation' and (
    result.get('failed') != 0 or result.get('requiresReview') != 0 or result.get('checkpointConflict') is not False
):
    sys.exit(2)
CYCLE
}
complete_job_cycles() {
  local job rc wait_attempt
  for job in "$EXP" "$REC"; do
    if job_cycle_evidence "$job"; then
      printf 'Ciclo ya acreditado: %s\n' "$job"
      continue
    else
      rc=$?
    fi
    if test "$rc" != 10 || test -e "$RUN/$job-start.log"; then
      printf 'No se pudo acreditar un ciclo previo de %s. Revisar el journal privado %s/%s-cycle.journal.\n' "$job" "$RUN" "$job" >&2
      return 1
    fi
    systemctl start "$job.service" >"$RUN/$job-start.log" 2>&1
    for wait_attempt in 1 2 3; do
      if job_cycle_evidence "$job"; then
        printf 'Ciclo real bajo el lanzador verificado: %s\n' "$job"
        break
      fi
      if test "$wait_attempt" = 3; then
        printf 'No se pudo acreditar el ciclo de %s. Revisar el journal privado.\n' "$job" >&2
        return 1
      fi
      sleep 1
    done
  done
}
resume_jobs() {
  local job
  expect activating
  same_boot
  test ! -e "$FENCE"
  cmp -s "$PAUSE" "$VHOST"
  test "$(code -X POST "$SITE$HOOK")" = 503
  systemctl is-active --quiet "$RELAY"
  sha256sum --status -c "$RUN/mp-proof.sha256"
  wait_guarded_app "$PORT" app "$REL"
  check_jobs "$REL"
  for job in "$EXP" "$REC"; do
    test "$(systemctl is-enabled "$job.timer" 2>/dev/null || true)" = disabled
    test "$(systemctl show "$job.timer" -p ActiveState --value)" = inactive
    test "$(systemctl show "$job.service" -p ActiveState --value)" = inactive
    flock -n "/run/$job.lock" true
  done
  complete_job_cycles
  same_boot
  mark active-paused
}
launch() {
  local dir=$1
  start_relay
  write_jobs "$dir" "$RUN/runtime.env"
  check_jobs "$dir"
  start_app "$dir" "$RUN/runtime.env"
  wait_guarded_app "$PORT" app "$dir"
  persist_app "$dir"
  rm -- "$FENCE"
  sync -f "$RUN"
  complete_job_cycles
}
activate() {
  local current job
  current=$(state)
  case "$current" in migrated|activating) ;; *) return 1 ;; esac
  assert_paused
  if test "$current" = activating; then
    test -z "$(ss -Hln 'sport = :43001')"
    for job in "$EXP" "$REC"; do
      if test -e "/etc/systemd/system/$job.service.d/90-lauril-release.conf"; then
        printf '%s\n' 'La activación previa alcanzó los cambios de jobs. Retomar mediante recover-cut.' >&2
        return 1
      fi
    done
  fi
  mark activating
  verify_storage activate
  verify_db "$REL" release
  verify_db "$OLD" rollback
  run_env "$RUN/runtime.env" "$REL" --import tsx "$RUN/check-permissions.cjs"
  start_relay
  probe_rollback
  assert_paused
  launch "$REL"
  mark active-paused
}
publish() {
  case "$(state)" in active-paused|rollback-paused) ;; *) return 1 ;; esac
  local previous route
  previous=$(state)
  same_boot
  systemctl is-active --quiet "$RELAY"
  test "$(code -X POST "http://127.0.0.1:$PORT$HOOK")" = 401
  nginx_file "$RESTRICTED" "$PAUSE"
  if test "$(code -X POST "$SITE$HOOK")" != 401 ||
     curl -sS --max-time 10 -D - -o /dev/null -X POST "$SITE$HOOK" | grep -qi '^WWW-Authenticate:.*Basic'; then
    nginx_file "$PAUSE" "$RESTRICTED"
    return 1
  fi
  for route in / /productos /carrito /checkout /admin /uploads/; do
    case "$(code "$SITE$route")" in
      401|403) ;;
      *) nginx_file "$PAUSE" "$RESTRICTED"; return 1 ;;
    esac
  done
  if ! systemctl enable --now "$EXP.timer" "$REC.timer"; then
    nginx_file "$PAUSE" "$RESTRICTED"
    stop_timers
    return 1
  fi
  for job in "$EXP" "$REC"; do
    systemctl is-enabled --quiet "$job.timer"
    systemctl is-active --quiet "$job.timer"
    systemctl list-timers --all "$job.timer" --no-pager
  done
  mark "$previous-published"
  printf '%s\n' 'Acceso restringido, webhook disponible y timers activos. Revisá la recuperación antes de cerrar.'
}
finish() {
  case "$(state)" in active-paused-published|rollback-paused-published) ;; *) return 1 ;; esac
  same_boot
  systemctl is-active --quiet "$RELAY"
  payment_read close
  printf '%s\n' 'Confirmá solo si el panel de Producción tampoco tiene entregas o casos del corte sin cotejar.'
  confirm 'CIERRO VALIDACION RESTRINGIDA'
  payment_read close
  mark closed
  printf '%s\n' 'Control financiero conservado. Retirar en Atlas solo el usuario temporal cuando corresponda.'
}
rollback() {
  case "$(state)" in cutting|drained|applying|recovery-partial|migrated|activating|active-paused|active-paused-published|rollback-paused|rollback-paused-published|closed) ;; *) return 1 ;; esac
  confirm 'AUTORIZO ROLLBACK DE CODIGO'
  same_boot
  arm_fence
  if ! cmp -s "$PAUSE" "$VHOST"; then drain_workers "$RESTRICTED"; fi
  stop_timers
  stop_lauril
  assert_paused
  verify_db "$OLD" rollback
  launch "$OLD"
  mark rollback-paused
}
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
case "$phase" in
  prepare) prepare ;;
  prepare-nginx) prepare_nginx ;;
  cases) payment_read ;;
  provider-read) provider_read ;;
  cut) cut ;;
  recover-cut) recover_cut ;;
  apply) apply_db ;;
  activate) activate ;;
  resume-jobs) resume_jobs ;;
  publish) publish ;;
  finish) finish ;;
  rollback) rollback ;;
  status)
    printf 'Estado: %s\n' "$(state)"
    if test -f "$RUN/cut-boot-id" && ! same_boot; then
      printf '%s\n' 'Cambió el boot-id. Para una pausa interrumpida usá recover-cut.'
    fi
    ;;
  *) printf '%s\n' 'Uso: prepare | prepare-nginx | cut | recover-cut | cases | provider-read | apply | activate | resume-jobs | publish | finish | rollback | status' >&2; exit 2 ;;
esac
fi
