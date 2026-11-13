#!/usr/bin/env bash
# One call instead of one `gh pr view` per PR: number, merge state, head, checks. Usage: scripts/pr_status.sh
gh pr list --json number,title,mergeStateStatus,headRefOid,statusCheckRollup -q '.[]|"\(.number) \(.mergeStateStatus) \(.headRefOid[0:7]) "+([.statusCheckRollup[]|.name+":"+(.conclusion//.status)]|join(","))+" | \(.title)"'
