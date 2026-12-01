param(
  [string]$BindIP = '127.0.0.1',
  [ValidateRange(1024, 65535)][int]$Port = 8443,
  # Only when Docker reports that all predefined address pools are used, e.g. 10.231.57.0/24.
  [ValidatePattern('^((10\.\d{1,3})|(172\.(1[6-9]|2\d|3[01]))|(192\.168))\.\d{1,3}\.\d{1,3}/(1[6-9]|2[0-8])$')]
  [string]$Subnet
)
$ErrorActionPreference = 'Stop'

# Only loopback or RFC1918 IPv4 assigned to this machine. No wildcard/public bind.
$address = $null
if (-not [Net.IPAddress]::TryParse($BindIP, [ref]$address) -or
    $address.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork) {
  throw 'BindIP must be a loopback or private IPv4 address.'
}
$bytes = $address.GetAddressBytes()
$private = $bytes[0] -eq 10 -or
  ($bytes[0] -eq 172 -and $bytes[1] -ge 16 -and $bytes[1] -le 31) -or
  ($bytes[0] -eq 192 -and $bytes[1] -eq 168)
if ($BindIP -ne '127.0.0.1' -and -not $private) {
  throw 'Public, wildcard and non-RFC1918 addresses are forbidden for this demo.'
}
if ($BindIP -ne '127.0.0.1' -and
    -not (Get-NetIPAddress -AddressFamily IPv4 -IPAddress $BindIP -ErrorAction SilentlyContinue)) {
  throw 'BindIP must belong to this machine.'
}

$names = @('DEMO_BIND_IP', 'DEMO_HTTPS_PORT', 'APP_ORIGINS', 'DEMO_SUBNET')
$saved = @{}
foreach ($name in $names) { $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
Push-Location (Join-Path $PSScriptRoot '../..')
try {
  $env:DEMO_BIND_IP = $BindIP
  $env:DEMO_HTTPS_PORT = "$Port"
  $env:APP_ORIGINS = "https://${BindIP}:$Port"
  $files = @()
  if ($Subnet) {
    $env:DEMO_SUBNET = $Subnet
    $files = @('-f', 'compose.yaml', '-f', 'ops/https/compose.subnet.yaml')
  }
  # Explicit target: one API instance, no Vite dev server on the LAN.
  & docker compose @files --profile demo up -d --force-recreate --always-recreate-deps --wait --wait-timeout 240 demo-caddy
  if ($LASTEXITCODE -ne 0) { throw 'Demo startup failed.' }
  Write-Host "Demo: $env:APP_ORIGINS (install the local root certificate before browsing)"
} finally {
  Pop-Location
  foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
}
