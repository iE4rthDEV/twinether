import { CircleHelp } from 'lucide-react'
import type { JSX, ReactElement, ReactNode } from 'react'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

export function HealthLabel({
  name,
  icon,
  content
}: {
  name: string
  icon: ReactElement
  content: ReactNode
}): JSX.Element {
  return (
    <Tooltip content={content}>
      <Button
        variant="plain"
        className="gateway-label health-label"
        aria-label={'รายละเอียด ' + name}
      >
        {icon}
        {name}
        <CircleHelp className="health-help-icon" aria-hidden />
      </Button>
    </Tooltip>
  )
}
