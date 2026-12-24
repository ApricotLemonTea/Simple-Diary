# Copyright (C) 2026 ApricotLemonTea
# SPDX-License-Identifier: GPL-3.0-only

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$test = Join-Path ([IO.Path]::GetTempPath()) ('diary-test-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $test | Out-Null
Copy-Item *.dll,src/diary.ico $test
node build.cjs "$test/ui" --smoke
if ($LASTEXITCODE) { throw 'Test UI build failed' }
(Get-Content "$test/ui/index.html" -Raw -Encoding utf8).Replace(
    '</html>', '<script src="smoke.js"></script></html>'
) | Set-Content "$test/ui/index.html" -Encoding utf8

(Get-Content src/Diary.cs -Raw -Encoding utf8).Replace(
    'if(m["op"]=="dirty")', 'if(m["op"]=="testClose"){BeginInvoke(new Action(Close));return;}if(m["op"]=="test"){File.WriteAllText(Path.Combine(root,"result.txt"),m["value"]);dirty=false;BeginInvoke(new Action(Close));return;}if(m["op"]=="dirty")'
).Replace(
    'StartupNotice(this,err.Message);', 'File.WriteAllText(Path.Combine(root,"result.txt"),err.ToString());'
) | Set-Content "$test/test.cs" -Encoding utf8BOM
Set-Location $test

& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" `
    /nologo /target:winexe /platform:x64 `
    /out:test.exe /win32icon:diary.ico `
    /reference:System.Web.Extensions.dll `
    /reference:Microsoft.Web.WebView2.Core.dll `
    /reference:Microsoft.Web.WebView2.WinForms.dll test.cs
if ($LASTEXITCODE) {
    throw 'test compile'
}

# Exercise an older settings file with no adjustments and an archived, renamed cash account.
New-Item -ItemType Directory data | Out-Null
@{
    language = 'zh'
    theme = 'dark' # Legacy preference must not change the light UI.
    accounts = @(
        @{id = 'cash'; name = '旧现金'; hidden = $true},
        @{id = 'bank'; name = '银行存款'},
        @{id = 'wallet'; name = '电子钱包'}
    )
    other = @(
        @{id = 'steps'; name = '步数'},
        @{id = 'sleep'; name = '睡眠'},
        @{id = 'read'; name = '阅读'},
        @{id = 'weight'; name = '体重'}
    )
    tags = @(
        @{id = 'walk'; name = '散步'; color = 19},
        @{id = 'book'; name = '阅读'},
        @{id = 'trip'; name = '旅行'},
        @{id = 'life'; name = '生活'; hidden = $true}
    )
    notes = @(
        @{id = '10000'; name = '纸币'},
        @{id = '500'; name = '硬币'}
    )
} | ConvertTo-Json -Depth 4 | Set-Content data/settings.json -Encoding utf8

foreach ($phase in 'write', 'reload') {
    $proc = Start-Process -FilePath "$test\test.exe" -PassThru -WindowStyle Hidden
    if (!$proc.WaitForExit(65000)) {
        throw "timeout $test"
    }
    $msg = Get-Content result.txt -Raw
    $msg
    if ($msg -notmatch "PASS $phase") {
        throw 'failed'
    }
}

Get-Content data/records/2026-01.json

& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" `
    /nologo /target:exe /main:StoreTest /platform:x64 `
    /out:store.exe `
    /reference:System.Web.Extensions.dll `
    /reference:Microsoft.Web.WebView2.Core.dll `
    /reference:Microsoft.Web.WebView2.WinForms.dll `
    test.cs "$PSScriptRoot\src\StoreTest.cs"
if ($LASTEXITCODE) {
    throw 'store test compile'
}

& ./store.exe
if ($LASTEXITCODE) {
    throw 'store test failed'
}
