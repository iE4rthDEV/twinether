import { useEffect, useState, type JSX } from 'react'
import { Activity, Cable, History, Layers3, Route, RotateCw, Settings } from 'lucide-react'
import { MotionConfig } from 'motion/react'
import type { BackendStatus } from '../../shared/backend'
import { Button } from './components/ui/button'
import { TooltipProvider } from './components/ui/tooltip'
import { NetworkAdapters, type WorkspaceSection } from './components/network-adapters'
import { ThemeSwitch } from './components/theme-switch'
import { DetailChoice, Onboarding, PairChoice } from './components/ui-preferences'
import { usePreferenceAdapters } from './components/use-preference-adapters'
import { readUiPreferences, saveUiPreferences, type UiPreferences } from './lib/ui-preferences'
import { saveTheme, type Theme } from './lib/theme'

const labels: Record<BackendStatus, string> = {
  starting: 'กำลังเริ่มต้น',
  ready: 'พร้อมทำงาน',
  unavailable: 'ไม่พร้อมใช้งาน'
}

function App(): JSX.Element {
  const [section, setSection] = useState<WorkspaceSection>(() =>
    new URLSearchParams(window.location.search).get('view') === 'portal' ? 'adapters' : 'overview'
  )
  const [status, setStatus] = useState<BackendStatus>('starting')
  const [workspaceAvailable, setWorkspaceAvailable] = useState(false)
  const [workspaceVersion, setWorkspaceVersion] = useState(0)
  const [restarting, setRestarting] = useState(false)
  const [error, setError] = useState(false)
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  )
  const [themeSaved, setThemeSaved] = useState(true)
  function toggleTheme(): void {
    const next = theme === 'dark' ? 'light' : 'dark'
    setThemeSaved(saveTheme(next))
    setTheme(next)
  }
  const [initialPreferences] = useState(readUiPreferences)
  const [preferences, setPreferences] = useState(initialPreferences.preferences)
  const [preferenceError, setPreferenceError] = useState(initialPreferences.error)
  const preferenceAdapters = usePreferenceAdapters(status)

  function updatePreferences(next: UiPreferences): void {
    setPreferences(next)
    setPreferenceError(!saveUiPreferences(next))
  }
  useEffect(() => window.backend.onPortalDnsFocus?.(() => setSection('adapters')), [])

  useEffect(() => {
    let active = true
    let receivedUpdate = false
    const unsubscribe = window.backend.onBackendStatusChanged((next) => {
      receivedUpdate = true
      if (next === 'ready') setWorkspaceAvailable(true)
      setStatus(next)
    })
    void window.backend
      .getBackendStatus()
      .then((current) => {
        if (active && !receivedUpdate) {
          if (current === 'ready') setWorkspaceAvailable(true)
          setStatus(current)
        }
      })
      .catch(() => {
        if (active && !receivedUpdate) setStatus('unavailable')
      })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  function navigate(next: WorkspaceSection): void {
    setSection(next)
    requestAnimationFrame(() => {
      document.getElementById('workspace-content')?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    })
  }

  async function restartBackend(): Promise<void> {
    setRestarting(true)
    setError(false)
    try {
      await window.backend.restartBackend()
      // Restarting the Agent ends its old monitoring session and event history.
      setWorkspaceVersion((value) => value + 1)
    } catch {
      setError(true)
    } finally {
      setRestarting(false)
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={250} skipDelayDuration={100}>
        <a className="skip-link" href="#workspace-content">
          ข้ามไปเนื้อหาหลัก
        </a>
        <div className="app-shell" inert={!preferences.completed}>
          <aside className="sidebar" aria-label="แถบเครื่องมือ">
            <button
              type="button"
              onClick={() => navigate('overview')}
              className="brand"
              aria-label="TwinEther ภาพรวม"
            >
              <span className="brand-mark">
                <Cable aria-hidden />
              </span>
              <span className="brand-name">TwinEther</span>
            </button>
            <nav className="navigation" aria-label="ไปยังส่วนต่าง ๆ">
              <button
                type="button"
                aria-current={section === 'overview' ? 'page' : undefined}
                onClick={() => navigate('overview')}
              >
                <span className="nav-icon">
                  <Activity aria-hidden />
                </span>
                <span>ภาพรวม</span>
              </button>
              <button
                type="button"
                aria-current={section === 'routing' ? 'page' : undefined}
                onClick={() => navigate('routing')}
              >
                <span className="nav-icon">
                  <Route aria-hidden />
                </span>
                <span>เส้นทาง</span>
              </button>
              <button
                type="button"
                aria-current={section === 'adapters' ? 'page' : undefined}
                onClick={() => navigate('adapters')}
              >
                <span className="nav-icon">
                  <Layers3 aria-hidden />
                </span>
                <span>วินิจฉัย</span>
              </button>
              {status === 'ready' && (
                <button
                  type="button"
                  aria-current={section === 'events' ? 'page' : undefined}
                  onClick={() => navigate('events')}
                >
                  <span className="nav-icon">
                    <History aria-hidden />
                  </span>
                  <span>เหตุการณ์</span>
                </button>
              )}
            </nav>
            <div className="sidebar-bottom">
              <section className="agent-panel" aria-labelledby="agent-heading">
                <div className="agent-title">
                  <span className="agent-icon">
                    <Activity aria-hidden />
                  </span>
                  <h2 id="agent-heading">Network agent</h2>
                </div>
                <p role="status" className={'agent-state state-' + status}>
                  <span className="status-dot" />
                  {labels[status]}
                </p>
                <Button
                  variant="secondary"
                  className="restart-button"
                  title="เริ่ม Network agent ใหม่"
                  aria-label="เริ่ม Network agent ใหม่"
                  disabled={restarting || status === 'starting'}
                  onClick={() => void restartBackend()}
                >
                  <RotateCw className={restarting ? 'spin' : ''} aria-hidden />
                  <span>{restarting ? 'กำลังเริ่ม…' : 'เริ่มใหม่'}</span>
                </Button>
                {error && (
                  <p role="alert" className="error-text small">
                    เริ่ม Agent ใหม่ไม่สำเร็จ ลองอีกครั้ง
                  </p>
                )}
              </section>
              <nav className="navigation settings-navigation" aria-label="การตั้งค่า">
                <button
                  type="button"
                  aria-current={section === 'settings' ? 'page' : undefined}
                  onClick={() => navigate('settings')}
                >
                  <span className="nav-icon">
                    <Settings aria-hidden />
                  </span>
                  <span>ตั้งค่า</span>
                </button>
              </nav>
            </div>
          </aside>
          <div className="workspace">
            <header className="topbar">
              <span className="breadcrumb">
                <span className="breadcrumb-root">
                  WORKSPACE <span className="breadcrumb-divider">/</span>
                </span>{' '}
                <strong>
                  {section === 'overview'
                    ? 'Network overview'
                    : section === 'settings'
                      ? 'Settings'
                      : section === 'events'
                        ? 'Network events'
                        : section === 'routing'
                          ? 'Network routing'
                          : 'Network diagnostics'}
                </strong>
              </span>
              <div className="topbar-actions">
                <ThemeSwitch theme={theme} saved={themeSaved} onToggle={toggleTheme} />
              </div>
            </header>
            <main id="workspace-content" className="main-content" tabIndex={-1}>
              {(workspaceAvailable || section === 'routing' || section === 'adapters') && (
                <div
                  hidden={
                    section === 'settings' ||
                    (status !== 'ready' && section !== 'routing' && section !== 'adapters')
                  }
                >
                  <NetworkAdapters
                    key={workspaceVersion}
                    section={section}
                    onNavigate={navigate}
                    preferences={preferences}
                    backendReady={status === 'ready'}
                  />
                </div>
              )}
              {status !== 'ready' &&
              section !== 'settings' &&
              section !== 'routing' &&
              section !== 'adapters' ? (
                <section
                  className="connection-state surface-card"
                  aria-busy={status === 'starting'}
                >
                  <span className="empty-icon">
                    <Cable aria-hidden />
                  </span>
                  <h1>
                    {status === 'starting'
                      ? 'กำลังเตรียมเครือข่ายของคุณ'
                      : 'ยังเชื่อมต่อ Agent ไม่ได้'}
                  </h1>
                  <p className="muted">
                    {status === 'starting'
                      ? 'รอสักครู่ กำลังเชื่อมต่อกับตัวอ่านข้อมูลเครือข่าย'
                      : 'ลองกด “เริ่ม Agent ใหม่” เพื่อเชื่อมต่ออีกครั้ง'}
                  </p>
                </section>
              ) : null}
              {section === 'settings' && (
                <section className="settings-page" aria-labelledby="settings-title">
                  <h1 id="settings-title">ตั้งค่า</h1>
                  <p className="muted">
                    เปลี่ยนธีมได้จากปุ่มโหมดมืดที่มุมขวาบน โดยไม่หยุดการติดตาม
                  </p>
                  <div className="settings-theme">
                    <span>โหมดมืด</span>
                    <ThemeSwitch
                      theme={theme}
                      saved={themeSaved}
                      onToggle={toggleTheme}
                      label="โหมดมืดในตั้งค่า"
                    />
                  </div>
                  <DetailChoice
                    value={preferences.detail}
                    onChange={(detail) => updatePreferences({ ...preferences, detail })}
                  />
                  <h2>คู่เครือข่ายที่แสดง</h2>
                  {preferenceAdapters.failed && (
                    <p role="status">อ่านรายการการ์ดไม่ได้ ลองเริ่ม Agent ใหม่</p>
                  )}
                  <PairChoice
                    preferences={preferences}
                    adapters={preferenceAdapters.adapters}
                    onChange={updatePreferences}
                  />
                </section>
              )}
              {preferenceError && (
                <p role="alert" className="error-banner">
                  บันทึกหรืออ่านการตั้งค่าไม่สำเร็จ ค่าอาจไม่อยู่หลังปิดแอป
                </p>
              )}
              <footer className="workspace-footer">
                <span>
                  TwinEther <span className="muted">/</span> Network workspace
                </span>
                <span>Two links. A little more clarity.</span>
              </footer>
            </main>
          </div>
        </div>
        {!preferences.completed && (
          <Onboarding
            preferences={preferences}
            adapters={preferenceAdapters.adapters}
            unavailable={status === 'unavailable' || preferenceAdapters.failed}
            onFinish={(next) => {
              updatePreferences(next)
              requestAnimationFrame(() => document.getElementById('workspace-content')?.focus())
            }}
          />
        )}
      </TooltipProvider>
    </MotionConfig>
  )
}
export default App
