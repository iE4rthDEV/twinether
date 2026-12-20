import { Alert } from './components/ui/alert'
import { Separator } from './components/ui/separator'
import { Label } from './components/ui/label'
import { Select, SelectOption } from './components/ui/select'
import { useEffect, useState, type JSX } from 'react'
import { ArrowLeftRight, ChartNoAxesCombined, History, House, Settings } from 'lucide-react'
import { MotionConfig } from 'motion/react'
import type { BackendStatus } from '../../shared/backend'
import { TooltipProvider } from './components/ui/tooltip'
import { NetworkAdapters, type WorkspaceSection } from './components/network-adapters'
import { ThemeSwitch } from './components/theme-switch'
import { Onboarding, PairChoice } from './components/ui-preferences'
import { Card } from './components/ui/card'
import { Button } from './components/ui/button'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage
} from './components/ui/breadcrumb'
import { usePreferenceAdapters } from './components/use-preference-adapters'
import { readUiPreferences, saveUiPreferences, type UiPreferences } from './lib/ui-preferences'
import { saveTheme, type Theme } from './lib/theme'

function App(): JSX.Element {
  const [section, setSection] = useState<WorkspaceSection>(() =>
    new URLSearchParams(window.location.search).get('view') === 'portal' ? 'adapters' : 'overview'
  )
  const [status, setStatus] = useState<BackendStatus>('starting')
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
  const [showOnboarding, setShowOnboarding] = useState(false)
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
      setStatus(next)
    })
    void window.backend
      .getBackendStatus()
      .then((current) => {
        if (active && !receivedUpdate) {
          setStatus(current)
        }
      })
      .catch(() => {
        if (active && !receivedUpdate) {
          setStatus('unavailable')
        }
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
        <div className="app-shell" inert={!preferences.completed || showOnboarding}>
          <aside className="sidebar" aria-label="แถบเครื่องมือ">
            <Button
              variant="plain"
              type="button"
              onClick={() => navigate('overview')}
              className="brand"
              aria-label="TwinEther ภาพรวม"
            >
              T
            </Button>
            <Separator className="rail-separator" />
            <nav className="navigation" aria-label="ไปยังส่วนต่าง ๆ">
              <Button
                variant="plain"
                type="button"
                aria-current={section === 'overview' ? 'page' : undefined}
                onClick={() => navigate('overview')}
              >
                <span className="nav-icon">
                  <House aria-hidden />
                </span>
                <span>ภาพรวม</span>
              </Button>
              <Button
                variant="plain"
                type="button"
                aria-current={section === 'routing' ? 'page' : undefined}
                onClick={() => navigate('routing')}
              >
                <span className="nav-icon">
                  <ArrowLeftRight aria-hidden />
                </span>
                <span>เส้นทาง</span>
              </Button>
              <Button
                variant="plain"
                type="button"
                aria-current={section === 'adapters' ? 'page' : undefined}
                onClick={() => navigate('adapters')}
              >
                <span className="nav-icon">
                  <ChartNoAxesCombined aria-hidden />
                </span>
                <span>วินิจฉัย</span>
              </Button>
              <Button
                variant="plain"
                type="button"
                aria-current={section === 'events' ? 'page' : undefined}
                onClick={() => navigate('events')}
              >
                <span className="nav-icon">
                  <History aria-hidden />
                </span>
                <span>เหตุการณ์</span>
              </Button>
            </nav>
            <div className="sidebar-bottom">
              <nav className="navigation settings-navigation" aria-label="การตั้งค่า">
                <Button
                  variant="plain"
                  type="button"
                  aria-current={section === 'settings' ? 'page' : undefined}
                  onClick={() => navigate('settings')}
                >
                  <span className="nav-icon">
                    <Settings aria-hidden />
                  </span>
                  <span>ตั้งค่า</span>
                </Button>
              </nav>
            </div>
          </aside>
          <div className="workspace">
            <header className="topbar">
              <Breadcrumb aria-label="ตำแหน่งปัจจุบัน" className="breadcrumb">
                <BreadcrumbList>
                  <BreadcrumbItem className="breadcrumb-root">
                    WORKSPACE{' '}
                    <span className="breadcrumb-divider" aria-hidden>
                      /
                    </span>
                  </BreadcrumbItem>
                  <BreadcrumbItem>
                    <BreadcrumbPage>
                      {section === 'overview'
                        ? 'ภาพรวม'
                        : section === 'settings'
                          ? 'ตั้งค่า'
                          : section === 'events'
                            ? 'เหตุการณ์'
                            : section === 'routing'
                              ? 'เส้นทาง'
                              : 'วินิจฉัย'}
                    </BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
              <div className="topbar-actions">
                <ThemeSwitch theme={theme} saved={themeSaved} onToggle={toggleTheme} />
              </div>
            </header>
            <main id="workspace-content" className="main-content" tabIndex={-1}>
              <div hidden={section === 'settings'}>
                <NetworkAdapters
                  key={workspaceVersion}
                  section={section}
                  onNavigate={navigate}
                  preferences={preferences}
                  backendReady={status === 'ready'}
                  onboardingOpen={!preferences.completed || showOnboarding}
                  agentStatus={status}
                  restarting={restarting}
                  restartError={error}
                  onRestart={() => void restartBackend()}
                />
              </div>
              {section === 'settings' && (
                <section aria-labelledby="settings-title">
                  <div className="page-heading">
                    <div>
                      <p className="eyebrow">PREFERENCES</p>
                      <h1 id="settings-title">ตั้งค่า</h1>
                      <p className="muted">ปรับรูปแบบการแสดงผลและคู่เครือข่ายที่ต้องการดู</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 min-[851px]:grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)]">
                    <div className="grid gap-4">
                      <Card className="prototype-card px-[22px] py-[21px]">
                        <h2 className="text-base font-bold">การแสดงผล</h2>
                        <p className="mb-4 mt-[5px] text-xs leading-[1.7] text-[var(--ink-3)]">
                          เลือกมุมมองที่ใช้งานสะดวก
                        </p>
                        <Label className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] py-4">
                          <span>
                            ธีม
                            <small className="mt-1 block text-xs leading-[normal] text-[var(--ink-3)]">
                              เลือกโหมดสว่างหรือมืด
                            </small>
                          </span>
                          <Select
                            aria-label="ธีม"
                            value={theme}
                            onValueChange={(next) => {
                              if (next !== theme) toggleTheme()
                            }}
                            className="rounded-lg border border-[var(--line)] bg-[var(--raised)] px-3 py-2 text-sm"
                          >
                            <SelectOption value="dark">มืด</SelectOption>
                            <SelectOption value="light">สว่าง</SelectOption>
                          </Select>
                        </Label>
                        <Label className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] py-4">
                          <span>
                            รายละเอียดหน้าภาพรวม
                            <small className="mt-1 block text-xs leading-[normal] text-[var(--ink-3)]">
                              แบบละเอียดแสดง latency และ packet loss เพิ่ม
                            </small>
                          </span>
                          <Select
                            aria-label="รายละเอียดหน้าภาพรวม"
                            value={preferences.detail}
                            onValueChange={(next) =>
                              updatePreferences({
                                ...preferences,
                                detail: next === 'detailed' ? 'detailed' : 'summary'
                              })
                            }
                            className="rounded-lg border border-[var(--line)] bg-[var(--raised)] px-3 py-2 text-sm"
                          >
                            <SelectOption value="summary">แบบสรุป</SelectOption>
                            <SelectOption value="detailed">แบบละเอียด</SelectOption>
                          </Select>
                        </Label>
                      </Card>
                      <Card className="prototype-card px-[22px] py-[21px]">
                        <h2 className="text-base font-bold">คู่เครือข่ายหลัก</h2>
                        <p className="mb-4 mt-[5px] text-xs leading-[1.7] text-[var(--ink-3)]">
                          เลือก adapter ที่แสดงคู่กันบน Dashboard
                        </p>
                        {preferenceAdapters.failed && (
                          <p role="status">อ่านรายการการ์ดไม่ได้ ลองเริ่ม Agent ใหม่</p>
                        )}
                        <PairChoice
                          settings
                          preferences={preferences}
                          adapters={preferenceAdapters.adapters}
                          onChange={updatePreferences}
                        />
                      </Card>
                    </div>
                    <Card className="prototype-card px-[22px] py-[21px]">
                      <h2 className="text-base font-bold">เกี่ยวกับ TwinEther</h2>
                      <p className="my-3 text-sm text-[var(--ink-3)]">
                        เลือกวิธีแสดงผลและคู่เครือข่ายใหม่ได้ทุกเมื่อ โดยไม่เปลี่ยนเส้นทางเครือข่าย
                      </p>
                      <Button variant="secondary" onClick={() => setShowOnboarding(true)}>
                        ดูขั้นตอนเริ่มต้นอีกครั้ง
                      </Button>
                    </Card>
                  </div>
                </section>
              )}
              {preferenceError && (
                <Alert className="error-banner">
                  บันทึกหรืออ่านการตั้งค่าไม่สำเร็จ ค่าอาจไม่อยู่หลังปิดแอป
                </Alert>
              )}
            </main>
          </div>
        </div>
        {(!preferences.completed || showOnboarding) && (
          <Onboarding
            preferences={preferences}
            adapters={preferenceAdapters.adapters}
            unavailable={status === 'unavailable' || preferenceAdapters.failed}
            onFinish={(next) => {
              updatePreferences(next)
              setShowOnboarding(false)
              requestAnimationFrame(() => {
                if (!document.querySelector('[role="dialog"], [role="alertdialog"]')) {
                  document.getElementById('workspace-content')?.focus()
                }
              })
            }}
          />
        )}
      </TooltipProvider>
    </MotionConfig>
  )
}
export default App
