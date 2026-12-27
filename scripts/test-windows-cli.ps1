#Requires -Version 7.3
# Run in an isolated Windows GitHub runner only. Installs and removes a per-user package.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (!$IsWindows -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'Requires an isolated GitHub-hosted Windows runner.'
}
$root = Join-Path $env:RUNNER_TEMP ([IO.Path]::GetRandomFileName())
New-Item -ItemType Directory -Path $root | Out-Null
$out = Join-Path $root 'output'
$dest = Join-Path $root 'Jieyu CLI test'
$bin = Join-Path $dest 'bin'
$hostExe = Join-Path $dest '解语.exe'
$command = Join-Path $bin 'jieyu.exe'
$seed = Join-Path $root 'seed.txt'
$env:JIEYU_DESKTOP_FLOW_OUT = $seed
npx vitest run src/db/desktop/projectFlowSeed.test.ts
Remove-Item Env:JIEYU_DESKTOP_FLOW_OUT
npm run build
npx vite build --config electron/vite.config.ts
npx vite build --config electron/vite.preload.config.ts
npx electron-builder --config electron-builder.yml --win nsis --x64 --publish never "-c.directories.output=$out"
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$test = Join-Path $root 'CliPathTest.exe'
& $compiler /nologo /main:CliPathTest "/out:$test" build/cli/UserPath.cs scripts/CliPathTest.cs
& $test

function Read-UserPath {
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment')
    try { return $key.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames) }
    finally { $key.Dispose() }
}
function Invoke-Installer([string]$file, [string[]]$options) {
    $job = Start-Process -FilePath $file -ArgumentList $options -Wait -PassThru
    if ($job.ExitCode -ne 0) { throw "Installer exited with $($job.ExitCode)" }
}
$installer = @(Get-ChildItem -LiteralPath $out -File -Filter '*.exe')
if ($installer.Count -ne 1) { throw 'Expected a single NSIS installer' }
$original = Read-UserPath
foreach ($optIn in @($false,$true)) {
    $options = @('/S','/currentuser')
    if ($optIn) { $options += '/JIEYUCLI=1' }
    $options += "/D=$dest"
    try {
        Invoke-Installer $installer[0].FullName $options
        if (!(Test-Path -LiteralPath $command)) { throw 'Console launcher missing' }
        $current = Read-UserPath
        if (!$optIn) {
            if ($current -cne $original) { throw 'Default install changed user PATH' }
            continue
        }
        if (@($current.Split(';') | Where-Object { $_ -eq $bin }).Count -ne 1) { throw 'Incorrect user PATH' }
        Invoke-Installer $installer[0].FullName @('/S','/currentuser','--updated',"/D=$dest")
        if ((Read-UserPath) -cne $current) { throw 'Upgrade lost or duplicated the command' }
        $env:Path = [Environment]::ExpandEnvironmentVariables($current) + ';' + $env:Path
        if ((Get-Command jieyu.exe).Source -ne $command) { throw 'PATH command unavailable' }
        $project = (Get-Content -LiteralPath $seed -Raw).Trim()
        $result = jieyu.exe inspect $project --json | ConvertFrom-Json
        if ($result.manuscripts -ne 2) { throw 'PowerShell output failed' }
        $json = & cmd.exe /d /c "jieyu doctor `"$project`" --json" | ConvertFrom-Json
        if (!$json.report.ok) { throw 'cmd output failed' }
        # The GUI executable must stay windowless even when called from a console.
        $start = [Diagnostics.ProcessStartInfo]::new($command)
        $start.UseShellExecute = $false
        $start.RedirectStandardError = $true
        $start.RedirectStandardOutput = $true
        $start.ArgumentList.Add('unknown')
        $proc = [Diagnostics.Process]::Start($start)
        $stderr = $proc.StandardError.ReadToEndAsync()
        $stdout = $proc.StandardOutput.ReadToEndAsync()
        $deadline = [DateTime]::UtcNow.AddSeconds(30)
        while (!$proc.WaitForExit(20)) {
            if ([DateTime]::UtcNow -gt $deadline) { $proc.Kill($true); throw 'CLI timed out' }
            foreach ($gui in (Get-Process -Name '解语' -ErrorAction SilentlyContinue)) {
                if ($gui.MainWindowHandle -ne 0) { throw 'CLI opened a GUI window' }
            }
        }
        if ($proc.ExitCode -ne 2 -or $stdout.Result -or $stderr.Result -notmatch 'jieyu') {
            throw 'Human-readable usage did not reach stderr'
        }
        node scripts/test-packaged-cli.mjs $command $seed $hostExe
        node scripts/test-packaged-cli-host.mjs $hostExe
    } finally {
        $uninstaller = Join-Path $dest 'Uninstall 解语.exe'
        if (Test-Path -LiteralPath $uninstaller) { Invoke-Installer $uninstaller @('/S','/currentuser') }
        if ((Read-UserPath) -cne $original -or (Test-Path -LiteralPath $command)) {
            throw 'Uninstall did not restore the original user PATH and remove the launcher'
        }
    }
}
