import type { ComponentProps, JSX } from 'react'
import { cva } from 'class-variance-authority'
import { cn } from '../../lib/utils'

const buttonVariants = cva(
  'inline-flex min-h-8 items-center justify-center gap-2 rounded-control border px-3 py-1 text-sm transition-colors duration-120 disabled:cursor-not-allowed disabled:opacity-60',
  {
    variants: {
      variant: {
        primary: 'border-transparent bg-action text-on-action enabled:hover:bg-action-hover',
        secondary: 'border-control-line bg-surface text-ink enabled:hover:bg-surface-subtle'
      }
    },
    defaultVariants: { variant: 'secondary' }
  }
)

export function Button({
  className,
  type = 'button',
  variant,
  ...props
}: ComponentProps<'button'> & { variant?: 'primary' | 'secondary' }): JSX.Element {
  return <button type={type} className={cn(buttonVariants({ variant }), className)} {...props} />
}
