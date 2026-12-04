import { useState, type JSX } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Tooltip } from './ui/tooltip'
import { saveTheme, type Theme } from '../lib/theme'

export function ThemeSwitch(): JSX.Element {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  )
  const [saved, setSaved] = useState(true)

  function toggle(): void {
    const next = theme === 'dark' ? 'light' : 'dark'
    setSaved(saveTheme(next))
    setTheme(next)
  }

  return (
    <div className="theme-control">
      <Tooltip content={'เปลี่ยนเป็นโหมด' + (theme === 'dark' ? 'สว่าง' : 'มืด')}>
        <button
          type="button"
          role="switch"
          aria-label="โหมดมืด"
          aria-checked={theme === 'dark'}
          aria-describedby={!saved ? 'theme-save-error' : undefined}
          className="theme-switch"
          onClick={toggle}
        >
          {theme === 'dark' ? <Moon aria-hidden /> : <Sun aria-hidden />}
        </button>
      </Tooltip>
      {!saved && (
        <p id="theme-save-error" role="status" className="theme-save-error">
          เปลี่ยนโหมดแล้ว แต่จำค่าไว้ครั้งหน้าไม่ได้
        </p>
      )}
    </div>
  )
}
