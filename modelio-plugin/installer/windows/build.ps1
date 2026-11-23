# A Windows telepito (Inno Setup) epitese.  Hasznalat:  powershell -ExecutionPolicy Bypass -File installer\windows\build.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$cands = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe")
$iscc = $cands | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) {
    Write-Host 'Az Inno Setup 6 nincs telepitve. Telepites:  winget install -e --id JRSoftware.InnoSetup' -ForegroundColor Yellow
    exit 1
}
& $iscc (Join-Path $here 'setup.iss')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Get-ChildItem (Join-Path $here '..\..\dist') -Filter 'ModelioDescribeUML-Setup-*.exe' | ForEach-Object { Write-Host ("Kesz: " + $_.FullName) }
