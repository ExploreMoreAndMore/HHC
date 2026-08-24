param(
    [int]$Port = 5173,
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$projectRoot = [System.IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
$projectRootPrefix = $projectRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
$utf8 = [System.Text.UTF8Encoding]::new($false)
$crlf = [string][char]13 + [string][char]10

function Get-ContentType([string]$Path) {
    switch ([System.IO.Path]::GetExtension($Path).ToLowerInvariant()) {
        '.html' { return 'text/html; charset=utf-8' }
        '.css'  { return 'text/css; charset=utf-8' }
        '.js'   { return 'text/javascript; charset=utf-8' }
        '.json' { return 'application/json; charset=utf-8' }
        '.webmanifest' { return 'application/manifest+json; charset=utf-8' }
        '.svg'  { return 'image/svg+xml' }
        '.png'  { return 'image/png' }
        '.jpg'  { return 'image/jpeg' }
        '.jpeg' { return 'image/jpeg' }
        '.ico'  { return 'image/x-icon' }
        default { return 'application/octet-stream' }
    }
}

function Write-HttpResponse($Stream, [string]$Status, [string]$ContentType, [byte[]]$Body) {
    $header = 'HTTP/1.1 ' + $Status + $crlf +
        'Content-Type: ' + $ContentType + $crlf +
        'Content-Length: ' + $Body.Length + $crlf +
        'Cache-Control: no-store' + $crlf +
        'Connection: close' + $crlf + $crlf
    $headerBytes = $utf8.GetBytes($header)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($Body.Length -gt 0) {
        $Stream.Write($Body, 0, $Body.Length)
    }
}

try {
    $listener.Start()
    $url = 'http://localhost:' + $Port + '/'
    Write-Host ''
    Write-Host 'HHC Music Pitch Tracker is running:' -ForegroundColor Cyan
    Write-Host $url -ForegroundColor Green
    Write-Host 'Keep this window open; press Ctrl+C to stop the server.' -ForegroundColor DarkGray
    Write-Host ''
    if (-not $NoBrowser) {
        Start-Process $url
    }

    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $stream = $client.GetStream()
            # Browsers may open an idle speculative connection. Do not let one
            # such connection block every later request to this tiny server.
            $stream.ReadTimeout = 2500
            $reader = [System.IO.StreamReader]::new(
                $stream,
                [System.Text.Encoding]::ASCII,
                $false,
                1024,
                $true
            )

            $requestLine = $reader.ReadLine()
            if ([string]::IsNullOrWhiteSpace($requestLine)) {
                continue
            }

            while ($true) {
                $line = $reader.ReadLine()
                if ([string]::IsNullOrEmpty($line)) { break }
            }

            $parts = $requestLine.Split(' ')
            if ($parts.Length -lt 2 -or $parts[0] -ne 'GET') {
                $body = $utf8.GetBytes('Method not allowed')
                Write-HttpResponse $stream '405 Method Not Allowed' 'text/plain; charset=utf-8' $body
                continue
            }

            $requestPath = [System.Uri]::UnescapeDataString($parts[1].Split('?')[0])
            if ($requestPath -eq '/') { $requestPath = '/index.html' }
            $relativePath = $requestPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            $filePath = [System.IO.Path]::GetFullPath((Join-Path $projectRoot $relativePath))

            if (-not $filePath.StartsWith($projectRootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                $body = $utf8.GetBytes('Forbidden')
                Write-HttpResponse $stream '403 Forbidden' 'text/plain; charset=utf-8' $body
                continue
            }

            if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
                $body = $utf8.GetBytes('Not found')
                Write-HttpResponse $stream '404 Not Found' 'text/plain; charset=utf-8' $body
                continue
            }

            $body = [System.IO.File]::ReadAllBytes($filePath)
            Write-HttpResponse $stream '200 OK' (Get-ContentType $filePath) $body
        }
        catch {
            Write-Warning $_.Exception.Message
        }
        finally {
            $client.Dispose()
        }
    }
}
finally {
    $listener.Stop()
}
