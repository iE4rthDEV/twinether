import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function Input({ className, ...props }: ComponentProps<'input'>): JSX.Element {
  return (
    <input
      data-slot="input"
      className={cn(
        'min-w-0 rounded-lg border border-[var(--control-line)] bg-[var(--solid)] px-3 py-2 text-sm text-[var(--ink)] disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
}
