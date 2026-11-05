# shellcheck shell=sh
# Shared helpers for the backup scripts (T08-L0B-4, D-098). Sourced, never run directly.
# Works against any Compose project that has a `db` service and (optionally) a `file-data` volume:
# local dev (`smart-apartment`) and the VPS stacks (`sa-staging`, `sa-prod`). Containers and the
# volume are found by Compose labels, so no compose file or env file is needed. The database is
# reached over the container's local socket, so no password is ever read, passed or printed.
set -eu
umask 077
# Git Bash on Windows rewrites "/data" style arguments; harmless on Linux.
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'

SA_COMPOSE_PROJECT=${SA_COMPOSE_PROJECT:-smart-apartment}
SA_BACKUP_DIR=${SA_BACKUP_DIR:-${HOME:?HOME is not set}/sa-backups/$SA_COMPOSE_PROJECT}
SA_BACKUP_KEEP=${SA_BACKUP_KEEP:-7}
SA_BACKUP_KEEP_LABELED=${SA_BACKUP_KEEP_LABELED:-5}
SA_BACKUP_ROLE=${SA_BACKUP_ROLE-sa_backup}
SA_RTO_SECONDS=${SA_RTO_SECONDS:-14400}
STAMP_RE='^[0-9]{8}T[0-9]{6}Z(_[a-z0-9-]+)?$'

log() { printf '%s %s\n' "$(date -u +%H:%M:%SZ)" "$*"; }
die() { printf 'LỖI: %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "thiếu lệnh '$1'"; }
need docker

SHA256=sha256sum
command -v sha256sum >/dev/null 2>&1 || SHA256='shasum -a 256'

now_stamp() { date -u +%Y%m%dT%H%M%SZ; }
now_secs() { date -u +%s; }

# A backup must never land inside a git work tree (it may hold PII, AGENTS.md D-022).
assert_outside_git() {
  _made=$1
  mkdir -p "$_made"
  _d=$(cd "$_made" && pwd)
  while :; do
    if [ -e "$_d/.git" ]; then
      rmdir "$_made" 2>/dev/null || true
      die "thư mục sao lưu nằm trong cây git ($_d): đặt SA_BACKUP_DIR ra ngoài repo"
    fi
    [ "$_d" = "/" ] && break
    _p=$(dirname "$_d")
    [ "$_p" = "$_d" ] && break
    _d=$_p
  done
}

find_db() {
  DB_CTR=$(docker ps -q --filter "label=com.docker.compose.project=$SA_COMPOSE_PROJECT" \
    --filter "label=com.docker.compose.service=db" --filter status=running | head -n 1)
  [ -n "$DB_CTR" ] || die "không thấy container 'db' đang chạy của project '$SA_COMPOSE_PROJECT' (đặt SA_COMPOSE_PROJECT)"
  DB_IMAGE=$(docker inspect -f '{{.Config.Image}}' "$DB_CTR")
  PGUSER=$(docker exec "$DB_CTR" printenv POSTGRES_USER)
  PGDB=$(docker exec "$DB_CTR" printenv POSTGRES_DB 2>/dev/null || true)
  PGDB=${PGDB:-$PGUSER}
  FILE_VOL=$(docker volume ls -q --filter "label=com.docker.compose.project=$SA_COMPOSE_PROJECT" \
    --filter "label=com.docker.compose.volume=file-data" | head -n 1)
}

# psql inside the db container as the cluster superuser (local socket, no password). $1 = database.
# SQL comes from stdin; output is unaligned, tuples only, tab separated.
sql() {
  _db=$1
  shift
  docker exec -i "$DB_CTR" psql -X -q -At -F '	' -v ON_ERROR_STOP=1 -U "$PGUSER" -d "$_db" "$@"
}

# "table<TAB>rows" for every ordinary table in schema public, sorted. $1 = database.
table_counts() {
  _q=$(sql "$1" <<'SQL'
SELECT string_agg(format('SELECT %L AS t, count(*) AS n FROM public.%I', tablename, tablename),
                  ' UNION ALL ' ORDER BY tablename)
FROM pg_tables WHERE schemaname = 'public'
SQL
)
  [ -n "$_q" ] || die "database '$1' không có bảng nào trong schema public"
  printf '%s ORDER BY t;\n' "$_q" | sql "$1"
}

migration_names() { printf 'SELECT name FROM public.pgmigrations ORDER BY id;\n' | sql "$1"; }

human_bytes() { awk -v b="$1" 'BEGIN{split("B KB MB GB TB",u," ");i=1;while(b>=1024&&i<5){b/=1024;i++}printf "%.1f %s",b,u[i]}'; }
file_size() { wc -c < "$1" | tr -d ' '; }

# Completed backup directories, newest first (in-progress and failed ones never match).
list_backups() {
  ls -1 "$SA_BACKUP_DIR" 2>/dev/null | grep -E "$STAMP_RE" | sort -r || true
}

# Resolve a backup argument: empty = newest, a bare name, or a path. Sets BK.
resolve_backup() {
  _a=${1:-}
  if [ -z "$_a" ]; then
    _a=$(list_backups | head -n 1)
    [ -n "$_a" ] || die "không có bản sao lưu nào trong $SA_BACKUP_DIR"
  fi
  if [ -d "$_a" ]; then BK=$(cd "$_a" && pwd); elif [ -d "$SA_BACKUP_DIR/$_a" ]; then BK="$SA_BACKUP_DIR/$_a"; else die "không thấy bản sao lưu '$_a'"; fi
  [ -f "$BK/SHA256SUMS" ] && [ -f "$BK/db.dump" ] || die "$BK không phải bản sao lưu hoàn chỉnh"
}

verify_sums() { (cd "$1" && $SHA256 -c SHA256SUMS >/dev/null) || return 1; }
