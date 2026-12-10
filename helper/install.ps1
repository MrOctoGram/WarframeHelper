<#
  Einmalige Einrichtung des WarframeHelper PC-Helfers.
  Ausführen:  Rechtsklick auf install.ps1 -> "Mit PowerShell ausführen"
  oder:       powershell -ExecutionPolicy Bypass -File install.ps1
#>
$ErrorActionPreference = 'Stop'
$configDir = Join-Path $env:APPDATA 'WarframeHelper'
New-Item -ItemType Directory -Force -Path $configDir | Out-Null

Write-Host "WarframeHelper PC-Helfer einrichten" -ForegroundColor Cyan
Write-Host ""

$playerId = Read-Host "Deine Warframe-Account-ID (24 Zeichen, gid-Cookie von warframe.com)"
if ($playerId -notmatch '^[0-9a-fA-F]{24}$') { throw "Die ID muss genau 24 Zeichen lang sein (0-9, a-f)." }

$repo = Read-Host "GitHub-Repo [MrOctoGram/WarframeHelper]"
if (-not $repo) { $repo = 'MrOctoGram/WarframeHelper' }

Write-Host ""
Write-Host "Jetzt das GitHub-Token einfügen (wird verschlüsselt gespeichert, nur dein Windows-Benutzer kann es lesen)."
$secure = Read-Host "GitHub-Token" -AsSecureString

$config = [ordered]@{
  PlayerId       = $playerId.ToLower()
  Repo           = $repo
  Branch         = 'data'
  TokenEncrypted = ($secure | ConvertFrom-SecureString)
}
$config | ConvertTo-Json | Set-Content -Path (Join-Path $configDir 'config.json') -Encoding UTF8

# Skript an einen festen Ort kopieren, damit die Aufgabe nicht vom Download-Ordner abhängt
$target = Join-Path $configDir 'update-profile.ps1'
Copy-Item -Path (Join-Path $PSScriptRoot 'update-profile.ps1') -Destination $target -Force

# Aufgabe: bei Anmeldung starten und dann alle 15 Minuten, unsichtbar
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$target`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$trigger.Repetition = (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 15)).Repetition
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName 'WarframeHelper Profil-Update' -Action $action -Trigger $trigger -Settings $settings -Description 'Lädt das Warframe-Profil für die WarframeHelper-App zu GitHub hoch.' -Force | Out-Null

Write-Host ""
Write-Host "Erster Testlauf ..." -ForegroundColor Cyan
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $target -Verbose
Write-Host ""
Write-Host "Fertig. Log: $configDir\helper.log" -ForegroundColor Green
Write-Host "Entfernen: Aufgabenplanung -> 'WarframeHelper Profil-Update' löschen und den Ordner $configDir löschen."
Read-Host "Enter zum Schließen"
