import { contextBridge, ipcRenderer } from 'electron'
import { portalDnsChannels } from '../shared/portal-dns'
import {
  backendChannels,
  type BackendApi,
  type BackendStatus,
  type AutoFailoverStatus,
  type InternetRouteChanged,
  type TrafficUpdate
} from '../shared/backend'

const backend: BackendApi = {
  getPortalDnsStatus: () => ipcRenderer.invoke(portalDnsChannels.status),
  getPortalHostsStatus: () => ipcRenderer.invoke(portalDnsChannels.hostsStatus),
  startPortalHostsMigration: (profile) => ipcRenderer.invoke(portalDnsChannels.hostsStart, profile),
  confirmPortalHostsMigration: () => ipcRenderer.invoke(portalDnsChannels.hostsConfirm),
  rollbackPortalHostsMigration: () => ipcRenderer.invoke(portalDnsChannels.hostsRollback),
  observePortalDns: (id) => ipcRenderer.invoke(portalDnsChannels.observe, id),
  inspectPortalDns: (id) => ipcRenderer.invoke(portalDnsChannels.inspect, id),
  configurePortalDns: (profile) => ipcRenderer.invoke(portalDnsChannels.configure, profile),
  disablePortalDns: () => ipcRenderer.invoke(portalDnsChannels.disable),
  enablePortalDns: () => ipcRenderer.invoke(portalDnsChannels.enable),
  deletePortalDns: (profile) => ipcRenderer.invoke(portalDnsChannels.delete, profile),
  recoverPortalDns: () => ipcRenderer.invoke(portalDnsChannels.recover),
  onPortalDnsFocus(listener) {
    const receive = (): void => listener()
    ipcRenderer.on(portalDnsChannels.focus, receive)
    return () => ipcRenderer.removeListener(portalDnsChannels.focus, receive)
  },
  startAutoFailover: (pair) => ipcRenderer.invoke(backendChannels.autoStart, pair),
  stopAutoFailover: () => ipcRenderer.invoke(backendChannels.autoStop),
  getAutoFailoverStatus: () => ipcRenderer.invoke(backendChannels.autoStatus),
  recoverAutoFailover: () => ipcRenderer.invoke(backendChannels.autoRecover),
  onAutoFailoverChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, status: AutoFailoverStatus): void =>
      listener(status)
    ipcRenderer.on(backendChannels.autoChanged, receive)
    return () => ipcRenderer.removeListener(backendChannels.autoChanged, receive)
  },
  getCaptivePortal: (sessionId, id) =>
    ipcRenderer.invoke(backendChannels.captivePortal, sessionId, id),
  getInternetHealth: (sessionId, id) =>
    ipcRenderer.invoke(backendChannels.internetHealth, sessionId, id),
  onInternetRouteChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, update: InternetRouteChanged): void =>
      listener(update)
    ipcRenderer.on(backendChannels.internetRouteChanged, receive)
    return () => ipcRenderer.removeListener(backendChannels.internetRouteChanged, receive)
  },
  getDnsHealth: (id) => ipcRenderer.invoke(backendChannels.dnsHealth, id),
  getGatewayHealth: (id) => ipcRenderer.invoke(backendChannels.gatewayHealth, id),
  startMonitoring: (sessionId, ids) =>
    ipcRenderer.invoke(backendChannels.startMonitoring, sessionId, ids),
  stopMonitoring: () => ipcRenderer.invoke(backendChannels.stopMonitoring),
  onMonitoringUpdate(listener) {
    const receive = (_event: Electron.IpcRendererEvent, update: TrafficUpdate): void =>
      listener(update)
    ipcRenderer.on(backendChannels.monitoringUpdate, receive)
    return () => ipcRenderer.removeListener(backendChannels.monitoringUpdate, receive)
  },
  getNetworkInterfaces: () => ipcRenderer.invoke(backendChannels.interfaces),
  getInterfaceDetails: (id) => ipcRenderer.invoke(backendChannels.interfaceDetails, id),
  getSavedSelection: () => ipcRenderer.invoke(backendChannels.savedSelection),
  saveSelection: (ids) => ipcRenderer.invoke(backendChannels.saveSelection, ids),
  getRouteStatus: () => ipcRenderer.invoke(backendChannels.routeStatus),
  setPrimaryRoute: (id) => ipcRenderer.invoke(backendChannels.routeSetPrimary, id),
  restoreRoute: () => ipcRenderer.invoke(backendChannels.routeRestore),
  getBackendStatus: () => ipcRenderer.invoke(backendChannels.status),
  restartBackend: () => ipcRenderer.invoke(backendChannels.restart),
  onBackendStatusChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, status: BackendStatus): void =>
      listener(status)
    ipcRenderer.on(backendChannels.changed, receive)
    return () => ipcRenderer.removeListener(backendChannels.changed, receive)
  }
}

contextBridge.exposeInMainWorld('backend', backend)
