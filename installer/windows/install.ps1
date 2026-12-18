# Ship DevOps – server installer for Windows 10/11 and Windows Server 2016+. Run as administrator
# (Install.cmd does that). Installs MySQL as the service "ShipDevOpsMySQL" on port 3315 (local only), creates
# the database, and installs the web server as the service "ShipDevOps", which starts with Windows.
#
#   .\install.ps1                                  MySQL root password is generated
#   .\install.ps1 -RootPassword 'MyPass#1'         MySQL root password is the one you give (static)
#   .\install.ps1 -ExistingMySql -RootPassword 'current root password' [-DbPort 3306] [-MySqlBin 'C:\...\bin']
#   other: -Port 3000 -DbPort 3315 -AdminPassword '...' -InstallDir ... -DataDir ... -NoFirewall -NoBrowser
#   Setup.exe (Server Manager) runs it in place: -InstallDir = the folder of this script, -RootPasswordFile <file>, -FromSetup
param(
  [string]$RootPassword = '',
  [string]$AdminPassword = '',
  [int]$Port = 3000,
  [int]$DbPort = 3315,
  [string]$DbName = 'ship_devops',
  [string]$DbUser = 'ship',
  [string]$InstallDir = "$env:ProgramFiles\ShipDevOps",
  [string]$DataDir = "$env:ProgramData\ShipDevOps",
  [switch]$ExistingMySql,
  [string]$MySqlBin = '',
  [switch]$NoFirewall,
  [switch]$NoBrowser,
  [string]$RootPasswordFile = '',
  [switch]$FromSetup
)
$ErrorActionPreference = 'Stop'
$Src = $PSScriptRoot
$AppService = 'ShipDevOps'
$DbService = 'ShipDevOpsMySQL'
$CredFile = Join-Path $DataDir 'credentials.txt'
$Utf8 = New-Object System.Text.UTF8Encoding $false
if ($FromSetup) {
  New-Item -ItemType Directory -Force -Path "$DataDir\logs" | Out-Null
  Start-Transcript -Path "$DataDir\logs\install.log" -Append | Out-Null
}
# the setup program writes the chosen root password to a temporary file (not the command line)
if ($RootPasswordFile -and (Test-Path $RootPasswordFile)) {
  $RootPassword = ([IO.File]::ReadAllText($RootPasswordFile)).Trim()
  Remove-Item $RootPasswordFile -Force -ErrorAction SilentlyContinue
}
# ports of an earlier installation are kept unless new ones are given
$PortsFile = Join-Path $InstallDir 'ports.json'
$PortsKeep = Join-Path $DataDir 'ports.json'   # survives updates of the program folder
$prevFile = $(if (Test-Path $PortsKeep) { $PortsKeep } elseif (Test-Path $PortsFile) { $PortsFile } else { $null })
if ($prevFile) {
  try {
    $prev = Get-Content $prevFile -Raw | ConvertFrom-Json
    if (-not $PSBoundParameters.ContainsKey('Port') -and $prev.port) { $Port = [int]$prev.port }
    if (-not $PSBoundParameters.ContainsKey('DbPort') -and $prev.dbPort) { $DbPort = [int]$prev.dbPort }
  } catch { }
}

function Say($m) { Write-Host "==> $m" -ForegroundColor Cyan }
function Warn($m) { Write-Host "!!  $m" -ForegroundColor Yellow }
function Die($m) { Write-Host "ERROR: $m" -ForegroundColor Red; exit 1 }

