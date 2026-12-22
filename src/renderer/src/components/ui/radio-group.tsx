import type { ComponentProps, JSX } from 'react'
import * as Primitive from '@radix-ui/react-radio-group'
import { cn } from '../../lib/utils'

export const RadioGroup = Primitive.Root

export function RadioGroupItem({
  className,
  ...props
}: ComponentProps<typeof Primitive.Item>): JSX.Element {
  return (
    <Primitive.Item
      className={cn(
        'grid size-5 shrink-0 place-items-center rounded-full border border-control-line bg-surface text-link data-[state=checked]:border-link disabled:opacity-60',
        className
      )}
      {...props}
    >
      <Primitive.Indicator className="size-2.5 rounded-full bg-current forced-colors:bg-[Highlight]" />
    </Primitive.Item>
  )
}
