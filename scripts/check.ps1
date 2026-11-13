# One-command project check: doc lint + decision-log check + basic secret scan.
# Usage (from anywhere):  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 [-Staged]
#   -Staged : scan only staged files for secrets (used by the pre-commit hook)
param([switch]$Staged)

$ErrorActionPreference = 'Continue'
Set-Location (Split-Path -Parent $PSScriptRoot)   # repo root; relative paths keep Windows python happy
$env:PYTHONIOENCODING = 'utf-8'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8   # git prints non-ASCII file names

$py = $null
foreach ($c in @('python', 'py', 'python3')) { if (Get-Command $c -ErrorAction SilentlyContinue) { $py = $c; break } }
if (-not $py) { Write-Host 'FAIL: python not found'; exit 2 }
$pyArgs = @(); if ($py -eq 'py') { $pyArgs = @('-3') }

$failed = $false

Write-Host '== doc-trace-lint =='
$out = (& $py @pyArgs '.claude/skills/doc-trace-lint/scripts/trace_lint.py' 'docs' 2>&1 | Out-String)
$m = [regex]::Match($out, 'ERROR:\s*(\d+)')
if (-not $m.Success) { Write-Host $out; Write-Host 'FAIL: cannot read lint summary'; $failed = $true }
elseif ([int]$m.Groups[1].Value -gt 0) { Write-Host $out; $failed = $true }
else { Write-Host ('OK  ' + ($out -split "`n" | Where-Object { $_ -match 'ERROR:' } | Select-Object -First 1).Trim()) }

Write-Host '== decision-log =='
$out = (& $py @pyArgs '.claude/skills/decision-log-keeper/scripts/declog.py' 'check' 2>&1 | Out-String)
if ($out -match '(^|\s)0 l') { Write-Host ('OK  ' + $out.Trim()) } else { Write-Host $out; $failed = $true }

Write-Host '== migration order =='
# A migration new on this branch must sort after the newest one on origin/main (migrate.mjs checkOrder).
$mainMig = @(git ls-tree --name-only origin/main db/migrations/ 2>$null | ForEach-Object { Split-Path $_ -Leaf })
if ($mainMig.Count -eq 0) { Write-Host 'SKIP origin/main not available' }
else {
    $newest = ($mainMig | Sort-Object | Select-Object -Last 1)
    $mine = @(Get-ChildItem db/migrations -Filter *.sql -ErrorAction SilentlyContinue | ForEach-Object { $_.Name } | Where-Object { $mainMig -notcontains $_ })
    $bad = @($mine | Where-Object { $_ -lt $newest })
    if ($bad.Count -gt 0) { Write-Host ('FAIL: migration(s) older than newest on main (' + $newest + '): ' + ($bad -join ', ') + ' - rename to a later timestamp'); $failed = $true }
    else { Write-Host 'OK  new migrations sort after origin/main' }
}

Write-Host '== secret scan =='
if ($Staged) { $files = git -c core.quotepath=off diff --cached --name-only --diff-filter=ACM } else { $files = git -c core.quotepath=off ls-files }
$skip = '^(scripts/check\.ps1|\.claude/skills/)'
$pat = 'AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{35}|gh[pousr]_[A-Za-z0-9]{30,}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY|(api[_-]?key|secret|token|password)\s*[:=]\s*["''][A-Za-z0-9/+_-]{16,}["'']'
$hits = @()
foreach ($f in $files) {
    if (-not $f -or $f -match $skip -or -not (Test-Path -LiteralPath $f)) { continue }
    # .env.example is the committed template (.gitignore allows it); its content is still scanned.
    if ($f -notmatch '(^|/)\.env\.example$' -and $f -match '(^|/)\.env(\.|$)|\.(pem|key|p12|pfx)$') { $hits += "$f (sensitive file name)"; continue }
    $hit = Select-String -LiteralPath $f -Pattern $pat -Quiet -ErrorAction SilentlyContinue
    if ($hit) { $hits += $f }
}
if ($hits.Count -gt 0) { Write-Host 'FAIL: possible secrets in:'; $hits | ForEach-Object { Write-Host "  $_" }; $failed = $true }
else { Write-Host ('OK  no secrets found in ' + @($files).Count + ' files') }

if ($failed) { Write-Host 'CHECK FAILED'; exit 1 }
Write-Host 'CHECK PASSED'; exit 0
