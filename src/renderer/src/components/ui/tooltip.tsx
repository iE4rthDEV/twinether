import { useState, type JSX, type ReactElement, type ReactNode } from 'react'
import * as Primitive from '@radix-ui/react-tooltip'

export const TooltipProvider = Primitive.Provider

/** Set enabled to false when the label is already visible; the child stays mounted and focused. */
export function Tooltip({
  children,
  content,
  enabled = true,
  side = 'right'
}: {
  children: ReactElement
  content: ReactNode
  enabled?: boolean
  side?: 'top' | 'right' | 'bottom' | 'left'
}): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Primitive.Root open={enabled && open} onOpenChange={setOpen}>
      <Primitive.Trigger asChild>{children}</Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content
          side={side}
          sideOffset={8}
          collisionPadding={12}
          className="z-50 rounded-control border border-line bg-surface px-2 py-1 text-xs text-ink shadow-md"
        >
          {content}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  )
}
