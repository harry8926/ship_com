# Ship DevOps – removes the services, the firewall rule and the program folder.
# The data folder (database, uploaded files, credentials) is kept unless -Purge is given.
param(
  [string]$InstallDir = "$env:ProgramFiles\ShipDevOps",
  [string]$DataDir = "$env:ProgramData\ShipDevOps",
  [switch]$Purge
)
$ErrorActionPreference = 'Continue'
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Run as administrator.' -ForegroundColor Red; exit 1 }
if ($Purge) {
  $a = Read-Host "This deletes the database and all uploaded files in $DataDir. Type DELETE to continue"
  if ($a -ne 'DELETE') { Write-Host 'Cancelled.'; exit 1 }
}
foreach ($s in 'ShipDevOps', 'ShipDevOpsMySQL') {
  if (Get-Service $s -ErrorAction SilentlyContinue) { Write-Host "==> Removing service $s"; Stop-Service $s -Force -ErrorAction SilentlyContinue; & sc.exe delete $s | Out-Null }
}
Start-Sleep 2
Get-NetFirewallRule -DisplayName 'Ship DevOps Server' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
# the script may run from inside the program folder: delete it after this process ends
$self = $PSScriptRoot
if ($self -and ((Resolve-Path $self).Path -eq (Resolve-Path $InstallDir -ErrorAction SilentlyContinue).Path)) {
  Start-Process cmd.exe -ArgumentList '/c', "timeout /t 3 >nul & rmdir /s /q `"$InstallDir`"" -WindowStyle Hidden
} else { Remove-Item $InstallDir -Recurse -Force -ErrorAction SilentlyContinue }
if ($Purge) { Remove-Item $DataDir -Recurse -Force -ErrorAction SilentlyContinue; Write-Host "==> Data deleted: $DataDir" }
else { Write-Host "==> Data kept in $DataDir (database, uploads, credentials). Run again with -Purge to delete it." }
Write-Host 'Ship DevOps has been removed.' -ForegroundColor Green
