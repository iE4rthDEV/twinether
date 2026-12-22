import type { ComponentProps, JSX } from 'react'
import * as Primitive from '@radix-ui/react-dialog'
import { cn } from '../../lib/utils'

export const Dialog = Primitive.Root
export const DialogDescription = Primitive.Description

export function DialogTitle({
  className,
  ...props
}: ComponentProps<typeof Primitive.Title>): JSX.Element {
  return (
    <Primitive.Title
      tabIndex={-1}
      className={cn('text-base font-semibold outline-none', className)}
      {...props}
    />
  )
}

export function DialogContent({
  className,
  ...props
}: ComponentProps<typeof Primitive.Content>): JSX.Element {
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-40 bg-black/50" />
      <Primitive.Content
        className={cn(
          'fixed top-1/2 left-1/2 z-50 grid max-h-[90vh] w-[min(480px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-auto rounded-panel border border-line bg-surface p-6 shadow-xl',
          className
        )}
        {...props}
      />
    </Primitive.Portal>
  )
}
