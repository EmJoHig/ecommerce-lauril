#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/../scripts/lauril-publication.sh"

tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT
RUN=$tmp/run
CONTROL=$tmp/control
FENCE=$tmp/fence
mkdir "$RUN" "$CONTROL"
printf '%s\n' "$RUN" >"$CONTROL/pending"
RECOVERY_RELEASE=previous
RECOVERY_SHA=previous-sha
REL=candidate
PORT=3001
fail() { printf '%s\n' "$*" >&2; exit 1; }
state() { echo active-paused; }
runtime_checks() { return 0; }
guarded_app_pid() { test "$3" = "$RECOVERY_RELEASE"; }
release_sha() { echo "$RECOVERY_SHA"; }
check_jobs() { test "$1" = "$RECOVERY_RELEASE"; }
confirm() { : >"$tmp/confirmed"; }
publish_release() { : >"$tmp/published"; }

if (resume_publication "$RUN-other" "$RECOVERY_SHA"); then exit 1; fi
if (resume_publication "$RUN" "wrong-sha"); then exit 1; fi
test -f "$CONTROL/pending"
test ! -e "$tmp/confirmed"
test ! -e "$tmp/published"
resume_publication "$RUN" "$RECOVERY_SHA"
test -f "$tmp/confirmed"
test -f "$tmp/published"
test ! -e "$CONTROL/pending"
test "$(cat "$CONTROL/last")" = "$RUN"

echo 'La recuperación solo publica y cierra la ventana y el release indicados.'
