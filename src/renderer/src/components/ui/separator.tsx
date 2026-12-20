import { Root } from '@radix-ui/react-separator'
import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function Separator({
  className,
  decorative = true,
  ...props
}: ComponentProps<typeof Root>): JSX.Element {
  return (
    <Root
      data-slot="separator"
      decorative={decorative}
      className={cn('shrink-0 bg-[var(--line)] data-[orientation=horizontal]:h-px', className)}
      {...props}
    />
  )
}
