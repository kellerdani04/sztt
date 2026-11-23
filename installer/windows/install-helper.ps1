# Modelio Describe-UML -- telepito segedszkript (Windows PowerShell 5.1)
# Az Inno Setup varazslo hivja; kezzel is futtathato:
#   powershell -ExecutionPolicy Bypass -File install-helper.ps1 -Target "$env:USERPROFILE\.modelio\5.4" -Manifest manifest.json
# A haladast a -ProgressFile-ba irja ("szazalek|uzenet"), a naplot a <Target>\uml-setup.log-ba.
param(
    [Parameter(Mandatory = $true)][string]$Target,
    [Parameter(Mandatory = $true)][string]$Manifest,
    [string]$Components = "runtime,model",
    [string]$ModelSource = "github",
    [string]$Token = "",
    [string]$TokenFile = "",
    [string]$ModelFile = "",
    [string]$ProgressFile = "",
    [string]$ModelioVersion = "5.4",
    [switch]$InstallModelio,
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$macros = Join-Path $Target 'macros'
$umlDir = Join-Path $Target 'uml-model'
$logFile = Join-Path $Target 'uml-setup.log'
$tmp = Join-Path ([IO.Path]::GetTempPath()) 'modelio-describe-uml-setup'
if ($TokenFile -and (Test-Path $TokenFile)) {
    $Token = (Get-Content -Raw -Encoding UTF8 $TokenFile).Trim()
    Remove-Item -Force $TokenFile -ErrorAction SilentlyContinue
}

function Log([string]$m) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'HH:mm:ss'), $m
    try { Add-Content -Path $logFile -Value $line -Encoding UTF8 } catch { }
}

function Progress([double]$pct, [string]$msg) {
    Log ("{0,3:N0}% {1}" -f $pct, $msg)
    if ($ProgressFile) {
        try { [IO.File]::WriteAllText($ProgressFile, ("{0:N0}|{1}" -f $pct, $msg), [Text.Encoding]::UTF8) } catch { }
    }
}

function Fail([string]$msg) {
    Log ("HIBA: " + $msg)
    if ($ProgressFile) { try { [IO.File]::WriteAllText($ProgressFile, "ERR|" + $msg, [Text.Encoding]::UTF8) } catch { } }
    exit 1
}

function Get-File([string]$Url, [string]$Dest, [hashtable]$Headers, [double]$P0, [double]$P1, [string]$Label) {
    $cur = $Url
    $hdr = $Headers
    for ($i = 0; $i -lt 6; $i++) {
        $req = [Net.HttpWebRequest]::Create($cur)
        $req.AllowAutoRedirect = $false
        $req.UserAgent = 'modelio-describe-uml-setup'
        $req.Timeout = 60000
        $req.ReadWriteTimeout = 120000
        foreach ($k in $hdr.Keys) {
            if ($k -eq 'Accept') { $req.Accept = $hdr[$k] } else { $req.Headers[$k] = $hdr[$k] }
        }
        try {
            $resp = $req.GetResponse()
        } catch [Net.WebException] {
            $r = $_.Exception.Response
            $code = if ($r) { [int]$r.StatusCode } else { 0 }
            throw ("Letoltesi hiba ({0}): HTTP {1} {2}" -f $Label, $code, $_.Exception.Message)
        }
        $code = [int]$resp.StatusCode
        if ($code -ge 300 -and $code -lt 400) {
            $cur = $resp.Headers['Location']
            $resp.Close()
            $hdr = @{}      # az atiranyitott (alairt) cimre nem kuldunk Authorization fejlecet
            continue
        }
        $total = $resp.ContentLength
        $in = $resp.GetResponseStream()
        $out = [IO.File]::Create($Dest)
        $buf = New-Object byte[] 1048576
        $got = 0
        $last = Get-Date
        try {
            while (($n = $in.Read($buf, 0, $buf.Length)) -gt 0) {
                $out.Write($buf, 0, $n)
                $got += $n
                if (((Get-Date) - $last).TotalMilliseconds -gt 700) {
                    $last = Get-Date
                    $frac = if ($total -gt 0) { $got / $total } else { 0 }
                    Progress ($P0 + ($P1 - $P0) * $frac) ("{0}: {1:N0} / {2:N0} MB" -f $Label, ($got / 1MB), ($total / 1MB))
                }
            }
        } finally {
            $out.Close(); $in.Close(); $resp.Close()
        }
        return
    }
    throw "Tul sok atiranyitas: $Url"
}

