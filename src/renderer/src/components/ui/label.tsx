import { Root } from '@radix-ui/react-label'
import type { ComponentProps, JSX } from 'react'

export function Label(props: ComponentProps<typeof Root>): JSX.Element {
  return <Root data-slot="label" {...props} />
}
