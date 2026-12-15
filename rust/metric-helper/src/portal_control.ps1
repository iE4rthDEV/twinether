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

function Set-Status($phase, $profile) {
    Write-Document $statusPath @{
        phase = $phase; profile = $profile
        checkedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    }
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
        Set-Status 'policy-unavailable' $profile
        return $false
    }
    return $true
}

function Update-Rule($profile) {
    $journal = Read-Document $journalPath
    $owned = $null
    if ($journal) {
        $owned = Marked-Rule $journal
        if ($journal.phase -ne 'active' -or -not $owned) { Remove-OwnedRule; $owned = $null }
    }
    if (-not $profile -or $profile.enabled -ne $true) {
        Remove-OwnedRule
        Set-Status 'off' $profile
        return
    }
    $observation = $null
    try {
        $raw = & $helper portal-network $profile.interfaceId $profile.dnsServer
        if ($LASTEXITCODE -eq 0) { $observation = ConvertFrom-Json ($raw -join '') }
    } catch {} # A missing or malformed observation must take the same path as a disconnect.
    if (-not $observation.ok -or $observation.ssid -cne $profile.ssid -or
        $observation.interfaceId -ne $profile.interfaceId -or
        $observation.accessPoint -ne $profile.accessPoint -or
        $observation.dhcpDnsServers -notcontains $profile.dnsServer -or
        $observation.dnsRouteVerified -ne $true) {
        Remove-OwnedRule
        Set-Status 'network-not-eligible' $profile
        return
    }
    try { $conflict = Has-PolicyConflict $profile.hostname $owned }
    catch {
        Remove-OwnedRule
        Set-Status 'policy-unavailable' $profile
        return
    }
    if ($conflict) {
        Remove-OwnedRule
        Set-Status 'conflict' $profile
        return
    }
    if ($owned) {
        if (Verify-EffectiveRule $profile) { Set-Status 'active' $profile }
        return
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
    if (Verify-EffectiveRule $profile) { Set-Status 'active' $profile }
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
  <Settings><MultipleInstancesPolicy>Queue</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable><ExecutionTimeLimit>PT45S</ExecutionTimeLimit></Settings>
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
$profile = $null
try {
    $lockPath = Join-Path $root 'portal.lock'
    for ($attempt = 0; $attempt -lt 40 -and -not $lock; $attempt++) {
        try { $lock = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None') }
        catch [IO.IOException] { Start-Sleep -Milliseconds 250 }
    }
    if (-not $lock) { throw 'PORTAL_BUSY' }
    $profile = Read-Document $profilePath
    switch ($operation) {
        'portal-configure' {
            Remove-OwnedRule
            $profile = ConvertFrom-Json $env:TE_PORTAL_PROFILE
            Register-PortalTask
            Write-Document $profilePath $profile
        }
        { $_ -in 'portal-disable', 'portal-uninstall' } {
            if ($profile) {
                $profile.enabled = $false
                Write-Document $profilePath $profile
            }
        }
    }
    Update-Rule $profile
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
            Set-Status $phase $profile
        } catch {}
    }
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
} finally {
    if ($lock) { $lock.Dispose() }
}
