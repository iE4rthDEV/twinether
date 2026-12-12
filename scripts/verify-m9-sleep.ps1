# Real S3/wake fixture for the explicitly approved lifecycle round. No Firewall/power-plan edits.
param([Parameter(Mandatory=$true)][string]$RunDirectory)
$ErrorActionPreference = 'Stop'
$taskHelper = 'C:\Program Files\TwinEther\resources\metric-helper.exe'
$taskOwner = $null
$taskOwnerValidated = $false
$taskOriginal = $null
$taskNativeResult = $null
$taskFailure = $null
function Write-Result([string]$Name, $Value) {
  $taskTarget = Join-Path $RunDirectory $Name
  [IO.File]::WriteAllText(($taskTarget + '.tmp'), ($Value | ConvertTo-Json -Depth 12))
  Move-Item -LiteralPath ($taskTarget + '.tmp') -Destination $taskTarget -Force
}
try {
  $taskReady = Get-Content -Raw -LiteralPath (Join-Path $RunDirectory 'sleep-ready.json') | ConvertFrom-Json
  if ((Split-Path -Leaf $RunDirectory) -ne ('twinether-m9-lifecycle-' + $taskReady.runId)) { throw 'Run directory mismatch' }
  $taskOwner = Get-Process -Id $taskReady.ownerAppPid
  if ($taskOwner.Path -ne 'C:\Program Files\TwinEther\TwinEther.exe') { throw 'Unexpected test app' }
  $taskOwnerValidated = $true
  $taskOriginal = Get-Content -Raw -LiteralPath 'C:\ProgramData\TwinEther\state.json' | ConvertFrom-Json
  if ($taskOriginal.version -ne 2 -or @($taskOriginal.baseline).Count -ne 2) { throw 'Expected active Auto ledger' }
  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class TwinEtherSleepFixture {
  [StructLayout(LayoutKind.Sequential)] struct LUID { public uint Low; public int High; }
  [StructLayout(LayoutKind.Sequential)] struct PRIVILEGE { public LUID Luid; public uint Attributes; }
  [StructLayout(LayoutKind.Sequential)] struct TOKEN_PRIVILEGES { public uint Count; public PRIVILEGE Privilege; }
  [StructLayout(LayoutKind.Sequential)] struct POWER_STATUS { public byte AC; public byte Flag; public byte Percent; public byte Reserved; public uint Life; public uint Full; }
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CreateWaitableTimer(IntPtr attributes, bool manualReset, string name);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetWaitableTimer(IntPtr timer, ref long due, int period, IntPtr callback, IntPtr argument, bool resume);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool CancelWaitableTimer(IntPtr timer);
  [DllImport("kernel32.dll", SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetSystemPowerStatus(out POWER_STATUS status);
  [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
  [DllImport("advapi32.dll", SetLastError=true)] static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
  [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool LookupPrivilegeValue(string system, string name, out LUID luid);
  [DllImport("advapi32.dll", SetLastError=true)] static extern bool AdjustTokenPrivileges(IntPtr token, bool disableAll, ref TOKEN_PRIVILEGES privileges, uint length, IntPtr previous, IntPtr required);
  [DllImport("powrprof.dll", SetLastError=true)] [return:MarshalAs(UnmanagedType.U1)] static extern bool SetSuspendState([MarshalAs(UnmanagedType.U1)]bool hibernate, [MarshalAs(UnmanagedType.U1)]bool force, [MarshalAs(UnmanagedType.U1)]bool disableWakeEvents);
  static void Check(bool ok) { if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error()); }
  public static double Run() {
    POWER_STATUS power; Check(GetSystemPowerStatus(out power));
    if (power.AC != 1) throw new InvalidOperationException("AC power required; fixture will not change power policy");
    IntPtr token; Check(OpenProcessToken(GetCurrentProcess(), 0x28, out token));
    IntPtr timer=IntPtr.Zero;
    try {
      LUID luid; Check(LookupPrivilegeValue(null,"SeShutdownPrivilege",out luid));
      TOKEN_PRIVILEGES privileges=new TOKEN_PRIVILEGES { Count=1, Privilege=new PRIVILEGE { Luid=luid, Attributes=2 } };
      Check(AdjustTokenPrivileges(token,false,ref privileges,0,IntPtr.Zero,IntPtr.Zero));
      if (Marshal.GetLastWin32Error()==1300) throw new InvalidOperationException("Shutdown privilege unavailable");
      timer=CreateWaitableTimer(IntPtr.Zero,true,null); Check(timer!=IntPtr.Zero);
      // Absolute UTC deadline: relative timers on modern Windows exclude time asleep.
      long due=DateTime.UtcNow.AddSeconds(30).ToFileTimeUtc();
      Check(SetWaitableTimer(timer,ref due,0,IntPtr.Zero,IntPtr.Zero,true));
      if (Marshal.GetLastWin32Error()==50) throw new InvalidOperationException("Wake timer unsupported");
      DateTime start=DateTime.UtcNow;
      Check(SetSuspendState(false,false,false));
      double elapsed=(DateTime.UtcNow-start).TotalMilliseconds;
      SetThreadExecutionState(0x80000001);
      // Wait only until the absolute wake timer; user input may have resumed earlier.
      if (WaitForSingleObject(timer,45000)!=0) throw new InvalidOperationException("Wake timer did not signal");
      return elapsed;
    } finally {
      if (timer!=IntPtr.Zero) { CancelWaitableTimer(timer); CloseHandle(timer); }
      CloseHandle(token); SetThreadExecutionState(0x80000000);
    }
  }
}
'@
  $taskBeforeSleep = [DateTime]::UtcNow
  Write-Result 'suspending.json' @{time=$taskBeforeSleep.ToString('o'); wakeAfterSeconds=30; ownerAppPid=$taskOwner.Id}
  $taskSleepMs = [TwinEtherSleepFixture]::Run()
  $taskNativeResult = @{ok=$true; sleepCallElapsedMs=$taskSleepMs; before=$taskBeforeSleep.ToString('o'); after=[DateTime]::UtcNow.ToString('o'); powerPlanChanged=$false}
  Write-Result 'resumed.json' $taskNativeResult
  $taskDeadline = [DateTime]::UtcNow.AddSeconds(90)
  Write-Result 'waiting-parent.json' @{time=[DateTime]::UtcNow.ToString('o'); deadline=$taskDeadline.ToString('o'); ownerAppPid=$taskOwner.Id; ownerExited=$taskOwner.HasExited; finishExists=(Test-Path -LiteralPath (Join-Path $RunDirectory 'finish'))}
  while ([DateTime]::UtcNow -lt $taskDeadline -and -not (Test-Path -LiteralPath (Join-Path $RunDirectory 'finish'))) {
    $taskOwner.Refresh()
    if ($taskOwner.HasExited) { break }
    Start-Sleep -Milliseconds 300
  }
} catch {
  $taskFailure = $_.Exception.Message
  Write-Result 'resumed.json' @{ok=$false; error=$taskFailure}
}
finally {
  try {
    Write-Result 'cleanup-start.json' @{time=[DateTime]::UtcNow.ToString('o'); ownerAppPid=$taskOwner.Id; ownerValidated=$taskOwnerValidated; finishExists=(Test-Path -LiteralPath (Join-Path $RunDirectory 'finish')); error=$taskFailure}
    # Normal path: parent stops Auto before signalling finish. Emergency path: terminate only
    # this pinned test app, letting owner-loss cleanup run before requesting recovery.
    if ($taskOwnerValidated -and $taskOwner -and -not (Test-Path -LiteralPath (Join-Path $RunDirectory 'finish'))) {
      $taskOwner.Refresh()
      if (-not $taskOwner.HasExited) { $taskOwner.Kill(); $taskOwner.WaitForExit(5000) | Out-Null }
    }
    for ($taskWait=0; $taskWait -lt 20 -and (Test-Path -LiteralPath 'C:\ProgramData\TwinEther\state.json'); $taskWait++) { Start-Sleep -Seconds 1 }
    $taskAfter = (& $taskHelper status | ConvertFrom-Json)
    for ($taskNetworkWait=0; $taskNetworkWait -lt 30 -and @($taskAfter.interfaces).Count -lt 2; $taskNetworkWait++) { Start-Sleep -Seconds 1; $taskAfter = (& $taskHelper status | ConvertFrom-Json) }
    if ($taskAfter.autoPending.present) { & $taskHelper auto-restore | Out-Null; $taskAfter = (& $taskHelper status | ConvertFrom-Json) }
    $taskRestored = $taskOriginal -and $taskAfter.ok -and -not $taskAfter.pending.present -and -not $taskAfter.autoPending.present
    foreach ($taskRow in $taskOriginal.baseline) {
      $taskCurrent = $taskAfter.interfaces | Where-Object guid -eq $taskRow.guid
      if (-not $taskCurrent -or $taskCurrent.automatic -ne $taskRow.automatic -or (-not $taskRow.automatic -and $taskCurrent.metric -ne $taskRow.metric)) { $taskRestored=$false }
    }
    Write-Result 'sleep-finished.json' @{ok=($taskRestored -and -not $taskFailure); metricRestored=$taskRestored; error=$taskFailure; status=$taskAfter; native=$taskNativeResult}
  } catch { Write-Result 'sleep-finished.json' @{ok=$false; error=$_.Exception.Message; originalError=$taskFailure} }
}
