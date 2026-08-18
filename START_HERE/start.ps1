# Attender launcher — serves STRUCTURE, saves to SAVE DATA, opens Chrome
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$structure = Join-Path $root "STRUCTURE"
$saveData = Join-Path $root "SAVE DATA"
$serverPy = Join-Path $PSScriptRoot "server.py"
$port = 8000
$url = "http://localhost:$port/"

if (-not (Test-Path $structure)) {
    Write-Host "STRUCTURE folder not found at: $structure" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path $serverPy)) {
    Write-Host "server.py not found at: $serverPy" -ForegroundColor Red
    exit 1
}

New-Item -ItemType Directory -Force -Path $saveData | Out-Null

# Free the port if something leftover is bound (our previous server)
$existing = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique
foreach ($procId in $existing) {
    try {
        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
        if ($proc -and ($proc.ProcessName -match "python|py")) {
            Write-Host "Stopping previous server (PID $procId)..."
            Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
            Start-Sleep -Milliseconds 400
        }
    } catch {}
}

function Find-Python {
    foreach ($cmd in @("python", "py", "python3")) {
        try {
            $v = & $cmd --version 2>&1
            if ($LASTEXITCODE -eq 0 -or $v -match "Python") { return $cmd }
        } catch {}
    }
    return $null
}

$python = Find-Python
if (-not $python) {
    Write-Host "Python is required to run the local web server." -ForegroundColor Red
    Write-Host "Install from https://www.python.org/downloads/ (check 'Add to PATH'), then run START_HERE again."
    Read-Host "Press Enter to close"
    exit 1
}

Write-Host ""
Write-Host "  Attender" -ForegroundColor Cyan
Write-Host "  Serving:  $structure"
Write-Host "  SAVE DATA: $saveData"
Write-Host "  URL:      $url"
Write-Host "  Close this window to stop the server."
Write-Host ""

$server = Start-Process -FilePath $python -ArgumentList $serverPy `
    -WorkingDirectory $root `
    -PassThru `
    -WindowStyle Hidden

Start-Sleep -Seconds 1

$chromePaths = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$chrome = $chromePaths | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($chrome) {
    Start-Process $chrome $url
} else {
    $edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    if (-not (Test-Path $edge)) { $edge = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" }
    if (Test-Path $edge) {
        Start-Process $edge $url
    } else {
        Start-Process $url
    }
}

Write-Host "Browser opened. Server running (PID $($server.Id))." -ForegroundColor Green
Write-Host "All check-ins and profile data save into SAVE DATA."
Write-Host "Press Ctrl+C or close this window to stop."

try {
    Wait-Process -Id $server.Id
} finally {
    if (-not $server.HasExited) {
        Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue
    }
}
