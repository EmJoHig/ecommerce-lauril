#!/usr/bin/env bash
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT

mkdir "$tmp/bin" "$tmp/version"
install -m 755 "$ROOT/scripts/lauril" "$tmp/version/lauril"
ln -s "$tmp/version/lauril" "$tmp/bin/lauril"
cat >"$tmp/version/deploy-lauril.sh" <<'CHECK'
set -euo pipefail
[[ "$1" = deploy ]]
caller_bin=${0%/version/deploy-lauril.sh}/bin
for directory in /usr/local/sbin /usr/sbin /sbin "$caller_bin"; do
  [[ ":$PATH:" = *":$directory:"* ]] ||
    { printf "Falta %s en el PATH recibido por la CLI.\n" "$directory" >&2; exit 1; }
done
CHECK

PATH="$tmp/bin:/usr/bin:/bin" lauril deploy
printf "%s\n" "Lauril conserva el PATH de sesión y agrega los directorios administrativos."