function Test-Sha([string]$Path, [string]$Expected, [string]$What) {
    if (-not $Expected) { return }
    $h = (Get-FileHash -Algorithm SHA256 -Path $Path).Hash.ToLower()
    if ($h -ne $Expected.ToLower()) { throw "Hibas ellenorzoosszeg ($What): $h" }
}

function Update-Catalog {
    $ours = New-Object Xml.XmlDocument
    $ours.Load((Join-Path $macros 'catalog-entries.xml'))
    $catPath = Join-Path $macros '.catalog'
    $cat = New-Object Xml.XmlDocument
    if (Test-Path $catPath) {
        $bak = $catPath + '.uml-setup.bak'
        if (-not (Test-Path $bak)) { Copy-Item $catPath $bak }
        $cat.Load($catPath)
    } else {
        $cat.LoadXml('<?xml version="1.0" ?><catalog></catalog>')
    }
    $root = $cat.DocumentElement
    foreach ($s in @($ours.DocumentElement.SelectNodes('script'))) {
        $p = $s.GetAttribute('path')
        foreach ($old in @($root.SelectNodes('script'))) {
            if ($old.GetAttribute('path') -eq $p) { [void]$root.RemoveChild($old) }
        }
        [void]$root.AppendChild($cat.ImportNode($s, $true))
    }
    $ws = New-Object Xml.XmlWriterSettings
    $ws.Indent = $true
    $ws.Encoding = New-Object Text.UTF8Encoding($false)
    $xw = [Xml.XmlWriter]::Create($catPath, $ws)
    $cat.Save($xw)
    $xw.Close()
}

function Remove-CatalogEntries {
    $catPath = Join-Path $macros '.catalog'
    $oursPath = Join-Path $macros 'catalog-entries.xml'
    if (-not (Test-Path $catPath) -or -not (Test-Path $oursPath)) { return }
    $ours = New-Object Xml.XmlDocument; $ours.Load($oursPath)
    $cat = New-Object Xml.XmlDocument; $cat.Load($catPath)
    $root = $cat.DocumentElement
    foreach ($s in @($ours.DocumentElement.SelectNodes('script'))) {
        $p = $s.GetAttribute('path')
        foreach ($old in @($root.SelectNodes('script'))) {
            if ($old.GetAttribute('path') -eq $p) { [void]$root.RemoveChild($old) }
        }
    }
    $cat.Save($catPath)
}

# ------------------------------------------------------------------ eltavolitas
if ($Uninstall) {
    try {
        Remove-CatalogEntries
        if (Test-Path $umlDir) { Remove-Item -Recurse -Force $umlDir }
    } catch { Log ("Eltavolitasi hiba: " + $_.Exception.Message) }
    exit 0
}

