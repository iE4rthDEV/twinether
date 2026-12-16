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

function Read-HostsText {
    if ([IO.File]::GetAttributes($hostsPath) -band [IO.FileAttributes]::ReparsePoint) { throw 'HOSTS_UNTRUSTED' }
    if ((Get-Item -LiteralPath $hostsPath).Length -gt 1048576) { throw 'HOSTS_TOO_LARGE' }
    # Latin-1 is a byte-for-byte view. Never re-encode unrelated lines or line endings.
    $value = [Text.Encoding]::GetEncoding(28591).GetString([IO.File]::ReadAllBytes($hostsPath))
    if ($value.Contains([char]0)) { throw 'HOSTS_ENCODING_UNSUPPORTED' }
    return $value
}

function Host-Entries($text, $name) {
    foreach ($match in [regex]::Matches($text, '[^\r\n]+')) {
        $fields = ($match.Value.Split('#')[0].Trim() -split '\s+')
        foreach ($alias in @($fields | Select-Object -Skip 1)) {
            if ($alias.TrimEnd('.') -eq $name) { $match; break }
        }
    }
}

function Hosts-Candidate($text) {
    $markers = [regex]::Matches($text, '(?im)^[^\r\n]*TwinEther temporary portal[^\r\n]*')
    if (-not $markers.Count) { return @{ state = 'missing' } }
    if ($markers.Count -ne 1) { return @{ state = 'conflict' } }
    $match = [regex]::Match($markers[0].Value, '^[ \t]*([0-9.]+)[ \t]+([A-Za-z0-9.-]+)[ \t]+# TwinEther temporary portal[ \t]*$')
    if (-not $match.Success) { return @{ state = 'conflict' } }
    $hostName = $match.Groups[2].Value.ToLowerInvariant()
    $entries = @(Host-Entries $text $hostName)
    if ($entries.Count -ne 1 -or $entries[0].Index -ne $markers[0].Index) { return @{ state = 'conflict' } }
    return @{ state = 'candidate'; hostname = $hostName; ip = $match.Groups[1].Value; entry = $entries[0] }
}

function Hosts-Hash($value) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [Convert]::ToBase64String($sha.ComputeHash([Text.Encoding]::GetEncoding(28591).GetBytes($value))) }
    finally { $sha.Dispose() }
}

function Replace-HostsText($expected, $replacement) {
    $temp = "$hostsPath.$([Guid]::NewGuid()).tmp"
    try {
        $bytes = [Text.Encoding]::GetEncoding(28591).GetBytes($replacement)
        [IO.File]::WriteAllBytes($temp, $bytes)
        if ((Hosts-Hash (Read-HostsText)) -cne $expected) { throw 'HOSTS_CHANGED' }
        [IO.File]::Replace($temp, $hostsPath, [System.Management.Automation.Language.NullString]::Value)
        if ((Hosts-Hash (Read-HostsText)) -cne (Hosts-Hash $replacement)) { throw 'HOSTS_WRITE_UNVERIFIED' }
    } finally { [IO.File]::Delete($temp) }
}

function Hosts-Result($state) {
    Write-Document $hostsResult @{ state = $state }
}

function Restore-HostsEntry {
    $pending = Read-Document $hostsJournal
    if (-not $pending) { return }
    try {
        $text = Read-HostsText
        if ((Hosts-Hash $text) -cne $pending.before) {
            if ((Hosts-Hash $text) -cne $pending.after) { throw 'HOSTS_CHANGED' }
            Replace-HostsText $pending.after ($text.Insert([int]$pending.offset, [string]$pending.entry))
        }
        [IO.File]::Delete($hostsJournal)
        Hosts-Result 'rolled-back'
    } catch {
        Hosts-Result 'rollback-failed'
        throw
    }
}

function Hosts-Profile($config, $identity) {
    $profiles = @($config.profiles | Where-Object {
        $_.interfaceId -eq $identity.interfaceId -and $_.ssid -ceq $identity.ssid -and $_.hostname -eq $identity.hostname
    })
    if ($profiles.Count -ne 1) { throw 'HOSTS_PROFILE_CHANGED' }
    return $profiles[0]
}

