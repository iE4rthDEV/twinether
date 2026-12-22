import type { ComponentProps, JSX } from 'react'
import * as Primitive from '@radix-ui/react-tabs'

export const Tabs = Primitive.Root

export function TabsList(props: ComponentProps<typeof Primitive.List>): JSX.Element {
  return <Primitive.List className="flex flex-wrap gap-1 border-b border-line" {...props} />
}

export function TabsTrigger(props: ComponentProps<typeof Primitive.Trigger>): JSX.Element {
  return (
    <Primitive.Trigger
      className="-mb-px min-h-9 border-b-2 border-transparent px-3 text-ink-2 transition-colors duration-120 hover:text-ink data-[state=active]:border-link data-[state=active]:font-semibold data-[state=active]:text-ink"
      {...props}
    />
  )
}

export function TabsContent(props: ComponentProps<typeof Primitive.Content>): JSX.Element {
  return <Primitive.Content className="grid gap-4 pt-4" {...props} />
}
