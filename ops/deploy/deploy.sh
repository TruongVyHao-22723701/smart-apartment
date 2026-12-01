#!/bin/sh
# Server side of the manual deploy (DEP-02, D-116, D-098). Run on the VPS by the `deploy` workflow over
# SSH, or by hand:   deploy.sh <staging|prod> <prepare|deploy|rollback> <IMAGE_TAG>
#   prepare   first time only: pull, start db, run migrate. No api/web. Then seed (seed-online.sh).
#   deploy    pull, (prod: D-098 gate + backup right before), migrate, up -d --wait.
#   rollback  put api/web back on a tag that ran here before; migrations are never reverted.
# Env: SA_ROOT (default /srv/sa: <env>.env, state/, backups/<env>/), SA_SKIP_PULL=1 (images are local).
# Never prints the env file or any value from it: this output ends up in the Actions log.
set -eu
umask 077

HERE=$(cd "$(dirname "$0")" && pwd)
SA_ROOT=${SA_ROOT:-/srv/sa}
BACKUP_MAX_AGE_HOURS=26

log() { printf '%s %s\n' "$(date -u +%H:%M:%SZ)" "$*"; }
die() {
  printf 'LỖI: %s\n' "$*" >&2
  exit 1
}

[ $# -eq 3 ] || die "cách dùng: deploy.sh <staging|prod> <prepare|deploy|rollback> <IMAGE_TAG>"
ENVNAME=$1
ACTION=$2
TAG=$3
case $ENVNAME in staging | prod) ;; *) die "môi trường phải là staging hoặc prod" ;; esac
case $ACTION in prepare | deploy | rollback) ;; *) die "thao tác phải là prepare, deploy hoặc rollback" ;; esac
case $TAG in *[!A-Za-z0-9._-]*) die "IMAGE_TAG không hợp lệ" ;; esac
printf '%s\n' "$TAG" | grep -Eqx 'sha-[0-9a-f]{12}|v[0-9][A-Za-z0-9._-]{0,60}' ||
  die "IMAGE_TAG phải là sha-<12 ký tự hex> hoặc tag phiên bản v*"

PROJECT="sa-$ENVNAME"
ENV_FILE="$SA_ROOT/$ENVNAME.env"
STATE="$SA_ROOT/state"

# --- env file: present, private, and free of sample or malformed secrets --------------------------
[ -f "$ENV_FILE" ] || die "thiếu $ENV_FILE (ops/deploy/README.md)"
case $(stat -c %a "$ENV_FILE") in 600 | 400) ;; *) die "$ENV_FILE phải có quyền 600" ;; esac

