$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$env:PSModulePath = $env:TE_PORTAL_SYSTEM_MODULES
$root = $env:TE_PORTAL_ROOT
$helper = $env:TE_PORTAL_HELPER
$operation = $env:TE_PORTAL_COMMAND
$profilePath = Join-Path $root 'portal-profile.json'
$journalPath = Join-Path $root 'portal-journal.json'
$statusPath = Join-Path $root 'portal-status.json'
$taskName = 'TwinEther Portal DNS'

function Read-Document($path) {
    if ([IO.File]::Exists($path)) {
        $text = [IO.File]::ReadAllText($path)
        if ($text.Length -eq 0 -or $text.Length -gt 65536) { throw 'STATE_INVALID' }
        $value = ConvertFrom-Json $text
        if ($null -eq $value) { throw 'STATE_INVALID' }
        return $value
    }
}

function Write-Document($path, $value) {
    $temp = "$path.$([Guid]::NewGuid()).tmp"
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $value -Depth 10 -Compress))
        $file = [IO.File]::Open($temp, 'CreateNew', 'Write', 'None')
        try { $file.Write($bytes, 0, $bytes.Length); $file.Flush($true) }
        finally { $file.Dispose() }
        if ([IO.File]::Exists($path)) {
            [IO.File]::Replace($temp, $path, [System.Management.Automation.Language.NullString]::Value)
        }
        else { [IO.File]::Move($temp, $path) }
    } finally { [IO.File]::Delete($temp) }
}

function Set-Status($phase, $config, $results) {
    $profiles = @($results)
    $first = if ($profiles.Count -gt 0) { $profiles[0] }
    $previous = $null
    try { $previous = Read-Document $statusPath } catch {} # A damaged display record must not block recovery.
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $history = @($previous.history | Where-Object { $_ })
    $problems = @(foreach ($row in $profiles) {
        if ($row.problem) { [pscustomobject]@{ code = $row.problem; ssid = $row.ssid; interfaceId = $row.interfaceId } }
    })
    if ($phase -in @('recovery-required', 'recovery-conflict', 'error')) {
        $problems += [pscustomobject]@{ code = $phase; ssid = $null; interfaceId = $null }
    }
    if ($previous.enabled -and $previous.checkedAt -and ($now - [long]$previous.checkedAt) -gt 150000) {
        $history += [pscustomobject]@{ code = 'watch-gap'; ssid = $null; at = $now }
    }
    foreach ($problem in $problems) {
        $old = @($previous.problems | Where-Object {
            $_.code -eq $problem.code -and $_.ssid -ceq $problem.ssid -and $_.interfaceId -eq $problem.interfaceId
        } | Select-Object -First 1)
        if ($old.Count -and $old[0].at) { $at = $old[0].at }
        else {
            $at = $now
            $history += [pscustomobject]@{ code = $problem.code; ssid = $problem.ssid; at = $at }
        }
        $problem | Add-Member -NotePropertyName at -NotePropertyValue $at
    }
    Write-Document $statusPath @{
        phase = $phase; profile = $first; profiles = $profiles; enabled = [bool]$config.enabled
        checkedAt = $now; problems = $problems; history = @($history | Select-Object -Last 32)
    }
}

function Read-Configuration {
    $saved = Read-Document $profilePath
    if (-not $saved) { return [pscustomobject]@{ version = 2; enabled = $false; profiles = @() } }
    if ($saved.version -eq 2) {
        if ($saved.enabled -isnot [bool] -or $saved.profiles -isnot [array] -or
            $saved.profiles.Count -gt 16) { throw 'STATE_INVALID' }
        return $saved
    }
    if ($saved.version -or -not $saved.accessPoint -or $saved.enabled -isnot [bool]) { throw 'STATE_INVALID' }
    return [pscustomobject]@{
        version = 2; enabled = $saved.enabled; profiles = @([pscustomobject]@{
            interfaceId = $saved.interfaceId; ssid = $saved.ssid; hostname = $saved.hostname
            dnsServer = $saved.dnsServer; accessPoints = @($saved.accessPoint)
        })
    }
}

function Journal-Path($hostname) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $digest = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($hostname.ToLowerInvariant())) }
    finally { $sha.Dispose() }
    $key = [BitConverter]::ToString($digest).Replace('-', '').ToLowerInvariant()
    return (Join-Path $root "portal-rule-$key.json")
}

function Rule-Fingerprint($rule) {
    $fields = [ordered]@{}
    foreach ($property in ($rule.CimInstanceProperties | Sort-Object Name)) {
        $fields[$property.Name] = $property.Value
    }
    if ($fields.Count -eq 0) { throw 'POLICY_UNAVAILABLE' }
    return (ConvertTo-Json -InputObject $fields -Compress -Depth 8)
}

