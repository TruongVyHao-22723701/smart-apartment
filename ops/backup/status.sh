#!/bin/sh
# Exit 1 when the newest backup is older than SA_BACKUP_MAX_AGE_HOURS (default 26: RPO 24h + slack)
# or fails its sha256 check. For a monitor or cron; prints one line. Needs GNU date (Linux VPS).
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"
MAX=${SA_BACKUP_MAX_AGE_HOURS:-26}
resolve_backup ""
verify_sums "$BK" || die "$BK: sha256 không khớp"
NAME=$(basename "$BK")
Y=$(printf '%s' "$NAME" | cut -c1-4); MO=$(printf '%s' "$NAME" | cut -c5-6); D=$(printf '%s' "$NAME" | cut -c7-8)
H=$(printf '%s' "$NAME" | cut -c10-11); MI=$(printf '%s' "$NAME" | cut -c12-13); S=$(printf '%s' "$NAME" | cut -c14-15)
THEN=$(date -u -d "$Y-$MO-${D}T$H:$MI:${S}Z" +%s 2>/dev/null) || die "không đọc được thời gian của $NAME (cần GNU date)"
AGE=$((($(now_secs) - THEN) / 3600))
log "bản mới nhất $NAME, $AGE giờ trước (tối đa $MAX), sha256 khớp"
[ "$AGE" -le "$MAX" ] || die "bản sao lưu quá cũ ($AGE giờ > $MAX): vi phạm RPO 24h"
