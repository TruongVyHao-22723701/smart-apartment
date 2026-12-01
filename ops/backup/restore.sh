#!/bin/sh
# Real restore (disaster recovery) of one Compose stack from a backup (T08-L0B-4, D-098).
#   restore.sh [BACKUP] --into NEWDB                       restore the dump into a NEW database (nothing else touched)
#   restore.sh [BACKUP] --replace-live --confirm DBNAME    drop the live database DBNAME, restore the dump, replace the
#                                                          file volume contents; api/web must be stopped first
# Missing DB roles are created as NOLOGIN so the dump's ownership/grants restore; the `migrate` service
# (apply-roles) sets passwords and LOGIN again on the next `up`, then finds all migrations applied.
# Practise with restore-check.sh first: this script is destructive in --replace-live mode.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"

BACKUP=
MODE=
TARGET=
CONFIRM=
while [ $# -gt 0 ]; do
  case $1 in
    --into) MODE=into; TARGET=${2:-}; shift 2 ;;
    --replace-live) MODE=live; shift ;;
    --confirm) CONFIRM=${2:-}; shift 2 ;;
    -h | --help) sed -n '2,9p' "$0"; exit 0 ;;
    -*) die "tham số lạ: $1" ;;
    *) BACKUP=$1; shift ;;
  esac
done
[ -n "$MODE" ] || die "chọn --into NEWDB hoặc --replace-live --confirm DBNAME"
resolve_backup "$BACKUP"
find_db
verify_sums "$BK" || die "sha256 của bản sao lưu không khớp: không khôi phục"

if [ "$MODE" = live ]; then
  TARGET=$PGDB
  [ "$CONFIRM" = "$PGDB" ] || die "thêm --confirm $PGDB để xác nhận xóa và thay database '$PGDB' của project '$SA_COMPOSE_PROJECT'"
  RUNNING=$(docker ps -q --filter "label=com.docker.compose.project=$SA_COMPOSE_PROJECT" \
    --filter "label=com.docker.compose.service=api" --filter status=running)
  [ -z "$RUNNING" ] || die "api của '$SA_COMPOSE_PROJECT' đang chạy: dừng api và web trước (docker compose -p $SA_COMPOSE_PROJECT stop web api)"
else
  case $TARGET in "" | *[!a-z0-9_]*) die "--into cần tên database chỉ gồm a-z, 0-9, _" ;; esac
  [ "$(printf "SELECT 1 FROM pg_database WHERE datname = '%s'\n" "$TARGET" | sql postgres)" != 1 ] || die "database '$TARGET' đã tồn tại"
fi

T0=$(now_secs)
log "bản $(basename "$BK") -> database '$TARGET' (project $SA_COMPOSE_PROJECT)"

sql postgres >/dev/null <<'SQL'
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['sa_owner', 'sa_app', 'sa_retention', 'sa_report', 'sa_backup'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', r);
    END IF;
  END LOOP;
END $$;
SQL

if [ "$MODE" = live ]; then
  printf 'DROP DATABASE IF EXISTS "%s" WITH (FORCE);\n' "$TARGET" | sql postgres >/dev/null
fi
printf 'CREATE DATABASE "%s";\n' "$TARGET" | sql postgres >/dev/null
docker exec -i "$DB_CTR" pg_restore -U "$PGUSER" -d "$TARGET" --exit-on-error --no-password < "$BK/db.dump" \
  || die "pg_restore lỗi (database '$TARGET' có thể dở dang)"
log "đã khôi phục database '$TARGET' sau $(($(now_secs) - T0))s"

if [ "$MODE" = live ]; then
  if [ -f "$BK/files.tar.gz" ]; then
    [ -n "$FILE_VOL" ] || die "không có volume file-data: chạy 'docker compose -p $SA_COMPOSE_PROJECT up -d' một lần để tạo volume rồi chạy lại"
    # The target volume keeps its owner: a backup from a stack whose api runs as root (dev) must stay
    # readable by a non-root api (release image, uid 1000). A root-owned target keeps the tar's owners.
    docker run -i --rm --network none -v "$FILE_VOL:/data" "$DB_IMAGE" \
      sh -c 'own=$(stat -c %u:%g /data) && find /data -mindepth 1 -delete && tar -xzf - -C /data &&
        if [ "$own" != 0:0 ]; then chown -R "$own" /data; fi' < "$BK/files.tar.gz" || die "khôi phục thư mục tệp lỗi"
    log "đã thay nội dung volume $FILE_VOL"
  else
    log "bản sao lưu không có tệp (files_volume=absent): volume giữ nguyên"
  fi
  log "tiếp theo: docker compose -p $SA_COMPOSE_PROJECT --env-file <env> -f <compose> up -d --wait   (migrate đặt lại mật khẩu vai), rồi kiểm /api/v1/ready"
fi
