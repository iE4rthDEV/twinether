import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function Textarea({ className, ...props }: ComponentProps<'textarea'>): JSX.Element {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'min-w-0 rounded-lg border border-[var(--control-line)] bg-[var(--solid)] px-3 py-2 text-sm text-[var(--ink)] disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
}
