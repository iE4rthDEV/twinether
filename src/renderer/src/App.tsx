import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { AppNavigation } from './components/app-navigation'
import { MonitoringButton } from './components/monitoring-button'
import { RecoveryNotice } from './components/recovery-notice'
import { TemporarySection } from './components/temporary-section'
import { TooltipProvider } from './components/ui/tooltip'
import { WorkspaceProvider } from './components/workspace-provider'
import { useBackend } from './hooks/use-backend'
import { SECTIONS, type Section } from './lib/sections'
import { saveTheme, type Theme } from './lib/theme'
import { readUiPreferences } from './lib/ui-preferences'
import { HomePage } from './pages/home-page'
import { PortalPage } from './pages/portal-page'
import { RoutingPage } from './pages/routing-page'

function initialSection(): Section {
  // The main process opens ?view=portal from a Portal DNS notification.
  return new URLSearchParams(window.location.search).get('view') === 'portal' ? 'portal' : 'home'
}

function App(): JSX.Element {
  const backend = useBackend()
  const [section, setSection] = useState<Section>(initialSection)
  const heading = useRef<HTMLHeadingElement>(null)
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  )
  const [themeSaved, setThemeSaved] = useState(true)
  const [{ preferences }] = useState(readUiPreferences)
  const [navigationLocked, setNavigationLocked] = useState(false)
  const backendReady = backend.status === 'ready'

  const focusHeading = useCallback(() => {
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    })
  }, [])

  const navigate = useCallback(
    (next: Section) => {
      // Checked here as well as in the menu, because pages have their own links.
      if (navigationLocked) return
      setSection(next)
      focusHeading()
    },
    [focusHeading, navigationLocked]
  )

  useEffect(() => window.backend.onPortalDnsFocus(() => navigate('portal')), [navigate])

  async function restart(): Promise<void> {
    // A restart remounts every page, which would drop the running hosts command.
    if (navigationLocked) return
    // The restart button disappears on success, so keyboard focus needs a new place.
    if (await backend.restart()) focusHeading()
  }

  function toggleTheme(): void {
    const next = theme === 'dark' ? 'light' : 'dark'
    setThemeSaved(saveTheme(next))
    setTheme(next)
  }

  return (
    <TooltipProvider delayDuration={250} skipDelayDuration={100}>
      <a
        href="#content"
        className="sr-only z-50 rounded-control bg-surface px-3 py-2 text-link focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        ข้ามไปเนื้อหาหลัก
      </a>
      <div className="flex">
        <AppNavigation
          section={section}
          onNavigate={navigate}
          locked={navigationLocked}
          backend={backend}
          onRestart={() => void restart()}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <WorkspaceProvider key={backend.workspaceVersion} backendReady={backendReady}>
          <main
            id="content"
            tabIndex={-1}
            className="min-w-0 flex-1 p-4 outline-none min-[1008px]:p-8"
          >
            <div className="mx-auto grid max-w-[1200px] gap-4">
              <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 ref={heading} tabIndex={-1} className="outline-none">
                  {SECTIONS.find(({ id }) => id === section)?.title}
                </h1>
                {section === 'home' && <MonitoringButton backendReady={backendReady} />}
              </header>
              {/* The routing page has the full recovery panel instead. */}
              {section !== 'routing' && <RecoveryNotice onOpen={() => navigate('routing')} />}
              {backend.restartFailed && (
                <p role="alert">เริ่มตัวตรวจเครือข่ายใหม่ไม่สำเร็จ ลองอีกครั้ง</p>
              )}
              {!themeSaved && <p role="status">บันทึกธีมไม่สำเร็จ ค่าอาจไม่อยู่หลังปิดแอป</p>}
              {section === 'home' ? (
                <HomePage
                  backend={backend}
                  onRestart={() => void restart()}
                  onNavigate={navigate}
                  preferences={preferences}
                />
              ) : section === 'routing' ? (
                <RoutingPage backendReady={backendReady} />
              ) : section === 'portal' ? (
                <PortalPage backendReady={backendReady} onLockNavigation={setNavigationLocked} />
              ) : (
                <TemporarySection section={section} />
              )}
            </div>
          </main>
        </WorkspaceProvider>
      </div>
    </TooltipProvider>
  )
}
export default App