# ---------------------------------------------------------------- checks
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Die 'Run the installer as administrator (right-click Install.cmd > Run as administrator).' }
if (-not (Test-Path "$Src\app\package.json")) { Die "Application files not found in $Src\app - run the installer from the unpacked package." }
$PackageArch = (Get-Content -Raw -LiteralPath "$Src\architecture.txt").Trim()
if ($PackageArch -notin 'x86', 'x64') { Die 'The installer package architecture is invalid.' }
if ($PackageArch -eq 'x64' -and -not [Environment]::Is64BitOperatingSystem) {
  Die 'This package requires 64-bit Windows. Use the x86 package on 32-bit Windows.'
}
if ($Port -lt 1 -or $Port -gt 65535 -or $DbPort -lt 1 -or $DbPort -gt 65535 -or $Port -eq $DbPort) { Die 'Invalid port.' }
if ($DbName -notmatch '^[A-Za-z0-9_]{1,64}$') { Die 'Invalid database name.' }
if ($DbUser -notmatch '^[A-Za-z0-9_]{1,32}$') { Die 'Invalid database user.' }
$Bundled = (Test-Path "$Src\mysql\bin\mysqld.exe") -and -not $ExistingMySql
if (-not $Bundled -and -not $ExistingMySql) { Die 'This package has no MySQL. Run with -ExistingMySql -RootPassword ''...'' to use a MySQL server that is already installed.' }
if ($Bundled -and (Test-Path "$DataDir\mysql-data\mysql.ibd")) {
  Die 'This data folder belongs to MySQL 8. Use -ExistingMySql with the existing server or install MySQL 5.5 in a separate data folder.'
}

# random password: 16 letters/digits plus one of each kind, so MySQL password policies accept it
function New-Password {
  $b = New-Object byte[] 64
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  $s = ([Convert]::ToBase64String($b) -replace '[^A-Za-z0-9]', '').Substring(0, 16)
  return $s + 'Aa7_'
}
function Test-Password($pw, $what) {
  if ($pw.Length -lt 8 -or $pw.Length -gt 64) { Die "$what must have 8 to 64 characters." }
  if ($pw -notmatch '^[A-Za-z0-9!#%&*+,.:;=?@^_~-]+$') { Die "$what contains a character that is not allowed (allowed: letters, digits and ! # % & * + , - . : ; = ? @ ^ _ ~)." }
}
# values of an earlier installation (credentials.txt), so an update needs no passwords
$Old = @{}
if (Test-Path $CredFile) {
  foreach ($l in Get-Content $CredFile) { if ($l -match '^\s*([^:]+?)\s*:\s*(\S+)') { $Old[$Matches[1]] = $Matches[2] } }
}
$RootGiven = $RootPassword -ne ''
if ($RootGiven) { Test-Password $RootPassword 'MySQL root password' }
# first web user: admin / admin unless -AdminPassword is given (change it after the first login)
if ($AdminPassword) { Test-Password $AdminPassword 'Admin password' } else { $AdminPassword = 'admin' }

