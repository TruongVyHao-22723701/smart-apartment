#!/bin/sh
# One-time synthetic seed of an online environment (DEP-03). Run by hand on the VPS, after
# `deploy.sh <env> prepare` and before the first deploy; never part of the workflow.
#   seed-online.sh <staging|prod> --confirm-synthetic-data=<host of APP_ORIGINS> [demo-rich|demo-flagship|kb-general]
# Without `demo-rich`: the base seed on an empty database (online.mjs). With it: ADD the rich synthetic demo data
# (demo-rich.mjs) to a database that already has the base seed; runs once (marker), adds rows only.
# Reads $SA_ROOT/<env>.env and the passwords in $SA_ROOT/seed-<env>.env (both mode 600).
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
SA_ROOT=${SA_ROOT:-/srv/sa}
die() {
  printf 'LỖI: %s\n' "$*" >&2
  exit 1
}

[ $# -eq 2 ] || { [ $# -eq 3 ] && { [ "$3" = demo-rich ] || [ "$3" = demo-flagship ] || [ "$3" = kb-general ]; }; } || die "cách dùng: seed-online.sh <staging|prod> --confirm-synthetic-data=<host> [demo-rich|demo-flagship|kb-general]"
SCRIPT=online.mjs
[ "${3:-}" = demo-rich ] && SCRIPT=demo-rich.mjs
[ "${3:-}" = demo-flagship ] && SCRIPT=demo-flagship.mjs
[ "${3:-}" = kb-general ] && SCRIPT=kb-general.mjs
ENVNAME=$1
case $ENVNAME in staging | prod) ;; *) die "môi trường phải là staging hoặc prod" ;; esac
ENV_FILE="$SA_ROOT/$ENVNAME.env"
SEED_FILE="$SA_ROOT/seed-$ENVNAME.env"
for f in "$ENV_FILE" "$SEED_FILE"; do
  [ -f "$f" ] || die "thiếu $f (ops/deploy/README.md)"
  case $(stat -c %a "$f") in 600 | 400) ;; *) die "$f phải có quyền 600" ;; esac
done
# Compose expands $ and strips quotes in an env file: the stored password would differ from the file.
if grep -q '[$"\\'"'"']' "$SEED_FILE"; then die "$SEED_FILE không được chứa \$, dấu nháy hoặc \\"; fi

SA_SEED_ENV_FILE="$SEED_FILE" docker compose -p "sa-$ENVNAME" --env-file "$ENV_FILE" \
  -f "$HERE/compose.app.yaml" -f "$HERE/compose.seed.yaml" \
  run --rm -T seed node "db/seed/$SCRIPT" "$2" </dev/null
