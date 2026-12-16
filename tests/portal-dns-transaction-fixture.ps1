param([string]$Root)
$ErrorActionPreference = 'Stop'
$journalPath = Join-Path $Root 'journal.json'
$tokens = $null
$errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile(
    (Resolve-Path 'rust/metric-helper/src/portal_control.ps1'), [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw $errors[0] }
# Load the production transaction functions without running the privileged entry point.
foreach ($statement in $ast.EndBlock.Statements) {
    if ($statement -is [System.Management.Automation.Language.FunctionDefinitionAst]) {
        . ([scriptblock]::Create($statement.Extent.Text))
    }
}
$module = New-Module -Name DnsClient -ScriptBlock {
    function Get-DnsClientNrptRule { $global:FixturePortalRule }
    function Remove-DnsClientNrptRule {
        [CmdletBinding(SupportsShouldProcess)]
        param([string]$Name, [switch]$Force)
        if ($global:FixturePortalRule.Name -cne $Name) { throw 'Unexpected rule removal' }
        $global:FixturePortalRule = $null
    }
    Export-ModuleMember -Function Get-DnsClientNrptRule, Remove-DnsClientNrptRule
}
Import-Module $module -Force
$marker = 'TwinEther Portal DNS dc048d9c-a5bb-46e2-9269-a836e291caf0'
$name = '{08e2687b-d485-4e1c-aca5-335321b3f3ec}'
$global:FixturePortalRule = [pscustomobject]@{
    Name = $name; Comment = $marker; Namespace = @('portal.example')
    DisplayName = 'TwinEther Portal DNS'; NameServers = '192.0.2.1'
    CimInstanceProperties = @([pscustomobject]@{ Name = 'DnsSecEnabled'; Value = $false })
}
Write-Document $journalPath @{
    version = 1; phase = 'creating'; marker = $marker
    hostname = 'portal.example'; dnsServer = '192.0.2.1'
}
try {
    Remove-OwnedRule
    throw 'An unverified rule was not rejected'
} catch {
    if ($_.Exception.Message -ne 'RECOVERY_CONFLICT') { throw }
}
$active = Read-Document $journalPath
$active.phase = 'active'
$active | Add-Member -NotePropertyName id -NotePropertyValue $name
$active | Add-Member -NotePropertyName fingerprint -NotePropertyValue (Rule-Fingerprint $global:FixturePortalRule)
Write-Document $journalPath $active
$global:FixturePortalRule.CimInstanceProperties[0].Value = $true
try {
    Remove-OwnedRule
    throw 'A changed rule was not rejected'
} catch {
    if ($_.Exception.Message -ne 'RECOVERY_CONFLICT') { throw }
}
if (-not $global:FixturePortalRule) { throw 'Changed rule was removed' }
$global:FixturePortalRule.CimInstanceProperties[0].Value = $false
function Test-BrokenObservation {
    $global:LASTEXITCODE = 0
    '[invalid JSON'
}
$helper = 'Test-BrokenObservation'
$statusPath = Join-Path $Root 'status.json'
$phase = Update-Rule ([pscustomobject]@{
    enabled = $true; interfaceId = 'wifi'; hostname = 'portal.example'
    ssid = 'Guest'; accessPoint = '12:34:56:78:9a:bc'; dnsServer = '192.0.2.1'
})
if ($global:FixturePortalRule -or [IO.File]::Exists($journalPath)) { throw 'Confirmed rule was not cleaned up' }
if ($phase -ne 'network-not-eligible') { throw 'Broken observation was not reported' }
Write-Document $journalPath $active
Remove-OwnedRule
if ([IO.File]::Exists($journalPath)) { throw 'Already-absent rule blocked recovery' }
$helper = 'C:\Program Files\TwinEther & Tools\resources\metric-helper.exe'
$scheduler = New-Object -ComObject 'Schedule.Service'
$scheduler.Connect()
$definition = $scheduler.NewTask(0)
$xml = New-PortalTaskXml
$definition.XmlText = $xml
if ($definition.Triggers.Count -ne 3 -or
    $definition.Actions.Item(1).Path -cne $helper -or
    $definition.Actions.Item(1).Arguments -cne 'portal-watch') { throw 'Invalid task definition' }
# TASK_VALIDATE_ONLY validates registration without creating a task or requesting UAC.
$null = $scheduler.GetFolder('\').RegisterTask('TwinEther XML validation', $xml, 1,
    'SYSTEM', $null, 5, 'D:P(A;;GA;;;SY)(A;;GA;;;BA)')
'PORTAL_RECOVERY_OK'

# Exercise the production reconciler with two interfaces and fake Windows rule cmdlets.
Remove-Module DnsClient
$global:FixtureRules = @{}
$global:FixtureNetwork = @{}
$multi = New-Module -Name DnsClient -ScriptBlock {
    function Get-DnsClientNrptRule { $global:FixtureRules.Values }
    function Get-DnsClientNrptPolicy {
        param([switch]$Effective)
        $global:FixtureRules.Values
    }
    function Add-DnsClientNrptRule {
        param($Namespace, $NameServers, $Comment, $DisplayName, [switch]$PassThru)
        $name = "{$([Guid]::NewGuid())}"
        $rule = [pscustomobject]@{
            Name = $name; Namespace = @($Namespace); NameServers = $NameServers
            Comment = $Comment; DisplayName = $DisplayName
            CimInstanceProperties = @(
                [pscustomobject]@{ Name = 'Name'; Value = $name }
                [pscustomobject]@{ Name = 'NameServers'; Value = $NameServers }
            )
        }
        $global:FixtureRules[$name] = $rule
        return $rule
    }
    function Remove-DnsClientNrptRule {
        [CmdletBinding(SupportsShouldProcess)]
        param($Name, [switch]$Force)
        $global:FixtureRules.Remove($Name)
    }
    Export-ModuleMember -Function *-DnsClientNrpt*
}
Import-Module $multi -Force
function Test-ObserveNetwork($command, $interfaceId, $dns) {
    if ($command -ne 'portal-network') { throw 'Unexpected helper command' }
    $global:LASTEXITCODE = 0
    ConvertTo-Json $global:FixtureNetwork[$interfaceId] -Compress
}
$root = $Root
$profilePath = Join-Path $Root 'profile.json'
$helper = 'Test-ObserveNetwork'
$first = [pscustomobject]@{ interfaceId = 'wifi-a'; ssid = 'Dorm'; hostname = 'portal.example'; dnsServer = '192.0.2.1'
    accessPoints = @('12:34:56:78:9a:bc','12:34:56:78:9a:bd') }
$second = [pscustomobject]@{ interfaceId = 'wifi-b'; ssid = 'Office'; hostname = 'login.example'; dnsServer = '192.0.2.2'
    accessPoints = @('12:34:56:78:9a:be') }
foreach ($profile in @($first,$second)) {
    $global:FixtureNetwork[$profile.interfaceId] = @{
        ok = $true; interfaceId = $profile.interfaceId; ssid = $profile.ssid
        accessPoint = $profile.accessPoints[0]; dhcpDnsServers = @($profile.dnsServer); dnsRouteVerified = $true
    }
}
Write-Document $profilePath @{ enabled = $true; interfaceId = $first.interfaceId; ssid = $first.ssid
    hostname = $first.hostname; dnsServer = $first.dnsServer; accessPoint = $first.accessPoints[0] }
$legacyConfig = Read-Configuration
if ($legacyConfig.version -ne 2 -or $legacyConfig.profiles.Count -ne 1 -or
    $legacyConfig.profiles[0].accessPoints[0] -ne $first.accessPoints[0]) { throw 'Legacy profile was not preserved' }
$config = [pscustomobject]@{ version = 2; enabled = $true; profiles = @($first,$second) }
function Check-Phases($one, $two, $count) {
    if (-not (Update-Profiles $config)) { throw 'Unexpected reconciliation failure' }
    $current = Read-Document $statusPath
    if ($current.profiles[0].phase -ne $one -or $current.profiles[1].phase -ne $two -or
        $global:FixtureRules.Count -ne $count) {
        throw "Expected $one / $two / $count, got $($current.profiles.phase -join ',') / $($global:FixtureRules.Count)"
    }
}
Check-Phases 'active' 'active' 2
$global:FixtureNetwork['wifi-a'].accessPoint = $null
Check-Phases 'network-not-eligible' 'active' 1
$global:FixtureNetwork['wifi-a'].accessPoint = $first.accessPoints[1]
Check-Phases 'active' 'active' 2
$global:FixtureNetwork['wifi-a'].accessPoint = '12:34:56:78:9a:bf'
Check-Phases 'network-not-eligible' 'active' 1
$incident = (Read-Document $statusPath).problems[0].at
Check-Phases 'network-not-eligible' 'active' 1
$recorded = Read-Document $statusPath
if ($recorded.problems[0].at -ne $incident -or
    @($recorded.history | Where-Object code -eq 'ap-not-approved').Count -ne 1) {
    throw 'A repeated poll duplicated a history event'
}
$global:FixtureNetwork['wifi-a'].accessPoint = $first.accessPoints[0]
$global:FixtureNetwork['wifi-b'].dhcpDnsServers = @('192.0.2.99')
Check-Phases 'active' 'network-not-eligible' 1
$global:FixtureNetwork['wifi-b'].dhcpDnsServers = @($second.dnsServer)
$global:FixtureNetwork['wifi-a'].dnsRouteVerified = $false
Check-Phases 'network-not-eligible' 'active' 1
$global:FixtureNetwork['wifi-a'].dnsRouteVerified = $true
$second.hostname = $first.hostname.ToUpperInvariant()
Check-Phases 'hostname-conflict' 'hostname-conflict' 0
$second.hostname = 'login.example'
Check-Phases 'active' 'active' 2
$config.profiles = @($second)
if (-not (Update-Profiles $config) -or $global:FixtureRules.Count -ne 1 -or
    ($global:FixtureRules.Values | Select-Object -First 1).Namespace -ne $second.hostname) {
    throw 'Deleting a profile did not remove only its rule'
}
$config.enabled = $false
if (-not (Update-Profiles $config) -or $global:FixtureRules.Count -ne 0) { throw 'Disabled profiles left an effective rule' }
'PORTAL_MULTI_NETWORK_OK'
$snapshot = Read-Document $statusPath
$snapshot.enabled = $true
$snapshot.checkedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - 180000
Write-Document $statusPath $snapshot
$config.enabled = $true
if (-not (Update-Profiles $config)) { throw 'Restart did not recover rules' }
$resumed = Read-Document $statusPath
if (@($resumed.history | Where-Object code -eq 'watch-gap').Count -ne 1) { throw 'Restart gap was not retained' }
$owned = $global:FixtureRules.Values | Select-Object -First 1
$owned.CimInstanceProperties[0].Value = 'edited'
if ((Update-Profiles $config) -or $global:FixtureRules.Count -ne 1) { throw 'Failed recovery was not preserved safely' }
$failed = Read-Document $statusPath
if (-not @($failed.history | Where-Object code -eq 'recovery-conflict').Count) { throw 'Failed recovery was not retained' }
if ($failed.history.PSObject.Properties.Name -contains 'delivered') { throw 'An unattended event was marked delivered' }
'PORTAL_HISTORY_OK'

# The migration uses a disposable hosts file and the same replacement/journal code as production.
$hostsPath = Join-Path $Root 'hosts'
$hostsJournal = Join-Path $Root 'hosts-journal.json'
$hostsResult = Join-Path $Root 'hosts-result.json'
$profile = [pscustomobject]@{ interfaceId = 'wifi-a'; ssid = 'Dorm'; hostname = 'portal.example' }
$config = [pscustomobject]@{ profiles = @($profile) }
function Verify-HostsDns($profile, $expected, $ip) {
    if ($ip -ne '192.0.2.1' -or (Hosts-Hash (Read-HostsText)) -cne $expected) {
        throw 'Unexpected DNS evidence'
    }
    $script:checks++
    if ($script:rejectPostCheck -and $script:checks -eq 2) { throw 'HOSTS_DNS_UNVERIFIED' }
}
$encoding = [Text.Encoding]::GetEncoding(28591)
$start = "127.0.0.1 local.test # $([char]233)`r`n"
$owned = "192.0.2.1 portal.example # TwinEther temporary portal`n"
$end = "192.0.2.9 other.test"
$original = $start + $owned + $end
foreach ($case in @(
    @{ text = $start + $end; state = 'missing' },
    @{ text = $owned + "192.0.2.1 portal.example`n"; state = 'conflict' },
    @{ text = $owned + $owned; state = 'conflict' },
    @{ text = '192.0.2.1 portal.example extra.test # TwinEther temporary portal'; state = 'conflict' }
)) {
    if ((Hosts-Candidate $case.text).state -ne $case.state) { throw 'Unsafe hosts entry was offered' }
}
$script:checks = 0
$script:rejectPostCheck = $false
[IO.File]::WriteAllBytes($hostsPath, $encoding.GetBytes($original))
Start-HostsMigration $config ([pscustomobject]@{ interfaceId = 'wifi-a'; ssid = 'Dorm' })
if ((Read-HostsText) -cne ($start + $end) -or (Read-Document $hostsJournal).phase -ne 'awaiting-login') {
    throw 'Migration changed an unrelated byte or skipped login verification'
}
Restore-HostsEntry
if ((Read-HostsText) -cne $original) { throw 'Rollback did not restore original bytes' }

$script:checks = 0
$script:rejectPostCheck = $true
try {
    Start-HostsMigration $config ([pscustomobject]@{ interfaceId = 'wifi-a'; ssid = 'Dorm' })
    throw 'Failed DNS verification did not fail the migration'
} catch { if ($_.Exception.Message -ne 'HOSTS_DNS_UNVERIFIED') { throw } }
if ((Read-HostsText) -cne $original -or [IO.File]::Exists($hostsJournal)) {
    throw 'Failed DNS verification did not roll back'
}
$script:checks = 0
$script:rejectPostCheck = $false
Start-HostsMigration $config ([pscustomobject]@{ interfaceId = 'wifi-a'; ssid = 'Dorm' })
$otherEdit = $start + $end + "`n192.0.2.2 edit.test"
[IO.File]::WriteAllBytes($hostsPath, $encoding.GetBytes($otherEdit))
try {
    Restore-HostsEntry
    throw 'Concurrent hosts edit was not detected'
} catch { if ($_.Exception.Message -ne 'HOSTS_CHANGED') { throw } }
if ((Read-HostsText) -cne $otherEdit -or (Read-Document $hostsResult).state -ne 'rollback-failed' -or
    -not [IO.File]::Exists($hostsJournal)) { throw 'Rollback failure was hidden or overwrote an external edit' }
'PORTAL_HOSTS_OK'

$root = Join-Path $Root 'uninstall'
$null = [IO.Directory]::CreateDirectory($root)
$profilePath = Join-Path $root 'portal-profile.json'
$statusPath = Join-Path $root 'portal-status.json'
$hostsJournal = Join-Path $root 'portal-hosts-journal.json'
$hostsResult = Join-Path $root 'portal-hosts-result.json'
$taskName = 'TwinEther Portal DNS'
$helper = 'C:\Program Files\TwinEther\resources\metric-helper.exe'
$global:FixtureTask = [pscustomobject]@{
    TaskName = $taskName; TaskPath = '\'
    Enabled = $true; Running = $true
    Principal = [pscustomobject]@{ UserId = 'SYSTEM' }
    Actions = @([pscustomobject]@{ Execute = $helper; Arguments = 'portal-watch' })
}
$tasks = New-Module -Name ScheduledTasks -ScriptBlock {
    function Get-ScheduledTask { $global:FixtureTask }
    function Disable-ScheduledTask($InputObject) { $InputObject.Enabled = $false }
    function Stop-ScheduledTask($InputObject) {
        if ($InputObject.Enabled) { throw 'A new worker could start after stopping' }
        $InputObject.Running = $false
    }
    function Unregister-ScheduledTask {
        [CmdletBinding(SupportsShouldProcess)]
        param($InputObject)
        if ($InputObject.Running) { throw 'A running worker could survive unregister' }
        $global:FixtureTask = $null
    }
    Export-ModuleMember -Function Get-ScheduledTask, Disable-ScheduledTask, Stop-ScheduledTask, Unregister-ScheduledTask
}
Import-Module $tasks -Force
foreach ($file in @($profilePath,$statusPath,$hostsResult)) { Write-Document $file @{ fixture = $true } }
$unrelated = Join-Path $root 'last-result.json'
Write-Document $unrelated @{ keep = $true }
Write-Document $hostsJournal @{ pending = $true }
try {
    Complete-PortalUninstall $true
    throw 'A pending hosts rollback did not block uninstall'
} catch {
    if ($_.Exception.Message -ne 'Portal DNS rule or hosts recovery is still pending.') { throw }
}
if (-not $global:FixtureTask -or -not [IO.File]::Exists($profilePath)) { throw 'Uninstall made changes before recovery' }
[IO.File]::Delete($hostsJournal)
$global:FixtureTask.Actions[0].Arguments = 'unrelated'
try {
    Complete-PortalUninstall $true
    throw 'Changed task was not refused'
} catch {
    if ($_.Exception.Message -ne 'The Portal DNS scheduled task was changed. It was left in place for recovery.') { throw }
}
$global:FixtureTask.Actions[0].Arguments = 'portal-watch'
Complete-PortalUninstall $false
if ($global:FixtureTask -or -not [IO.File]::Exists($profilePath)) { throw 'Keep mode did not retain profiles after cleanup' }
Complete-PortalUninstall $true
if ([IO.File]::Exists($profilePath) -or [IO.File]::Exists($statusPath) -or [IO.File]::Exists($hostsResult) -or
    -not [IO.File]::Exists($unrelated)) { throw 'Purge did not remove only Portal DNS files' }
'PORTAL_UNINSTALL_OK'
