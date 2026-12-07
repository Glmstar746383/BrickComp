param(
  [string]$SourceDir = "d:\build ap\BrickComp",
  [string]$OutDir = "d:\build ap\BrickComp\releases"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$Pkg = Get-Content (Join-Path $RepoRoot "package.json") -Raw | ConvertFrom-Json
$Version = if ($Pkg.version) { [string]$Pkg.version } else { "1.0.0" }

$ExePath = Join-Path $SourceDir "BrickComp.exe"
$DllPath = Join-Path $SourceDir "WebView2Loader.dll"
if (-not (Test-Path $ExePath)) { throw "Missing $ExePath" }
if (-not (Test-Path $DllPath)) { throw "Missing $DllPath" }

# Locate makensis.exe
$Makensis = $null
$Cmd = Get-Command makensis -ErrorAction SilentlyContinue
if ($Cmd) {
  $Makensis = $Cmd.Source
} else {
  $StaticCandidates = @(
    "C:\Program Files (x86)\NSIS\makensis.exe",
    "C:\Program Files\NSIS\makensis.exe"
  )
  foreach ($p in $StaticCandidates) {
    if (Test-Path $p) { $Makensis = $p; break }
  }
  if (-not $Makensis) {
    $Cached = Get-ChildItem "$env:LOCALAPPDATA\electron-builder\Cache\nsis-*\*\makensis.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($Cached) { $Makensis = $Cached.FullName }
  }
}
if (-not $Makensis) {
  throw "makensis.exe not found. Install NSIS or ensure electron-builder NSIS cache exists."
}

New-Item -ItemType Directory -Force $OutDir | Out-Null

$SetupExe = Join-Path $OutDir "BrickComp-Setup-$Version.exe"
$PortableZip = Join-Path $OutDir "BrickComp-Portable-$Version-win64.zip"
$NsiPath = Join-Path $RepoRoot "installer\BrickComp.nsi"
$IconPath = Join-Path $RepoRoot "src-tauri\icons\icon.ico"

Write-Output "Using NSIS: $Makensis"
Write-Output "Building BrickComp-Setup-$Version.exe..."
& $Makensis `
  "/INPUTCHARSET" "UTF8" `
  "/DAPP_VERSION=$Version" `
  "/DSOURCE_DIR=$SourceDir" `
  "/DICON_PATH=$IconPath" `
  "/DOUT_FILE=$SetupExe" `
  "$NsiPath"
if ($LASTEXITCODE -ne 0) { throw "makensis failed with exit code $LASTEXITCODE" }

Write-Output "Building BrickComp-Portable-$Version-win64.zip..."
if (Test-Path $PortableZip) { Remove-Item $PortableZip -Force }
Compress-Archive -Path $ExePath, $DllPath -DestinationPath $PortableZip -CompressionLevel Optimal -Force

Get-Item $SetupExe, $PortableZip | ForEach-Object {
  $mb = [math]::Round($_.Length / 1MB, 2)
  Write-Output "BUILT: $($_.FullName) ($mb MB)"
}
