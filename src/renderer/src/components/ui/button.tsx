import type { ComponentProps, JSX } from 'react'
import { cva } from 'class-variance-authority'
import { Tooltip } from './tooltip'
import { cn } from '../../lib/utils'

const buttonVariants = cva('ui-button', {
  variants: {
    variant: { primary: 'button-primary', secondary: 'button-secondary', ghost: 'button-ghost' }
  },
  defaultVariants: { variant: 'primary' }
})

export function Button({
  className,
  type = 'button',
  variant = 'primary',
  title,
  ...props
}: ComponentProps<'button'> & { variant?: 'primary' | 'secondary' | 'ghost' }): JSX.Element {
  const button = (
    <button
      data-slot="button"
      type={type}
      className={cn(buttonVariants({ variant }), className)}
      {...props}
    />
  )
  return title ? <Tooltip content={title}>{button}</Tooltip> : button
}
