import type { ComponentProps, JSX } from 'react'
import * as Primitive from '@radix-ui/react-checkbox'
import { Check } from 'lucide-react'

export function Checkbox(props: ComponentProps<typeof Primitive.Root>): JSX.Element {
  return (
    <Primitive.Root
      className="grid size-5 shrink-0 place-items-center rounded-control border border-control-line bg-surface text-on-action data-[state=checked]:border-transparent data-[state=checked]:bg-action disabled:opacity-60"
      {...props}
    >
      <Primitive.Indicator>
        <Check aria-hidden className="size-4" />
      </Primitive.Indicator>
    </Primitive.Root>
  )
}
