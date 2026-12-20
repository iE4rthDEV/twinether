import * as Primitive from '@radix-ui/react-select'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

// Radix reserves the empty string for placeholders. Pair and adapter pickers can
// also offer an explicit option that clears the current selection.
const emptyOption = '__twinether_empty__'

type SelectProps = Omit<ComponentProps<typeof Primitive.Trigger>, 'value'> & {
  value: string
  onValueChange: (value: string) => void
  required?: boolean
  placeholder?: string
}

// shadcn/ui Select composition using TwinEther's theme tokens.
export function Select({
  value,
  onValueChange,
  disabled,
  required,
  placeholder,
  children,
  className,
  ...triggerProps
}: SelectProps): JSX.Element {
  return (
    <span className="block min-w-0 max-w-full" data-slot="select">
      <Primitive.Root
        value={value || (placeholder ? '' : emptyOption)}
        onValueChange={(next) => onValueChange(next === emptyOption ? '' : next)}
        disabled={disabled}
        required={required}
      >
        <Primitive.Trigger
          data-slot="select-trigger"
          data-value={value}
          className={cn(
            'flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-[var(--control-line)] bg-[var(--solid)] px-3 py-2 text-left text-sm text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] disabled:text-[var(--ink-3)] data-[placeholder]:text-[var(--ink-3)] [&>[data-slot=select-value]]:truncate',
            className
          )}
          {...triggerProps}
        >
          <Primitive.Value data-slot="select-value" placeholder={placeholder} />
          <Primitive.Icon asChild>
            <ChevronDown className="size-4 shrink-0 text-[var(--ink-3)]" aria-hidden />
          </Primitive.Icon>
        </Primitive.Trigger>
        <Primitive.Portal>
          <Primitive.Content
            data-slot="select-content"
            position="popper"
            align="start"
            sideOffset={4}
            collisionPadding={10}
            className="z-[60] max-h-[var(--radix-select-content-available-height)] min-w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-20px)] overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--solid)] text-[var(--ink)] shadow-lg"
          >
            <Primitive.ScrollUpButton className="flex justify-center py-1">
              <ChevronUp className="size-4" aria-hidden />
            </Primitive.ScrollUpButton>
            <Primitive.Viewport className="p-1">{children}</Primitive.Viewport>
            <Primitive.ScrollDownButton className="flex justify-center py-1">
              <ChevronDown className="size-4" aria-hidden />
            </Primitive.ScrollDownButton>
          </Primitive.Content>
        </Primitive.Portal>
      </Primitive.Root>
    </span>
  )
}

export function SelectOption({
  value,
  children,
  className,
  ...props
}: ComponentProps<typeof Primitive.Item>): JSX.Element {
  return (
    <Primitive.Item
      data-slot="select-item"
      data-value={value}
      value={value || emptyOption}
      className={cn(
        'relative cursor-default select-none rounded-md py-2 pl-3 pr-9 text-sm outline-none data-[highlighted]:bg-[var(--tint)] data-[highlighted]:text-[var(--brand)] data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className
      )}
      {...props}
    >
      <Primitive.ItemText>{children}</Primitive.ItemText>
      <Primitive.ItemIndicator className="absolute right-3 top-1/2 -translate-y-1/2">
        <Check className="size-4 text-[var(--brand)]" aria-hidden />
      </Primitive.ItemIndicator>
    </Primitive.Item>
  )
}