# Plain KEY=value lines only (no quotes, no `export`): what is checked here is what Compose reads.
envval() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1 | tr -d '\r'; }
required() { [ -n "$(envval "$1")" ] || die "$ENV_FILE: thiếu $1"; }
check_password() {
  required "$1"
  _v=$(envval "$1")
  # URL-safe only: the value is placed inside a postgres:// URL, and a broken URL would be echoed.
  case $_v in *[!A-Za-z0-9._~-]*) die "$1 chỉ được gồm chữ, số và . _ ~ - (sinh bằng: openssl rand -hex 32)" ;; esac
  [ ${#_v} -ge 24 ] || die "$1 quá ngắn (tối thiểu 24 ký tự)"
  case $_v in *not_secret* | *changeme* | *CHANGEME*) die "$1 là giá trị mẫu của dev/CI, không dùng cho môi trường online" ;; esac
}
check_env() {
  # Every line must be plain, before Compose reads the file: its parser echoes the line it rejects (an
  # unterminated quote, for one) and this output reaches the Actions log. Only the line number is shown.
  _plain='^(#.*|[A-Za-z_][A-Za-z0-9_]*=[^"'"'"'$\]*)?$'
  _bad=$(tr -d '\r' < "$ENV_FILE" | grep -Evn "$_plain" | head -n 1 | cut -d: -f1 || true)
  [ -z "$_bad" ] || die "$ENV_FILE: dòng $_bad không đúng dạng KHÓA=giá_trị (không dấu nháy, \$, gạch chéo ngược, export)"
  required IMAGE_OWNER
  required POSTGRES_USER
  case $(envval POSTGRES_USER) in *[!a-z0-9_]*) die "POSTGRES_USER chỉ gồm chữ thường, số và _" ;; esac
  check_password POSTGRES_PASSWORD
  check_password SA_OWNER_PASSWORD
  check_password SA_APP_PASSWORD
  [ -z "$(envval SA_RETENTION_PASSWORD)" ] || check_password SA_RETENTION_PASSWORD
  [ "$(envval SA_OWNER_PASSWORD)" != "$(envval SA_APP_PASSWORD)" ] &&
    [ "$(envval SA_OWNER_PASSWORD)" != "$(envval POSTGRES_PASSWORD)" ] &&
    [ "$(envval SA_APP_PASSWORD)" != "$(envval POSTGRES_PASSWORD)" ] ||
    die "ba mật khẩu cơ sở dữ liệu phải khác nhau"
  required AUTH_HASH_KEY
  _k=$(envval AUTH_HASH_KEY)
  case $_k in *[!0-9a-fA-F]*) die "AUTH_HASH_KEY phải là hex (openssl rand -hex 32)" ;; esac
  [ ${#_k} -ge 64 ] && [ $((${#_k} % 2)) -eq 0 ] || die "AUTH_HASH_KEY phải dài ít nhất 64 ký tự hex"
  case $_k in *[!0]*) ;; *) die "AUTH_HASH_KEY toàn số 0 là giá trị của CI, không dùng cho môi trường online" ;; esac
  required APP_ORIGINS
  envval APP_ORIGINS | grep -Eqx 'https://[A-Za-z0-9.-]+' ||
    die "APP_ORIGINS phải là đúng một origin https://<host> của môi trường $ENVNAME"
  # A staging env file copied to prod (or the reverse) must not join the other environment's network.
  [ "$(envval EDGE_NETWORK)" = "sa-edge-$ENVNAME" ] || die "EDGE_NETWORK phải là sa-edge-$ENVNAME"
  [ "$(envval EDGE_ALIAS)" = "$PROJECT-web" ] || die "EDGE_ALIAS phải là $PROJECT-web"
}

compose() {
  IMAGE_TAG="$TAG" docker compose -p "$PROJECT" --env-file "$ENV_FILE" -f "$HERE/compose.app.yaml" "$@" </dev/null
}

