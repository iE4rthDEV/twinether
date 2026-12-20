import * as Primitive from '@radix-ui/react-tabs'
import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function Tabs(props: ComponentProps<typeof Primitive.Root>): JSX.Element {
  return <Primitive.Root data-slot="tabs" {...props} />
}

export function TabsList(props: ComponentProps<typeof Primitive.List>): JSX.Element {
  return <Primitive.List data-slot="tabs-list" {...props} />
}

export function TabsTrigger({
  className,
  ...props
}: ComponentProps<typeof Primitive.Trigger>): JSX.Element {
  return (
    <Primitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        'rounded-lg border border-[var(--line)] bg-[var(--solid)] px-[15px] py-2 text-sm text-[var(--ink)] data-[state=active]:border-[var(--brand)] data-[state=active]:bg-[var(--tint)] data-[state=active]:text-[var(--brand)]',
        className
      )}
      {...props}
    />
  )
}

export function TabsContent(props: ComponentProps<typeof Primitive.Content>): JSX.Element {
  return <Primitive.Content data-slot="tabs-content" {...props} />
}