function Verify-HostsDns($profile, $expected, $ip) {
    $journalPath = Journal-Path $profile.hostname
    $journal = Read-Document $journalPath
    if (-not $journal -or $journal.phase -ne 'active' -or -not (Marked-Rule $journal)) {
        throw 'HOSTS_RULE_UNVERIFIED'
    }
    $status = Read-Document $statusPath
    if (-not @($status.profiles | Where-Object {
        $_.phase -eq 'active' -and $_.interfaceId -eq $profile.interfaceId -and $_.ssid -ceq $profile.ssid
    }).Count -or (Check-Network $profile) -ne 'eligible') { throw 'HOSTS_RULE_UNVERIFIED' }
    $answer = & $env:TE_PORTAL_AGENT verify-portal-dns $profile.interfaceId $profile.dnsServer $profile.hostname $ip
    if ($LASTEXITCODE -ne 0 -or $answer -ne 'resolved' -or (Check-Network $profile) -ne 'eligible' -or
        (Hosts-Hash (Read-HostsText)) -cne $expected) {
        throw 'HOSTS_DNS_UNVERIFIED'
    }
}

function Start-HostsMigration($config, $identity) {
    if ([IO.File]::Exists($hostsJournal)) { throw 'HOSTS_MIGRATION_PENDING' }
    $text = Read-HostsText
    $candidate = Hosts-Candidate $text
    if ($candidate.state -ne 'candidate') { throw 'HOSTS_NOT_OWNED' }
    $identity | Add-Member -NotePropertyName hostname -NotePropertyValue $candidate.hostname
    $profile = Hosts-Profile $config $identity
    $before = Hosts-Hash $text
    Verify-HostsDns $profile $before $candidate.ip
    $offset = $candidate.entry.Index
    $length = $candidate.entry.Length
    if ($text.Substring($offset + $length).StartsWith("`r`n")) { $length += 2 }
    elseif ($text.Substring($offset + $length) -match '^[\r\n]') { $length++ }
    $migrated = $text.Remove($offset, $length)
    $after = Hosts-Hash $migrated
    Write-Document $hostsJournal @{
        phase = 'preparing'; interfaceId = $profile.interfaceId; ssid = $profile.ssid; hostname = $profile.hostname
        before = $before; after = $after; offset = $offset; entry = $text.Substring($offset, $length)
        ip = $candidate.ip; expiresAt = [DateTimeOffset]::UtcNow.AddMinutes(15).ToUnixTimeMilliseconds()
    }
    try {
        Replace-HostsText $before $migrated
        Verify-HostsDns $profile $after $candidate.ip
        $pending = Read-Document $hostsJournal
        $pending.phase = 'awaiting-login'
        Write-Document $hostsJournal $pending
        Hosts-Result 'awaiting-login'
    } catch {
        Restore-HostsEntry
        throw
    }
}

$hostsPath = $env:TE_PORTAL_HOSTS
$hostsJournal = Join-Path $root 'portal-hosts-journal.json'
$hostsResult = Join-Path $root 'portal-hosts-result.json'
if ($operation -eq 'portal-hosts-inspect') {
    $pending = Read-Document $hostsJournal
    $last = Read-Document $hostsResult
    $candidate = Hosts-Candidate (Read-HostsText)
    ConvertTo-Json -Compress @{ candidate = $candidate.hostname; state = if ($pending) {
        if ($last.state -eq 'rollback-failed') { $last.state } else { $pending.phase }
    } elseif ($last.state -eq 'rolled-back' -and $candidate.state -eq 'candidate') { 'rolled-back' }
      elseif ($candidate.state -eq 'missing' -and $last.state) { $last.state } else { $candidate.state } }
    exit 0
}

