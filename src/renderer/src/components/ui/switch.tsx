import * as Primitive from '@radix-ui/react-switch'
import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function Switch({
  children,
  className,
  ...props
}: ComponentProps<typeof Primitive.Root>): JSX.Element {
  return (
    <Primitive.Root
      data-slot="switch"
      className={cn(
        'inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-[var(--control-line)] bg-[var(--raised)] p-[3px] data-[state=checked]:border-[var(--brand)] data-[state=checked]:bg-[var(--tint)] disabled:opacity-50',
        className
      )}
      {...props}
    >
      <Primitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none grid size-5 place-items-center rounded-full bg-[var(--solid)] text-[var(--ink-2)] shadow-sm transition-transform data-[state=checked]:translate-x-5 motion-reduce:transition-none"
      >
        {children}
      </Primitive.Thumb>
    </Primitive.Root>
  )
}
