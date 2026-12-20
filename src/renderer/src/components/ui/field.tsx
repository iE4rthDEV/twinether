import type { ComponentProps, JSX } from 'react'

export function FieldSet(props: ComponentProps<'fieldset'>): JSX.Element {
  return <fieldset data-slot="field-set" {...props} />
}
