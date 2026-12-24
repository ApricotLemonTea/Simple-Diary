# Copyright (C) 2026 ApricotLemonTea
# SPDX-License-Identifier: GPL-3.0-only

param([string]$OutputDirectory = $PSScriptRoot)

$ErrorActionPreference = 'Stop'
$OutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)

function Initialize-WebView2([string]$Destination) {
    $version = '1.0.2903.40'
    $files = @{
        'lib/net462/Microsoft.Web.WebView2.Core.dll' = '88A3B62F45225A811CDB85DF6DFD95C2BFF9A0E43E3B04F813B125EACA56CC9F'
        'lib/net462/Microsoft.Web.WebView2.WinForms.dll' = '29FC954C3FDE1749817D158F3DD5EBE9EFD3B3CE9708D86092FB1E9F023A1CB0'
        'runtimes/win-x64/native/WebView2Loader.dll' = '462B36FD1BE6CA9F7563466A89E57C41EF4A4DEF3E0A84FA885D203AEA4A3AAF'
    }
    $package = 'microsoft.web.webview2'
    $cache = if ($env:NUGET_PACKAGES) { $env:NUGET_PACKAGES } else { "$HOME\.nuget\packages" }
    $archive = $null
    $tempFile = $null
    try {
        foreach ($entry in $files.Keys) {
            $name = [IO.Path]::GetFileName($entry)
            $target = Join-Path $Destination $name
            $source = @($target, (Join-Path $PSScriptRoot $name), "$cache\$package\$version\$entry") |
                Where-Object { (Test-Path -LiteralPath $_ -PathType Leaf) -and
                    (Get-FileHash -LiteralPath $_ -Algorithm SHA256).Hash -eq $files[$entry] } |
                Select-Object -First 1
            if ($source) {
                if ($source -ne $target) { Copy-Item -LiteralPath $source -Destination $target }
                continue
            }

            if (!$archive) {
                Add-Type -AssemblyName System.IO.Compression.FileSystem
                $tempFile = [IO.Path]::GetTempFileName()
                $url = "https://api.nuget.org/v3-flatcontainer/$package/$version/$package.$version.nupkg"
                Write-Host "Downloading WebView2 SDK $version from NuGet..."
                Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $tempFile
                $archive = [IO.Compression.ZipFile]::OpenRead($tempFile)
            }
            $file = $archive.GetEntry($entry)
            if (!$file) { throw "Missing WebView2 component: $entry" }
            $stream = $file.Open()
            try { $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ($hash -ne $files[$entry]) { throw "WebView2 checksum mismatch: $name" }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($file, $target, $true)
        }
    } finally {
        if ($archive) { $archive.Dispose() }
        if ($tempFile) { Remove-Item -LiteralPath $tempFile -Force }
    }
}

Push-Location $PSScriptRoot
try {
    if (!(Test-Path -LiteralPath 'node_modules')) {
        npm.cmd ci
        if ($LASTEXITCODE) { throw 'Dependency installation failed' }
    }
    & ./node_modules/.bin/tsc.cmd `
        --noEmit --target es2022 `
        --moduleResolution bundler --module esnext `
        --skipLibCheck src/app.ts src/render.d.ts
    if ($LASTEXITCODE) { throw 'Type check failed' }

    [void][IO.Directory]::CreateDirectory($OutputDirectory)
    Initialize-WebView2 $OutputDirectory
    node build.cjs (Join-Path $OutputDirectory 'ui')
    if ($LASTEXITCODE) { throw 'Vue build failed' }

    & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" `
        /nologo /target:winexe /platform:x64 /optimize+ `
        "/out:$OutputDirectory\Diary.exe" /win32icon:src\diary.ico `
        /reference:System.Web.Extensions.dll `
        "/reference:$OutputDirectory\Microsoft.Web.WebView2.Core.dll" `
        "/reference:$OutputDirectory\Microsoft.Web.WebView2.WinForms.dll" `
        src\Diary.cs
    if ($LASTEXITCODE) { throw 'Desktop build failed' }
} finally {
    Pop-Location
}
