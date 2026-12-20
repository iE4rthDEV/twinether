import type { ComponentProps, JSX } from 'react'
import { ResponsiveContainer } from 'recharts'

export function ChartContainer({
  children,
  ...props
}: Omit<ComponentProps<'div'>, 'children'> &
  Partial<Pick<ComponentProps<typeof ResponsiveContainer>, 'children'>>): JSX.Element {
  return (
    <div data-slot="chart" {...props}>
      {children && (
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {children}
        </ResponsiveContainer>
      )}
    </div>
  )
}
