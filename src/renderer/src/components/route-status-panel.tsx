import { useId, type JSX } from 'react'
import { useWorkspace } from '../hooks/workspace-context'
import { routeTarget } from '../lib/routing-rules'
import { Panel, PanelTitle } from './ui/panel'

/** Keeps three different facts apart: what Windows uses, TwinEther's target, and the preference. */
export function RouteStatusPanel(): JSX.Element {
  const headingId = useId()
  const { adapters, route, auto } = useWorkspace()
  const name = (id: string): string =>
    adapters.find((adapter) => adapter.id === id)?.name ?? 'การ์ดที่ไม่ทราบชื่อ'
  const winnerId = route.status?.available ? route.status.winnerId : null
  const target = routeTarget(route.status, auto)
  const preferredId = auto.available && auto.status.phase !== 'off' ? auto.status.preferredId : null
  const rows = [
    ['เส้นที่ Windows ใช้ตอนนี้', winnerId ? name(winnerId) : 'ยังไม่ทราบ'],
    [
      'เป้าหมายของ TwinEther',
      target.state === 'set'
        ? name(target.id)
        : target.state === 'none'
          ? 'ยังไม่มีเป้าหมาย'
          : 'ยังไม่ทราบ'
    ],
    [
      'ผลเทียบ',
      winnerId && target.state === 'set'
        ? winnerId === target.id
          ? 'ตรงกัน'
          : 'ไม่ตรงกัน'
        : 'ยังเทียบไม่ได้'
    ],
    ...(preferredId ? [['เส้นหลักที่ตั้งไว้', name(preferredId)]] : [])
  ]
  return (
    <Panel aria-labelledby={headingId}>
      <PanelTitle id={headingId}>สถานะตอนนี้</PanelTitle>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-2">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-ink-2">ปลายทางบางแห่ง เช่น VPN อาจใช้เส้นทางต่างจากนี้</p>
    </Panel>
  )
}
