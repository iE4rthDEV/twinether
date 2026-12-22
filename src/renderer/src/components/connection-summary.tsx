import type { JSX, ReactNode } from 'react'
import { CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { ConnectionSummary as Summary } from '../lib/connection-summary'
import { cn } from '../lib/utils'

const TONES: Record<Summary['tone'], { Icon: LucideIcon; color: string }> = {
  success: { Icon: CircleCheck, color: 'text-success' },
  info: { Icon: Info, color: 'text-link' },
  warning: { Icon: TriangleAlert, color: 'text-warning' }
}

export function ConnectionSummary({
  summary,
  detail,
  children
}: {
  summary: Summary
  detail: string
  /** The one action for this state, if there is one. */
  children?: ReactNode
}): JSX.Element {
  const { Icon, color } = TONES[summary.tone]
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div role="status" data-summary={summary.tone} className="flex min-w-0 flex-1 basis-72 gap-3">
        <Icon aria-hidden className={cn('mt-1 size-6 shrink-0', color)} />
        <div className="min-w-0">
          <p className="text-xl leading-[30px] font-semibold">{summary.title}</p>
          <p className="text-ink-2">{detail}</p>
        </div>
      </div>
      {children}
    </div>
  )
}
