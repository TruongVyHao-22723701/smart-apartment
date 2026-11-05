#!/bin/sh
# Restore drill, non-destructive (T08-L0B-4, D-098, NFR-12, data-model §10).
#   restore-check.sh [BACKUP]     BACKUP = folder name or path; default = newest in SA_BACKUP_DIR
# Restores db.dump into a TEMPORARY database on the running db container, extracts files.tar.gz into a
# throw-away container, and checks: sha256 of the backup files, row count of every table, the list of
# applied migrations, and sha256 of every stored file against file_object.sha256 (a missing or changed
# file is reported, no row is ever deleted). The temporary database is dropped at the end.
# Exit 0 = every check passed, 1 = at least one failed. A text record is saved next to the backup.
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"

case ${1:-} in -h | --help) sed -n '2,10p' "$0"; exit 0 ;; esac
resolve_backup "${1:-}"
find_db

T=$(mktemp -d)
TMPDB="sa_restore_check_$(date -u +%Y%m%d%H%M%S)"
REPORT="$T/report.txt"
FAIL=0
T0=$(now_secs)

out() { printf '%s\n' "$*" | tee -a "$REPORT"; }
bad() { FAIL=$((FAIL + 1)); out "  KHÔNG ĐẠT: $*"; }
finish() {
  rc=$?
  printf 'DROP DATABASE IF EXISTS "%s" WITH (FORCE);\n' "$TMPDB" | sql postgres >/dev/null 2>&1 || true
  rm -rf "$T"
  exit $rc
}
trap finish EXIT INT TERM

out "== Biên bản diễn tập khôi phục =="
out "Bản sao lưu : $(basename "$BK")  (project $(grep '^project=' "$BK/manifest.env" | cut -d= -f2))"
out "Chạy lúc    : $(date -u +%Y-%m-%dT%H:%M:%SZ)  DB tạm: $TMPDB  PostgreSQL: $(printf 'SHOW server_version;\n' | sql postgres)"

# 1. Backup files intact.
out "-- 1. sha256 của tệp sao lưu"
if verify_sums "$BK"; then
  out "  đạt: $(wc -l < "$BK/SHA256SUMS" | tr -d ' ') tệp khớp SHA256SUMS"
else
  bad "SHA256SUMS không khớp: bản sao lưu hỏng, dừng (không khôi phục tệp không tin cậy)"
  out "KẾT QUẢ: KHÔNG ĐẠT ($FAIL mục)"
  exit 1
fi

# 2. Restore the dump into the temporary database.
out "-- 2. pg_restore vào DB tạm"
T1=$(now_secs)
printf 'CREATE DATABASE "%s";\n' "$TMPDB" | sql postgres >/dev/null
if docker exec -i "$DB_CTR" pg_restore -U "$PGUSER" -d "$TMPDB" --exit-on-error --no-password < "$BK/db.dump" 2> "$T/restore.err"; then
  out "  đạt: pg_restore xong sau $(($(now_secs) - T1))s"
else
  bad "pg_restore lỗi: $(head -n 3 "$T/restore.err" | tr '\n' ' ')"
fi

# 3. Row count of every table.
out "-- 3. Số dòng từng bảng (sao lưu -> khôi phục)"
table_counts "$TMPDB" > "$T/restored.tsv" 2>/dev/null || : > "$T/restored.tsv"
awk -F'\t' -v out="$T/counts.out" '
  NR == FNR { want[$1] = $2; next }
  { got[$1] = $2 }
  END {
    for (t in want) {
      if (!(t in got)) { print "MISSING\t" t > out; bad++ }
      else if (got[t] + 0 < want[t] + 0) { print "SHORT\t" t "\t" want[t] "\t" got[t] > out; bad++ }
      else if (got[t] + 0 > want[t] + 0) { print "EXTRA\t" t "\t" want[t] "\t" got[t] > out; warn++ }
      else { ok++; rows += got[t] }
    }
    for (t in got) if (!(t in want)) { print "UNEXPECTED\t" t > out; bad++ }
    printf "%d %d %d %d\n", ok, bad + 0, warn + 0, rows
  }' "$BK/table-counts.tsv" "$T/restored.tsv" > "$T/counts.sum"
