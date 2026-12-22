import type { ComponentProps, JSX, ReactNode } from 'react'
import * as Primitive from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '../../lib/utils'

/** An empty value shows the placeholder. */
export function Select({
  value,
  onValueChange,
  placeholder,
  disabled,
  className,
  children,
  ...triggerProps
}: Omit<ComponentProps<typeof Primitive.Trigger>, 'value'> & {
  value: string
  onValueChange: (value: string) => void
  placeholder: string
  children: ReactNode
}): JSX.Element {
  return (
    <Primitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <Primitive.Trigger
        className={cn(
          'flex min-h-8 w-full min-w-0 items-center justify-between gap-2 rounded-control border border-control-line bg-surface-subtle px-3 py-1 text-left text-ink disabled:opacity-60 data-[placeholder]:text-ink-2',
          className
        )}
        {...triggerProps}
      >
        <Primitive.Value placeholder={placeholder} />
        <ChevronDown aria-hidden className="size-4 shrink-0" />
      </Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content
          position="popper"
          sideOffset={4}
          collisionPadding={12}
          className="z-[60] max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-hidden rounded-panel border border-line bg-surface text-ink shadow-lg"
        >
          <Primitive.Viewport className="p-1">{children}</Primitive.Viewport>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  )
}

export function SelectOption({
  children,
  className,
  ...props
}: ComponentProps<typeof Primitive.Item>): JSX.Element {
  return (
    <Primitive.Item
      className={cn(
        'relative cursor-default rounded-control py-1.5 pr-9 pl-3 outline-none select-none data-[disabled]:opacity-60 data-[highlighted]:bg-surface-subtle data-[highlighted]:text-link',
        className
      )}
      {...props}
    >
      <Primitive.ItemText>{children}</Primitive.ItemText>
      <Primitive.ItemIndicator className="absolute top-1/2 right-3 -translate-y-1/2">
        <Check aria-hidden className="size-4" />
      </Primitive.ItemIndicator>
    </Primitive.Item>
  )
}
