import * as Primitive from '@radix-ui/react-radio-group'
import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function RadioGroup(props: ComponentProps<typeof Primitive.Root>): JSX.Element {
  return <Primitive.Root data-slot="radio-group" {...props} />
}

export function RadioGroupItem({
  className,
  ...props
}: ComponentProps<typeof Primitive.Item>): JSX.Element {
  return (
    <Primitive.Item
      data-slot="radio-group-item"
      className={cn(
        'relative grid size-4 shrink-0 place-items-center rounded-full border border-[var(--control-line)] bg-[var(--solid)] text-[var(--brand)] data-[state=checked]:border-[var(--brand)] disabled:opacity-50',
        className
      )}
      {...props}
    >
      <Primitive.Indicator className="size-2 rounded-full bg-current" />
    </Primitive.Item>
  )
}
