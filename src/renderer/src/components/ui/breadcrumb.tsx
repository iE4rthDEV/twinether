import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'

export function Breadcrumb(props: ComponentProps<'nav'>): JSX.Element {
  return <nav data-slot="breadcrumb" {...props} />
}

export function BreadcrumbList({ className, ...props }: ComponentProps<'ol'>): JSX.Element {
  return (
    <ol
      data-slot="breadcrumb-list"
      className={cn('m-0 flex list-none items-center p-0', className)}
      {...props}
    />
  )
}

export function BreadcrumbItem(props: ComponentProps<'li'>): JSX.Element {
  return <li data-slot="breadcrumb-item" {...props} />
}

export function BreadcrumbPage(props: ComponentProps<'strong'>): JSX.Element {
  return <strong data-slot="breadcrumb-page" aria-current="page" {...props} />
}
