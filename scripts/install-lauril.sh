#!/usr/bin/env bash
set +x
set -Eeuo pipefail
umask 077

fail() { printf '%s\n' "$*" >&2; exit 1; }

# La instalación y sus actualizaciones usan el mismo bloqueo que el despliegue.
private_directory() {
  local dir=$1
  test ! -L "$dir" || fail "Ruta de herramientas inesperada: $dir"
  if test ! -e "$dir"; then install -d -m 700 -- "$dir"; fi
  test -d "$dir" && test "$(stat -c '%u:%a' -- "$dir")" = 0:700 ||
    fail "Directorio no privado: $dir"
}

install_cli() (
  local repo=$1 sha=$2 base=$3 launcher=$4 stage version link
  local control=$5
  local -a artifacts=(
    scripts/lauril scripts/deploy-lauril.sh scripts/lauril-inspect.sh
    scripts/lauril-schema.sh scripts/lauril-migrate.mjs scripts/lauril-migrations.mongosh.js
    scripts/lauril-publication.sh scripts/lauril-https-probe.py docs/lauril-window.sh
    scripts/backup-window.mjs scripts/backup-mongodb.mjs scripts/backup-check.mongosh.js
  )

  test "$(git -C "$repo" rev-parse HEAD)" = "$sha" || fail 'Seleccioná el SHA aprobado en el checkout de herramientas.'
  git -C "$repo" merge-base --is-ancestor "$sha" refs/remotes/origin/main ||
    fail 'El SHA indicado no pertenece a origin/main en el checkout de herramientas.'

  private_directory "$control"
  test ! -L "$control/lock" || fail 'El bloqueo de despliegue no es un archivo regular.'
  if test -e "$control/lock"; then
    test -f "$control/lock" && test "$(stat -c '%u:%a' "$control/lock")" = 0:600 ||
      fail 'El bloqueo de despliegue no tiene los permisos esperados.'
  fi
  exec 9>>"$control/lock"
  flock -n 9 || fail 'Hay una operación de Lauril en curso.'
  if [[ -e "$control/pending" || -L "$control/pending" ]]; then
    fail 'Hay una ventana pendiente. Conservá la versión instalada hasta cerrar la recuperación.'
  fi

  private_directory "$base"
  private_directory "$base/versions"
  version=$base/versions/$sha
  link=$base/current/scripts/lauril
  if [[ -e "$launcher" || -L "$launcher" ]]; then
    test -L "$launcher" && test "$(readlink -- "$launcher")" = "$link" ||
      fail "El comando $launcher ya existe y no pertenece a esta instalación."
  fi
  if [[ -e "$base/current" || -L "$base/current" ]]; then
    test -L "$base/current" &&
      [[ "$(readlink -- "$base/current")" =~ ^versions/[0-9a-f]{40}$ ]] ||
      fail 'El enlace de la versión actual no es el esperado.'
  fi

  stage=$(mktemp -d "$base/.install.XXXXXXXX")
  trap 'rm -rf -- "$stage"' EXIT
  mkdir "$stage/release"
  git -C "$repo" archive "$sha" -- "${artifacts[@]}" | tar -x -C "$stage/release"
  for file in "${artifacts[@]}"; do
    test -f "$stage/release/$file" && test ! -L "$stage/release/$file" ||
      fail "Falta un artefacto versionado: $file"
  done
  test -x "$stage/release/scripts/lauril" || fail 'El comando versionado no es ejecutable.'
  for file in scripts/lauril scripts/deploy-lauril.sh scripts/lauril-inspect.sh scripts/lauril-schema.sh scripts/lauril-publication.sh docs/lauril-window.sh; do
    bash -n "$stage/release/$file"
  done
  bash "$stage/release/scripts/lauril" --help >/dev/null

  if test -e "$version" || test -L "$version"; then
    test ! -L "$version" && test "$(stat -c '%u:%a' -- "$version")" = 0:700 &&
      diff -qr -- "$version" "$stage/release" >/dev/null ||
      fail 'La copia local del SHA difiere de los artefactos versionados.'
  else
    chmod 700 "$stage/release"
    mv -T -- "$stage/release" "$version"
  fi

  ln -s "versions/$sha" "$stage/current"
  mv -Tf -- "$stage/current" "$base/current"
  if test ! -L "$launcher"; then ln -s -- "$link" "$launcher"; fi
  sync -f "$base"
  printf 'Lauril CLI %s instalado en %s.\n' "$sha" "$launcher"
)

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  test "$(id -u)" = 0 || fail 'Ejecutar en la sesión root que administra Lauril.'
  [[ $# = 1 && "$1" =~ ^[0-9a-f]{40}$ ]] || fail 'Uso: bash scripts/install-lauril.sh SHA_APROBADO'
  checkout=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
  install_cli "$checkout" "$1" /root/lauril-cli /usr/local/bin/lauril /root/lauril-releases/deploy
fi