# ---------------------------------------------------------------- 1. files
Say "Installing to $InstallDir"
$svc = Get-Service $AppService -ErrorAction SilentlyContinue
if ($svc -and $svc.Status -ne 'Stopped') { Say 'Stopping the running server'; Stop-Service $AppService -Force; Start-Sleep 2 }
New-Item -ItemType Directory -Force -Path $InstallDir, $DataDir, "$DataDir\uploads", "$DataDir\logs" | Out-Null
function Copy-Tree($from, $to, [string[]]$xf = @(), [string[]]$xd = @()) {
  $a = @($from, $to, '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:2', '/W:2')
  if ($xf.Count) { $a += '/XF'; $a += $xf }
  if ($xd.Count) { $a += '/XD'; $a += $xd }
  & robocopy.exe @a | Out-Null
  if ($LASTEXITCODE -ge 8) { Die "Copying $from failed (robocopy $LASTEXITCODE)" }
}
# Setup.exe has already put the files in place: then the source is the install folder and nothing is copied
$InPlace = (Resolve-Path $Src).Path.TrimEnd('\') -eq (Resolve-Path $InstallDir).Path.TrimEnd('\')
if (-not $InPlace) {
  Copy-Tree "$Src\app" "$InstallDir\app" @('.env') @('uploads')
  Copy-Tree "$Src\runtime" "$InstallDir\runtime"
  New-Item -ItemType Directory -Force -Path "$InstallDir\service" | Out-Null
  Copy-Item "$Src\service\ShipDevOps.exe" "$InstallDir\service\ShipDevOps.exe" -Force
  Copy-Item "$Src\uninstall.ps1", "$Src\Uninstall.cmd" $InstallDir -Force
}
$Node = "$InstallDir\runtime\node.exe"

# ---------------------------------------------------------------- 2. MySQL
function Find-MySqlBin {
  if ($MySqlBin) { return $MySqlBin }
  $c = Get-Command mysql.exe -ErrorAction SilentlyContinue
  if ($c) { return Split-Path $c.Source }
  $d = Get-ChildItem "$env:ProgramFiles\MySQL" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Where-Object { Test-Path "$($_.FullName)\bin\mysql.exe" } | Select-Object -First 1
  if ($d) { return "$($d.FullName)\bin" }
  Die 'mysql.exe not found. Give its folder with -MySqlBin ''C:\Program Files\MySQL\MySQL Server 8.4\bin''.'
}
$Fresh = $false
if ($Bundled) {
  Say "Installing the Microsoft Visual C++ 2008 SP1 $PackageArch runtime"
  $p = Start-Process "$Src\prereq\vcredist-2008-$PackageArch.exe" -ArgumentList '/q', '/norestart' -Wait -PassThru
  if ($p.ExitCode -notin 0, 1638, 3010) { Die "Visual C++ runtime setup failed ($($p.ExitCode))" }
  $dbs = Get-Service $DbService -ErrorAction SilentlyContinue
  if ($dbs -and $dbs.Status -ne 'Stopped') { Stop-Service $DbService -Force; Start-Sleep 2 }
  Say 'Installing MySQL'
  if (-not $InPlace) { Copy-Tree "$Src\mysql" "$InstallDir\mysql" }
  $Bin = "$InstallDir\mysql\bin"
  $MyData = "$DataDir\mysql-data"
  $MyIni = "$DataDir\my.ini"
  $ini = @"
# written by the Ship DevOps installer
[mysqld]
basedir="$(("$InstallDir\mysql") -replace '\\', '/')"
datadir="$($MyData -replace '\\', '/')"
port=$DbPort
bind-address=127.0.0.1
character-set-server=utf8mb4
collation-server=utf8mb4_unicode_ci
max_allowed_packet=64M
log-error="$(("$DataDir\logs\mysql.err") -replace '\\', '/')"

[client]
port=$DbPort
"@
  [IO.File]::WriteAllText($MyIni, $ini, $Utf8)
  if (-not (Test-Path "$MyData\mysql\user.frm")) {
    Say 'Creating the MySQL data folder'
    if ((Test-Path $MyData) -and (Get-ChildItem -LiteralPath $MyData -Force | Select-Object -First 1)) {
      Die "MySQL system tables are missing from $MyData. Use a separate data folder or repair the existing installation."
    }
    Copy-Tree "$InstallDir\mysql\data" $MyData
    $Fresh = $true
  }
  if (-not (Get-Service $DbService -ErrorAction SilentlyContinue)) {
    & "$Bin\mysqld.exe" --install $DbService "--defaults-file=$MyIni"
    if ($LASTEXITCODE -ne 0) { Die 'The MySQL service could not be created.' }
  }
  Set-Service $DbService -StartupType Automatic
  Start-Service $DbService
} else {
  $Bin = Find-MySqlBin
  if (-not $RootGiven) { Die 'With -ExistingMySql give the MySQL root password: -RootPassword ''...''' }
}
# wait until MySQL answers ('ping' succeeds even when the password is wrong).
# PowerShell 5.1 turns redirected stderr of programs into errors, so native calls with redirection run with 'Continue'.
function Test-MySqlUp {
  $ErrorActionPreference = 'Continue'
  & "$Bin\mysqladmin.exe" -h 127.0.0.1 -P $DbPort -u root --connect-timeout=2 ping *> $null
  return ($LASTEXITCODE -eq 0)
}
$up = $false
for ($i = 0; $i -lt 60; $i++) { if (Test-MySqlUp) { $up = $true; break }; Start-Sleep 1 }
if (-not $up) { Die "MySQL does not answer on port $DbPort (port in use?) - see $DataDir\logs\mysql.err" }

# run SQL as root; the password goes through a temporary option file, never the command line
$TmpCnf = Join-Path $env:TEMP ("sdv-" + [guid]::NewGuid().ToString('N') + '.cnf')
function Set-RootCnf($pw) {
  $t = "[client]`r`nuser=root`r`nhost=127.0.0.1`r`nport=$DbPort`r`n" + $(if ($pw -ne $null) { "password=`"$pw`"`r`n" } else { '' })
  [IO.File]::WriteAllText($TmpCnf, $t, $Utf8)
}
function Invoke-Sql($sql) {
  $ErrorActionPreference = 'Continue'
  $out = $sql | & "$Bin\mysql.exe" "--defaults-extra-file=$TmpCnf" -N -B 2>&1
  if ($LASTEXITCODE -ne 0) { throw ($out | Out-String) }
  return $out
}
try {
  if ($Fresh) {
    if (-not $RootGiven) { $RootPassword = New-Password }
    Set-RootCnf $null
    Invoke-Sql @"
DELETE FROM mysql.db WHERE Db = 'test' OR Db LIKE 'test\\_%';
DELETE FROM mysql.user WHERE User = '' OR (User = 'root' AND Host NOT IN ('localhost', '127.0.0.1', '::1'));
UPDATE mysql.user SET Password = PASSWORD('$RootPassword') WHERE User = 'root';
DROP DATABASE IF EXISTS test;
FLUSH PRIVILEGES;
"@ | Out-Null
    $RootStatus = $(if ($RootGiven) { 'set to the password you gave (static)' } else { 'generated' })
  } else {
    if (-not $RootGiven) {
      if ($Old['MySQL root password']) { $RootPassword = $Old['MySQL root password'] }
      else { Die 'MySQL is already set up. Run again with -RootPassword ''the current MySQL root password''.' }
    }
    $RootStatus = 'unchanged (existing password)'
  }
  Set-RootCnf $RootPassword
  try { $DbVersion = Invoke-Sql 'SELECT VERSION();' } catch { Die 'The MySQL root password is not correct.' }
  Say "MySQL root password: $RootStatus"

  # ---------------------------------------------------------------- 3. database and user
  # settings live in the data folder, so updating or reinstalling the program keeps them
  $EnvFile = "$DataDir\server.env"
  $OldEnv = "$InstallDir\app\.env"
  if (-not (Test-Path $EnvFile) -and (Test-Path $OldEnv)) { Copy-Item $OldEnv $EnvFile }
  $DbPw = ''
  if (Test-Path $EnvFile) {
    $m = Select-String -Path $EnvFile -Pattern '^DB_PASSWORD=(.*)$' | Select-Object -First 1
    if ($m) { $DbPw = $m.Matches[0].Groups[1].Value.Trim("'", '"') }
    Say 'Existing installation found - keeping its settings and database password.'
  }
  if (-not $DbPw) { $DbPw = New-Password }
  Say "Creating database '$DbName' and user '$DbUser'"
  Invoke-Sql "CREATE DATABASE IF NOT EXISTS ``$DbName`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" | Out-Null
  if ($DbVersion -match '^5\.[56]\.') {
    Invoke-Sql @"
GRANT ALL PRIVILEGES ON ``$DbName``.* TO '$DbUser'@'localhost' IDENTIFIED BY '$DbPw';
GRANT ALL PRIVILEGES ON ``$DbName``.* TO '$DbUser'@'127.0.0.1' IDENTIFIED BY '$DbPw';
"@ | Out-Null
  } else {
    Invoke-Sql @"
CREATE USER IF NOT EXISTS '$DbUser'@'localhost' IDENTIFIED BY '$DbPw';
CREATE USER IF NOT EXISTS '$DbUser'@'127.0.0.1' IDENTIFIED BY '$DbPw';
ALTER USER '$DbUser'@'localhost' IDENTIFIED BY '$DbPw';
ALTER USER '$DbUser'@'127.0.0.1' IDENTIFIED BY '$DbPw';
GRANT ALL PRIVILEGES ON ``$DbName``.* TO '$DbUser'@'localhost';
GRANT ALL PRIVILEGES ON ``$DbName``.* TO '$DbUser'@'127.0.0.1';
"@ | Out-Null
  }
  $FirstInstall = $true
  $t = Invoke-Sql "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$DbName' AND TABLE_NAME='users';"
  if ("$t".Trim() -ne '0') { if ("$(Invoke-Sql "SELECT COUNT(*) FROM ``$DbName``.users;")".Trim() -ne '0') { $FirstInstall = $false } }
} finally { Remove-Item $TmpCnf -Force -ErrorAction SilentlyContinue }

# ---------------------------------------------------------------- 4. settings (.env)
$Uploads = "$DataDir\uploads"
if (Test-Path $EnvFile) {
  $lines = [IO.File]::ReadAllLines($EnvFile)
  $set = @{ PORT = "$Port"; DB_PORT = "$DbPort"; DB_NAME = $DbName; DB_USER = $DbUser; DB_PASSWORD = "'$DbPw'"; UPLOAD_DIR = $Uploads }
  if ($FirstInstall) { $set['ADMIN_PASSWORD'] = "'$AdminPassword'" }
  $seen = @{}
  $lines = $lines | ForEach-Object { if ($_ -match '^([A-Z_]+)=' -and $set.ContainsKey($Matches[1])) { $seen[$Matches[1]] = 1; "$($Matches[1])=$($set[$Matches[1]])" } else { $_ } }
  foreach ($k in $set.Keys) { if (-not $seen[$k]) { $lines += "$k=$($set[$k])" } }
  [IO.File]::WriteAllText($EnvFile, (($lines -join "`r`n") + "`r`n"), $Utf8)
} else {
  $envText = @"
# written by the Ship DevOps installer
PORT=$Port
HOST=0.0.0.0
DB_HOST=127.0.0.1
DB_PORT=$DbPort
DB_USER=$DbUser
DB_PASSWORD='$DbPw'
DB_NAME=$DbName
ADMIN_PASSWORD='$AdminPassword'
UPLOAD_DIR=$Uploads
# set to 1 when the site is served over HTTPS (e.g. behind IIS or nginx)
COOKIE_SECURE=0
"@
  [IO.File]::WriteAllText($EnvFile, $envText, $Utf8)
}
# only SYSTEM and administrators may read the settings and the data (passwords, database files)
& icacls.exe $EnvFile /inheritance:r /grant:r '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null
& icacls.exe $DataDir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
# users may read the logs (Server Manager shows them) and list the data folder
& icacls.exe $DataDir /grant '*S-1-5-32-545:RX' | Out-Null
& icacls.exe "$DataDir\logs" /grant '*S-1-5-32-545:(OI)(CI)RX' | Out-Null

# ---------------------------------------------------------------- 5. service (WinSW)
Say "Creating the service '$AppService'"
$depend = $(if ($Bundled) { "  <depend>$DbService</depend>`r`n" } else { '' })
$esc = { param($s) [Security.SecurityElement]::Escape($s) }
$xml = @"
<service>
  <id>$AppService</id>
  <name>Ship DevOps Server</name>
  <description>Ship DevOps fleet management web server (http://localhost:$Port)</description>
  <executable>$(& $esc $Node)</executable>
  <arguments>src\server.js</arguments>
  <workingdirectory>$(& $esc "$InstallDir\app")</workingdirectory>
  <env name="NODE_ENV" value="production"/>
  <env name="SHIP_ENV_FILE" value="$(& $esc $EnvFile)"/>
$depend  <startmode>Automatic</startmode>
  <onfailure action="restart" delay="5 sec"/>
  <onfailure action="restart" delay="20 sec"/>
  <resetfailure>1 hour</resetfailure>
  <stoptimeout>15 sec</stoptimeout>
  <logpath>$(& $esc "$DataDir\logs")</logpath>
  <log mode="roll-by-size"><sizeThreshold>10240</sizeThreshold><keepFiles>8</keepFiles></log>
</service>
"@
[IO.File]::WriteAllText("$InstallDir\service\ShipDevOps.xml", $xml, $Utf8)
$Wrapper = "$InstallDir\service\ShipDevOps.exe"
if (Get-Service $AppService -ErrorAction SilentlyContinue) { & $Wrapper refresh | Out-Null }
else { & $Wrapper install | Out-Null; if ($LASTEXITCODE -ne 0) { Die 'The service could not be created.' } }
Start-Service $AppService

# the Server Manager (tray) runs as a normal user: let interactive users start and stop the two services,
# read the logs, and find the ports
$sddl = 'D:(A;;CCLCSWRPWPDTLOCRRC;;;SY)(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;BA)(A;;CCLCSWRPWPDTLOCRRC;;;IU)(A;;CCLCSWLOCRRC;;;SU)'
foreach ($s in @($AppService) + $(if ($Bundled) { @($DbService) } else { @() })) { & sc.exe sdset $s $sddl | Out-Null }
$info = [ordered]@{ port = $Port; dbPort = $DbPort; dataDir = $DataDir; logs = "$DataDir\logs"; services = @{ web = $AppService; mysql = $(if ($Bundled) { $DbService } else { $null }) } }
[IO.File]::WriteAllText($PortsFile, ($info | ConvertTo-Json), $Utf8)
[IO.File]::WriteAllText($PortsKeep, ($info | ConvertTo-Json), $Utf8)

if (-not $NoFirewall) {
  Get-NetFirewallRule -DisplayName 'Ship DevOps Server' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -DisplayName 'Ship DevOps Server' -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Domain, Private | Out-Null
  Say "Firewall: port $Port opened for domain and private networks"
}

Say 'Waiting for the server to start'
$ok = $false
for ($i = 0; $i -lt 60; $i++) {
  try { $r = Invoke-WebRequest "http://127.0.0.1:$Port/license.html" -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -eq 200) { $ok = $true; break } } catch { }
  Start-Sleep 1
}
if (-not $ok) { Die "The server did not start - see the logs in $DataDir\logs" }

# ---------------------------------------------------------------- 6. credentials and summary
Push-Location "$InstallDir\app"
$MachineId = & $Node -e "console.log(require('./license/license').machineId())"
Pop-Location
$cred = @"
Ship DevOps - installed $(Get-Date -Format 'yyyy.M.d HH:mm')

MySQL root password  : $RootPassword   ($RootStatus)
MySQL port           : $DbPort   (127.0.0.1 only)
Database             : $DbName
Database user        : $DbUser
Database password    : $DbPw
$(if ($FirstInstall) { "Web user             : admin`r`nWeb password         : $AdminPassword" } else { 'Web users            : unchanged (the database already had users)' })
Machine ID           : $MachineId

Services             : $AppService (web server)$(if ($Bundled) { ", $DbService (MySQL)" })
Settings             : $EnvFile
Uploaded files       : $Uploads
Logs                 : $DataDir\logs
"@
[IO.File]::WriteAllText($CredFile, $cred, $Utf8)

$ips = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' }).IPAddress
Write-Host ''
Write-Host '------------------------------------------------------------'
Write-Host ' Ship DevOps is running.' -ForegroundColor Green
Write-Host ''
Write-Host " 1. Activate it: open http://localhost:$Port and enter the license key,"
Write-Host "    or choose Free mode if your edition offers it."
Write-Host "    Machine ID of this server: $MachineId"
Write-Host ''
Write-Host ' 2. Open in a web browser or the desktop client:'
foreach ($ip in $ips) { Write-Host "      http://${ip}:$Port" }
if ($FirstInstall) { Write-Host ''; Write-Host "    User: admin    Password: $AdminPassword" }
Write-Host ''
Write-Host " Passwords are saved in $CredFile (administrators only)."
Write-Host '------------------------------------------------------------'
if (-not $NoBrowser) { Start-Process "http://localhost:$Port/license.html" }
if ($FromSetup) { Stop-Transcript | Out-Null }