function Complete-PortalUninstall($purge) {
    $pending = @(
        Get-ChildItem -LiteralPath $root -Filter 'portal-rule-*.json' -File
        if ([IO.File]::Exists((Join-Path $root 'portal-journal.json'))) { 'legacy NRPT journal' }
        if ([IO.File]::Exists($hostsJournal)) { 'hosts rollback journal' }
    )
    if ($pending.Count) { throw 'Portal DNS rule or hosts recovery is still pending.' }
    $task = @(ScheduledTasks\Get-ScheduledTask | Where-Object { $_.TaskName -eq $taskName -and $_.TaskPath -eq '\' })
    if ($task.Count) {
        $actions = @($task[0].Actions)
        if ($task.Count -ne 1 -or $actions.Count -ne 1 -or
            $actions[0].Execute -ne $helper -or $actions[0].Arguments -cne 'portal-watch' -or
            $task[0].Principal.UserId -notin @('SYSTEM', 'NT AUTHORITY\SYSTEM', 'S-1-5-18')) {
            throw 'The Portal DNS scheduled task was changed. It was left in place for recovery.'
        }
        # A worker queued behind our lock could write status after the purge.
        $null = ScheduledTasks\Disable-ScheduledTask -InputObject $task[0]
        $null = ScheduledTasks\Stop-ScheduledTask -InputObject $task[0]
        ScheduledTasks\Unregister-ScheduledTask -InputObject $task[0] -Confirm:$false
        if (@(ScheduledTasks\Get-ScheduledTask | Where-Object { $_.TaskName -eq $taskName -and $_.TaskPath -eq '\' }).Count) {
            throw 'Portal DNS scheduled task could not be removed.'
        }
    }
    if ($purge) {
        # Leave the lock and all non-Portal-DNS files alone.
        foreach ($path in @($profilePath, $statusPath, $hostsResult)) {
            [IO.File]::Delete($path)
        }
    }
}

$lock = $null
$config = $null
$uninstall = $operation -in @('portal-uninstall', 'portal-uninstall-purge')
try {
    $lockPath = Join-Path $root 'portal.lock'
    for ($attempt = 0; $attempt -lt 40 -and -not $lock; $attempt++) {
        try { $lock = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None') }
        catch [IO.IOException] { Start-Sleep -Milliseconds 250 }
    }
    if (-not $lock) { throw 'PORTAL_BUSY' }
    $config = Read-Configuration
    $pending = Read-Document $hostsJournal
    if ($pending -and ($pending.phase -ne 'awaiting-login' -or
        [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge [long]$pending.expiresAt -or
        $uninstall -or $operation -in @('portal-hosts-rollback','portal-disable','portal-delete','portal-configure'))) {
        try { Restore-HostsEntry }
        catch {
            if ($uninstall) { throw 'The temporary hosts entry still needs recovery. Open Portal DNS and restore it.' }
            throw
        }
    }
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
        { $_ -eq 'portal-disable' -or $uninstall } {
            $config.enabled = $false
            Write-Document $profilePath $config
        }
    }
    if (-not (Update-Profiles $config)) {
        $detail = if ($uninstall) { 'An NRPT rule or journal still needs recovery. Open Portal DNS to check which profile is affected.' }
            else { 'RECOVERY_REQUIRED' }
        [Console]::Error.WriteLine($detail)
        exit 1
    }
    if ($operation -eq 'portal-hosts-start') {
        Start-HostsMigration $config (ConvertFrom-Json $env:TE_PORTAL_PROFILE)
    }
    if ($operation -eq 'portal-hosts-confirm') {
        $pending = Read-Document $hostsJournal
        if (-not $pending -or $pending.phase -ne 'awaiting-login') { throw 'HOSTS_MIGRATION_NOT_PENDING' }
        try {
            Verify-HostsDns (Hosts-Profile $config $pending) $pending.after $pending.ip
            [IO.File]::Delete($hostsJournal)
            Hosts-Result 'completed'
        } catch {
            Restore-HostsEntry
            throw
        }
    }
    if ($uninstall) { Complete-PortalUninstall ($operation -eq 'portal-uninstall-purge') }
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
