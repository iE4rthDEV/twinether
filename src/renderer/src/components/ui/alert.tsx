import type { ComponentProps, JSX } from 'react'

export function Alert(props: ComponentProps<'div'>): JSX.Element {
  return <div data-slot="alert" role="alert" {...props} />
}
