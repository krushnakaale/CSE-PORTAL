param([string]$Address)

$ErrorActionPreference = 'Stop'
if ($Address -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' -or
    $Address -notmatch '^(\d{1,3}\.){3}\d{1,3}$') {
    throw 'Pass your trusted private adapter address. Usage: start-cse-portal.bat --lan 192.168.x.x'
}

$adapter = Get-NetIPAddress -AddressFamily IPv4 -IPAddress $Address | Select-Object -First 1
$profile = Get-NetConnectionProfile -InterfaceIndex $adapter.InterfaceIndex
if ($profile.NetworkCategory -ne 'Private') {
    throw 'LAN preview requires an address on a Windows Private network.'
}

$frontend = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$logs = (Resolve-Path (Join-Path $frontend '..\storage\temporary')).Path
$url = "http://${Address}:5173"
$listener = Get-NetTCPConnection -LocalAddress $Address -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue

if (!$listener) {
    $env:CSE_PREVIEW_LAN_HOST = $Address
    $launch = @{
        FilePath = (Get-Command node.exe -ErrorAction Stop).Source
        WorkingDirectory = $frontend
        ArgumentList = 'node_modules/vite/bin/vite.js', '--port', '5173', '--strictPort'
        WindowStyle = 'Hidden'
        RedirectStandardOutput = Join-Path $logs 'lan-preview.stdout.log'
        RedirectStandardError = Join-Path $logs 'lan-preview.stderr.log'
        PassThru = $true
    }
    $preview = Start-Process @launch
}

for ($attempt = 0; $attempt -lt 20; $attempt++) {
    try {
        $page = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
        $health = Invoke-RestMethod -Uri "$url/api/v1/health" -TimeoutSec 2
        if ($page.StatusCode -eq 200 -and $page.Content -match 'CSE Department Portal' -and $health.database -eq 'connected') {
            Write-Host "Trusted LAN preview: $url"
            if ($preview) { Write-Host "Preview Node process ID: $($preview.Id)" }
            return
        }
    } catch {
        Start-Sleep -Milliseconds 500
    }
}

if ($preview -and !$preview.HasExited) { Stop-Process -Id $preview.Id }
throw "LAN preview at $url failed its portal health check. See storage\temporary\lan-preview.stderr.log."
