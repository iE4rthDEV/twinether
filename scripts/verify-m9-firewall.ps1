# Elevated fixture for one explicitly approved M9 acceptance run.
# It can only add/remove its own narrowly scoped rule; finally always removes it.
param(
  [Parameter(Mandatory=$true)][string]$RunDirectory,
  [Parameter(Mandatory=$true)][int]$OwnerPid,
  [Parameter(Mandatory=$true)][Guid]$RunId
)
$ErrorActionPreference = 'Stop'
$taskRuleName = 'TwinEther-M9-Test-' + $RunId.ToString()
$taskHelper = 'C:\Program Files\TwinEther\resources\metric-helper.exe'
$taskAgent = 'C:\Program Files\TwinEther\resources\network-agent.exe'
$taskPreferredGuid = [Guid]'0664f5de-4572-4b23-81fa-76ad68c37634'
$taskDeadline = [DateTime]::UtcNow.AddMinutes(12)
$taskLastRequest = 0
$taskBaseline = $null
$taskFailure = $null
$taskRuleOwned = $false
function Write-Result([string]$Name, $Value) {
  $taskJson = $Value | ConvertTo-Json -Depth 12
  $taskTarget = Join-Path $RunDirectory $Name
  [IO.File]::WriteAllText(($taskTarget + '.tmp'), $taskJson)
  Move-Item -LiteralPath ($taskTarget + '.tmp') -Destination $taskTarget -Force
}
function Firewall-Fingerprint {
  $taskRows = @(Get-NetFirewallRule -PolicyStore PersistentStore | Sort-Object Name | ForEach-Object {
    '{0}|{1}|{2}|{3}|{4}' -f $_.Name,$_.Enabled,$_.Action,$_.Direction,$_.Profile
  })
  $taskHasher = [Security.Cryptography.SHA256]::Create()
  try { $taskDigest = [BitConverter]::ToString($taskHasher.ComputeHash([Text.Encoding]::UTF8.GetBytes(($taskRows -join "`n")))).Replace('-','') }
  finally { $taskHasher.Dispose() }
  return @{ count=$taskRows.Count; sha256=$taskDigest }
}
function Remove-TestRule {
  if ($taskRuleOwned) { Get-NetFirewallRule -Name $taskRuleName -PolicyStore PersistentStore -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction Stop }
}
try {
  if ((Split-Path -Leaf $RunDirectory) -ne ('twinether-m9-' + $RunId.ToString())) { throw 'Run directory mismatch' }
  if (-not (Get-Process -Id $OwnerPid -ErrorAction SilentlyContinue)) { throw 'Test owner not running' }
  $taskBaseline = (& $taskHelper status | ConvertFrom-Json)
  $taskFirewallBefore = Firewall-Fingerprint
  $taskProfilesBefore = @(Get-NetFirewallProfile | Select-Object Name,Enabled,DefaultInboundAction,DefaultOutboundAction)
  if (Get-NetFirewallRule -Name $taskRuleName -ErrorAction SilentlyContinue) { throw 'Rule name already exists' }
  $taskRuleOwned = $true
  $taskAdapter = Get-NetAdapter -Physical | Where-Object { [Guid]$_.InterfaceGuid -eq $taskPreferredGuid }
  if (@($taskAdapter).Count -ne 1 -or $taskAdapter.Status -ne 'Up') { throw 'Preferred physical adapter unavailable' }
  $taskSource = @(Get-NetIPAddress -InterfaceIndex $taskAdapter.ifIndex -AddressFamily IPv4 | Where-Object AddressState -eq 'Preferred')
  if ($taskSource.Count -ne 1) { throw 'Expected one preferred IPv4 source' }
  if (-not $taskBaseline.ok -or $taskBaseline.pending.present -or $taskBaseline.autoPending.present) { throw 'Pending state before fixture' }
  Write-Result 'ready.json' @{ok=$true; ruleName=$taskRuleName; interfaceAlias=$taskAdapter.Name; source=$taskSource[0].IPAddress; firewall=$taskFirewallBefore; baseline=$taskBaseline}
  while ([DateTime]::UtcNow -lt $taskDeadline) {
    if (-not (Get-Process -Id $OwnerPid -ErrorAction SilentlyContinue)) { break }
    $taskHeartbeat = Get-Item -LiteralPath (Join-Path $RunDirectory 'heartbeat') -ErrorAction SilentlyContinue
    if (-not $taskHeartbeat -or ([DateTime]::UtcNow - $taskHeartbeat.LastWriteTimeUtc).TotalSeconds -gt 30) { break }
    $taskRequestPath = Join-Path $RunDirectory 'request.json'
    if (Test-Path -LiteralPath $taskRequestPath) {
      try { $taskRequest = Get-Content -Raw -LiteralPath $taskRequestPath | ConvertFrom-Json } catch { Start-Sleep -Milliseconds 100; continue }
      if ($taskRequest.id -gt $taskLastRequest) {
        $taskLastRequest = [int]$taskRequest.id
        switch ($taskRequest.command) {
          'block' {
            Remove-TestRule
            New-NetFirewallRule -Name $taskRuleName -DisplayName $taskRuleName -Group 'TwinEther approved M9 temporary acceptance' -Direction Outbound -Action Block -Enabled True -Profile Any -Program $taskAgent -InterfaceAlias $taskAdapter.Name -LocalAddress $taskSource[0].IPAddress -Protocol TCP -RemotePort 443 -PolicyStore PersistentStore | Out-Null
          }
          'unblock' { Remove-TestRule }
          'finish' { Write-Result 'response.json' @{ok=$true; id=$taskLastRequest}; break }
          default { throw 'Unknown fixture command' }
        }
        Write-Result 'response.json' @{ok=$true; id=$taskLastRequest; blocked=[bool](Get-NetFirewallRule -Name $taskRuleName -ErrorAction SilentlyContinue)}
        if ($taskRequest.command -eq 'finish') { break }
      }
    }
    Start-Sleep -Milliseconds 200
  }
} catch { $taskFailure = $_.Exception.Message }
finally {
  try {
    Remove-TestRule
    # Owner-loss watchdog gets first chance. Recover only a remaining Auto ledger, under Helper lock.
    for ($taskWait=0; $taskWait -lt 20 -and (Test-Path -LiteralPath 'C:\ProgramData\TwinEther\state.json'); $taskWait++) { Start-Sleep -Seconds 1 }
    $taskStatus = (& $taskHelper status | ConvertFrom-Json)
    if ($taskStatus.autoPending.present) {
      & $taskHelper auto-restore | Out-Null
      $taskStatus = (& $taskHelper status | ConvertFrom-Json)
    }
    $taskMetricsRestored = $taskBaseline -and $taskStatus.ok -and -not $taskStatus.pending.present -and -not $taskStatus.autoPending.present
    foreach ($taskOriginal in $taskBaseline.interfaces) {
      $taskCurrent = $taskStatus.interfaces | Where-Object guid -eq $taskOriginal.guid
      if (-not $taskCurrent -or $taskCurrent.metric -ne $taskOriginal.metric -or $taskCurrent.automatic -ne $taskOriginal.automatic -or $taskCurrent.routeMetric -ne $taskOriginal.routeMetric) { $taskMetricsRestored = $false }
    }
    $taskFirewallAfter = Firewall-Fingerprint
    $taskProfilesAfter = @(Get-NetFirewallProfile | Select-Object Name,Enabled,DefaultInboundAction,DefaultOutboundAction)
    $taskFirewallRestored = ($taskFirewallBefore.sha256 -eq $taskFirewallAfter.sha256) -and (($taskProfilesBefore | ConvertTo-Json -Compress) -eq ($taskProfilesAfter | ConvertTo-Json -Compress)) -and -not (Get-NetFirewallRule -Name $taskRuleName -ErrorAction SilentlyContinue)
    Write-Result 'finished.json' @{ok=($taskMetricsRestored -and $taskFirewallRestored -and -not $taskFailure); error=$taskFailure; metricsRestored=$taskMetricsRestored; firewallRestored=$taskFirewallRestored; firewallBefore=$taskFirewallBefore; firewallAfter=$taskFirewallAfter; status=$taskStatus}
  } catch { Write-Result 'finished.json' @{ok=$false; error=$_.Exception.Message; originalError=$taskFailure} }
}
