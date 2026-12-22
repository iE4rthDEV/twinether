import { useId, type ComponentProps, type JSX } from 'react'
import {
  ArrowLeftRight,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  History,
  House,
  KeyRound,
  Moon,
  RotateCw,
  Settings,
  Stethoscope,
  type LucideIcon
} from 'lucide-react'
import type { BackendStatus } from '../../../shared/backend'
import type { BackendState } from '../hooks/use-backend'
import { useMediaQuery } from '../hooks/use-media-query'
import { SECTIONS, type Section } from '../lib/sections'
import type { Theme } from '../lib/theme'
import { cn } from '../lib/utils'
import { Tooltip } from './ui/tooltip'

const SECTION_ICONS: Record<Section, LucideIcon> = {
  home: House,
  routing: ArrowLeftRight,
  diagnostics: Stethoscope,
  portal: KeyRound,
  history: History,
  settings: Settings
}

const AGENT: Record<BackendStatus, { text: string; Icon: LucideIcon; color: string }> = {
  ready: { text: 'พร้อม', Icon: CircleCheck, color: 'text-success' },
  starting: { text: 'กำลังเริ่ม', Icon: CircleDashed, color: 'text-ink-2' },
  unavailable: { text: 'ไม่พร้อม', Icon: CircleAlert, color: 'text-danger' }
}

const ROW = 'flex min-h-9 w-full items-center gap-3 rounded-control px-2.5 py-1 text-left'

function PaneButton({
  label,
  detail,
  Icon,
  compact,
  className,
  ...props
}: ComponentProps<'button'> & {
  label: string
  /** Extra visible state that assistive technology already gets from ARIA. */
  detail?: string
  Icon: LucideIcon
  compact: boolean
}): JSX.Element {
  return (
    <Tooltip content={label} enabled={compact}>
      <button
        type="button"
        aria-label={label}
        className={cn(
          ROW,
          'relative transition-colors duration-120 enabled:hover:bg-surface disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:text-ink-2',
          className
        )}
        {...props}
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        {!compact && <span className="min-w-0 flex-1">{label}</span>}
        {!compact && detail && <span className="text-xs text-ink-2">{detail}</span>}
      </button>
    </Tooltip>
  )
}

export function AppNavigation({
  section,
  onNavigate,
  locked,
  backend,
  onRestart,
  theme,
  onToggleTheme
}: {
  section: Section
  onNavigate: (section: Section) => void
  /** Keeps the menu focusable but inactive, and says why. */
  locked: boolean
  backend: BackendState
  onRestart: () => void
  theme: Theme
  onToggleTheme: () => void
}): JSX.Element {
  const lockId = useId()
  const compact = !useMediaQuery('(min-width: 1008px)')
  const agent = AGENT[backend.status]
  const agentText = `ตัวตรวจเครือข่าย: ${agent.text}`

  const link = ({ id, title }: (typeof SECTIONS)[number]): JSX.Element => (
    <PaneButton
      key={id}
      label={title}
      Icon={SECTION_ICONS[id]}
      compact={compact}
      aria-current={section === id ? 'page' : undefined}
      className={cn(
        section === id &&
          'bg-surface font-semibold before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-link forced-colors:before:bg-[Highlight]'
      )}
      aria-disabled={locked || undefined}
      aria-describedby={locked ? lockId : undefined}
      onClick={locked ? undefined : () => onNavigate(id)}
    />
  )

  return (
    <aside
      aria-label="แถบเมนู"
      className={cn(
        'sticky top-0 flex h-screen shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-bg py-3',
        compact ? 'w-12 px-1' : 'w-60 px-2'
      )}
    >
      {!compact && <p className="px-2.5 pb-2 text-base font-semibold">TwinEther</p>}
      <nav aria-label="เมนูหลัก" className="grid gap-1">
        {SECTIONS.filter(({ id }) => id !== 'settings').map(link)}
      </nav>
      {locked && (
        <p id={lockId} className={compact ? 'sr-only' : 'px-2.5 py-2 text-xs text-ink-2'}>
          รอคำสั่ง hosts ให้เสร็จก่อน
        </p>
      )}
      <div className="mt-auto grid gap-1 pt-3">
        <Tooltip content={agentText} enabled={compact}>
          <p role="status" className={ROW}>
            <agent.Icon aria-hidden className={cn('size-4 shrink-0', agent.color)} />
            <span className={compact ? 'sr-only' : undefined}>{agentText}</span>
          </p>
        </Tooltip>
        {backend.status === 'unavailable' && (
          <PaneButton
            label={backend.restarting ? 'กำลังเริ่มใหม่' : 'ลองเริ่มใหม่'}
            Icon={RotateCw}
            compact={compact}
            disabled={backend.restarting || locked}
            onClick={onRestart}
          />
        )}
        <PaneButton
          label="โหมดมืด"
          detail={theme === 'dark' ? 'เปิด' : 'ปิด'}
          Icon={Moon}
          compact={compact}
          role="switch"
          aria-checked={theme === 'dark'}
          onClick={onToggleTheme}
        />
        <nav aria-label="การตั้งค่า">
          {SECTIONS.filter(({ id }) => id === 'settings').map(link)}
        </nav>
      </div>
    </aside>
  )
}
