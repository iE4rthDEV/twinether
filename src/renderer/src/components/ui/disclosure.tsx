import type { JSX, ReactNode } from 'react'
import * as Collapsible from '@radix-ui/react-collapsible'
import { ChevronRight } from 'lucide-react'

/** Optional details under a text button. Leave `open` out when the page does not control it. */
export function Disclosure({
  label,
  open,
  onOpenChange,
  disabled,
  children
}: {
  label: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  disabled?: boolean
  children: ReactNode
}): JSX.Element {
  return (
    <Collapsible.Root open={open} onOpenChange={onOpenChange} disabled={disabled}>
      <Collapsible.Trigger className="group inline-flex min-h-8 items-center gap-1 rounded-control text-left text-link disabled:text-ink-2">
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 transition-transform duration-120 group-data-[state=open]:rotate-90"
        />
        {label}
      </Collapsible.Trigger>
      <Collapsible.Content className="grid gap-3 pt-2">{children}</Collapsible.Content>
    </Collapsible.Root>
  )
}
