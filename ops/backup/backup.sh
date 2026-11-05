#!/bin/sh
# Backup of one Compose stack: pg_dump -Fc + file volume tar + sha256 manifest (T08-L0B-4, D-098).
#   backup.sh [--label NAME]      NAME: lowercase letters/digits/-, e.g. pre-deploy
# Env: SA_COMPOSE_PROJECT (default smart-apartment; VPS: sa-prod / sa-staging), SA_BACKUP_DIR,
#      SA_BACKUP_KEEP (daily, default 7), SA_BACKUP_KEEP_LABELED (default 5), SA_BACKUP_ROLE (default
#      sa_backup, the read-only role of data-model §7; empty = dump as the superuser).
# The database is dumped first and the files second, so every file_object row has its file in the tar.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"

LABEL=
while [ $# -gt 0 ]; do
  case $1 in
    --label) LABEL=${2:-}; shift 2 ;;
    -h | --help) sed -n '2,8p' "$0"; exit 0 ;;
    *) die "tham số lạ: $1" ;;
  esac
done
case $LABEL in *[!a-z0-9-]*) die "--label chỉ gồm chữ thường, số và dấu -" ;; esac

find_db
assert_outside_git "$SA_BACKUP_DIR"
SA_BACKUP_DIR=$(cd "$SA_BACKUP_DIR" && pwd)

STAMP=$(now_stamp)${LABEL:+_$LABEL}
WORK="$SA_BACKUP_DIR/in-progress-$STAMP"
LOCK="$SA_BACKUP_DIR/.lock"
T0=$(now_secs)

if ! mkdir "$LOCK" 2>/dev/null; then
  OLD=$(cat "$LOCK/pid" 2>/dev/null || true)
  if [ -n "$OLD" ] && kill -0 "$OLD" 2>/dev/null; then die "một lần sao lưu khác đang chạy (pid $OLD)"; fi
  log "khóa cũ không còn tiến trình ($OLD): dọn và chạy tiếp"
  rm -rf "$LOCK"
  mkdir "$LOCK"
fi
echo $$ > "$LOCK/pid"
# Holding the lock, so any in-progress-* folder is left over from a crashed run.
for old in "$SA_BACKUP_DIR"/in-progress-*; do [ -d "$old" ] && rm -rf "$old"; done
cleanup() {
  rc=$?
  rm -rf "$LOCK"
  [ -d "$WORK" ] && rm -rf "$WORK"
  [ $rc -eq 0 ] || log "THẤT BẠI (mã $rc), bản dở đã xóa"
  exit $rc
}
trap cleanup EXIT INT TERM
mkdir "$WORK"

log "project=$SA_COMPOSE_PROJECT db=$PGDB -> $SA_BACKUP_DIR/$STAMP"

# 1. Row counts and applied migrations, taken just before the dump.
table_counts "$PGDB" > "$WORK/table-counts.tsv"
migration_names "$PGDB" > "$WORK/migrations.txt"
[ -s "$WORK/migrations.txt" ] || die "bảng pgmigrations rỗng: chưa migrate?"

# 2. Database dump (custom format, compressed). A read-only role keeps the dump least-privilege.
ROLE_ARG=
if [ -n "$SA_BACKUP_ROLE" ]; then
  [ "$(printf "SELECT 1 FROM pg_roles WHERE rolname = '%s'\n" "$SA_BACKUP_ROLE" | sql "$PGDB")" = 1 ] \
    || die "vai '$SA_BACKUP_ROLE' chưa tồn tại (chạy migrate hoặc đặt SA_BACKUP_ROLE rỗng)"
  ROLE_ARG="--role=$SA_BACKUP_ROLE"
fi
log "pg_dump -Fc ${ROLE_ARG:-(superuser)}"
# shellcheck disable=SC2086
docker exec "$DB_CTR" pg_dump -U "$PGUSER" -d "$PGDB" -Fc $ROLE_ARG > "$WORK/db.dump" \
  || die "pg_dump thất bại"
[ -s "$WORK/db.dump" ] || die "db.dump rỗng"
docker exec -i "$DB_CTR" pg_restore -l < "$WORK/db.dump" > /dev/null || die "db.dump không đọc được bằng pg_restore -l"

# 3. File volume (uploaded files). Temp uploads (.tmp) are not part of the data.
if [ -n "$FILE_VOL" ]; then
  log "tar volume $FILE_VOL"
  docker run --rm --network none -v "$FILE_VOL:/data:ro" "$DB_IMAGE" \
    tar -C /data --exclude=./.tmp -czf - . > "$WORK/files.tar.gz" || die "tar thư mục tệp thất bại"
  FILES_STATE=present
else
  log "CẢNH BÁO: không có volume file-data của project này (api chưa từng chạy?): bỏ qua tệp"
  FILES_STATE=absent
fi

# 4. Manifest + checksums.
{
  echo "format=1"
  echo "created_utc=$STAMP"
  echo "project=$SA_COMPOSE_PROJECT"
  echo "database=$PGDB"
  echo "pg_server_version=$(printf 'SHOW server_version;\n' | sql "$PGDB")"
  echo "dump_role=${SA_BACKUP_ROLE:-superuser}"
  echo "migrations=$(wc -l < "$WORK/migrations.txt" | tr -d ' ')"
  echo "last_migration=$(tail -n 1 "$WORK/migrations.txt")"
  echo "tables=$(wc -l < "$WORK/table-counts.tsv" | tr -d ' ')"
  echo "files_volume=$FILES_STATE"
} > "$WORK/manifest.env"
SUMMED="db.dump table-counts.tsv migrations.txt manifest.env"
[ "$FILES_STATE" = present ] && SUMMED="$SUMMED files.tar.gz"
# shellcheck disable=SC2086
(cd "$WORK" && $SHA256 $SUMMED > SHA256SUMS)
verify_sums "$WORK" || die "kiểm sha256 ngay sau khi ghi không khớp"

# 5. Publish atomically, then prune.
mv "$WORK" "$SA_BACKUP_DIR/$STAMP"
echo "$STAMP" > "$SA_BACKUP_DIR/LAST_SUCCESS"

prune() {
  _keep=$1
  _kind=$2
  if [ "$_kind" = daily ]; then _pat='^[0-9]{8}T[0-9]{6}Z$'; else _pat='^[0-9]{8}T[0-9]{6}Z_'; fi
  list_backups | grep -E "$_pat" | tail -n +"$((_keep + 1))" | while read -r old; do
    log "xóa bản cũ $old ($_kind, giữ $_keep)"
    rm -rf "${SA_BACKUP_DIR:?}/$old"
  done
}
prune "$SA_BACKUP_KEEP" daily
prune "$SA_BACKUP_KEEP_LABELED" labeled

SUMMARY="db.dump $(human_bytes "$(file_size "$SA_BACKUP_DIR/$STAMP/db.dump")")"
[ "$FILES_STATE" = present ] && SUMMARY="$SUMMARY, files.tar.gz $(human_bytes "$(file_size "$SA_BACKUP_DIR/$STAMP/files.tar.gz")")"
log "XONG sau $(($(now_secs) - T0))s: $SUMMARY"
log "bản sao lưu: $SA_BACKUP_DIR/$STAMP"