# ------------------------------------------------------------------ telepites
try {
    New-Item -ItemType Directory -Force -Path $Target, $macros, $tmp | Out-Null
    $m = Get-Content -Raw -Encoding UTF8 $Manifest | ConvertFrom-Json
    $want = @($Components.Split(',') | ForEach-Object { $_.Trim() })

    Progress 2 'Makrok beallitasa...'
    if ($ModelioVersion -ne '5.4') {
        foreach ($f in Get-ChildItem $macros -Filter *.py) {
            $t = [IO.File]::ReadAllText($f.FullName)
            $n = $t.Replace('".modelio", "5.4"', '".modelio", "' + $ModelioVersion + '"')
            if ($n -ne $t) { [IO.File]::WriteAllText($f.FullName, $n, (New-Object Text.UTF8Encoding($false))) }
        }
    }
    Update-Catalog

    if ($InstallModelio) {
        Progress 4 'Modelio letoltese...'
        $exe = Join-Path $tmp 'modelio-installer.exe'
        Get-File $m.modelio.windows_exe $exe @{} 4 14 'Modelio'
        Progress 15 'Modelio telepito inditasa (kovesd a megjeleno varazslot)...'
        Start-Process -FilePath $exe -Wait
    }

    if ($want -contains 'runtime') {
        $rt = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64' -ErrorAction SilentlyContinue
        if (-not $rt -or $rt.Installed -ne 1) {
            Progress 16 'Visual C++ futtatokornyezet telepitese...'
            $vc = Join-Path $tmp 'vc_redist.x64.exe'
            Get-File $m.vc_redist $vc @{} 16 18 'VC++'
            Start-Process -FilePath $vc -ArgumentList '/install', '/quiet', '/norestart' -Wait
        }
        Progress 20 'llama.cpp letoltese...'
        $zip = Join-Path $tmp 'llama.zip'
        Get-File $m.llama_cpp.windows.url $zip @{} 20 30 'llama.cpp'
        Test-Sha $zip $m.llama_cpp.windows.sha256 'llama.cpp'
        Progress 31 'llama.cpp kicsomagolasa...'
        $ex = Join-Path $tmp 'llama'
        if (Test-Path $ex) { Remove-Item -Recurse -Force $ex }
        Expand-Archive -Path $zip -DestinationPath $ex -Force
        New-Item -ItemType Directory -Force -Path $umlDir | Out-Null
        $srv = Get-ChildItem $ex -Recurse -Filter 'llama-server.exe' | Select-Object -First 1
        if (-not $srv) { throw 'A llama.cpp csomagban nincs llama-server.exe.' }
        $dir = $srv.DirectoryName
        Get-ChildItem $dir | Where-Object { $_.Name -like '*.dll' -or $_.Name -eq 'llama-server.exe' -or $_.Name -like 'LICENSE*' } |
            ForEach-Object { Copy-Item $_.FullName $umlDir -Force }
        Remove-Item -Recurse -Force $ex
    }

    if ($want -contains 'model') {
        New-Item -ItemType Directory -Force -Path $umlDir | Out-Null
        $final = Join-Path $umlDir $m.model.file
        if ($ModelSource -eq 'file') {
            if (-not (Test-Path $ModelFile)) { throw "A megadott modellfajl nem letezik: $ModelFile" }
            Progress 35 'Modell masolasa...'
            Copy-Item $ModelFile $final -Force
            Test-Sha $final $m.model.sha256 'modell'
        } elseif ($ModelSource -eq 'github') {
            if (-not $m.model.release_repo) { throw 'A manifestben nincs megadva a modell forrasa (release_repo).' }
            if (-not $Token) { throw 'A privat repobol valo letolteshez GitHub token kell.' }
            $api = @{ 'Authorization' = "Bearer $Token"; 'User-Agent' = 'modelio-describe-uml-setup'; 'Accept' = 'application/vnd.github+json' }
            $rel = Invoke-RestMethod -Uri ("https://api.github.com/repos/{0}/releases/tags/{1}" -f $m.model.release_repo, $m.model.release_tag) -Headers $api
            $partFiles = @()
            $i = 0
            $np = @($m.model.parts).Count
            foreach ($p in $m.model.parts) {
                $asset = $rel.assets | Where-Object { $_.name -eq $p.name } | Select-Object -First 1
                if (-not $asset) { throw ("A release-ben nincs ilyen fajl: " + $p.name) }
                $dest = Join-Path $tmp $p.name
                $p0 = 35 + 55.0 * $i / $np
                $p1 = 35 + 55.0 * ($i + 1) / $np
                Get-File $asset.url $dest @{ 'Authorization' = "Bearer $Token"; 'Accept' = 'application/octet-stream' } $p0 $p1 ("Modell {0}/{1}" -f ($i + 1), $np)
                Test-Sha $dest $p.sha256 $p.name
                $partFiles += $dest
                $i++
            }
            Progress 91 'Modell osszefuzese...'
            $joined = $final + '.part'
            $out = [IO.File]::Create($joined)
            foreach ($pf in $partFiles) {
                $in = [IO.File]::OpenRead($pf)
                $in.CopyTo($out, 4MB)
                $in.Close()
                Remove-Item $pf -Force
            }
            $out.Close()
            Progress 95 'Modell ellenorzese...'
            Test-Sha $joined $m.model.sha256 'modell'
            Move-Item $joined $final -Force
        }
    }

    $settings = Join-Path $Target 'ai-settings.json'
    $cfg = '{' + "`n" + '  "provider": "uml",' + "`n" + '  "base_url": "http://127.0.0.1:8089/v1",' + "`n" + '  "model": "uml-qwen3.5-4b",' + "`n" + '  "key_enc": ""' + "`n" + '}'
    $writeCfg = -not (Test-Path $settings)
    if (-not $writeCfg) {
        try {
            $cur = Get-Content -Raw -Encoding UTF8 $settings | ConvertFrom-Json
            if (-not $cur.provider -or $cur.provider -eq 'none') { $writeCfg = $true }
        } catch { $writeCfg = $true }
    }
    if ($writeCfg) { [IO.File]::WriteAllText($settings, $cfg, (New-Object Text.UTF8Encoding($false))) }
    if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
    Progress 100 'KESZ'
    exit 0
} catch {
    Fail $_.Exception.Message
}
