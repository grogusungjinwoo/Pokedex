$ErrorActionPreference = 'Stop'

$PreferredPort = 5173
$Port = $PreferredPort
$Url = "http://127.0.0.1:$Port/"
$Root = Resolve-Path (Join-Path $PSScriptRoot '..')
$LogRoot = Join-Path $env:LOCALAPPDATA '3D Pokedex Lab'

function Show-LaunchError {
    param([string] $Message)

    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show($Message, '3D Pokedex Lab', 'OK', 'Error') | Out-Null
}

function Find-FirstExistingPath {
    param([string[]] $Candidates)

    foreach ($candidate in $Candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) {
            return $candidate
        }
    }

    return $null
}

function Find-Node {
    $command = Get-Command node -ErrorAction SilentlyContinue
    $candidates = @(
        $command.Source,
        (Join-Path $env:LOCALAPPDATA 'OpenAI\Codex\bin\node.exe'),
        (Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe')
    )

    return Find-FirstExistingPath $candidates
}

function Find-AppBrowser {
    $chromeCommand = Get-Command chrome.exe -ErrorAction SilentlyContinue
    $edgeCommand = Get-Command msedge.exe -ErrorAction SilentlyContinue
    $programFilesX86 = ${env:ProgramFiles(x86)}
    $candidates = @(
        (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
        $(if ($programFilesX86) { Join-Path $programFilesX86 'Google\Chrome\Application\chrome.exe' }),
        $chromeCommand.Source,
        (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
        $(if ($programFilesX86) { Join-Path $programFilesX86 'Microsoft\Edge\Application\msedge.exe' }),
        $edgeCommand.Source
    )

    return Find-FirstExistingPath $candidates
}

function Get-PokedexUrl {
    param([int] $CandidatePort)

    return "http://127.0.0.1:$CandidatePort/"
}

function Test-PokedexServer {
    param([int] $CandidatePort = $script:Port)

    try {
        $candidateUrl = Get-PokedexUrl $CandidatePort
        $response = Invoke-WebRequest -UseBasicParsing -Uri $candidateUrl -TimeoutSec 2
        return ($response.StatusCode -eq 200 -and $response.Content -match '3D Pokedex Lab')
    }
    catch {
        return $false
    }
}

function Test-PortAvailable {
    param([int] $CandidatePort)

    $listener = $null
    try {
        $listener = New-Object System.Net.Sockets.TcpListener ([System.Net.IPAddress]::Parse('127.0.0.1')), $CandidatePort
        $listener.Start()
        return $true
    }
    catch {
        return $false
    }
    finally {
        if ($listener) {
            $listener.Stop()
        }
    }
}

function Find-AvailablePort {
    for ($candidate = $PreferredPort; $candidate -le 5199; $candidate += 1) {
        if (Test-PokedexServer $candidate) {
            $script:Port = $candidate
            $script:Url = Get-PokedexUrl $candidate
            return $candidate
        }

        if (Test-PortAvailable $candidate) {
            $script:Port = $candidate
            $script:Url = Get-PokedexUrl $candidate
            return $candidate
        }
    }

    Show-LaunchError 'No open local port was found between 5173 and 5199.'
    exit 1
}

function Start-PokedexServer {
    $nodePath = Find-Node
    if (-not $nodePath) {
        Show-LaunchError "Node.js was not found. Install Node.js or run this from the Codex environment that includes Node."
        exit 1
    }

    $Port = Find-AvailablePort
    $Url = Get-PokedexUrl $Port

    if (Test-PokedexServer $Port) {
        return
    }

    New-Item -ItemType Directory -Force -Path $LogRoot | Out-Null
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $stdoutPath = Join-Path $LogRoot "server-$stamp.log"
    $stderrPath = Join-Path $LogRoot "server-$stamp.err.log"

    Start-Process `
        -FilePath $nodePath `
        -ArgumentList @('scripts/dev-server.mjs', "--port=$Port") `
        -WorkingDirectory $Root `
        -WindowStyle Hidden `
        -RedirectStandardOutput $stdoutPath `
        -RedirectStandardError $stderrPath | Out-Null

    for ($attempt = 0; $attempt -lt 40; $attempt += 1) {
        Start-Sleep -Milliseconds 250
        if (Test-PokedexServer $Port) {
            return
        }
    }

    Show-LaunchError "The 3D Pokedex server did not start. Check logs in $LogRoot."
    exit 1
}

function Open-PokedexWindow {
    $browserPath = Find-AppBrowser

    if ($browserPath) {
        Start-Process `
            -FilePath $browserPath `
            -ArgumentList @("--app=$Url", '--new-window', '--window-size=1440,950') | Out-Null
        return
    }

    Start-Process $Url | Out-Null
}

if (-not (Test-PokedexServer $Port)) {
    Start-PokedexServer
}

Open-PokedexWindow
