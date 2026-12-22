/**
 * Runs inside the test page and replaces the preload bridge. It never reaches Windows.
 *
 * Tests change `window.fixture` to describe the machine, and use:
 * - fixture.count(name): how many times a bridge method was called
 * - fixture.fail.add(name): make a method reject until it is removed
 * - fixture.hold(name): take the next call's answer now, but deliver it only on release(name)
 */
export function installMockBridge(overrides = {}) {
  const ids = ['lan', 'wifi']
  const calls = []
  const holds = new Map()
  const listeners = { backend: new Set(), traffic: new Set(), auto: new Set(), portal: new Set() }
  const emit = (kind, value) => {
    for (const listener of listeners[kind]) listener(value)
  }
  const subscribe = (kind) => (listener) => {
    listeners[kind].add(listener)
    return () => listeners[kind].delete(listener)
  }

  const fixture = {
    backendStatus: 'ready',
    selection: ids,
    /** Adapters besides the usual Wi-Fi and Ethernet; only the differing fields are needed. */
    extraAdapters: [],
    offline: [],
    rates: { lan: [4, 1], wifi: [4, 1] },
    pauseTraffic: false,
    /** Per-adapter changes to the normal probe answers, for example { wifi: { status: 'timeout' } }. */
    gateway: {},
    internet: {},
    captivePortal: {},
    // undefined means "checked just now"; null means the answer has no timestamp.
    healthCheckedAt: undefined,
    session: null,
    elapsed: 0,
    auto: {
      phase: 'off',
      reason: '',
      preferredId: null,
      backupId: null,
      targetId: null,
      winnerId: 'wifi',
      cooldownRemainingMs: 0,
      events: []
    },
    route: {
      available: true,
      winnerId: 'wifi',
      interfaces: ids.map((id, index) => ({
        id,
        index,
        metric: 10,
        automatic: false,
        routeMetric: 10,
        effective: 20
      })),
      pending: { present: false },
      autoPending: { present: false },
      lastResult: null
    },
    /** Result of the next manual route commands; only success codes change the route. */
    routeCode: 'SWITCHED',
    /** Replaces the status read after a route command, for example null when it is unreadable. */
    routeReadback: undefined,
    /** Makes opening Auto fail with this error, for example 'UAC_CANCELLED'. */
    autoStartError: '',
    failAutoStop: false,
    wifi: {
      ssid: 'Dorm',
      accessPoint: '12:34:56:78:9a:bc',
      dhcpDnsServers: ['192.0.2.1']
    },
    portal: { enabled: true, phase: 'active', profiles: [], history: [] },
    // undefined means "checked just now"; null means the Helper sent no timestamp.
    portalCheckedAt: undefined,
    evidenceOffsetMs: 0,
    hosts: { state: 'missing' },
    /** Result code for the next commands. Only 'OK' changes the fixture's state. */
    commandResult: 'OK',
    fail: new Set(),
    calls,
    count: (name) => calls.filter((call) => call.name === name).length,
    hold: (name) => holds.set(name, null),
    release: (name) => {
      const deliver = holds.get(name)
      if (!deliver) throw Error(`No held call for ${name}`)
      holds.delete(name)
      deliver()
    },
    setBackendStatus: (status) => {
      fixture.backendStatus = status
      emit('backend', status)
    },
    focusPortal: () => emit('portal'),
    /** Changes the route and Auto state together and announces it, as the main process does. */
    setRouting: ({ route = {}, auto = {} }) => {
      Object.assign(fixture.route, route)
      Object.assign(fixture.auto, auto)
      emit('auto', structuredClone(fixture.auto))
    },
    ...overrides
  }

  const now = () => Date.now()
  const isOffline = (id) => fixture.offline.includes(id)
  const healthTime = () =>
    fixture.healthCheckedAt === null ? undefined : (fixture.healthCheckedAt ?? now())
  const routeResult = (ok, code) => ({
    ok,
    code,
    status: fixture.routeReadback === undefined ? fixture.route : fixture.routeReadback
  })
  const stopAuto = () => {
    if (fixture.auto.phase === 'off') return fixture.auto
    fixture.setRouting(
      fixture.failAutoStop
        ? { auto: { phase: 'recovery', reason: 'RECOVERY_REQUIRED' } }
        : { route: { autoPending: { present: false } }, auto: { phase: 'off', reason: '' } }
    )
    return fixture.auto
  }
  const command = (apply) => () => {
    if (fixture.commandResult === 'OK') apply()
    return fixture.commandResult
  }
  const probe = (interfaceId, sample) => ({
    sessionId: fixture.session,
    scope: 'per_interface',
    endpoint: 'fixture',
    routeEpoch: 1,
    samples: [{ interfaceId, reason: 'fixture', checkedAt: healthTime(), ...sample }]
  })

  let trafficTimer
  const methods = {
    getBackendStatus: () => fixture.backendStatus,
    restartBackend: () => {
      if (fixture.auto.phase !== 'off') throw Error('AUTO_SESSION_ACTIVE')
      clearInterval(trafficTimer)
      fixture.session = null
      fixture.setBackendStatus('starting')
      fixture.setBackendStatus('ready')
    },
    getSavedSelection: () => fixture.selection,
    saveSelection: (next) => {
      fixture.selection = next
    },
    getNetworkInterfaces: () => [
      ...ids.map((id) => ({
        id,
        name: id === 'lan' ? 'Ethernet' : 'Wi-Fi',
        description: 'Fixture adapter',
        type: id === 'lan' ? 'ethernet' : 'wifi',
        isPhysical: true,
        status: isOffline(id) ? 'disconnected' : 'connected',
        ipv4: '192.0.2.2',
        gateway: '192.0.2.1',
        dns: ['192.0.2.1']
      })),
      ...fixture.extraAdapters.map((adapter) => ({
        name: adapter.id,
        description: 'Extra adapter',
        type: 'other',
        isPhysical: true,
        status: 'connected',
        ipv4: null,
        gateway: null,
        dns: [],
        ...adapter
      }))
    ],
    startMonitoring: (sessionId) => {
      fixture.session = sessionId
      fixture.elapsed = 0
      trafficTimer = setInterval(() => {
        if (fixture.pauseTraffic) return
        fixture.elapsed += 1000
        emit('traffic', {
          sessionId,
          elapsedMs: fixture.elapsed,
          samples: ids.map((interfaceId) => ({
            interfaceId,
            state: isOffline(interfaceId) ? 'offline' : 'live',
            downloadMbps: isOffline(interfaceId) ? null : fixture.rates[interfaceId][0],
            uploadMbps: isOffline(interfaceId) ? null : fixture.rates[interfaceId][1]
          }))
        })
      }, 1000)
    },
    stopMonitoring: () => {
      if (stopAuto().phase !== 'off') throw Error('RECOVERY_REQUIRED')
      clearInterval(trafficTimer)
      fixture.session = null
    },
    getGatewayHealth: (interfaceId) => ({
      interfaceId,
      sourceIp: '192.0.2.2',
      gateway: '192.0.2.1',
      status: isOffline(interfaceId) ? 'disconnected' : 'reachable',
      latencyMs: 1,
      checkedAt: healthTime(),
      errorCode: null,
      ...fixture.gateway[interfaceId]
    }),
    getDnsHealth: (interfaceId) => ({
      interfaceId,
      sourceIp: '192.0.2.2',
      server: '192.0.2.1',
      probeName: 'example.com',
      status: isOffline(interfaceId) ? 'disconnected' : 'reachable',
      latencyMs: 1,
      checkedAt: healthTime(),
      responseCode: 0
    }),
    getInternetHealth: (_sessionId, id) =>
      probe(id, {
        status: isOffline(id) ? 'disconnected' : 'ok',
        classification: isOffline(id) ? 'local_error' : 'success',
        httpsLatencyMs: 20,
        ...fixture.internet[id]
      }),
    getCaptivePortal: (_sessionId, id) =>
      probe(id, {
        status: isOffline(id) ? 'disconnected' : 'not_detected',
        httpStatus: 200,
        ...fixture.captivePortal[id]
      }),
    getRouteStatus: () => fixture.route,
    getAutoFailoverStatus: () => fixture.auto,
    setPrimaryRoute: (id) => {
      const ok = fixture.routeCode === 'SWITCHED'
      if (ok)
        Object.assign(fixture.route, {
          winnerId: id,
          pending: { present: true, valid: true, differsFromCurrent: true, target: id }
        })
      return routeResult(ok, fixture.routeCode)
    },
    restoreRoute: () => {
      Object.assign(fixture.route, { winnerId: 'wifi', pending: { present: false } })
      return routeResult(true, 'RESTORED')
    },
    startAutoFailover: (pair) => {
      if (fixture.autoStartError) throw Error(fixture.autoStartError)
      fixture.setRouting({
        route: { autoPending: { present: true, valid: true } },
        auto: { ...pair, phase: 'arming', reason: 'AWAITING_HEALTH' }
      })
      return fixture.auto
    },
    stopAutoFailover: stopAuto,
    recoverAutoFailover: () => {
      fixture.setRouting({
        route: { autoPending: { present: false } },
        auto: { phase: 'off', reason: '' }
      })
      return routeResult(true, 'RESTORED')
    },
    getPortalDnsStatus: () => ({
      ...fixture.portal,
      checkedAt: fixture.portalCheckedAt === null ? undefined : (fixture.portalCheckedAt ?? now())
    }),
    observePortalDns: () => fixture.wifi,
    inspectPortalDns: () => ({
      ssid: fixture.wifi.ssid,
      accessPoint: fixture.wifi.accessPoint,
      suggestedHostname: 'suggestion.example',
      portal: 'login_required',
      dns: 'unknown',
      checkedHostname: null,
      checkedAt: now() + fixture.evidenceOffsetMs
    }),
    configurePortalDns: (profile) =>
      command(() => {
        const others = fixture.portal.profiles.filter(
          (item) => item.interfaceId !== profile.interfaceId || item.ssid !== profile.ssid
        )
        fixture.portal.profiles = [...others, { ...profile, phase: 'active' }]
      })(),
    deletePortalDns: (profile) =>
      command(() => {
        fixture.portal.profiles = fixture.portal.profiles.filter(
          (item) => item.interfaceId !== profile.interfaceId || item.ssid !== profile.ssid
        )
      })(),
    enablePortalDns: command(() =>
      Object.assign(fixture.portal, { enabled: true, phase: 'active' })
    ),
    disablePortalDns: command(() =>
      Object.assign(fixture.portal, { enabled: false, phase: 'off' })
    ),
    recoverPortalDns: command(() =>
      Object.assign(fixture.portal, { enabled: false, phase: 'off' })
    ),
    getPortalHostsStatus: () => fixture.hosts,
    startPortalHostsMigration: command(() => {
      fixture.hosts = { state: 'awaiting-login' }
    }),
    confirmPortalHostsMigration: command(() => {
      fixture.hosts = { state: 'completed' }
    }),
    rollbackPortalHostsMigration: command(() => {
      fixture.hosts = { state: 'rolled-back', candidate: 'login.example' }
    })
  }

  window.fixture = fixture
  window.backend = {
    onBackendStatusChanged: subscribe('backend'),
    onMonitoringUpdate: subscribe('traffic'),
    onInternetRouteChanged: () => () => {},
    onAutoFailoverChanged: subscribe('auto'),
    onPortalDnsFocus: subscribe('portal')
  }
  for (const [name, method] of Object.entries(methods)) {
    window.backend[name] = async (...args) => {
      calls.push({ name, args: structuredClone(args) })
      if (fixture.fail.has(name)) throw Error(`${name} failed in the fixture`)
      // IPC copies its values, so later fixture changes must not leak into an earlier answer.
      const answer = structuredClone(method(...args))
      if (holds.get(name) === null) await new Promise((resolve) => holds.set(name, resolve))
      return answer
    }
  }
}
