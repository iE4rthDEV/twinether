import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function Badge({ className, ...props }: ComponentProps<'span'>): JSX.Element {
  return <span data-slot="badge" className={cn('ui-badge', className)} {...props} />
}
