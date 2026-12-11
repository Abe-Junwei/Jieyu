#Requires -Version 7.3
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (!$IsWindows -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
    throw 'Run this acceptance on a native Windows x64 host.'
}

Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (!(Test-Path -LiteralPath '.tmp/desktop-ffmpeg/ffmpeg.exe' -PathType Leaf)) {
        throw 'Build FFmpeg first with scripts/build-desktop-ffmpeg.sh in an MSYS2 UCRT64 shell.'
    }
    $scratch = Join-Path ([IO.Path]::GetTempPath()) ([IO.Path]::GetRandomFileName())
    $output = Join-Path $scratch 'package'
    $destination = Join-Path $scratch 'Jieyu installer acceptance'

    if (!(Test-Path -LiteralPath $env:JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH -PathType Leaf)) {
        throw 'Set JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH to a separate FFmpeg executable with libx264, FFV1, and libvpx.'
    }
    & $env:JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH -hide_banner -version
    Remove-Item Env:VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED -ErrorAction SilentlyContinue
    $env:VITE_DESKTOP_DASHBOARD_V1_ENABLED = '1'
    $env:VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED = '1'
    $env:VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED = 'true'
    $env:VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED = 'true'
    $env:VITE_DESKTOP_TRANSCRIPTION_AUTO_SEGMENT_ENABLED = 'true'
    npm run build
    npx vite build --config electron/vite.config.ts
    npx vite build --config electron/vite.preload.config.ts
    npx electron-builder --config electron-builder.ffmpeg.yml --win nsis --x64 --publish never "-c.directories.output=$output"

    $installer = @(Get-ChildItem -LiteralPath $output -File -Filter '*.exe')
    if ($installer.Count -ne 1) { throw 'Expected one NSIS installer.' }
    $install = Start-Process -FilePath $installer[0].FullName -ArgumentList '/S', "/D=$destination" -Wait -PassThru
    if ($install.ExitCode -ne 0) { throw "NSIS install failed: $($install.ExitCode)" }

    Remove-Item Env:JIEYU_DESKTOP_FFMPEG_PATH, Env:JIEYU_DESKTOP_TEST_FFMPEG_PATH -ErrorAction SilentlyContinue
    $env:Path = ($env:Path.Split(';') | Where-Object {
        $_ -and !(Test-Path -LiteralPath (Join-Path $_.Trim('"') 'ffmpeg.exe'))
    }) -join ';'
    if (Get-Command ffmpeg -ErrorAction SilentlyContinue) { throw 'System FFmpeg is on PATH.' }
    $env:JIEYU_PACKAGED_APP = Join-Path $destination '解语.exe'
    $env:JIEYU_TEST_BUNDLED_FFMPEG = '1'
    $env:JIEYU_DESKTOP_HIDE_WINDOW = '1'
    $bundledFfmpeg = Join-Path $destination 'resources/ffmpeg/ffmpeg.exe'
    & $bundledFfmpeg -hide_banner -version
    $bundledFfprobe = Join-Path $destination 'resources/ffmpeg/ffprobe.exe'
    & $bundledFfprobe -hide_banner -version
    npm run test:e2e:desktop-project -- --grep 'installed FFmpeg runs one-hour Silero|P2 workspace links a different recording|installed video previews|video frame stepping'
} finally {
    Pop-Location
}
