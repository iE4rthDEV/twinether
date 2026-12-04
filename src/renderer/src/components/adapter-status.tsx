import type { JSX } from 'react'
import type { NetworkInterface } from '../../../shared/backend'
import { Badge } from './ui/badge'

const labels: Record<NetworkInterface['status'], string> = {
  connected: 'เชื่อมต่อแล้ว',
  disconnected: 'ไม่ได้เชื่อมต่อ',
  disabled: 'ปิดใช้งาน',
  unknown: 'ไม่ทราบสถานะ'
}

export function AdapterStatus({ status }: { status: NetworkInterface['status'] }): JSX.Element {
  return (
    <Badge className={'adapter-status adapter-' + status}>
      <span className="status-dot" />
      {labels[status]}
    </Badge>
  )
}
