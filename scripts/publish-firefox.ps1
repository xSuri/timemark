param([switch]$FirstVersion)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

foreach ($name in 'WEB_EXT_API_KEY', 'WEB_EXT_API_SECRET') {
  $value = [Environment]::GetEnvironmentVariable($name, 'User')
  if (-not $value) { throw "Brak zmiennej uzytkownika $name. Ustaw ja: setx $name <wartosc>, potem otworz nowy terminal." }
  Set-Item "env:$name" $value
}

python "$root/scripts/pack.py"
if ($LASTEXITCODE) { exit $LASTEXITCODE }

$sign = @('--yes', 'web-ext', 'sign', '--source-dir', "$root/dist/firefox", '--artifacts-dir', "$root/dist", '--channel', 'listed', '--approval-timeout', '0')
if ($FirstVersion) { $sign += @('--amo-metadata', "$root/store/amo-metadata.json") }
Push-Location $root
try { npx @sign } finally { Pop-Location }
exit $LASTEXITCODE
