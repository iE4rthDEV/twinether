import type { JSX } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, History, Router, Globe2 } from 'lucide-react'
import { EVENT_LOG_LIMIT, type NetworkEvent } from '../lib/network-events'
import { Badge } from './ui/badge'
import { Card } from './ui/card'

const timeFormat = new Intl.DateTimeFormat('th-TH', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
})
const labels = {
  connected: 'Connected',
  disconnected: 'Disconnected',
  gateway_lost: 'Gateway Lost',
  gateway_restored: 'Gateway Restored',
  internet_lost: 'Internet Probe Failed',
  internet_restored: 'Internet Probe Restored'
}

export function EventLog({
  events,
  active
}: {
  events: readonly NetworkEvent[]
  active: boolean
}): JSX.Element {
  return (
    <section aria-labelledby="event-log-heading">
      <div className="section-heading">
        <div>
          <div className="section-title">
            <History aria-hidden />
            <h2 id="event-log-heading">ประวัติเหตุการณ์</h2>
            <Badge>
              {events.length} / {EVENT_LOG_LIMIT}
            </Badge>
          </div>
          <p className="muted small">
            {active
              ? 'กำลังบันทึกเฉพาะตอนสถานะเปลี่ยน'
              : 'หยุดบันทึกแล้ว · เริ่มติดตามรอบใหม่เพื่อล้างประวัติ'}
          </p>
        </div>
      </div>
      <p className="info-banner event-log-hint">
        เก็บ 500 รายการล่าสุดของการ์ดที่ติดตามในรอบนี้ · ปิดแอปแล้วประวัติหาย
        <br />
        ผล Internet Probe บอกสถานะของปลายทางที่ตรวจ ไม่ได้ยืนยันว่า Internet ทุกปลายทางเสีย
      </p>
      {events.length ? (
        <Card className="event-log-card">
          <ol className="event-log-list" aria-label="เหตุการณ์ล่าสุดก่อน">
            {[...events].reverse().map((event) => {
              const restored = event.type === 'connected' || event.type.endsWith('_restored')
              const Icon = event.type.startsWith('gateway')
                ? Router
                : event.type.startsWith('internet')
                  ? Globe2
                  : restored
                    ? ArrowUpFromLine
                    : ArrowDownToLine
              return (
                <li
                  key={event.id}
                  className={'event-log-row ' + (restored ? 'event-restored' : 'event-lost')}
                >
                  <span className="event-log-icon">
                    <Icon aria-hidden />
                  </span>
                  <div className="event-log-details">
                    <div className="event-log-title">
                      <strong>{event.interfaceName}</strong>
                      <span>{labels[event.type]}</span>
                    </div>
                    <p className="muted small">{event.message}</p>
                  </div>
                  <time
                    dateTime={event.timestamp}
                    title={new Date(event.timestamp).toLocaleString('th-TH')}
                  >
                    {timeFormat.format(new Date(event.timestamp))}
                  </time>
                </li>
              )
            })}
          </ol>
        </Card>
      ) : (
        <div className="empty-traffic">
          <span className="empty-icon">
            <History aria-hidden />
          </span>
          <div>
            <h3>ยังไม่มีเหตุการณ์ในรอบนี้</h3>
            <p className="muted small">
              {active
                ? 'สถานะแรกเป็นค่าเริ่มต้น เมื่อการเชื่อมต่อหรือผลตรวจเปลี่ยนจะบันทึกที่นี่'
                : 'เริ่มติดตามจากหน้าภาพรวม เพื่อบันทึกเหตุการณ์ของการ์ดที่เลือก'}
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
