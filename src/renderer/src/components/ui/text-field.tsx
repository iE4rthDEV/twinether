import { useId, type ComponentProps, type JSX, type ReactNode } from 'react'

const FIELD =
  'w-full min-w-0 rounded-control border border-control-line bg-surface-subtle px-3 py-1 text-ink placeholder:text-ink-2 disabled:opacity-60'

function Field({
  id,
  label,
  error,
  children
}: {
  id: string
  label: string
  error?: string | null
  children: ReactNode
}): JSX.Element {
  return (
    <div className="grid gap-1">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

export function TextField({
  label,
  error,
  ...props
}: ComponentProps<'input'> & { label: string; error?: string | null }): JSX.Element {
  const id = useId()
  return (
    <Field id={id} label={label} error={error}>
      <input
        id={id}
        type="text"
        className={`${FIELD} min-h-8`}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      />
    </Field>
  )
}

export function TextArea({
  label,
  error,
  ...props
}: ComponentProps<'textarea'> & { label: string; error?: string | null }): JSX.Element {
  const id = useId()
  return (
    <Field id={id} label={label} error={error}>
      <textarea
        id={id}
        className={`${FIELD} font-mono`}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      />
    </Field>
  )
}
