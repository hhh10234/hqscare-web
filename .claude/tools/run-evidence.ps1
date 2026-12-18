# Run one native command and record its output plus the real exit code in a new UTF-8 file.
# Relative paths resolve from the current PowerShell location. Never pass secrets as arguments.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$WorkingDirectory,
    [Parameter(Mandatory)][string]$LogPath,
    [Parameter(Mandatory)][string]$FilePath,
    [string[]]$CommandArgs = @()
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$utf8 = New-Object System.Text.UTF8Encoding($false)
$cwd = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($WorkingDirectory)
$log = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($LogPath)
if (-not (Test-Path -LiteralPath $cwd -PathType Container)) { throw "Working directory missing: $cwd" }
if (Test-Path -LiteralPath $log) { throw "Evidence already exists; use a new filename: $log" }
$parent = Split-Path $log -Parent
if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
$stream = [IO.File]::Open($log, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
$writer = New-Object IO.StreamWriter($stream, $utf8)
$writer.AutoFlush = $true
$exitCode = 1
Push-Location -LiteralPath $cwd
try {
    $writer.WriteLine("STARTED=$((Get-Date).ToString('o'))")
    $writer.WriteLine("CWD=$cwd")
    $command = Get-Command $FilePath -CommandType Application -ErrorAction Stop | Select-Object -First 1
    $writer.WriteLine("EXECUTABLE=$($command.Source)")
    for ($i = 0; $i -lt $CommandArgs.Count; $i++) { $writer.WriteLine("ARG[$i]=$($CommandArgs[$i])") }
    # cmd.exe re-parses the command line of .cmd/.bat shims (npm.cmd, npx.cmd): "^" is dropped and
    # "% & | < > quote" are interpreted, so the program would not receive the arguments logged above.
    if ([IO.Path]::GetExtension($command.Source) -match '^\.(cmd|bat)$') {
        foreach ($arg in $CommandArgs) {
            if ($arg -match '[\^%&|<>"]') {
                throw "Argument '$arg' contains a character cmd.exe rewrites when running $($command.Name). Use an exact version or call the program without a batch shim."
            }
        }
    }
    $writer.WriteLine('--- OUTPUT ---')
    $ErrorActionPreference = 'Continue'
    $global:LASTEXITCODE = $null
    & $command.Source @CommandArgs 2>&1 | ForEach-Object {
        # PowerShell 5.1 wraps native stderr lines in ErrorRecords; an empty one would print its type name.
        $line = if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.Exception.Message } else { "$_" }
        $writer.WriteLine($line)
        Write-Output $line
    }
    $nativeExit = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    $exitCode = if ($null -eq $nativeExit) { 1 } else { [int]$nativeExit }
    $writer.WriteLine('--- END OUTPUT ---')
    $writer.WriteLine("EXIT_CODE=$exitCode")
    $writer.WriteLine("FINISHED=$((Get-Date).ToString('o'))")
} catch {
    $writer.WriteLine("WRAPPER_ERROR=$($_.Exception.Message)")
    $writer.WriteLine('EXIT_CODE=1')
    $exitCode = 1
    [Console]::Error.WriteLine($_.Exception.Message)
} finally {
    $writer.Dispose()
    Pop-Location
}
Write-Output "EVIDENCE=$log"
Write-Output "EXIT_CODE=$exitCode"
exit $exitCode
