# PostToolUse helper. It is not an acceptance gate and does not observe shell edits.
# ASCII-only source for Windows PowerShell 5.1.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$payload = [Console]::In.ReadToEnd() | ConvertFrom-Json
$path = $payload.tool_input.file_path
if (-not $path) { exit 0 }

$root = if ($env:CLAUDE_PROJECT_DIR) { $env:CLAUDE_PROJECT_DIR } else { (Get-Location).Path }
$rootFull = [System.IO.Path]::GetFullPath($root).TrimEnd('\')
$full = if ([System.IO.Path]::IsPathRooted($path)) {
    [System.IO.Path]::GetFullPath($path)
} else {
    [System.IO.Path]::GetFullPath((Join-Path $rootFull $path))
}
if (-not $full.StartsWith($rootFull + '\', [System.StringComparison]::OrdinalIgnoreCase)) { exit 0 }
$relative = $full.Substring($rootFull.Length).TrimStart('\')
if ($relative -match '^(node_modules|dist|coverage|\.angular|\.git|\.sdd|\.claude)\\') { exit 0 }

$isSource = $relative -match '^(src|scripts|public)\\' -and $relative -match '\.(ts|html|css|scss|json|mjs|cjs|js)$'
$isConfig = $relative -match '^(angular\.json|package(-lock)?\.json|tsconfig[^\\]*\.json|eslint\.config\.(js|mjs|cjs)|\.prettierrc[^\\]*|\.postcssrc[^\\]*|ng-openapi-gen\.json)$'
if (-not $isSource -and -not $isConfig) { exit 0 }

$stateDir = Join-Path $rootFull '.claude\.state'
New-Item -ItemType Directory -Force $stateDir | Out-Null
$marker = Join-Path $stateDir 'build-dirty'
if (-not (Test-Path -LiteralPath $marker)) {
    New-Item -ItemType File -Path $marker | Out-Null
}

# Generated files and root configs still trigger checks but are not autoformatted here.
if (-not $isSource -or $relative -match '^src\\app\\core\\api\\') { exit 0 }
$prettier = Join-Path $rootFull 'node_modules\prettier\bin\prettier.cjs'
if (-not (Test-Path -LiteralPath $prettier)) { exit 0 }

$ErrorActionPreference = 'Continue'
Push-Location $rootFull
try {
    $global:LASTEXITCODE = $null
    $output = & node $prettier --write --log-level warn $full 2>&1 | ForEach-Object { "$_" }
    $nativeExit = $LASTEXITCODE
    if ($null -eq $nativeExit -or $nativeExit -ne 0) {
        [Console]::Error.WriteLine("Prettier failed for ${relative}:`n$($output -join "`n")")
        exit 2
    }
} finally {
    Pop-Location
}
exit 0
