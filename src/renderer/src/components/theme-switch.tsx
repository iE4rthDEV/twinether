import { Switch } from './ui/switch'
import { useId, type JSX } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Tooltip } from './ui/tooltip'
import type { Theme } from '../lib/theme'

export function ThemeSwitch({
  theme,
  saved,
  onToggle,
  label = 'โหมดมืด'
}: {
  theme: Theme
  saved: boolean
  onToggle: () => void
  label?: string
}): JSX.Element {
  const errorId = useId()
  return (
    <div className="theme-control">
      <Tooltip content={'เปลี่ยนเป็นโหมด' + (theme === 'dark' ? 'สว่าง' : 'มืด')}>
        <Switch
          aria-label={label}
          checked={theme === 'dark'}
          aria-describedby={!saved ? errorId : undefined}
          onCheckedChange={onToggle}
        >
          {theme === 'dark' ? (
            <Sun className="size-3.5" aria-hidden />
          ) : (
            <Moon className="size-3.5" aria-hidden />
          )}
        </Switch>
      </Tooltip>
      {!saved && (
        <p id={errorId} role="status" className="theme-save-error">
          เปลี่ยนโหมดแล้ว แต่จำค่าไว้ครั้งหน้าไม่ได้
        </p>
      )}
    </div>
  )
}
