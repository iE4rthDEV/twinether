import { Label } from './ui/label'
import { Select, SelectOption } from './ui/select'
import { useState, type JSX } from 'react'
import { Clock3 } from 'lucide-react'
import type { NetworkEvent } from '../lib/network-events'
import { Card } from './ui/card'

const timeFormat = new Intl.DateTimeFormat('th-TH', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
})

export function EventLog({
  events,
  active
}: {
  events: readonly NetworkEvent[]
  active: boolean
}): JSX.Element {
  const [filter, setFilter] = useState('all')
  const visibleEvents = [...events].reverse().filter((event) => {
    const connection = event.type === 'connected' || event.type === 'disconnected'
    return filter === 'all' || (filter === 'connection' ? connection : !connection)
  })
  return (
    <Card className="prototype-card px-[22px] py-[21px]">
      <section aria-labelledby="event-log-heading">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 id="event-log-heading" className="text-base font-bold">
              เหตุการณ์ล่าสุด
            </h2>
            <p className="muted text-xs">
              เรียงจากใหม่ไปเก่า · {active ? 'กำลังติดตาม' : 'หยุดติดตาม'}
            </p>
          </div>
          <Label className="flex items-center gap-2 text-sm text-[var(--ink-3)]">
            ประเภท
            <Select
              value={filter}
              onValueChange={(next) => setFilter(next)}
              className="min-h-[43px] border-[var(--line)]"
            >
              <SelectOption value="all">ทั้งหมด</SelectOption>
              <SelectOption value="connection">การเชื่อมต่อ</SelectOption>
              <SelectOption value="probe">การตรวจ</SelectOption>
            </Select>
          </Label>
        </div>
        {visibleEvents.length ? (
          <ol className="mt-4 list-none p-0" aria-label="เหตุการณ์ล่าสุดก่อน">
            {visibleEvents.map((event) => (
              <li
                key={event.id}
                data-event-row
                className="flex items-center gap-3 border-t border-[var(--line)] py-[18px]"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--tint)] text-[var(--brand)]">
                  <Clock3 aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <strong className="block text-sm">
                    {event.interfaceName} · {event.message}
                  </strong>
                  <span className="muted text-xs">
                    {event.type === 'connected' || event.type === 'disconnected'
                      ? 'การเชื่อมต่อ'
                      : 'การตรวจ'}
                  </span>
                </div>
                <time
                  className="muted shrink-0 text-xs"
                  dateTime={event.timestamp}
                  title={new Date(event.timestamp).toLocaleString('th-TH')}
                >
                  {timeFormat.format(new Date(event.timestamp))}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p className="my-5 text-sm text-[var(--ink-3)]">
            ยังไม่มีเหตุการณ์{events.length ? 'ประเภทนี้' : 'ในรอบนี้'}
          </p>
        )}
        <p className="mt-4 border-t border-[var(--line)] pt-3 text-xs text-[var(--ink-3)]">
          ประวัติเก็บเฉพาะ session · หยุดติดตามจะคงประวัติไว้ และเริ่ม session
          ใหม่สำเร็จจะล้างประวัติเดิม · ปิดแอปหรือเริ่ม Agent ใหม่จะรีเซ็ต · ผล Internet probe
          เป็นสถานะของปลายทางที่ตรวจ
        </p>
      </section>
    </Card>
  )
}
