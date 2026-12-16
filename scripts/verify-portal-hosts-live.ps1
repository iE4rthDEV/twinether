# Run only in an approved elevated test round. The gate signals the user's login result.
$ErrorActionPreference = 'Stop'
$root = Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'TwinEther\resources'
$helper = Join-Path $root 'metric-helper.exe'
$agent = Join-Path $root 'network-agent.exe'
$hostsPath = Join-Path ([Environment]::SystemDirectory) 'drivers\etc\hosts'
$gate = $env:TE_PORTAL_HOSTS_GATE
if (-not $gate -or -not [IO.Directory]::Exists($gate)) { throw 'Missing live test gate' }

function Call-Helper([string[]]$helperArgs) {
    $output = & $helper @helperArgs
    if ($LASTEXITCODE -ne 0) { throw "Helper failed: $($helperArgs[0])" }
    return $output
}
function Hash-Hosts { (Get-FileHash -LiteralPath $hostsPath -Algorithm SHA256).Hash }

$status = Call-Helper @('portal-status') | ConvertFrom-Json
$candidate = Call-Helper @('portal-hosts-inspect') | ConvertFrom-Json
if ($status.enabled -or @($status.profiles | Where-Object hostname).Count -or $candidate.state -ne 'candidate') {
    throw 'Fixture requires Portal DNS to be off with exactly one recognized hosts entry'
}
$original = [IO.File]::ReadAllBytes($hostsPath)
$before = Hash-Hosts
$line = @(Get-Content -LiteralPath $hostsPath | Where-Object { $_ -match '# TwinEther temporary portal\s*$' })
if ($line.Count -ne 1) { throw 'Legacy fixture changed' }
$ip = [ipaddress](($line[0].Trim() -split '\s+')[0])
if ($ip.AddressFamily -ne 'InterNetwork') { throw 'Legacy fixture is not IPv4' }
$dns = $ip.ToString()
$prefix = "$dns/32"
$wifi = @(Get-NetAdapter -Physical | Where-Object { $_.Status -eq 'Up' -and $_.NdisPhysicalMedium -in 1,9 })
if ($wifi.Count -ne 1) { throw 'Fixture requires exactly one connected Wi-Fi adapter' }
$index = $wifi[0].InterfaceIndex
$identity = ([guid]$wifi[0].InterfaceGuid).ToString()
$network = Call-Helper @('portal-network', $identity, $dns) | ConvertFrom-Json
if ($network.dhcpDnsServers -notcontains $dns) { throw 'Legacy address is not a DNS server offered by the selected Wi-Fi' }
$gateway = @(Get-NetRoute -InterfaceIndex $index -DestinationPrefix '0.0.0.0/0' -PolicyStore ActiveStore |
    Where-Object NextHop -eq $dns)
