import type { JSX } from 'react'
import { CircleCheck, CircleHelp, TriangleAlert, Unplug, type LucideIcon } from 'lucide-react'
import type { HealthResult, HealthTone } from '../lib/health-tone'
import { cn } from '../lib/utils'

// The icon shape and the text both differ, so color is never the only signal.
const TONES: Record<HealthTone, { Icon: LucideIcon; color: string }> = {
  ok: { Icon: CircleCheck, color: 'text-success' },
  problem: { Icon: TriangleAlert, color: 'text-warning' },
  offline: { Icon: Unplug, color: 'text-ink-2' },
  unknown: { Icon: CircleHelp, color: 'text-ink-2' }
}

/** One row of a definition list. */
export function HealthStatus({
  label,
  result
}: {
  label: string
  result: HealthResult
}): JSX.Element {
  const { Icon, color } = TONES[result.tone]
  return (
    <div className="contents" data-health={label}>
      <dt className="text-ink-2">{label}</dt>
      <dd data-tone={result.tone} className="flex min-w-0 items-center gap-1.5">
        <Icon aria-hidden className={cn('size-4 shrink-0', color)} />
        {result.text}
      </dd>
    </div>
  )
}
