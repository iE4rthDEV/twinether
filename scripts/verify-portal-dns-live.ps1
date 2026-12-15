# Run only after the user confirms readiness for this round's UAC.
$ErrorActionPreference = 'Stop'
$helper = Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'TwinEther\resources\metric-helper.exe'
$testHost = 'twinether-verify.test'
$secondHost = 'twinether-second-verify.test'
$taskName = 'TwinEther Portal DNS'
$data = Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'TwinEther'
$keepForBoot = $false

function Invoke-Helper([string[]]$arguments) {
    $output = & $helper @arguments
    if ($LASTEXITCODE -ne 0) { throw "Helper command $($arguments[0]) exited $LASTEXITCODE" }
    return $output
}

function Portal-Status { (Invoke-Helper @('portal-status')) | ConvertFrom-Json }
function Test-Rules { @(Get-DnsClientNrptRule | Where-Object {
    $_.Namespace -contains $testHost -or $_.Namespace -contains $secondHost
}) }
function Portal-Task { Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue }
function Wait-ForNotificationFixture($name) {
    $path = Join-Path $env:TE_TEST_PORTAL_NOTIFY_GATE $name
    $deadline = [DateTime]::UtcNow.AddSeconds(90)
    while (-not [IO.File]::Exists($path)) {
        if ([DateTime]::UtcNow -ge $deadline) { throw "Notification fixture timed out: $name" }
        Start-Sleep -Milliseconds 500
    }
}

$initialStatus = Portal-Status
if ($initialStatus.profile.hostname -or @($initialStatus.profiles | Where-Object { $_.ssid }).Count -or
    (Portal-Task) -or @(Test-Rules).Count) { throw 'Fixture requires an unused Portal DNS profile, task and namespace' }
$wifi = Get-NetAdapter -Physical | Where-Object { $_.NdisPhysicalMedium -in 1,9 -and $_.Status -eq 'Up' } | Select-Object -First 1
if (-not $wifi) { throw 'No connected Wi-Fi' }
$guid = [string]$wifi.InterfaceGuid
$network = (Invoke-Helper @('portal-network', $guid, '1.1.1.1')) | ConvertFrom-Json
$selectedDns = $null
foreach ($dns in $network.dhcpDnsServers) {
    $candidate = (Invoke-Helper @('portal-network', $guid, $dns)) | ConvertFrom-Json
    if ($candidate.dnsRouteVerified -and $candidate.ssid -ceq $network.ssid -and $candidate.accessPoint -eq $network.accessPoint) {
        $selectedDns = $dns
        break
    }
}
if (-not $selectedDns) { throw 'No DHCP DNS server routes through Wi-Fi' }
$ssidHex = ([Text.Encoding]::UTF8.GetBytes($network.ssid) | ForEach-Object { $_.ToString('x2') }) -join ''

