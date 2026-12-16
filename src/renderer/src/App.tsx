import { useEffect, useState, type JSX } from 'react'
import { Activity, Cable, History, Layers3, RotateCw } from 'lucide-react'
import { MotionConfig } from 'motion/react'
import type { BackendStatus } from '../../shared/backend'
import { Button } from './components/ui/button'
import { TooltipProvider } from './components/ui/tooltip'
import { NetworkAdapters, type WorkspaceSection } from './components/network-adapters'
import { ThemeSwitch } from './components/theme-switch'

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
  const [restarting, setRestarting] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => window.backend.onPortalDnsFocus?.(() => setSection('adapters')), [])

  useEffect(() => {
    let active = true
    let receivedUpdate = false
    const unsubscribe = window.backend.onBackendStatusChanged((next) => {
      receivedUpdate = true
      setStatus(next)
    })
    void window.backend
      .getBackendStatus()
      .then((current) => {
        if (active && !receivedUpdate) setStatus(current)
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
        <div className="app-shell">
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
              {status === 'ready' && (
                <button
                  type="button"
                  aria-current={section === 'adapters' ? 'page' : undefined}
                  onClick={() => navigate('adapters')}
                >
                  <span className="nav-icon">
                    <Layers3 aria-hidden />
                  </span>
                  <span>การ์ดเครือข่าย</span>
                </button>
              )}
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
                    : section === 'events'
                      ? 'Network events'
                      : 'Network adapters'}
                </strong>
              </span>
              <div className="topbar-actions">
                <ThemeSwitch />
              </div>
            </header>
            <main id="workspace-content" className="main-content" tabIndex={-1}>
              {status === 'ready' ? (
                <NetworkAdapters section={section} onNavigate={navigate} />
              ) : (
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
      </TooltipProvider>
    </MotionConfig>
  )
}
export default App
