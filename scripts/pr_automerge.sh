#!/usr/bin/env bash
# Watch PRs; merge when required check `checks` is SUCCESS on head and PR is MERGEABLE.
# Exits after one merge, on a CI failure, on a conflict, or on timeout, so the coordinator is notified.
cd "$(git rev-parse --show-toplevel)" || exit 1
PRS="$*"
end=$((SECONDS + 2700))
while [ $SECONDS -lt $end ]; do
  for n in $PRS; do
    line=$(gh pr view "$n" --json state,headRefOid,mergeable,statusCheckRollup \
      --jq '[.state,.headRefOid,.mergeable,([.statusCheckRollup[]|select(.name=="checks")|(.conclusion // .status)]|first // "NONE")]|join(" ")' 2>/dev/null) || continue
    set -- $line; state=$1; head=$2; mg=$3; ck=$4
    [ "$state" != OPEN ] && continue
    if [ "$ck" = FAILURE ] || [ "$ck" = CANCELLED ]; then echo "#$n ${head:0:7} CI $ck"; exit 2; fi
    if [ "$mg" = CONFLICTING ]; then echo "#$n ${head:0:7} CONFLICTING"; exit 3; fi
    if [ "$ck" = SUCCESS ] && [ "$mg" = MERGEABLE ]; then
      if gh pr merge "$n" --squash --delete-branch --match-head-commit "$head" >/dev/null 2>&1; then
        echo "#$n ${head:0:7} MERGED"; exit 0
      else echo "#$n ${head:0:7} merge refused"; exit 4; fi
    fi
  done
  sleep 60
done
echo "timeout, still open: $PRS"; exit 5
