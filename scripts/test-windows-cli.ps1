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
# NSIS moves the old files into its temporary directory during upgrade.
# Use the same volume as the user profile, not the runner's separate workspace disk.
$dest = Join-Path $env:LOCALAPPDATA ("Jieyu CLI test " + [IO.Path]::GetRandomFileName())
$bin = Join-Path $dest 'bin'
$hostExe = Join-Path $dest '解语.exe'
$command = Join-Path $bin 'jieyu.exe'
$seed = Join-Path $root 'seed.txt'
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$test = Join-Path $root 'CliPathTest.exe'
& $compiler /nologo /main:CliPathTest "/out:$test" (Join-Path $PWD 'build/cli/UserPath.cs') (Join-Path $PSScriptRoot 'CliPathTest.cs')
& $test
Add-Type -Path (Join-Path $PSScriptRoot 'CliInstallerTest.cs')
$consoleTest = Join-Path $root 'CliConsoleTest.exe'
& $compiler /nologo "/out:$consoleTest" (Join-Path $PSScriptRoot 'CliConsoleTest.cs')

$env:JIEYU_CLI_MEDIA_SEED = '1'
$env:JIEYU_DESKTOP_FLOW_OUT = $seed
npx vitest run src/db/desktop/projectFlowSeed.test.ts
Remove-Item Env:JIEYU_DESKTOP_FLOW_OUT
Remove-Item Env:JIEYU_CLI_MEDIA_SEED
npm run build
npx vite build --config electron/vite.config.ts
npx vite build --config electron/vite.preload.config.ts
npx electron-builder --config electron-builder.yml --win nsis --x64 --publish never "-c.directories.output=$out"
$env:JIEYU_DESKTOP_USER_DATA = Join-Path $root 'profile'
New-Item -ItemType Directory -Path $env:JIEYU_DESKTOP_USER_DATA | Out-Null
Set-Content (Join-Path $env:JIEYU_DESKTOP_USER_DATA 'cli-locale') 'zh-CN' -NoNewline -Encoding utf8NoBOM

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
$runnerPath = $env:Path
$uninstaller = Join-Path $dest 'Uninstall 解语.exe'
$stateKey = 'HKCU:\Software\Jieyu\CLI'
$project = (Get-Content -LiteralPath $seed -Raw).Trim()
$consoleFailure = $null
# Preserve the exact order and membership checked by the cross-platform package test.
$domains = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'packaged-cli-domains.json') -Raw | ConvertFrom-Json -AsHashtable
$expectedProject = @($domains.Keys | Where-Object { $domains[$_] -ceq 'project' })
if ($expectedProject -cnotcontains 'cli.inspect' -or $expectedProject -cnotcontains 'cli.projectMetadataUpdate') {
    throw 'Incomplete project capability expectations'
}
foreach ($mode in @('default','silent','interactive','reinstall')) {
    Write-Host "Testing per-user installation ($mode)"
    $options = @('/S','/currentuser')
    if ($mode -eq 'silent') { $options += '/JIEYUCLI=1' }
    $options += "/D=$dest"
    try {
        if ($mode -eq 'interactive') {
            [CliInstallerTest]::Install($installer[0].FullName,$dest)
        } else {
            Invoke-Installer $installer[0].FullName $options
        }
        if (!(Test-Path -LiteralPath $command)) { throw 'Console launcher missing' }
        $current = Read-UserPath
        if ($mode -in @('default','reinstall')) {
            if ($current -cne $original) { throw 'Default install changed user PATH' }
            continue
        }
        if (@($current.Split(';') | Where-Object { $_ -eq $bin }).Count -ne 1) { throw 'Incorrect user PATH' }
        if ($mode -eq 'silent') {
            # Exercise the old-version removal step directly so no retry dialog can hide a rollback failure.
            $old = Join-Path $root 'old-uninstaller.exe'
            Copy-Item -LiteralPath $uninstaller -Destination $old
            $upgradeArgs = @('/S','/currentuser','--updated',"_?=$dest")
            $locked = [IO.File]::Open((Join-Path $dest 'resources/app.asar'),'Open','Read','Read')
            try {
                $rollback = Start-Process -FilePath $old -ArgumentList $upgradeArgs -Wait -PassThru
                if ($rollback.ExitCode -eq 0) { throw 'Locked upgrade unexpectedly succeeded' }
            } finally { $locked.Dispose() }
            if ((Read-UserPath) -cne $current -or (Get-ItemPropertyValue $stateKey JieyuCliOwnedPath) -cne $bin) {
                throw 'Rolled-back upgrade changed PATH or ownership'
            }
            $afterRollback = & $command inspect $project --json | ConvertFrom-Json
            if ($afterRollback.manuscripts -ne 2) { throw 'Restored command failed' }
            # Simulate interruption between successful removal and launching the replacement.
            Invoke-Installer $old $upgradeArgs
            $state = Get-ItemProperty $stateKey
            if ($state.JieyuCliOwnedPath -or $state.JieyuCliUpgradePath -cne $bin -or
                (Read-UserPath) -cne $original -or (Test-Path -LiteralPath $command)) {
                throw 'Upgrade did not retain exactly the pending choice'
            }
        }
        Invoke-Installer $installer[0].FullName @('/S','/currentuser','--updated',"/D=$dest")
        if ((Read-UserPath) -cne $current) { throw 'Upgrade lost or duplicated the command' }
        if ((Get-ItemPropertyValue $stateKey JieyuCliOwnedPath) -cne $bin) { throw 'Upgrade lost ownership' }
        if ((Get-ItemProperty $stateKey).JieyuCliUpgradePath) { throw 'Upgrade intent not consumed' }
        Write-Host "Upgrade preserved one owned PATH entry ($mode)"
        $env:Path = [CliInstallerTest]::FreshPath()
        if ((Get-Command jieyu.exe).Source -ne $command) { throw 'PATH command unavailable' }
        $result = jieyu.exe inspect $project --json | ConvertFrom-Json
        if ($result.manuscripts -ne 2) { throw 'PowerShell output failed' }
        $json = & cmd.exe /d /c "jieyu doctor `"$project`" --json" | ConvertFrom-Json
        if (!$json.report.ok) { throw 'cmd output failed' }
        $catalog = jieyu.exe capabilities --domain project --json | ConvertFrom-Json
        $actualProject = @($catalog.capabilities.id)
        if ($catalog.command -cne 'capabilities' -or ($actualProject -join ',') -cne ($expectedProject -join ',')) {
            throw "PowerShell capability discovery failed. Expected $($expectedProject -join ','), received $($actualProject -join ',')"
        }
        $detail = & cmd.exe /d /c 'jieyu schema cli.inspect --json' | ConvertFrom-Json
        if ($detail.command -cne 'schema' -or $detail.capability.id -cne 'cli.inspect') {
            throw 'CMD schema discovery failed'
        }
        $env:Path = $runnerPath
        if ($mode -eq 'interactive') { continue }
        $consoleLog = Join-Path $root 'console-error.txt'
        try {
            & $consoleTest $command $project $consoleLog
            Write-Host 'Chinese stdout and stderr verified on code pages 936 and 65001'
        }
        catch {
            if (Test-Path -LiteralPath $consoleLog) { Get-Content -LiteralPath $consoleLog }
            # Still exercise redirection and the interactive install before failing the job.
            $consoleFailure = $_
        }
        # The GUI executable must stay windowless even when called from a console.
        foreach ($verb in @('unknown','inspect','doctor','diagnose','export','capabilities','schema')) {
            $start = [Diagnostics.ProcessStartInfo]::new($command)
            $start.UseShellExecute = $false
            $start.RedirectStandardError = $true
            $start.RedirectStandardOutput = $true
            $start.StandardOutputEncoding = $start.StandardErrorEncoding = [Text.UTF8Encoding]::new($false,$true)
            $start.ArgumentList.Add($verb)
            if ($verb -eq 'schema') { $start.ArgumentList.Add('cli.inspect') }
            if ($verb -notin @('unknown','capabilities','schema')) { $start.ArgumentList.Add($project) }
            if ($verb -eq 'export') {
                $start.ArgumentList.Add('--out')
                $start.ArgumentList.Add((Join-Path $root 'console.jyt'))
            }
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
            if ($verb -eq 'unknown') {
                if ($proc.ExitCode -ne 2 -or $stdout.Result -or $stderr.Result -notmatch '用法：jieyu') {
                    throw "Invalid usage response. Exit $($proc.ExitCode), stdout chars $($stdout.Result.Length), stderr $($stderr.Result)"
                }
            } elseif ($proc.ExitCode -ne 0 -or !$stdout.Result -or ($verb -eq 'inspect' -and $stdout.Result -notmatch '格式版本')) {
                throw "Invalid UTF-8 result for $verb"
            }
            if ($verb -in @('capabilities','schema') -and !$stdout.Result.Contains('cli.inspect')) {
                throw "Missing public capability in $verb output"
            }
            $proc.Dispose()
        }
        node scripts/test-packaged-cli.mjs $command $seed $hostExe
        node scripts/test-packaged-cli-host.mjs $hostExe $command
    } finally {
        $env:Path = $runnerPath
        if (Test-Path -LiteralPath $uninstaller) { Invoke-Installer $uninstaller @('/S','/currentuser') }
        $state = Get-ItemProperty $stateKey -ErrorAction SilentlyContinue
        if ($state.JieyuCliOwnedPath -or $state.JieyuCliUpgradePath) { throw 'Stale CLI ownership' }
        if ((Read-UserPath) -cne $original -or (Test-Path -LiteralPath $command)) {
            throw 'Uninstall did not restore the original user PATH and remove the launcher'
        }
    }
}
Write-Host 'All installation modes restored the original PATH and removed the launcher'
if ($consoleFailure) { throw $consoleFailure }
