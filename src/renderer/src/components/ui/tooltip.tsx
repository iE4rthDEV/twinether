import type { JSX, ReactElement, ReactNode } from 'react'
import * as Primitive from '@radix-ui/react-tooltip'

export const TooltipProvider = Primitive.Provider

export function Tooltip({
  children,
  content
}: {
  children: ReactElement
  content: ReactNode
}): JSX.Element {
  return (
    <Primitive.Root>
      <Primitive.Trigger asChild>{children}</Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content sideOffset={8} collisionPadding={12} className="app-tooltip">
          {content}
          <Primitive.Arrow className="app-tooltip-arrow" />
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  )
}
