import type { JSX } from 'react'
import { TriangleAlert } from 'lucide-react'
import { useWorkspace } from '../hooks/workspace-context'
import { routeRecovery } from '../lib/route-recovery'
import { Button } from './ui/button'

const DETAIL = {
  recoverable: 'TwinEther ยังคืนค่าเส้นทางเดิมไม่ครบ ตรวจและกู้ค่าได้ในหน้าสลับเส้นทาง',
  invalid: 'ข้อมูลค่าเดิมไม่สมบูรณ์ TwinEther จะไม่เดาค่าที่ต้องคืน ดูรายละเอียดในหน้าสลับเส้นทาง'
}

/** Only points to the routing page. The command that restores values lives there alone. */
export function RecoveryNotice({ onOpen }: { onOpen?: () => void }): JSX.Element | null {
  const { route, auto } = useWorkspace()
  const recovery = routeRecovery(route.status, auto)
  if (recovery === 'none') return null
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-panel border border-danger bg-surface p-4"
    >
      <TriangleAlert aria-hidden className="size-5 shrink-0 text-danger" />
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-semibold">มีค่าเส้นทางเดิมที่ต้องตรวจสอบ</p>
        <p className="text-ink-2">{DETAIL[recovery]}</p>
      </div>
      {onOpen && <Button onClick={onOpen}>ไปกู้ค่าเดิม</Button>}
    </div>
  )
}
