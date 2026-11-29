# Create an unconnected test adapter only on the disposable CI VM. Leave existing interfaces alone.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:PROSEMAP_RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'This fixture requires a disposable GitHub-hosted Windows runner.'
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
    & node scripts/test-collaboration-archive.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Extracted archive checks failed.' }
} finally {
    if ($device -and @($device).Count -eq 1) {
        & $devcon.FullName remove "@$($device.InstanceId)"
        if ($LASTEXITCODE -ne 0) { throw 'Could not remove the synthetic adapter.' }
    }
}