if (-not $gateway.Count) { throw 'Selected DNS is not the directly connected Wi-Fi gateway' }
if (@(Get-NetRoute -DestinationPrefix $prefix -PolicyStore ActiveStore -ErrorAction SilentlyContinue).Count -or
    @(Get-NetRoute -DestinationPrefix $prefix -PolicyStore PersistentStore -ErrorAction SilentlyContinue).Count) {
    throw 'Existing host route is present'
}
$ssidHex = ([Text.Encoding]::UTF8.GetBytes($network.ssid) | ForEach-Object { $_.ToString('x2') }) -join ''
$route = $null
$configured = $false
$migratedHash = $null
$confirmed = $false
try {
    $params = @{ DestinationPrefix = $prefix; InterfaceIndex = $index; NextHop = '0.0.0.0'
        RouteMetric = 42; PolicyStore = 'ActiveStore'; ValidLifetime = (New-TimeSpan -Minutes 20)
        PreferredLifetime = (New-TimeSpan -Minutes 20); Confirm = $false }
    if (-not $network.dnsRouteVerified) { $route = New-NetRoute @params }
    # A new route can appear in ActiveStore before the best-route lookup sees it.
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        $afterRoute = Call-Helper @('portal-network', $identity, $dns) | ConvertFrom-Json
        if ($afterRoute.dnsRouteVerified) { break }
        Start-Sleep -Milliseconds 500
    }
    if (-not $afterRoute.dnsRouteVerified) {
        $selected = @(Find-NetRoute -RemoteIPAddress $dns | Where-Object DestinationPrefix)
        $installed = @(Get-NetRoute -InterfaceIndex $index -DestinationPrefix $prefix -PolicyStore ActiveStore -ErrorAction SilentlyContinue)
        Write-Host "Route diagnosis: Wi-Fi index=$index, selected index=$($selected.InterfaceIndex), selected prefix=$($selected.DestinationPrefix), installed fixture routes=$($installed.Count)"
    }
    if (-not $afterRoute.dnsRouteVerified -or $afterRoute.accessPoint -ne $network.accessPoint -or $afterRoute.ssid -cne $network.ssid) {
        throw 'Temporary host route did not verify through the selected Wi-Fi'
    }
    $answer = & $agent verify-portal-dns $identity $dns $candidate.candidate $dns
    if ($LASTEXITCODE -ne 0 -or $answer -ne 'resolved') { throw 'Wi-Fi DNS did not confirm the legacy address' }
    'PASS: DNS route and bound answer verified through Wi-Fi'
    $configured = $true
    Call-Helper @('portal-configure', $identity, $candidate.candidate, $dns, $network.accessPoint, $ssidHex)
    Call-Helper @('portal-hosts-start', $identity, $ssidHex)
    $migration = Call-Helper @('portal-hosts-inspect') | ConvertFrom-Json
    if ($migration.state -ne 'awaiting-login') { throw 'Awaiting-login state not reached' }
    $migratedHash = Hash-Hosts
    'READY: hosts migrated, waiting for real login'
    $deadline = [DateTime]::UtcNow.AddMinutes(10)
    do {
        if ([IO.File]::Exists((Join-Path $gate 'failed'))) { throw 'User reported login failed' }
        if ([IO.File]::Exists((Join-Path $gate 'logged-in'))) { break }
        Start-Sleep -Seconds 2
    } while ([DateTime]::UtcNow -lt $deadline)
    if (-not [IO.File]::Exists((Join-Path $gate 'logged-in'))) { throw 'Timed out waiting for real login' }
    Call-Helper @('portal-hosts-confirm')
    $confirmed = $true
    if ((Call-Helper @('portal-hosts-inspect') | ConvertFrom-Json).state -ne 'completed') { throw 'Migration confirmation not recorded' }
    'PASS: user login and migration confirmation'
} finally {
    try {
        $keep = $confirmed -and -not $route -and $env:TE_PORTAL_KEEP_MIGRATION -eq '1'
        if ($keep) {
            'PASS: kept verified migration on the existing Wi-Fi route'
        } elseif ($confirmed -and (Hash-Hosts) -eq $migratedHash) {
            $temp = "$hostsPath.$([guid]::NewGuid()).tmp"
            try {
                [IO.File]::WriteAllBytes($temp, $original)
                if ((Hash-Hosts) -ne $migratedHash) { throw 'Unexpected edit before fixture cleanup' }
                [IO.File]::Replace($temp, $hostsPath, [System.Management.Automation.Language.NullString]::Value)
            } finally { [IO.File]::Delete($temp) }
        }
        if ($configured -and -not $keep) {
            Call-Helper @('portal-delete', $identity, $ssidHex)
            Call-Helper @('portal-uninstall')
            $after = Call-Helper @('portal-status') | ConvertFrom-Json
            if ($after.enabled -or @($after.profiles | Where-Object hostname).Count) { throw 'Fixture profile remains' }
        }
        if (-not $keep) {
            if ((Hash-Hosts) -ne $before) { throw 'Original hosts could not be verified after cleanup' }
            'PASS: original hosts restored and temporary Portal DNS removed'
        }
    } finally {
        if ($route) {
            Remove-NetRoute -DestinationPrefix $prefix -InterfaceIndex $index -NextHop '0.0.0.0' -RouteMetric 42 -PolicyStore ActiveStore -Confirm:$false -ErrorAction SilentlyContinue
            if (@(Get-NetRoute -DestinationPrefix $prefix -InterfaceIndex $index -PolicyStore ActiveStore -ErrorAction SilentlyContinue).Count) {
                throw 'Temporary Wi-Fi route still present'
            }
            'PASS: temporary route removed'
        }
    }
}
