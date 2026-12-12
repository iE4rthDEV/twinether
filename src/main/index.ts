import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { electronApp, is } from '@electron-toolkit/utils'
import { Agent } from './agent'
import { RouteControl } from './route-control'
import { loadSelection, saveSelection, normalizeInterfaceId } from './selection'
import { backendChannels } from '../shared/backend'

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
  ipcMain.handle(backendChannels.saveSelection, (_event, ids: unknown) =>
    saveSelection(configFile, ids)
  )
  ipcMain.handle(
    backendChannels.startMonitoring,
    async (_event, session: unknown, ids: unknown) => {
      await agent.request('start_monitoring', undefined, monitoringPayload(session, ids))
    }
  )
  ipcMain.handle(backendChannels.internetHealth, (_event, session: unknown, id: unknown) =>
    agent.request('get_internet_health', 24000, monitoringPayload(session, [id]))
  )
  agent.onInternetRouteChanged = (update) =>
    window?.webContents.send(backendChannels.internetRouteChanged, update)
  ipcMain.handle(backendChannels.captivePortal, (_event, session: unknown, id: unknown) =>
    agent.request('get_captive_portal', 18000, monitoringPayload(session, [id]))
  )
  ipcMain.handle(backendChannels.routeStatus, () => routes.status())
  ipcMain.handle(backendChannels.routeSetPrimary, (_event, id: unknown) => routes.setPrimary(id))
  ipcMain.handle(backendChannels.routeRestore, () => routes.restore())
  ipcMain.handle(backendChannels.stopMonitoring, async () => {
    await agent.request('stop_monitoring')
  })
  agent.onTraffic = (update) => window?.webContents.send(backendChannels.monitoringUpdate, update)
  ipcMain.handle(backendChannels.status, () => agent.status)
  ipcMain.handle(backendChannels.restart, () => {
    if (quitting) return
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
  agent.onStatus = (status) => window?.webContents.send(backendChannels.changed, status)
  createWindow()
  agent.start()
})

app.on('window-all-closed', () => app.quit())
app.on('before-quit', (event) => {
  if (canQuit) return
  event.preventDefault()
  if (quitting) return
  quitting = true
  void agent.stop().then(() => {
    canQuit = true
    app.quit()
  })
})
