import type { JSX } from 'react'
import { useWorkspace } from '../hooks/workspace-context'
import type { Section } from '../lib/sections'

/** Placeholder until each remaining page is built. */
export function TemporarySection({ section }: { section: Section }): JSX.Element {
  const { events } = useWorkspace()
  if (section !== 'history') return <p>หน้านี้ยังไม่พร้อมใช้งาน</p>
  return events.length ? (
    <ul aria-label="เหตุการณ์">
      {events.map((event) => (
        <li key={event.id}>
          {event.interfaceName} · {event.message}
        </li>
      ))}
    </ul>
  ) : (
    <p>ยังไม่มีเหตุการณ์ในรอบนี้</p>
  )
}