# Keeps IMAGE_TAG of the env file equal to what runs, so a later manual compose command agrees.
save_tag() {
  _tmp="$ENV_FILE.tmp.$$"
  awk -v tag="$TAG" '
    /^IMAGE_TAG=/ { print "IMAGE_TAG=" tag; done = 1; next }
    { print }
    END { if (!done) print "IMAGE_TAG=" tag }' "$ENV_FILE" > "$_tmp"
  chmod 600 "$_tmp"
  mv "$_tmp" "$ENV_FILE"
}
history_add() { printf '%s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$ACTION" "$TAG" >> "$STATE/$ENVNAME.history"; }

# D-098 (opus RV-04): no prod deploy without a daily backup, a passed restore drill on record, and a
# backup taken right before this run.
prod_gate() {
  _dir="$SA_ROOT/backups/prod"
  systemctl is-enabled --quiet sa-backup@prod.timer 2>/dev/null && systemctl is-active --quiet sa-backup@prod.timer 2>/dev/null ||
    die "D-098: lịch sao lưu hằng ngày chưa chạy (systemctl enable --now sa-backup@prod.timer, ops/backup/README.md §3)"
  # Daily backups carry no label; pre-deploy ones do not count as proof of a schedule.
  _newest=$(ls -1 "$_dir" 2>/dev/null | grep -E '^[0-9]{8}T[0-9]{6}Z$' | sort -r | head -n 1 || true)
  [ -n "$_newest" ] || die "D-098: chưa có bản sao lưu hằng ngày nào trong $_dir"
  _iso=$(printf '%s\n' "$_newest" | sed -E 's/^(....)(..)(..)T(..)(..)(..)Z$/\1-\2-\3T\4:\5:\6Z/')
  _age=$((($(date -u +%s) - $(date -u -d "$_iso" +%s)) / 3600))
  [ "$_age" -le "$BACKUP_MAX_AGE_HOURS" ] || die "D-098: bản sao lưu hằng ngày mới nhất đã $_age giờ (tối đa $BACKUP_MAX_AGE_HOURS)"
  (cd "$_dir/$_newest" && sha256sum -c SHA256SUMS >/dev/null 2>&1) || die "D-098: bản sao lưu $_newest sai sha256"
  # Drill reports live inside backup folders that get pruned: keep copies. The newest drill of sa-prod
  # decides, so a later failed drill blocks until another one passes.
  _drills="$STATE/prod.restore-drills"
  mkdir -p "$_drills"
  for _r in "$_dir"/*/restore-check-*.txt; do
    if [ -f "$_r" ] && grep -qF '(project sa-prod)' "$_r"; then cp "$_r" "$_drills/"; fi
  done
  _drill=$(ls -1 "$_drills" | sort | tail -n 1)
  [ -n "$_drill" ] && grep -qF 'KẾT QUẢ: ĐẠT' "$_drills/$_drill" ||
    die "D-098: biên bản khôi phục thử mới nhất của sa-prod phải ĐẠT (chạy ops/backup/restore-check.sh)"
  log "D-098: có lịch, bản hằng ngày $_newest ($_age giờ), biên bản khôi phục thử. Sao lưu ngay trước deploy..."
  SA_COMPOSE_PROJECT=sa-prod SA_BACKUP_DIR="$_dir" sh "$HERE/../backup/backup.sh" --label pre-deploy </dev/null ||
    die "D-098: sao lưu trước deploy thất bại, không deploy"
}

check_env
mkdir -p "$STATE"
LOCK="$STATE/$ENVNAME.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  OLD=$(cat "$LOCK/pid" 2>/dev/null || true)
  if [ -n "$OLD" ] && kill -0 "$OLD" 2>/dev/null; then die "một lần deploy $ENVNAME khác đang chạy (pid $OLD)"; fi
  rm -rf "$LOCK"
  mkdir "$LOCK"
fi
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT
trap 'exit 130' INT TERM

CURRENT=$(cat "$STATE/$ENVNAME.current" 2>/dev/null || true)
log "$ACTION $PROJECT: $TAG (đang chạy: ${CURRENT:-chưa có})"

case $ACTION in
  prepare)
    _api=$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.service=api")
    [ -z "$CURRENT" ] && [ -z "$_api" ] || die "prepare chỉ dùng cho môi trường chưa từng deploy; hãy dùng deploy"
    ;;
  rollback)
    awk -v tag="$TAG" '($2 == "deploy" || $2 == "rollback") && $3 == tag { found = 1 } END { exit !found }' \
      "$STATE/$ENVNAME.history" 2>/dev/null ||
      die "tag $TAG chưa từng chạy thành công trên $ENVNAME (xem $STATE/$ENVNAME.history); bản mới thì dùng deploy"
    ;;
esac

docker network inspect "sa-edge-$ENVNAME" >/dev/null 2>&1 || docker network create "sa-edge-$ENVNAME" >/dev/null
if [ "${SA_SKIP_PULL:-}" != 1 ]; then
  log "kéo image"
  compose pull --quiet || die "không kéo được image $TAG (đúng tag chưa? VPS đã docker login ghcr.io chưa?)"
fi

if [ "$ACTION" = prepare ]; then
  compose up -d --wait --wait-timeout 120 db || die "db không khởi động được"
  log "migrate"
  compose run --rm -T migrate || die "migrate thất bại"
  save_tag
  history_add
  log "ĐẠT: db đã migrate bằng $TAG, api/web chưa chạy. Tiếp: seed-online.sh rồi deploy."
  exit 0
fi

# A plain `if`: inside `a || f` the shell would ignore set -e for the whole function.
if [ "$ENVNAME" = prod ]; then prod_gate; fi

if [ "$ACTION" = deploy ]; then
  # Migrate first: a failure stops here and the running containers stay untouched.
  log "migrate"
  compose run --rm -T migrate || die "migrate thất bại; api/web đang chạy không bị đổi"
  log "up"
  compose up -d --wait --wait-timeout 180 ||
    die "bản $TAG không lên healthy. Quay lại: rollback với tag ${CURRENT:-(chưa có bản trước)}; xem docker compose -p $PROJECT logs api"
else
  # --no-deps: the old migrate image must not run against the newer schema.
  log "up (không migrate)"
  compose up -d --wait --wait-timeout 180 --no-deps api web || die "rollback về $TAG không lên healthy; xem docker compose -p $PROJECT logs api"
fi

printf '%s\n' "$TAG" > "$STATE/$ENVNAME.current"
save_tag
history_add
log "ĐẠT: $PROJECT đang chạy $TAG"
