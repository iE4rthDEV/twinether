import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function Card({ className, ...props }: ComponentProps<'article'>): JSX.Element {
  return <article data-slot="card" className={cn('surface-card', className)} {...props} />
}
