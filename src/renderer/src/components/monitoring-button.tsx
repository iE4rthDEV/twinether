import type { JSX } from 'react'
import { useWorkspace } from '../hooks/workspace-context'
import { Button } from './ui/button'

export function MonitoringButton({ backendReady }: { backendReady: boolean }): JSX.Element {
  const { monitor, monitoring, monitoringCandidates, loading, loadError, saving } = useWorkspace()
  return (
    <Button
      variant={monitoring ? 'secondary' : 'primary'}
      disabled={
        !backendReady ||
        monitor.busy ||
        saving ||
        (!monitoring && (loading || loadError || !monitoringCandidates.length))
      }
      onClick={() => void (monitoring ? monitor.stop() : monitor.start(monitoringCandidates))}
    >
      {monitor.busy ? 'กำลังดำเนินการ…' : monitoring ? 'หยุดติดตาม' : 'เริ่มติดตาม'}
    </Button>
  )
}