: >> "$T/counts.out"
read -r C_OK C_BAD C_WARN C_ROWS < "$T/counts.sum"
while IFS='	' read -r kind t w g; do
  case $kind in
    MISSING) bad "bảng $t không có sau khôi phục" ;;
    SHORT) bad "bảng $t: sao lưu $w dòng, khôi phục $g" ;;
    UNEXPECTED) bad "bảng $t có sau khôi phục nhưng không có trong bản kê" ;;
    EXTRA) out "  lưu ý: bảng $t có thêm dòng ($w -> $g): ghi giữa lúc đếm và lúc dump, chấp nhận được" ;;
  esac
done < "$T/counts.out"
out "  $C_OK bảng khớp ($C_ROWS dòng), $C_BAD sai, $C_WARN ghi thêm"
out "  bảng có dữ liệu:$(awk -F'\t' '$2 > 0 { printf " %s=%s", $1, $2 }' "$T/restored.tsv" | cut -c1-600)"

# 4. Applied migrations.
out "-- 4. Danh sách migration đã áp dụng"
migration_names "$TMPDB" > "$T/migrations.txt" 2>/dev/null || : > "$T/migrations.txt"
if cmp -s "$BK/migrations.txt" "$T/migrations.txt"; then
  out "  đạt: $(wc -l < "$T/migrations.txt" | tr -d ' ') migration khớp, mới nhất $(tail -n 1 "$T/migrations.txt")"
else
  bad "danh sách pgmigrations sau khôi phục khác bản sao lưu"
fi

# 5. Stored files against file_object.sha256.
out "-- 5. Tệp so với file_object.sha256"
printf "SELECT sha256 || '  ./' || storage_key FROM public.file_object WHERE deleted_at IS NULL ORDER BY storage_key;\n" \
  | sql "$TMPDB" > "$T/want.txt" 2>/dev/null || : > "$T/want.txt"
WANT=$(wc -l < "$T/want.txt" | tr -d ' ')
if [ -f "$BK/files.tar.gz" ]; then
  # The anonymous volume (-v /w) is removed with the container (--rm); nothing touches the host.
  docker run -i --rm --network none -v /w "$DB_IMAGE" \
    sh -c 'tar -xzf - -C /w && cd /w && find . -type f -exec sha256sum {} +' < "$BK/files.tar.gz" > "$T/got.txt" 2> "$T/tar.err" \
    || bad "không giải nén được files.tar.gz: $(head -n 2 "$T/tar.err" | tr '\n' ' ')"
else
  : > "$T/got.txt"
fi
awk -v out="$T/files.out" '
  NR == FNR { want[$2] = $1; next }
  { got[$2] = $1 }
  END {
    for (p in want) {
      if (!(p in got)) { print "MISSING " p > out; miss++ }
      else if (got[p] != want[p]) { print "CHANGED " p > out; chg++ }
      else ok++
    }
    for (p in got) if (!(p in want)) orphan++
    printf "%d %d %d %d\n", ok, miss + 0, chg + 0, orphan + 0
  }' "$T/want.txt" "$T/got.txt" > "$T/files.sum"
: >> "$T/files.out"
read -r F_OK F_MISS F_CHG F_ORPHAN < "$T/files.sum"
out "  $WANT hàng file_object chưa xóa: $F_OK khớp sha256, $F_MISS thiếu tệp, $F_CHG sai sha256, $F_ORPHAN tệp không có hàng (vô hại)"
[ "$F_MISS" -eq 0 ] || bad "$F_MISS tệp thiếu (không xóa hàng nào; xem danh sách bên dưới)"
[ "$F_CHG" -eq 0 ] || bad "$F_CHG tệp sai sha256"
head -n 20 "$T/files.out" | while read -r line; do out "    $line"; done

# 6. Verdict and time against RTO.
ELAPSED=$(($(now_secs) - T0))
RESTORE_SECS=$(($(now_secs) - T1))
out "-- 6. Thời gian"
out "  tổng ${ELAPSED}s, từ lúc bắt đầu khôi phục ${RESTORE_SECS}s; RTO ${SA_RTO_SECONDS}s: $([ "$ELAPSED" -le "$SA_RTO_SECONDS" ] && echo đạt || echo 'KHÔNG ĐẠT')"
[ "$ELAPSED" -le "$SA_RTO_SECONDS" ] || FAIL=$((FAIL + 1))
if [ "$FAIL" -eq 0 ]; then out "KẾT QUẢ: ĐẠT"; else out "KẾT QUẢ: KHÔNG ĐẠT ($FAIL mục)"; fi
cp "$REPORT" "$BK/restore-check-$(date -u +%Y%m%dT%H%M%SZ).txt"
[ "$FAIL" -eq 0 ]
