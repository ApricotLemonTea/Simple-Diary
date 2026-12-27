# Copyright (C) 2026 ApricotLemonTea
# SPDX-License-Identifier: GPL-3.0-only

# Edit only this value to change the application version.
$version = '1.0'

$ErrorActionPreference = 'Stop'
if ($version -notmatch '^[0-9]+\.[0-9]+(?:\.[0-9]+)?$') {
    throw 'Use major.minor or major.minor.patch for the release version.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$release = Join-Path $PSScriptRoot 'release'
$destination = Join-Path $release "Diary-v$version-win-x64.zip"
$stage = Join-Path $release ('.build-' + [guid]::NewGuid().ToString('N'))
$zip = Join-Path $stage 'package.zip'
$runtime = @(
    'Diary.exe'
    'Microsoft.Web.WebView2.Core.dll'
    'Microsoft.Web.WebView2.WinForms.dll'
    'WebView2Loader.dll'
    'ui/index.html'
    'ui/app.js'
    'ui/style.css'
    'ui/diary.ico'
)
$readmes = @(
    'README.md'
    'README.ja.md'
    'README.en.md'
)
$licenses = @(
    'LICENSE'
    'licenses/Microsoft-LICENSE.txt'
    'licenses/Microsoft-NOTICE.txt'
    'licenses/Vue-LICENSE.txt'
)

[void][IO.Directory]::CreateDirectory($stage)
try {
    & "$PSScriptRoot\build.ps1" -OutputDirectory $stage
    if (!(Select-String -LiteralPath "$stage\ui\app.js" -SimpleMatch "Version $version" -Quiet)) {
        throw 'The application version does not match the package name'
    }

    # Only ship explicitly named files. Never scan data or the working tree.
    $archive = [IO.Compression.ZipFile]::Open($zip, 'Create')
    try {
        foreach ($name in ($runtime + $licenses + $readmes)) {
            $root = if ($runtime -contains $name) { $stage } else { $PSScriptRoot }
            $file = Join-Path $root $name
            if ((Get-Item -LiteralPath $file).Length -eq 0) { throw "Empty file: $name" }
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $archive, $file, "Diary/$name", [IO.Compression.CompressionLevel]::Optimal)
        }
    } finally {
        $archive.Dispose()
    }

    # Replace the previous package only after the new archive is complete.
    Move-Item -LiteralPath $zip -Destination $destination -Force
    Write-Host "Package: $destination"
    Write-Host "SHA256:  $((Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash)"
} finally {
    $resolved = (Resolve-Path -LiteralPath $stage).Path
    if ((Split-Path $resolved -Parent) -eq $release -and
        (Split-Path $resolved -Leaf) -match '^\.build-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
