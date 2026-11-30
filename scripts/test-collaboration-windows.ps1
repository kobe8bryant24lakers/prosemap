# Create an unconnected test adapter only on the disposable CI VM. Leave existing interfaces alone.
param([switch]$DesktopHost)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:PROSEMAP_RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'This fixture requires a disposable GitHub-hosted Windows runner.'
}
function Get-PublishedMsi {
    # A manual run can replay the actual public download. PRs and tag runs
    # always build from their checkout, including versions without a release.
    $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
    if ($version -notmatch '^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$') { throw 'Invalid application version.' }
    $repo = $env:GITHUB_REPOSITORY
    $name = "ProseMap-Windows-x64-v$version.msi"
    $response = Invoke-WebRequest "https://api.github.com/repos/$repo/releases/tags/v$version" -SkipHttpErrorCheck
    if ($response.StatusCode -eq 404) { return }
    if ($response.StatusCode -ne 200) { throw 'Could not check the published desktop release.' }
    $release = $response.Content | ConvertFrom-Json
    $asset = @($release.assets | Where-Object { $_.name -eq $name })
    if ($release.draft -or $asset.Count -eq 0) { return }
    if ($asset.Count -ne 1 -or $asset[0].digest -notmatch '^sha256:[0-9a-f]{64}$') { throw 'Missing MSI digest.' }
    $file = Join-Path $env:RUNNER_TEMP $name
    Invoke-WebRequest "https://github.com/$repo/releases/download/v$version/$name" -OutFile $file
    $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    if ("sha256:$hash" -ne $asset[0].digest) { throw 'Published MSI digest mismatch.' }
    Write-Host "Testing the public $name with its verified SHA-256."
    return (Get-Item -LiteralPath $file)
}
$address = '192.168.1.100'
if (Get-NetIPAddress -AddressFamily IPv4 -IPAddress $address -ErrorAction SilentlyContinue) {
    throw 'The synthetic address is already in use.'
}
$kits = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\Tools'
$devcon = Get-ChildItem $kits -Filter devcon.exe -Recurse |
    Where-Object { $_.Directory.Name -eq 'x64' } | Select-Object -First 1
if (-not $devcon) { throw 'The Windows Driver Kit device console is required.' }
$existingIds = @(Get-PnpDevice -Class Net -PresentOnly | Select-Object -ExpandProperty InstanceId)
$device = $null
try {
    & $devcon.FullName install "$env:SystemRoot\INF\netloop.inf" '*MSLOOP'
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the synthetic KM-TEST adapter.' }
    $device = Get-PnpDevice -Class Net -PresentOnly | Where-Object {
        $_.InstanceId -notin $existingIds -and $_.FriendlyName -like 'Microsoft KM-TEST Loopback Adapter*'
    }
    if (@($device).Count -ne 1) { throw 'Expected one new KM-TEST loopback adapter.' }
    $adapter = Get-NetAdapter -IncludeHidden | Where-Object { $_.PnPDeviceID -eq $device.InstanceId }
    if (-not $adapter) { throw 'The synthetic adapter is unavailable.' }
    # A /32 on a software-only adapter, without a gateway, uplink or port forwarding.
    # The browser and the server both use this address locally. Keep it eligible as a source.
    Set-DnsClient -InterfaceIndex $adapter.ifIndex -RegisterThisConnectionsAddress $false
    New-NetIPAddress -InterfaceIndex $adapter.ifIndex -IPAddress $address -PrefixLength 32 -PolicyStore ActiveStore | Out-Null
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        $ip = Get-NetIPAddress -InterfaceIndex $adapter.ifIndex -IPAddress $address -ErrorAction SilentlyContinue
        if ($ip.AddressState -eq 'Preferred') { break }
        Start-Sleep -Seconds 1
    }
    if ($ip.AddressState -ne 'Preferred') { throw 'The synthetic private address is unavailable.' }
    $msi = @()
    if (-not $DesktopHost) {
        & node scripts/test-collaboration-archive.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Extracted archive checks failed.' }
        # The embedded and independent servers ship the same editor. Exercise both from final packages.
        if ($env:GITHUB_EVENT_NAME -eq 'workflow_dispatch') { $msi = @(Get-PublishedMsi) }
        if ($msi.Count -eq 0) {
            & node node_modules/@tauri-apps/cli/tauri.js build --ci --bundles msi
            if ($LASTEXITCODE -ne 0) { throw 'Desktop MSI build failed.' }
        }
    }
    if ($msi.Count -eq 0) { $msi = @(Get-ChildItem src-tauri/target/release/bundle/msi -Filter '*.msi') }
    if ($msi.Count -ne 1) { throw 'Expected one MSI package.' }
    $folder = Join-Path $env:RUNNER_TEMP 'Synthetic desktop package'
    $process = Start-Process msiexec.exe -Wait -PassThru -ArgumentList "/a `"$($msi[0].FullName)`" /qn TARGETDIR=`"$folder`""
    if ($process.ExitCode -ne 0) { throw 'MSI extraction failed.' }
    $app = @(Get-ChildItem $folder -Recurse -File -Filter prosemap.exe)
    if ($app.Count -ne 1) { throw 'Expected one packaged ProseMap executable.' }
    & node scripts/test-desktop-host.mjs (Join-Path $app[0].Directory 'collaboration-host') $address
    if ($LASTEXITCODE -ne 0) { throw 'Packaged host checks failed.' }
    & node scripts/test-desktop-host-windows.mjs $app[0].FullName $address
    if ($LASTEXITCODE -ne 0) { throw 'Packaged desktop UI checks failed.' }
} finally {
    if ($device -and @($device).Count -eq 1) {
        & $devcon.FullName remove "@$($device.InstanceId)"
        if ($LASTEXITCODE -ne 0) { throw 'Could not remove the synthetic adapter.' }
    }
}
