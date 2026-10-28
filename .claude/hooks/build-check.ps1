# Stop helper. Repeated stops may end the turn; only the navigator accepts work.
# ASCII-only source for Windows PowerShell 5.1.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$raw = [Console]::In.ReadToEnd()
$payload = if ($raw) { $raw | ConvertFrom-Json } else { $null }
$root = if ($env:CLAUDE_PROJECT_DIR) { $env:CLAUDE_PROJECT_DIR } else { (Get-Location).Path }
$marker = Join-Path $root '.claude\.state\build-dirty'
if (-not (Test-Path -LiteralPath $marker)) { exit 0 }
$ng = Join-Path $root 'node_modules\@angular\cli\bin\ng.js'
if (-not (Test-Path -LiteralPath (Join-Path $root 'angular.json')) -or -not (Test-Path -LiteralPath $ng)) {
    [Console]::Error.WriteLine('Build check not run: Angular workspace or local CLI is missing. Marker kept.')
    exit 0
}

$env:NG_CLI_ANALYTICS = 'false'
$env:NO_COLOR = '1'
Remove-Item Env:FORCE_COLOR -ErrorAction SilentlyContinue
$problems = @()
Push-Location $root
try {
    $ErrorActionPreference = 'Continue'
    $global:LASTEXITCODE = $null
    $build = & node $ng build 2>&1 | ForEach-Object { "$_" }
    $buildExit = $LASTEXITCODE
    if ($buildExit -ne 0) {
        $problems += "ng build failed (exit $buildExit):"
        $problems += ($build | Select-Object -Last 25)
    } else {
        $warnings = $build | Where-Object { $_ -match '(?i)\[WARNING\]|\bwarning\s*:|\bdeprecation warning\b' }
        if ($warnings) {
            $problems += 'ng build has warnings (zero required):'
            $problems += ($warnings | Select-Object -Unique -First 20)
        }
    }
    $lintConfigured = @('eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs') |
        Where-Object { Test-Path -LiteralPath (Join-Path $root $_) }
    if ($lintConfigured) {
        $global:LASTEXITCODE = $null
        $lint = & node $ng lint --max-warnings 0 2>&1 | ForEach-Object { "$_" }
        $lintExit = $LASTEXITCODE
        if ($lintExit -ne 0) {
            $problems += "ng lint failed (exit $lintExit):"
            $problems += ($lint | Select-Object -Last 25)
        }
    }
} finally {
    Pop-Location
}

if ($problems.Count -eq 0) {
    $ErrorActionPreference = 'Stop'
    Remove-Item -LiteralPath $marker -Force
    exit 0
}
if ($payload -and $payload.stop_hook_active) {
    [Console]::Error.WriteLine("Checks still failing; ending repeated stop cycle. Marker kept. Not accepted.`n$($problems -join "`n")")
    exit 0
}
[Console]::Error.WriteLine("Checks failed. Fix the cause without disabling rules or editing generated files:`n$($problems -join "`n")")
exit 2
