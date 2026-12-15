import { app, BrowserWindow, ipcMain, powerMonitor } from 'electron'
import { join } from 'node:path'
import { electronApp, is } from '@electron-toolkit/utils'
import { Agent } from './agent'
import { RouteControl } from './route-control'
import { ProbeScheduler } from './probe-scheduler'
import { AutoHelper } from './auto-helper'
import { AutoFailoverService } from './auto-service'
import type { NetworkInterface } from '../shared/backend'
import { loadSelection, saveSelection, normalizeInterfaceId } from './selection'
import { backendChannels } from '../shared/backend'
import { portalDnsChannels } from '../shared/portal-dns'
import { PortalDnsControl } from './portal-dns-control'

const executable = app.isPackaged
  ? join(process.resourcesPath, 'network-agent.exe')
  : join(app.getAppPath(), 'rust/network-agent/target/release/network-agent.exe')
const agent = new Agent(executable)
const helperPath = app.isPackaged
  ? join(process.resourcesPath, 'metric-helper.exe')
  : join(app.getAppPath(), 'rust/metric-helper/target/release/metric-helper.exe')
const routes = new RouteControl({
  helperPath,
  hashPath: helperPath + '.sha256',
  requireHash: app.isPackaged
})
const portalDns = new PortalDnsControl(helperPath, () => routes.verifyHelper(), app.isPackaged)
let monitoring: { sessionId: string; interfaceIds: string[] } | null = null
const probes = new ProbeScheduler((kind, session, id) =>
  agent.request(
    kind === 'internet' ? 'get_internet_health' : 'get_captive_portal',
    kind === 'internet' ? 24000 : 18000,
    { sessionId: session, interfaceIds: [id] }
  )
)
const auto = new AutoFailoverService({
  helper: new AutoHelper(helperPath),
  verifyHelper: () => routes.verifyHelper(),
  routeStatus: () => routes.status(),
  interfaces: async () => (await agent.request('get_network_interfaces')) as NetworkInterface[],
  monitoring: () => monitoring
})
probes.onRecord = (record) => auto.observe(record)
auto.onChanged = (status) => window?.webContents.send(backendChannels.autoChanged, status)
let window: BrowserWindow | undefined
let restart: Promise<void> | undefined
let quitting = false
let canQuit = false

