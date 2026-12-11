import { useId, type JSX } from 'react'
import {
  CartesianGrid,
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import { Activity, ArrowDown, ArrowUp, Clock3 } from 'lucide-react'
import type {
  GatewayHealth,
  DnsHealth,
  InternetHealth,
  CaptivePortalHealth
} from '../../../shared/backend'
import type { PacketLoss } from '../lib/packet-loss'
import { DiagnosticsStatus } from './diagnostics-status'
import { GatewayStatus } from './gateway-status'
import { InternetStatus } from './internet-status'
import { Badge } from './ui/badge'
import { Card } from './ui/card'
import { WINDOW_MS, type TrafficPoint } from '../lib/traffic-history'
import { formatRate } from '../lib/format-rate'

const statuses = {
  sampling: 'รอข้อมูล',
  live: 'กำลังรับข้อมูล',
  offline: 'การ์ดออฟไลน์',
  unavailable: 'อ่านข้อมูลไม่ได้'
}
export function TrafficCard({
  name,
  points,
  active,
  gatewayHealth,
  dnsHealth,
  internetHealth,
  packetLoss,
  captivePortal
}: {
  name: string
  points: TrafficPoint[]
  active: boolean
  gatewayHealth?: GatewayHealth
  dnsHealth?: DnsHealth
  internetHealth?: InternetHealth
  packetLoss?: PacketLoss
  captivePortal?: CaptivePortalHealth
}): JSX.Element {
  const gradientId = useId().replace(/:/g, '')
  const latest = points.at(-1)
  const elapsedMs = latest?.elapsedMs ?? 0
  const hasRates = points.some((point) => point.downloadMbps != null || point.uploadMbps != null)
  return (
    <Card className="traffic-card">
      <div className="traffic-card-heading">
        <div>
          <span className="mini-label">TRAFFIC MONITOR</span>
          <h3>{name}</h3>
        </div>
        <Badge
          className={'traffic-state ' + (active ? 'traffic-' + (latest?.state ?? 'sampling') : '')}
        >
          <span className="status-dot" />
          {active ? statuses[latest?.state ?? 'sampling'] : 'หยุดอยู่'}
        </Badge>
      </div>
      <div className="health-bento" role="group" aria-label={'Network Health ของ ' + name}>
        <GatewayStatus active={active} health={gatewayHealth} dnsHealth={dnsHealth} />
        <InternetStatus active={active} health={internetHealth} />
      </div>
      <DiagnosticsStatus active={active} packetLoss={packetLoss} captivePortal={captivePortal} />
      <dl className="traffic-rates">
        <div>
          <dt>
            <ArrowDown aria-hidden />
            ดาวน์โหลด
          </dt>
          <dd data-rate="download">
            {formatRate(latest?.downloadMbps)}
            <span>Mbps</span>
          </dd>
        </div>
        <div>
          <dt>
            <ArrowUp aria-hidden />
            อัปโหลด
          </dt>
          <dd data-rate="upload">
            {formatRate(latest?.uploadMbps)}
            <span>Mbps</span>
          </dd>
        </div>
      </dl>
      <figure className="chart-figure" aria-label={'ประวัติความเร็ว 5 นาทีของ ' + name}>
        <div className="chart-container">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart data={points} margin={{ top: 12, right: 6, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.16} />
                  <stop offset="100%" stopColor="var(--brand)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--line)" strokeDasharray="3 5" vertical={false} />
              <XAxis
                dataKey="elapsedMs"
                type="number"
                domain={[elapsedMs - WINDOW_MS, elapsedMs]}
                ticks={[elapsedMs - WINDOW_MS, elapsedMs - WINDOW_MS / 2, elapsedMs]}
                tickFormatter={(time: number) =>
                  time === elapsedMs ? 'ตอนนี้' : '-' + (elapsedMs - time) / 60_000 + 'm'
                }
                allowDataOverflow
                tick={{ fontSize: 12, fill: 'var(--ink-3)' }}
                axisLine={false}
                tickLine={false}
                tickMargin={10}
              />
              <YAxis
                domain={[0, 'auto']}
                allowDecimals
                width={64}
                tick={{ fontSize: 12, fill: 'var(--ink-3)' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                labelFormatter={(time) =>
                  Math.round((elapsedMs - Number(time)) / 1000) + ' วินาทีก่อน'
                }
                formatter={(value) =>
                  typeof value === 'number' ? formatRate(value) + ' Mbps' : '—'
                }
                contentStyle={{
                  background: 'var(--solid)',
                  borderColor: 'var(--line)',
                  color: 'var(--ink)',
                  borderRadius: 12,
                  fontSize: 14
                }}
                labelStyle={{ color: 'var(--ink-2)' }}
              />
              <Area
                name="ดาวน์โหลด"
                type="linear"
                dataKey="downloadMbps"
                stroke="var(--brand)"
                fill={'url(#' + gradientId + ')'}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Area
                name="อัปโหลด"
                type="linear"
                dataKey="uploadMbps"
                stroke="var(--upload)"
                fill="transparent"
                strokeDasharray="5 4"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
          {!hasRates && (
            <div className="chart-placeholder">
              <Activity aria-hidden />
              <span>
                {!active
                  ? 'กราฟจะแสดงเมื่อเริ่มติดตาม'
                  : latest?.state === 'offline'
                    ? 'การ์ดไม่ได้เชื่อมต่อ'
                    : latest?.state === 'unavailable'
                      ? 'ไม่สามารถอ่านข้อมูลจากการ์ดนี้ได้'
                      : 'กำลังรอข้อมูลจากการ์ด…'}
              </span>
            </div>
          )}
        </div>
        <figcaption>
          <span>
            <Clock3 aria-hidden />
            ย้อนหลัง 5 นาที
          </span>
          <span className="chart-legend">
            <span>
              <i className="legend-download" />
              ดาวน์โหลด
            </span>
            <span>
              <i className="legend-upload" />
              อัปโหลด
            </span>
          </span>
        </figcaption>
      </figure>
    </Card>
  )
}
