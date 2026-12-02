param(
    [ValidateRange(1024, 65535)]
    [int]$Port = 3789,
    [switch]$NoBrowser,
    [switch]$OpenOnly
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$baseUrl = "http://127.0.0.1:$Port"
$studioUrl = "$baseUrl/scenes/muse-daily.html#all"
$healthUrl = "$baseUrl/api/health"
$dataDir = Join-Path $root 'data'
$logFile = Join-Path $dataDir 'launcher.log'
$serverOutLog = Join-Path $dataDir 'server.out.log'
$serverErrLog = Join-Path $dataDir 'server.err.log'

function Write-LauncherLog {
    param([string]$Message)
    try {
        New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
        $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
        Add-Content -Path $logFile -Value $line -Encoding UTF8
    }
    catch {
    }
}

function Show-LauncherError {
    param([string]$Message)
    Write-LauncherLog "ERROR: $Message"
    if (-not $NoBrowser) {
        try {
            Add-Type -AssemblyName System.Windows.Forms
            [System.Windows.Forms.MessageBox]::Show(
                $Message,
                'Muse AI 员工办公室',
                [System.Windows.Forms.MessageBoxButtons]::OK,
                [System.Windows.Forms.MessageBoxIcon]::Error
            ) | Out-Null
        }
        catch {
        }
    }
    [Console]::Error.WriteLine($Message)
}

function Test-OfficeHealth {
    param([string]$Url)
    try {
        $res = Invoke-RestMethod -Uri "$Url/api/health" -TimeoutSec 2
        return ($null -ne $res -and $res.ok -eq $true -and $res.mode -eq 'local-server')
    }
    catch {
        return $false
    }
}

function Test-PortInUse {
    param([int]$TargetPort)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect('127.0.0.1', $TargetPort, $null, $null)
        $connected = $iar.AsyncWaitHandle.WaitOne(250, $false)
        if ($connected -and $client.Connected) {
            $client.EndConnect($iar)
            return $true
        }
        return $false
    }
    catch {
        return $false
    }
    finally {
        $client.Dispose()
    }
}

function Resolve-NodeExe {
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source -and (Test-Path $cmd.Source)) {
        return $cmd.Source
    }

    $candidates = @()
    if ($env:LOCALAPPDATA) {
        $wingetPkgs = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
        if (Test-Path $wingetPkgs) {
            $found = Get-ChildItem -Path $wingetPkgs -Filter 'node.exe' -Recurse -ErrorAction SilentlyContinue |
                Select-Object -First 1 -ExpandProperty FullName
            if ($found) { $candidates += $found }
        }
    }
    if ($env:ProgramFiles) {
        $candidates += (Join-Path $env:ProgramFiles 'nodejs\node.exe')
    }
    if (${env:ProgramFiles(x86)}) {
        $candidates += (Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe')
    }

    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path $candidate)) {
            return $candidate
        }
    }
    throw '未找到 Node.js（node.exe），请先安装 Node.js 后再启动。'
}

function Open-OfficeBrowser {
    param([string]$Url)
    try {
        Start-Process -FilePath $Url | Out-Null
        return
    }
    catch {
        $browserRoots = @(
            ${env:ProgramFiles(x86)},
            $env:ProgramFiles,
            $env:LOCALAPPDATA
        ) | Where-Object { $_ }

        $relPaths = @(
            'Microsoft\Edge\Application\msedge.exe',
            'Google\Chrome\Application\chrome.exe',
            'Mozilla Firefox\firefox.exe'
        )

        foreach ($base in $browserRoots) {
            foreach ($rel in $relPaths) {
                $exe = Join-Path $base $rel
                if (Test-Path $exe) {
                    Start-Process -FilePath $exe -ArgumentList $Url | Out-Null
                    return
                }
            }
        }
        throw "无法自动打开浏览器，请手动访问：$Url"
    }
}

function Start-OfficeServer {
    $serverScript = Join-Path $root 'server.mjs'
    if (-not (Test-Path $serverScript)) {
        throw "未找到服务端入口文件：$serverScript"
    }
    if (Test-PortInUse -TargetPort $Port) {
        throw "端口 $Port 已被其他程序占用，无法启动 Muse AI 员工办公室服务。"
    }

    $nodeExe = Resolve-NodeExe
    New-Item -ItemType Directory -Force -Path $dataDir | Out-Null

    $prevPort = $env:PORT
    $proc = $null
    try {
        $env:PORT = [string]$Port
        $proc = Start-Process -FilePath $nodeExe `
            -ArgumentList 'server.mjs' `
            -WorkingDirectory $root `
            -WindowStyle Hidden `
            -RedirectStandardOutput $serverOutLog `
            -RedirectStandardError $serverErrLog `
            -PassThru
    }
    finally {
        if ($null -eq $prevPort) {
            Remove-Item Env:PORT -ErrorAction SilentlyContinue
        }
        else {
            $env:PORT = $prevPort
        }
    }

    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 250
        if (Test-OfficeHealth -Url $baseUrl) {
            Write-LauncherLog "Started server PID $($proc.Id) on port $Port."
            return
        }
        if ($proc -and $proc.HasExited) {
            break
        }
    }

    $errTail = ''
    if (Test-Path $serverErrLog) {
        $errTail = (Get-Content -Path $serverErrLog -Tail 8 -ErrorAction SilentlyContinue) -join "`n"
    }
    if ($errTail) {
        throw "Muse AI 员工办公室服务启动失败：`n$errTail"
    }
    throw "Muse AI 员工办公室服务启动超时（端口 $Port 未响应）。"
}

try {
    if ($OpenOnly) {
        Open-OfficeBrowser -Url $studioUrl
        exit 0
    }

    $mutex = [System.Threading.Mutex]::new($false, "Local\MuseOfficeLauncher-$Port")
    $mutexHeld = $false
    try {
        try {
            $mutexHeld = $mutex.WaitOne([TimeSpan]::FromSeconds(20))
        }
        catch [System.Threading.AbandonedMutexException] {
            $mutexHeld = $true
        }
        if (-not $mutexHeld) {
            throw '等待另一个启动进程超时，请稍后重试。'
        }

        if (-not (Test-OfficeHealth -Url $baseUrl)) {
            Start-OfficeServer
        }
    }
    finally {
        if ($mutexHeld) {
            $mutex.ReleaseMutex()
        }
        $mutex.Dispose()
    }

    if (-not $NoBrowser) {
        Open-OfficeBrowser -Url $studioUrl
    }
    exit 0
}
catch {
    Show-LauncherError -Message $_.Exception.Message
    exit 1
}
