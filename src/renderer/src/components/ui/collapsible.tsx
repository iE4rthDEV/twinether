import * as Primitive from '@radix-ui/react-collapsible'
import { ChevronRight } from 'lucide-react'
import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function Collapsible(props: ComponentProps<typeof Primitive.Root>): JSX.Element {
  return <Primitive.Root data-slot="collapsible" {...props} />
}

export function CollapsibleTrigger({
  children,
  className,
  ...props
}: ComponentProps<typeof Primitive.Trigger>): JSX.Element {
  return (
    <Primitive.Trigger
      data-slot="collapsible-trigger"
      className={cn('group inline-flex items-center gap-1 rounded-md text-left', className)}
      {...props}
    >
      <ChevronRight className="size-4 shrink-0 group-data-[state=open]:rotate-90" aria-hidden />
      {children}
    </Primitive.Trigger>
  )
}

export function CollapsibleContent(props: ComponentProps<typeof Primitive.Content>): JSX.Element {
  return <Primitive.Content data-slot="collapsible-content" {...props} />
}
