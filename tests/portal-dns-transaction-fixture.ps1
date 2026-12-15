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
Update-Rule ([pscustomobject]@{
    enabled = $true; interfaceId = 'wifi'; hostname = 'portal.example'
    ssid = 'Guest'; accessPoint = '12:34:56:78:9a:bc'; dnsServer = '192.0.2.1'
})
if ($global:FixturePortalRule -or [IO.File]::Exists($journalPath)) { throw 'Confirmed rule was not cleaned up' }
if ((Read-Document $statusPath).phase -ne 'network-not-eligible') { throw 'Broken observation was not reported' }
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