try {
    Invoke-Helper @('portal-configure', $guid, $testHost, $selectedDns, $network.accessPoint, $ssidHex)
    $initial = Portal-Status
    if ($initial.phase -ne 'active' -or @(Test-Rules).Count -ne 1) { throw "Expected an active fixture rule, got $($initial.phase)" }
    'PASS: configured and verified effective NRPT rule'
    $task = Portal-Task
    if (-not $task -or $task.Principal.UserId -notin @('SYSTEM','S-1-5-18','NT AUTHORITY\SYSTEM')) { throw 'Missing SYSTEM task' }
    Start-ScheduledTask -InputObject $task
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    do {
        Start-Sleep -Milliseconds 500
        $status = Portal-Status
        $info = Get-ScheduledTaskInfo -TaskName $taskName
    } until (($status.checkedAt -gt $initial.checkedAt -and (Portal-Task).State -ne 'Running') -or [DateTime]::UtcNow -ge $deadline)
    if ($status.checkedAt -le $initial.checkedAt -or $status.phase -ne 'active' -or @(Test-Rules).Count -ne 1 -or $info.LastTaskResult -ne 0) {
        throw "Scheduled SYSTEM did not verify the rule: phase=$($status.phase), result=$($info.LastTaskResult)"
    }
    'PASS: scheduled SYSTEM independently verified the rule'
    if ($env:TE_TEST_PORTAL_NOTIFY_GATE) {
        Wait-ForNotificationFixture 'observing'
        $otherAp = if ($network.accessPoint -eq '02:00:00:00:00:01') { '02:00:00:00:00:02' } else { '02:00:00:00:00:01' }
        Invoke-Helper @('portal-configure', $guid, $testHost, $selectedDns, $otherAp, $ssidHex)
        $problem = Portal-Status
        if (@($problem.problems | Where-Object code -eq 'ap-not-approved').Count -ne 1 -or
            @(Test-Rules).Count -ne 0) { throw 'Notification fixture failed to persist the AP problem' }
        'PASS: background task published a real AP problem and removed its rule'
        Wait-ForNotificationFixture 'checked'
        Invoke-Helper @('portal-configure', $guid, $testHost, $selectedDns, $network.accessPoint, $ssidHex)
        if ((Portal-Status).phase -ne 'active') { throw 'Notification fixture did not recover' }
    }
    if ($env:TE_TEST_PORTAL_MULTI -eq '1') {
        $secondSsid = 'TwinEther secondary fixture'
        if ($secondSsid -ceq $network.ssid) { throw 'Secondary fixture SSID is in use' }
        $secondHex = ([Text.Encoding]::UTF8.GetBytes($secondSsid) | ForEach-Object { $_.ToString('x2') }) -join ''
        $otherAp = if ($network.accessPoint -eq '02:00:00:00:00:01') { '02:00:00:00:00:02' } else { '02:00:00:00:00:01' }
        Invoke-Helper @('portal-configure', $guid, $secondHost, $selectedDns, $otherAp, $secondHex)
        $multi = Portal-Status
        if ($multi.profiles.Count -ne 2 -or @(Test-Rules).Count -ne 1 -or
            ($multi.profiles | Where-Object hostname -eq $secondHost).phase -ne 'network-not-eligible') {
            throw 'Second profile did not coexist without creating its rule'
        }
        'PASS: two stored profiles with only the connected Wi-Fi active'
        Invoke-Helper @('portal-configure', $guid, $testHost, $selectedDns, $otherAp, $ssidHex)
        if (@(Test-Rules).Count -ne 0 -or (Portal-Status).phase -ne 'network-not-eligible') {
            throw 'Active rule was not removed when its AP lost approval'
        }
        Invoke-Helper @('portal-configure', $guid, $testHost, $selectedDns, "$otherAp,$($network.accessPoint)", $ssidHex)
        $updated = Portal-Status
        if (@(Test-Rules).Count -ne 1 -or
            ($updated.profiles | Where-Object hostname -eq $testHost).accessPoints.Count -ne 2) {
            throw 'Multi-AP allowlist did not restore the active rule'
        }
        Invoke-Helper @('portal-delete', $guid, $secondHex)
        $remaining = Portal-Status
        if ($remaining.profiles.Count -ne 1 -or $remaining.profiles[0].hostname -ne $testHost -or @(Test-Rules).Count -ne 1) {
            throw 'Deleting the other profile changed the active rule'
        }
        'PASS: AP removal and re-approval, two allowed APs, and independent profile deletion'
    }
    if ($env:TE_TEST_PORTAL_BOOT -eq '1') {
        $keepForBoot = $true
        'PASS: canary ready for reboot'
        return
    }
    Invoke-Helper @('portal-disable')
    if ((Portal-Status).phase -ne 'off' -or @(Test-Rules).Count -ne 0) { throw 'Disable did not remove the test rule' }
    'PASS: disabled and removed the NRPT rule'
} finally {
    if (-not $keepForBoot) {
        Invoke-Helper @('portal-uninstall')
        if ((Portal-Task) -or @(Test-Rules).Count) { throw 'Fixture cleanup left a task or rule behind' }
        foreach ($name in @('portal-profile.json','portal-status.json','portal.lock')) {
            [IO.File]::Delete((Join-Path $data $name))
        }
        'PASS: fixture cleanup verified'
    }
}
