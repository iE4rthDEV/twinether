import type { JSX } from 'react'
import { Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import type { TrafficPoint } from '../lib/traffic-history'
import { CHART_WINDOW_MS } from '../lib/traffic-scale'

/** Both lanes receive the same end time and maximum, so their lines can be compared directly. */
export function TrafficChart({
  label,
  points,
  endMs,
  maxMbps,
  color
}: {
  label: string
  points: TrafficPoint[]
  endMs: number
  maxMbps: number
  color: string
}): JSX.Element {
  return (
    <div
      role="img"
      aria-label={label}
      className="h-28 border-y border-line forced-colors:[&_path]:stroke-[CanvasText]"
    >
      {/* Recharts gives its SVG a second, unnamed img role. */}
      <div aria-hidden className="h-full">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart
            data={points}
            accessibilityLayer={false}
            margin={{ top: 2, right: 0, bottom: 2, left: 0 }}
          >
            <XAxis
              dataKey="elapsedMs"
              type="number"
              domain={[endMs - CHART_WINDOW_MS, endMs]}
              allowDataOverflow
              hide
            />
            <YAxis type="number" domain={[0, maxMbps]} allowDataOverflow hide />
            <Line
              dataKey="downloadMbps"
              stroke={color}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
            <Line
              dataKey="uploadMbps"
              stroke={color}
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
