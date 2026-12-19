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
        <button
          type="button"
          role="switch"
          aria-label={label}
          aria-checked={theme === 'dark'}
          aria-describedby={!saved ? errorId : undefined}
          className="theme-switch"
          onClick={onToggle}
        >
          {theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
        </button>
      </Tooltip>
      {!saved && (
        <p id={errorId} role="status" className="theme-save-error">
          เปลี่ยนโหมดแล้ว แต่จำค่าไว้ครั้งหน้าไม่ได้
        </p>
      )}
    </div>
  )
}
