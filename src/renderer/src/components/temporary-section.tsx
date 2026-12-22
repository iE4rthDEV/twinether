import type { JSX } from 'react'
import { useWorkspace } from '../hooks/workspace-context'
import type { Section } from '../lib/sections'

/** Placeholder until each page is built. It only shows enough to check that shared state survives. */
export function TemporarySection({ section }: { section: Section }): JSX.Element {
  const { monitor, monitoring, events } = useWorkspace()

  if (section === 'history')
    return events.length ? (
      <ul aria-label="เหตุการณ์">
        {events.map((event) => (
          <li key={event.id}>{event.message}</li>
        ))}
      </ul>
    ) : (
      <p>ยังไม่มีเหตุการณ์ในรอบนี้</p>
    )

  if (section !== 'home') return <p>หน้านี้ยังไม่พร้อมใช้งาน</p>

  const points = Math.max(0, ...Object.values(monitor.history).map((items) => items.length))
  return (
    <section
      aria-label="สถานะชั่วคราว"
      className="grid gap-3 rounded-panel border border-line bg-surface p-4"
    >
      <p>{monitoring ? `กำลังติดตาม ${monitor.monitoredIds.length} การ์ด` : 'ยังไม่ได้ติดตาม'}</p>
      <p>ข้อมูลกราฟ {points} จุด</p>
      {monitor.error && <p role="alert">{monitor.error}</p>}
    </section>
  )
}
