import { Root, Indicator } from '@radix-ui/react-checkbox'
import { Check } from 'lucide-react'
import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function Checkbox({ className, ...props }: ComponentProps<typeof Root>): JSX.Element {
  return (
    <Root data-slot="checkbox" className={cn('ui-checkbox', className)} {...props}>
      <Indicator>
        <Check className="size-3" aria-hidden />
      </Indicator>
    </Root>
  )
}
