import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

/** A labelled page section. Give it aria-labelledby pointing to its heading. */
export function Panel({ className, ...props }: ComponentProps<'section'>): JSX.Element {
  return (
    <section
      className={cn('grid gap-3 rounded-panel border border-line bg-surface p-4', className)}
      {...props}
    />
  )
}

export function PanelTitle({ className, ...props }: ComponentProps<'h2'>): JSX.Element {
  return (
    <h2
      tabIndex={-1}
      className={cn('text-base font-semibold outline-none', className)}
      {...props}
    />
  )
}