function Marked-Rule($journal) {
    if ($journal.version -ne 1 -or $journal.marker -cnotmatch '^TwinEther Portal DNS [0-9a-f-]{36}$' -or
        $journal.phase -notin @('creating','active','removing')) { throw 'STATE_INVALID' }
    $rules = @(DnsClient\Get-DnsClientNrptRule | Where-Object { $_.Comment -ceq $journal.marker })
    if ($rules.Count -gt 1) { throw 'RECOVERY_CONFLICT' }
    if ($rules.Count -eq 0) {
        if ($journal.phase -ne 'creating' -and $journal.id -notmatch '^\{[0-9a-f-]{36}\}$') {
            throw 'STATE_INVALID'
        }
        if ($journal.phase -ne 'creating' -and @(DnsClient\Get-DnsClientNrptRule |
            Where-Object { $_.Name -eq $journal.id }).Count -ne 0) { throw 'RECOVERY_CONFLICT' }
        return
    }
    $rule = $rules[0]
    if ($rule.Name -notmatch '^\{[0-9a-f-]{36}\}$' -or
        (@($rule.Namespace) -join ',') -cne $journal.hostname -or
        (@($rule.NameServers) -join ',') -cne $journal.dnsServer -or
        $rule.DisplayName -cne 'TwinEther Portal DNS') { throw 'RECOVERY_CONFLICT' }
    if ($journal.phase -eq 'creating') {
        # No fingerprint was durably recorded. A matching marker alone is insufficient.
        throw 'RECOVERY_CONFLICT'
    }
    if ($rule.Name -cne $journal.id -or (Rule-Fingerprint $rule) -cne $journal.fingerprint) {
        throw 'RECOVERY_CONFLICT'
    }
    return $rule
}

function Remove-OwnedRule {
    $journal = Read-Document $journalPath
    if ($null -eq $journal) { return }
    $rule = Marked-Rule $journal
    if ($rule) {
        $journal.phase = 'removing'
        Write-Document $journalPath $journal
        # Re-read before removal because an administrator may have edited the rule.
        $rule = Marked-Rule $journal
        if ($rule) {
            DnsClient\Remove-DnsClientNrptRule -Name $journal.id -Force -Confirm:$false
        }
        if (Marked-Rule $journal) { throw 'REMOVE_NOT_VERIFIED' }
    }
    [IO.File]::Delete($journalPath)
}

function Matches-Namespace($namespace, $hostname) {
    if ($namespace -eq '.') { return $true }
    if ($namespace.StartsWith('.')) {
        $suffix = $namespace.Trim('.')
        return $hostname -eq $suffix -or $hostname.EndsWith(".$suffix", [StringComparison]::OrdinalIgnoreCase)
    }
    if ($namespace.Contains('*')) { return $true }
    return $namespace.TrimEnd('.') -eq $hostname
}

function Has-PolicyConflict($hostname, $owned) {
    foreach ($rule in @(DnsClient\Get-DnsClientNrptRule)) {
        if ($owned -and $rule.Name -eq $owned.Name) { continue }
        foreach ($namespace in @($rule.Namespace)) {
            if (Matches-Namespace $namespace $hostname) { return $true }
        }
    }
    # Group policy can override the local store, even when the local rule is present.
    $policy = @(DnsClient\Get-DnsClientNrptPolicy -Effective)
    foreach ($entry in $policy) {
        foreach ($namespace in @($entry.Namespace)) {
            if (Matches-Namespace $namespace $hostname) {
                if (-not $owned -or $namespace -ne $hostname -or
                    (@($entry.NameServers) -join ',') -ne (@($owned.NameServers) -join ',')) { return $true }
            }
        }
    }
    return $false
}

function Verify-EffectiveRule($profile) {
    try {
        $matches = @(DnsClient\Get-DnsClientNrptPolicy -Effective | Where-Object {
            (@($_.Namespace) -join ',') -eq $profile.hostname -and
            (@($_.NameServers) -join ',') -eq $profile.dnsServer
        })
    } catch { $matches = @() }
    if ($matches.Count -ne 1) {
        Remove-OwnedRule
        return $false
    }
    return $true
}

function Check-Network($profile) {
    $observation = $null
    try {
        $raw = & $helper portal-network $profile.interfaceId $profile.dnsServer
        if ($LASTEXITCODE -eq 0) { $observation = ConvertFrom-Json ($raw -join '') }
    } catch {} # Incomplete evidence is handled like a disconnect.
    if ($observation.ok -ne $true -or $observation.ssid -cne $profile.ssid -or
        $observation.interfaceId -ne $profile.interfaceId -or -not $observation.accessPoint) { return 'not-connected' }
    if ($profile.accessPoints -notcontains $observation.accessPoint) {
        return 'ap-not-approved'
    }
    if ($observation.dhcpDnsServers -notcontains $profile.dnsServer) { return 'dns-not-offered' }
    if ($observation.dnsRouteVerified -ne $true) { return 'route-unverified' }
    return 'eligible'
}

