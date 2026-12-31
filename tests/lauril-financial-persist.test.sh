#!/usr/bin/env bash
set -Eeuo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT
mkdir "$tmp/pm2" "$tmp/runtime"
printf '%s\n' '[{"name":"otra-app","marker":"conservar"},{"name":"lauril-ecommerce"}]' >"$tmp/pm2/dump.pm2"
cp "$tmp/pm2/dump.pm2" "$tmp/pm2/dump.pm2.bak"
awk '{sub(/\r$/, "")} index($0,"cat >\"$RUN/persist-pm2.py\" <<") {active=1; next} active && $0=="PERSIST" {exit} active {print}' "$ROOT/docs/lauril-window.sh" >"$tmp/persist.py"
test -s "$tmp/persist.py"
node - "$tmp/runtime" <<'NODE' | python3 "$tmp/persist.py" "$tmp/runtime" "$tmp/pm2" /var/lib/lauril-node-v22.23.5/bin/node /var/lib/lauril-build-abcd/release 3001 normal
const run = process.argv[2], node = '/var/lib/lauril-node-v22.23.5/bin/node';
const cwd = '/var/lib/lauril-build-abcd/release';
process.stdout.write(JSON.stringify([{name:'lauril-ecommerce', pm2_env:{ name:'lauril-ecommerce',
  status:'online', pm_cwd:cwd, exec_mode:'fork_mode', pm_exec_path:node, exec_interpreter:'none',
  env:{DOTENV_CONFIG_PATH:run+'/runtime.env'},
  args:['--require',cwd+'/node_modules/dotenv/config.js',cwd+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3001'],
}}]));
NODE
node - "$tmp/pm2" <<'NODE'
const fs = require('node:fs'), dir = process.argv[2];
for (const file of ['dump.pm2', 'dump.pm2.bak']) {
  const rows = JSON.parse(fs.readFileSync(dir+'/'+file));
  if (rows.length !== 2 || rows[0].name !== 'otra-app' || rows[0].marker !== 'conservar'
      || rows[1].name !== 'lauril-ecommerce' || rows[1].exec_interpreter !== 'none'
      || rows[1].args.some(x => x.includes('mp-read-only'))) process.exit(1);
}
NODE
printf '%s\n' 'Persistencia normal y conservación de la otra aplicación verificadas.'
