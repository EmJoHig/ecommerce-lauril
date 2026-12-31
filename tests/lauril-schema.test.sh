#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/../scripts/lauril-schema.sh"
fail() { printf '%s\n' "$*" >&2; exit 1; }

FROM_SCHEMA=combos TO_SCHEMA=combos NO_DDL=yes
guard_same_schema_plan 'Sin DDL pendiente.'
if (guard_same_schema_plan 'DDL aditivo pendiente.'); then exit 1; fi
NO_DDL=no
if (guard_same_schema_plan 'DDL aditivo pendiente.'); then exit 1; fi
NO_DDL=yes
FROM_SCHEMA=base TO_SCHEMA=combos
if (guard_same_schema_plan 'DDL pendiente.'); then exit 1; fi
NO_DDL=no
guard_same_schema_plan 'DDL pendiente.'
printf '%s\n' 'Las diferencias de índices se bloquean en el despliegue sin DDL.'
