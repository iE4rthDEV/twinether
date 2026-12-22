import { useEffect, useRef, useState } from 'react'
import type { PortalDnsProfile, PortalDnsStatus } from '../../../shared/portal-dns'
import { hostsActionText } from '../lib/portal-dns'

const REFRESH_MS = 15_000

export interface HostsInfo {
  state: string
  candidate?: string
}

export interface PortalHostsState {
  info: HostsInfo | undefined
  busy: boolean
  message: string
  /** The one active network that matches the hosts entry; undefined when it is unclear. */
  profile: (PortalDnsProfile & { phase: string }) | undefined
  start: () => Promise<void>
  confirmLogin: () => Promise<void>
  rollback: () => Promise<void>
}

/** Moves the temporary hosts entry to a Portal DNS rule. Leaving the page never rolls it back. */
export function usePortalHosts({
  status,
  canStart,
  disabled,
  onBusyChange
}: {
  status: PortalDnsStatus | undefined
  canStart: boolean
  disabled: boolean
  /** Lets the app block navigation while a hosts command is running. */
  onBusyChange: (busy: boolean) => void
}): PortalHostsState {
  const [info, setInfo] = useState<HostsInfo>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const revision = useRef(0)
  const changingStatus = useRef(false)

  useEffect(() => {
    let mounted = true
    const read = (): void => {
      if (changingStatus.current) return
      const requestedAt = ++revision.current
      void window.backend
        .getPortalHostsStatus()
        .then((next) => {
          if (mounted && revision.current === requestedAt) setInfo(next)
        })
        .catch(() => {
          if (mounted && revision.current === requestedAt) setInfo({ state: 'unavailable' })
        })
    }
    read()
    const timer = setInterval(read, REFRESH_MS)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [])

  const matches =
    status?.profiles?.filter(
      (item) => item.hostname === info?.candidate && item.phase === 'active'
    ) ?? []
  const profile = matches.length === 1 ? matches[0] : undefined

  async function run(action: () => Promise<string>): Promise<void> {
    if (changingStatus.current || disabled) return
    revision.current++
    changingStatus.current = true
    setBusy(true)
    onBusyChange(true)
    setMessage('')
    try {
      const result = await action()
      setInfo(await window.backend.getPortalHostsStatus())
      setMessage(hostsActionText(result))
    } catch {
      setInfo({ state: 'unavailable' })
      setMessage('อ่านผลการย้ายไม่ได้ กรุณาตรวจสถานะอีกครั้ง')
    } finally {
      // Discard polls started before or during the command; only a fresh read may update it.
      revision.current++
      changingStatus.current = false
      setBusy(false)
      onBusyChange(false)
    }
  }

  return {
    info,
    busy,
    message,
    profile,
    start: async () => {
      if (!canStart || !profile) return
      await run(() => window.backend.startPortalHostsMigration(profile))
    },
    confirmLogin: () => run(() => window.backend.confirmPortalHostsMigration()),
    rollback: () => run(() => window.backend.rollbackPortalHostsMigration())
  }
}