function Update-Rule($profile) {
    $journal = Read-Document $journalPath
    $owned = $null
    if ($journal) {
        $owned = Marked-Rule $journal
        if ($journal.phase -ne 'active' -or -not $owned) { Remove-OwnedRule; $owned = $null }
    }
    if ($owned -and ($journal.hostname -cne $profile.hostname -or $journal.dnsServer -cne $profile.dnsServer)) {
        Remove-OwnedRule
        $owned = $null
    }
    if ((Check-Network $profile) -ne 'eligible') {
        Remove-OwnedRule
        return 'network-not-eligible'
    }
    try { $conflict = Has-PolicyConflict $profile.hostname $owned }
    catch {
        Remove-OwnedRule
        return 'policy-unavailable'
    }
    if ($conflict) {
        Remove-OwnedRule
        return 'conflict'
    }
    if ($owned) {
        if (Verify-EffectiveRule $profile) { return 'active' }
        return 'policy-unavailable'
    }
    $journal = @{
        version = 1; phase = 'creating'; marker = "TwinEther Portal DNS $([Guid]::NewGuid())"
        hostname = $profile.hostname; dnsServer = $profile.dnsServer
    }
    Write-Document $journalPath $journal
    $rule = DnsClient\Add-DnsClientNrptRule -Namespace $journal.hostname -NameServers $journal.dnsServer `
        -Comment $journal.marker -DisplayName 'TwinEther Portal DNS' -PassThru
    if (-not $rule -or $rule.Comment -cne $journal.marker) { throw 'CREATE_NOT_VERIFIED' }
    $journal.phase = 'active'
    $journal.id = $rule.Name
    $journal.fingerprint = Rule-Fingerprint $rule
    Write-Document $journalPath $journal
    $null = Marked-Rule $journal
    if (Verify-EffectiveRule $profile) { return 'active' }
    return 'policy-unavailable'
}

function Update-Profiles($config) {
    # Migrate the legacy journal by clearing only its verified rule before creating per-host rules.
    $legacy = Join-Path $root 'portal-journal.json'
    if ([IO.File]::Exists($legacy)) {
        $journalPath = $legacy
        Remove-OwnedRule
    }
    $rows = @(foreach ($profile in $config.profiles) {
        $condition = if ($config.enabled) { Check-Network $profile } else { 'disabled' }
        [pscustomobject]@{
            interfaceId = $profile.interfaceId; ssid = $profile.ssid; hostname = $profile.hostname
            dnsServer = $profile.dnsServer; accessPoints = @($profile.accessPoints)
            eligible = $condition -eq 'eligible'
            phase = if ($config.enabled) { 'network-not-eligible' } else { 'off' }
            problem = if ($condition -in @('ap-not-approved','dns-not-offered','route-unverified')) { $condition }
        }
    })
    $desired = @{}
    foreach ($group in @($rows | Where-Object eligible | Group-Object hostname)) {
        if ($group.Count -gt 1) {
            foreach ($row in $group.Group) {
                $row.phase = 'hostname-conflict'
                $row.problem = 'hostname-conflict'
            }
        } else { $desired[(Journal-Path $group.Name)] = $group.Group[0] }
    }

    $cleanupFailed = $false
    foreach ($file in Get-ChildItem -LiteralPath $root -Filter 'portal-rule-*.json' -File) {
        if ($desired.ContainsKey($file.FullName)) { continue }
        try {
            $journalPath = $file.FullName
            Remove-OwnedRule
        } catch { $cleanupFailed = $true }
    }
    foreach ($path in $desired.Keys) {
        $row = $desired[$path]
        try {
            $journalPath = $path
            $row.phase = Update-Rule $row
        } catch {
            $row.phase = if ($_.Exception.Message -eq 'RECOVERY_CONFLICT') { 'recovery-conflict' } else { 'recovery-required' }
        }
        if ($row.phase -in @('conflict','policy-unavailable','recovery-conflict','recovery-required')) {
            $row.problem = $row.phase
        }
    }
    $phase = if ($cleanupFailed -or @($rows | Where-Object { $_.phase -like 'recovery-*' }).Count) { 'recovery-required' }
        elseif (@($rows | Where-Object phase -eq 'hostname-conflict').Count) { 'hostname-conflict' }
        elseif (@($rows | Where-Object phase -eq 'active').Count) { 'active' }
        elseif (@($rows | Where-Object phase -eq 'conflict').Count) { 'conflict' }
        elseif (@($rows | Where-Object phase -eq 'policy-unavailable').Count) { 'policy-unavailable' }
        elseif ($config.enabled) { 'network-not-eligible' }
        else { 'off' }
    Set-Status $phase $config $rows
    return ($phase -ne 'recovery-required')
}

function New-PortalTaskXml {
    $path = [Security.SecurityElement]::Escape($helper)
    $start = [DateTime]::Now.AddMinutes(1).ToString('yyyy-MM-ddTHH:mm:ss')
    return @"
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers>
    <BootTrigger><Enabled>true</Enabled></BootTrigger>
    <TimeTrigger><Repetition><Interval>PT1M</Interval></Repetition><StartBoundary>$start</StartBoundary><Enabled>true</Enabled></TimeTrigger>
    <EventTrigger><Enabled>true</Enabled><Subscription>&lt;QueryList&gt;&lt;Query Id="0" Path="Microsoft-Windows-NetworkProfile/Operational"&gt;&lt;Select Path="Microsoft-Windows-NetworkProfile/Operational"&gt;*[System[(EventID=10000 or EventID=10001)]]&lt;/Select&gt;&lt;/Query&gt;&lt;/QueryList&gt;</Subscription></EventTrigger>
  </Triggers>
  <Principals><Principal id="System"><UserId>S-1-5-18</UserId><RunLevel>HighestAvailable</RunLevel></Principal></Principals>
  <Settings><MultipleInstancesPolicy>Queue</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable><ExecutionTimeLimit>PT45S</ExecutionTimeLimit><RestartOnFailure><Interval>PT1M</Interval><Count>3</Count></RestartOnFailure></Settings>
  <Actions Context="System"><Exec><Command>$path</Command><Arguments>portal-watch</Arguments></Exec></Actions>
</Task>
"@
}

function Register-PortalTask {
    $xml = New-PortalTaskXml
    $scheduler = New-Object -ComObject 'Schedule.Service'
    $scheduler.Connect()
    $folder = $scheduler.GetFolder('\')
    # Create/update with an explicit DACL for the persistent SYSTEM task.
    $null = $folder.RegisterTask($taskName, $xml, 6, 'SYSTEM', $null, 5, 'D:P(A;;GA;;;SY)(A;;GA;;;BA)')
}

$lock = $null
$config = $null
try {
    $lockPath = Join-Path $root 'portal.lock'
    for ($attempt = 0; $attempt -lt 40 -and -not $lock; $attempt++) {
        try { $lock = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None') }
        catch [IO.IOException] { Start-Sleep -Milliseconds 250 }
    }
    if (-not $lock) { throw 'PORTAL_BUSY' }
    $config = Read-Configuration
    switch ($operation) {
        'portal-configure' {
            $profile = ConvertFrom-Json $env:TE_PORTAL_PROFILE
            $others = @($config.profiles | Where-Object {
                $_.interfaceId -ne $profile.interfaceId -or $_.ssid -cne $profile.ssid
            })
            if ($others.Count -ge 16) { throw 'TOO_MANY_PROFILES' }
            Register-PortalTask
            if (-not $config.profiles.Count) { $config.enabled = $true }
            $config.profiles = @($others + $profile)
            Write-Document $profilePath $config
        }
        'portal-delete' {
            $profile = ConvertFrom-Json $env:TE_PORTAL_PROFILE
            $config.profiles = @($config.profiles | Where-Object {
                $_.interfaceId -ne $profile.interfaceId -or $_.ssid -cne $profile.ssid
            })
            if (-not $config.profiles.Count) { $config.enabled = $false }
            Write-Document $profilePath $config
        }
        'portal-enable' {
            if (-not $config.profiles.Count) { throw 'NO_PROFILES' }
            Register-PortalTask
            $config.enabled = $true
            Write-Document $profilePath $config
        }
        { $_ -in 'portal-disable', 'portal-uninstall' } {
            $config.enabled = $false
            Write-Document $profilePath $config
        }
    }
    if (-not (Update-Profiles $config)) {
        [Console]::Error.WriteLine('RECOVERY_REQUIRED')
        exit 1
    }
    if ($operation -eq 'portal-uninstall') {
        $task = ScheduledTasks\Get-ScheduledTask | Where-Object { $_.TaskName -eq $taskName -and $_.TaskPath -eq '\' }
        if ($task) { ScheduledTasks\Unregister-ScheduledTask -InputObject $task -Confirm:$false }
    }
} catch {
    if ($lock) {
        try {
            $phase = if ($_.Exception.Message -eq 'RECOVERY_CONFLICT') { 'recovery-conflict' }
                elseif ([IO.File]::Exists($journalPath)) { 'recovery-required' }
                else { 'error' }
            Set-Status $phase $config @($config.profiles | Where-Object { $_ })
        } catch {}
    }
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
} finally {
    if ($lock) { $lock.Dispose() }
}
