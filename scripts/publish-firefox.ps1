# Buduje paczke i wysyla ja do addons.mozilla.org na publiczna liste (kanal listed).
# Klucze API z https://addons.mozilla.org/developers/addon/api/key/ zapisz raz jako zmienne uzytkownika:
#   setx WEB_EXT_API_KEY "user:..."
#   setx WEB_EXT_API_SECRET "..."
# Pierwsza wersja wymaga opisu strony dodatku: uruchom z -FirstVersion (bierze store/amo-metadata.json).
param([switch]$FirstVersion)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

foreach ($name in 'WEB_EXT_API_KEY', 'WEB_EXT_API_SECRET') {
  $value = [Environment]::GetEnvironmentVariable($name, 'User')
  if (-not $value) { throw "Brak zmiennej uzytkownika $name (instrukcja na gorze pliku)." }
  Set-Item "env:$name" $value
}

python "$root/scripts/pack.py"
if ($LASTEXITCODE) { exit $LASTEXITCODE }

$sign = @('--yes', 'web-ext', 'sign', '--source-dir', "$root/dist/firefox", '--artifacts-dir', "$root/dist", '--channel', 'listed', '--approval-timeout', '0')
if ($FirstVersion) { $sign += @('--amo-metadata', "$root/store/amo-metadata.json") }
Push-Location $root
try { npx @sign } finally { Pop-Location }
exit $LASTEXITCODE
