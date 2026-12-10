<#
  WarframeHelper PC-Helfer: holt dein öffentliches Warframe-Profil von deinem PC aus
  (der Warframe-Server blockt Rechenzentren wie Cloudflare und GitHub) und lädt es als
  profile.json auf den Branch "data" deines Repos. Die App liest es von dort, auch am Handy.

  Wird von der Aufgabenplanung alle 15 Minuten gestartet (siehe install.ps1).
  Manuell testen:  powershell -ExecutionPolicy Bypass -File update-profile.ps1 -Verbose
#>
[CmdletBinding()]
param(
  [string]$ConfigPath = (Join-Path $env:APPDATA 'WarframeHelper\config.json')
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$logPath = Join-Path (Split-Path $ConfigPath) 'helper.log'

function Write-Log($msg) {
  $line = "{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $msg
  Add-Content -Path $logPath -Value $line -Encoding UTF8
  Write-Verbose $line
}

try {
  if (-not (Test-Path $ConfigPath)) { throw "Keine Konfiguration gefunden. Bitte zuerst install.ps1 ausführen." }
  $cfg = Get-Content $ConfigPath -Raw | ConvertFrom-Json

  # Token ist mit Windows-DPAPI verschlüsselt und nur für deinen Windows-Benutzer lesbar.
  $secure = $cfg.TokenEncrypted | ConvertTo-SecureString
  $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))

  # 1. Profil holen
  $url = "https://api.warframe.com/cdn/getProfileViewingData.php?playerId=$($cfg.PlayerId)"
  $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -Headers @{ Accept = 'application/json' }
  $profileJson = $resp.Content
  if ($profileJson -is [byte[]]) { $profileJson = [Text.Encoding]::UTF8.GetString($profileJson) }
  if (-not $profileJson.TrimStart().StartsWith('{')) { throw "Unerwartete Antwort vom Warframe-Server." }

  # 2. Nur hochladen, wenn sich etwas geändert hat
  $sha256 = [Security.Cryptography.SHA256]::Create()
  $hash = -join ($sha256.ComputeHash([Text.Encoding]::UTF8.GetBytes($profileJson)) | ForEach-Object { $_.ToString('x2') })
  $statePath = Join-Path (Split-Path $ConfigPath) 'last-hash.txt'
  if ((Test-Path $statePath) -and ((Get-Content $statePath -Raw).Trim() -eq $hash)) {
    Write-Log "Keine Änderung, nichts hochgeladen."
    exit 0
  }

  $fetchedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  $payload = '{"fetchedAt":"' + $fetchedAt + '","profile":' + $profileJson + '}'

  # 3. Zu GitHub hochladen (Branch "data", Datei profile.json)
  $api = "https://api.github.com/repos/$($cfg.Repo)"
  $headers = @{ Authorization = "Bearer $token"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'WarframeHelper-PC' }
  $branch = $cfg.Branch

  try {
    Invoke-RestMethod -Uri "$api/branches/$branch" -Headers $headers | Out-Null
  } catch {
    $mainSha = (Invoke-RestMethod -Uri "$api/git/ref/heads/main" -Headers $headers).object.sha
    $body = @{ ref = "refs/heads/$branch"; sha = $mainSha } | ConvertTo-Json
    Invoke-RestMethod -Method Post -Uri "$api/git/refs" -Headers $headers -Body $body -ContentType 'application/json' | Out-Null
    Write-Log "Branch '$branch' angelegt."
  }

  $existingSha = $null
  try {
    $existingSha = (Invoke-RestMethod -Uri "$api/contents/profile.json?ref=$branch" -Headers $headers).sha
  } catch { }

  $put = @{
    message = "Profil aktualisiert ($fetchedAt)"
    content = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($payload))
    branch  = $branch
  }
  if ($existingSha) { $put.sha = $existingSha }
  Invoke-RestMethod -Method Put -Uri "$api/contents/profile.json" -Headers $headers -Body ($put | ConvertTo-Json) -ContentType 'application/json' | Out-Null

  Set-Content -Path $statePath -Value $hash -Encoding ASCII
  Write-Log "Profil hochgeladen ($([math]::Round($payload.Length / 1KB)) KB)."
} catch {
  Write-Log "FEHLER: $($_.Exception.Message)"
  exit 1
}
