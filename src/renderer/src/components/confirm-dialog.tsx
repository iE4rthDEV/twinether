import { useRef, type JSX, type ReactNode, type RefObject } from 'react'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'

/** The last step before a command that opens a UAC prompt. */
export function ConfirmDialog({
  open,
  title,
  description,
  effects,
  blocked,
  confirmLabel,
  onConfirm,
  onClose,
  openerRef,
  doneRef
}: {
  open: boolean
  title: string
  description: string
  /** What the command changes, shown before the user can confirm. */
  effects: readonly string[]
  /** Why confirming is no longer possible, if something changed while this was open. */
  blocked: ReactNode
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
  /** Receives focus after cancelling. */
  openerRef: RefObject<HTMLElement | null>
  /** Receives focus after confirming, when the opener is disabled or gone. */
  doneRef: RefObject<HTMLElement | null>
}): JSX.Element {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const confirmed = useRef(false)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent
        role="alertdialog"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          confirmed.current = false
          titleRef.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const opener = openerRef.current
          const openerUsable = opener && !(opener instanceof HTMLButtonElement && opener.disabled)
          if (confirmed.current || !openerUsable) doneRef.current?.focus()
          else opener.focus()
        }}
      >
        <DialogTitle ref={titleRef}>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <ul className="grid list-disc gap-2 pl-5 text-ink-2">
          {effects.map((effect) => (
            <li key={effect}>{effect}</li>
          ))}
        </ul>
        {blocked && (
          <p role="status" className="text-warning">
            {blocked}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>ยกเลิก</Button>
          <Button
            variant="primary"
            disabled={Boolean(blocked)}
            onClick={() => {
              confirmed.current = true
              onClose()
              onConfirm()
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
