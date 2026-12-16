# Run only after the user has confirmed the UAC round. Pass the built installer.
param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
$appDir = Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'TwinEther'
$helper = Join-Path $appDir 'resources\metric-helper.exe'
$data = Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'TwinEther'
$uninstaller = Join-Path $appDir 'Uninstall TwinEther.exe'
$profilePath = Join-Path $data 'portal-profile.json'
$taskName = 'TwinEther Portal DNS'
$runPath = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'
$hostsPath = Join-Path ([Environment]::SystemDirectory) 'drivers\etc\hosts'
$hostsHash = (Get-FileHash -LiteralPath $hostsPath).Hash

function Invoke-Helper([string[]]$command) {
    $value = & $helper @command
    if ($LASTEXITCODE -ne 0) { throw "Helper failed: $($command[0])" }
    return $value
}
function Portal-Status { (Invoke-Helper @('portal-status')) | ConvertFrom-Json }
function Portal-Task {
    @(Get-ScheduledTask | Where-Object { $_.TaskName -eq $taskName -and $_.TaskPath -eq '\' }) |
        Select-Object -First 1
}
function Install-TwinEther {
    $process = Start-Process -FilePath $Installer -ArgumentList '/S' -PassThru -Wait
    if ($process.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $helper)) { throw 'Installer failed' }
}
function Uninstall-TwinEther {
    # NSIS's launcher exits before the temporary uninstaller, losing the actual exit code.
    $copy = Join-Path $data ("uninstall-live-$([guid]::NewGuid()).exe")
    try {
        [IO.File]::Copy($uninstaller, $copy)
        $process = Start-Process -FilePath $copy -ArgumentList "/S _?=$appDir" -PassThru -Wait
        return $process.ExitCode
    } finally { [IO.File]::Delete($copy) }
}
function Save-Profile($profile, $dns, $points) {
    $hex = ([Text.Encoding]::UTF8.GetBytes($profile.ssid) | ForEach-Object { $_.ToString('x2') }) -join ''
    Invoke-Helper @('portal-configure', $profile.interfaceId, $profile.hostname, $dns, ($points -join ','), $hex)
}
function Rule-Count($hostname) {
    return @(Get-DnsClientNrptPolicy -Effective | Where-Object { $_.Namespace -contains $hostname }).Count
}
function Assert-Active($hostname) {
    $status = Portal-Status
    if ($status.phase -ne 'active' -or (Rule-Count $hostname) -ne 1) {
        throw "Expected the Portal DNS rule to be active; status $($status.phase)"
    }
}
function Stop-HeadlessNotifier {
    $apps = @(Get-Process -Name TwinEther -ErrorAction SilentlyContinue |
        Where-Object MainWindowHandle -ne 0)
    if ($apps.Count) { throw 'Close the TwinEther window before starting the uninstall fixture' }
    # Only stop background instances of the installed executable.
    Get-CimInstance Win32_Process -Filter "Name='TwinEther.exe'" | Where-Object {
        $_.ExecutablePath -eq (Join-Path $appDir 'TwinEther.exe') -and
        $_.CommandLine -match '(?i)--portal-notifier' -and $_.CommandLine -notmatch '(?i)--type='
    } | ForEach-Object { Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
}

$initial = Portal-Status
$profiles = @($initial.profiles | Where-Object hostname)
if (-not $initial.enabled -or $profiles.Count -ne 1 -or $profiles[0].phase -ne 'active') {
    throw 'This fixture expects the single verified, active migration profile'
}
$profile = $profiles[0]
$originalState = @{}
foreach ($name in @('portal-profile.json','portal-status.json','portal-hosts-result.json')) {
    $path = Join-Path $data $name
    if ([IO.File]::Exists($path)) { $originalState[$path] = [IO.File]::ReadAllBytes($path) }
}
$savedMigration = (Invoke-Helper @('portal-hosts-inspect') | ConvertFrom-Json).state
if ($savedMigration -ne 'completed') { throw 'Hosts migration has not been confirmed' }
Stop-HeadlessNotifier
$restore = $false
try {
    $restore = $true
    $builtHelper = Join-Path (Split-Path -Parent $Installer) 'win-unpacked\resources\metric-helper.exe'
    if (-not (Test-Path -LiteralPath $builtHelper) -or
        (Get-FileHash -LiteralPath $builtHelper).Hash -ne (Get-FileHash -LiteralPath $helper).Hash) {
        Install-TwinEther
    }
    Invoke-Helper @('portal-enable')
    Assert-Active $profile.hostname
    'PASS: updated package and re-enabled the retained profile'

    $unapproved = @('02:00:00:00:00:01','02:00:00:00:00:02') |
        Where-Object { $profile.accessPoints -notcontains $_ } | Select-Object -First 1
    Save-Profile $profile $profile.dnsServer @($unapproved)
    if ((Rule-Count $profile.hostname) -ne 0 -or
        -not @((Portal-Status).problems | Where-Object code -eq 'ap-not-approved').Count) {
        throw 'AP mismatch did not withdraw the rule'
    }
    Save-Profile $profile '192.0.2.1' $profile.accessPoints
    if ((Rule-Count $profile.hostname) -ne 0 -or
        -not @((Portal-Status).problems | Where-Object code -eq 'dns-not-offered').Count) {
        throw 'DHCP DNS mismatch did not withdraw the rule'
    }
    Save-Profile $profile $profile.dnsServer $profile.accessPoints
    Assert-Active $profile.hostname
    'PASS: AP and DNS mismatches withdrew the rule, restored inputs recovered it'

    # Hold the protected lock so the test can identify and interrupt just the scheduled worker.
    $lock = [IO.File]::Open((Join-Path $data 'portal.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    try {
        $task = Portal-Task
        Start-ScheduledTask -InputObject $task
        $worker = $null
        for ($attempt = 0; $attempt -lt 15 -and -not $worker; $attempt++) {
            Start-Sleep -Milliseconds 250
            $worker = Get-CimInstance Win32_Process -Filter "Name='metric-helper.exe'" |
                Where-Object { $_.ExecutablePath -eq $helper -and $_.CommandLine -match '(?i)\bportal-watch\b' } |
                Select-Object -First 1
        }
        if (-not $worker) { throw 'Could not isolate the scheduled Portal DNS process' }
        # Task Scheduler owns this SYSTEM process and can stop it through its own service.
        Stop-ScheduledTask -InputObject $task
        $stopDeadline = [DateTime]::UtcNow.AddSeconds(5)
        while ((Get-Process -Id $worker.ProcessId -ErrorAction SilentlyContinue) -and
            [DateTime]::UtcNow -lt $stopDeadline) { Start-Sleep -Milliseconds 200 }
        if (Get-Process -Id $worker.ProcessId -ErrorAction SilentlyContinue) {
            throw 'The scheduled worker did not exit after the interruption'
        }
        $interrupted = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    } finally { $lock.Dispose() }
    $deadline = [DateTime]::UtcNow.AddSeconds(100)
    do {
        Start-Sleep -Seconds 2
        $resumed = Portal-Status
    } until ($resumed.checkedAt -gt $interrupted -or [DateTime]::UtcNow -ge $deadline)
    if ($resumed.checkedAt -le $interrupted) { throw 'Task Scheduler did not restart the interrupted worker' }
    Assert-Active $profile.hostname
    'PASS: installed task ran again after process interruption with TwinEther closed'

    # An unavailable Helper must prevent the real uninstaller from removing the program.
    $parked = Join-Path $appDir 'resources\metric-helper.live-test'
    if (Test-Path -LiteralPath $parked) { throw 'Unexpected parked Helper already exists' }
    [IO.File]::Move($helper, $parked)
    try {
        $failed = Uninstall-TwinEther
        if ($failed -ne 2 -or -not (Test-Path -LiteralPath (Join-Path $appDir 'TwinEther.exe'))) {
            throw "Uninstaller did not stop when cleanup could not run. Exit code $failed"
        }
    } finally { [IO.File]::Move($parked, $helper) }
    'PASS: real uninstaller stopped when the Helper was unavailable'

    $removed = Uninstall-TwinEther
    if ($removed -ne 0 -or (Test-Path -LiteralPath (Join-Path $appDir 'TwinEther.exe'))) {
        throw "Uninstaller did not remove the app. Exit code $removed"
    }
    $startupNames = (Get-Item -LiteralPath $runPath).GetValueNames()
    if ((Portal-Task) -or ($startupNames -contains 'TwinEtherPortalDns') -or (Rule-Count $profile.hostname) -ne 0) {
        throw 'Task, sign-in entry or NRPT rule remained after uninstall'
    }
    $kept = Get-Content -LiteralPath $profilePath -Raw | ConvertFrom-Json
    $keptProfile = @($kept.profiles | Where-Object hostname -eq $profile.hostname)
    if ($kept.enabled -or $keptProfile.Count -ne 1 -or
        $keptProfile[0].dnsServer -ne $profile.dnsServer -or
        $keptProfile[0].ssid -ne $profile.ssid -or
        ($keptProfile[0].accessPoints -join ',') -ne ($profile.accessPoints -join ',')) {
        throw 'Silent uninstall did not retain the disabled profile'
    }
    'PASS: uninstaller removed app, task, startup and NRPT and kept the profile by default'
    Install-TwinEther
    Invoke-Helper @('portal-uninstall-purge')
    if ((Test-Path -LiteralPath $profilePath) -or
        (Test-Path -LiteralPath (Join-Path $data 'portal-status.json')) -or
        (Test-Path -LiteralPath (Join-Path $data 'portal-hosts-result.json')) -or
        (Portal-Task) -or (Rule-Count $profile.hostname) -ne 0) { throw 'Explicit purge left Portal DNS state' }
    'PASS: explicit purge removed Portal DNS data'
} finally {
    if ($restore) {
        if (-not (Test-Path -LiteralPath $helper)) { Install-TwinEther }
        foreach ($path in $originalState.Keys) { [IO.File]::WriteAllBytes($path, $originalState[$path]) }
        Invoke-Helper @('portal-enable')
        Assert-Active $profile.hostname
        if ((Get-FileHash -LiteralPath $hostsPath).Hash -ne $hostsHash) { throw 'Unexpected hosts change' }
        'PASS: restored installed app, original profile, and verified hosts remained unchanged'
    }
}