function monitoringPayload(
  session: unknown,
  ids: unknown
): { sessionId: string; interfaceIds: string[] } {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 256) {
    throw new Error('Select between 1 and 256 adapters')
  }
  return {
    sessionId: normalizeInterfaceId(session),
    interfaceIds: [...new Set(ids.map(normalizeInterfaceId))]
  }
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    title: 'TwinEther',
    width: 1280,
    height: 720,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  window = mainWindow
  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.once('closed', () => {
    window = undefined
  })
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (is.dev && devUrl) void mainWindow.loadURL(devUrl)
  else void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('dev.ie4rth.twinether')
  const configFile = join(app.getPath('userData'), 'interface-selection.json')
  ipcMain.handle(portalDnsChannels.status, () => portalDns.status())
  ipcMain.handle(portalDnsChannels.observe, (_event, id: unknown) => portalDns.observe(id))
  ipcMain.handle(portalDnsChannels.configure, (_event, profile: unknown) =>
    portalDns.configure(profile)
  )
  ipcMain.handle(portalDnsChannels.disable, () => portalDns.disable())
  ipcMain.handle(portalDnsChannels.enable, () => portalDns.enable())
  ipcMain.handle(portalDnsChannels.delete, (_event, profile: unknown) => portalDns.delete(profile))
  ipcMain.handle(backendChannels.interfaces, () => agent.request('get_network_interfaces'))
  ipcMain.handle(backendChannels.interfaceDetails, (_event, id: unknown) =>
    agent.request('get_interface_details', undefined, { interfaceId: normalizeInterfaceId(id) })
  )
  ipcMain.handle(backendChannels.dnsHealth, (_event, id: unknown) =>
    agent.request('get_dns_health', 8500, { interfaceId: normalizeInterfaceId(id) })
  )
  ipcMain.handle(backendChannels.gatewayHealth, (_event, id: unknown) =>
    agent.request('get_gateway_health', 8500, { interfaceId: normalizeInterfaceId(id) })
  )
  ipcMain.handle(backendChannels.savedSelection, () => loadSelection(configFile))
  ipcMain.handle(backendChannels.saveSelection, (_event, ids: unknown) => {
    if (auto.locked) throw Error('AUTO_SESSION_ACTIVE')
    return saveSelection(configFile, ids)
  })
  ipcMain.handle(
    backendChannels.startMonitoring,
    async (_event, session: unknown, ids: unknown) => {
      if (auto.locked) throw Error('AUTO_SESSION_ACTIVE')
      const payload = monitoringPayload(session, ids)
      await agent.request('start_monitoring', undefined, payload)
      monitoring = payload
      probes.start(payload.sessionId, payload.interfaceIds)
    }
  )
  ipcMain.handle(backendChannels.internetHealth, (_event, session: unknown, id: unknown) =>
    probes.get('internet', normalizeInterfaceId(session), normalizeInterfaceId(id))
  )
  agent.onInternetRouteChanged = (update) => {
    probes.routeChanged(update.sessionId, update.routeEpoch)
    if (update.sessionId === monitoring?.sessionId) auto.routeChanged(update.routeEpoch)
    window?.webContents.send(backendChannels.internetRouteChanged, update)
  }
  ipcMain.handle(backendChannels.captivePortal, (_event, session: unknown, id: unknown) =>
    probes.get('portal', normalizeInterfaceId(session), normalizeInterfaceId(id))
  )
  ipcMain.handle(backendChannels.routeStatus, () => routes.status())
  ipcMain.handle(backendChannels.routeSetPrimary, (_event, id: unknown) => {
    if (auto.locked) return { ok: false, code: 'AUTO_SESSION_ACTIVE', status: null }
    return routes.setPrimary(id)
  })
  ipcMain.handle(backendChannels.routeRestore, () => {
    if (auto.locked) return { ok: false, code: 'AUTO_SESSION_ACTIVE', status: null }
    return routes.restore()
  })
  ipcMain.handle(backendChannels.autoStart, (_event, pair: unknown) => {
    if (!pair || typeof pair !== 'object') throw Error('INVALID_PAIR')
    const { preferredId, backupId } = pair as Record<string, unknown>
    return auto.start(normalizeInterfaceId(preferredId), normalizeInterfaceId(backupId))
  })
  ipcMain.handle(backendChannels.autoStop, () => auto.stop())
  ipcMain.handle(backendChannels.autoStatus, () => auto.status())
  ipcMain.handle(backendChannels.autoRecover, async () => {
    if (!['off', 'recovery'].includes(auto.status().phase)) throw Error('AUTO_SESSION_ACTIVE')
    const result = await routes.restoreAuto()
    auto.recovered(result.status)
    return result
  })
  ipcMain.handle(backendChannels.stopMonitoring, async () => {
    if (auto.locked) await auto.stop()
    if (auto.locked) throw Error('RECOVERY_REQUIRED')
    await agent.request('stop_monitoring')
    probes.stop()
    monitoring = null
  })
  agent.onTraffic = (update) => window?.webContents.send(backendChannels.monitoringUpdate, update)
  ipcMain.handle(backendChannels.status, () => agent.status)
  ipcMain.handle(backendChannels.restart, () => {
    if (quitting) return
    if (auto.locked) throw Error('AUTO_SESSION_ACTIVE')
    probes.stop()
    monitoring = null
    restart ??= agent
      .stop()
      .then(() => {
        if (!quitting) agent.start()
      })
      .finally(() => {
        restart = undefined
      })
    return restart
  })
  agent.onStatus = (status) => {
    if (status !== 'ready') auto.pause('AGENT_UNAVAILABLE')
    window?.webContents.send(backendChannels.changed, status)
  }
  powerMonitor.on('suspend', () => auto.pause('SLEEP_RESUME_REQUIRES_RESTART'))
  createWindow()
  agent.start()
})

app.on('window-all-closed', () => app.quit())
app.on('before-quit', (event) => {
  if (canQuit) return
  event.preventDefault()
  if (quitting) return
  quitting = true
  void auto
    .stop()
    .finally(() => {
      probes.stop()
      return agent.stop()
    })
    .finally(() => {
      canQuit = true
      app.quit()
    })
})
