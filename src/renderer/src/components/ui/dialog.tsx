import type { ComponentProps, JSX } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from './button'

export const Dialog = DialogPrimitive.Root
export const DialogTitle = DialogPrimitive.Title
export const DialogDescription = DialogPrimitive.Description

export function DialogContent({
  className,
  children,
  showClose = true,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & { showClose?: boolean }): JSX.Element {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#060b12c9]" />
      <DialogPrimitive.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(720px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-2xl border border-[var(--line)] bg-[var(--solid)] p-6 shadow-[0_20px_90px_#0009]',
          className
        )}
        {...props}
      >
        {showClose && (
          <DialogPrimitive.Close asChild>
            <Button
              variant="plain"
              className="absolute right-4 top-4 rounded-lg p-2 text-[var(--ink-3)] hover:bg-[var(--tint)]"
              aria-label="ปิด"
            >
              <X aria-hidden />
            </Button>
          </DialogPrimitive.Close>
        )}
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
