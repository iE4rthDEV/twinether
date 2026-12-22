import { useId, useRef, useState, type JSX } from 'react'
import * as Collapsible from '@radix-ui/react-collapsible'
import { ChevronDown } from 'lucide-react'
import { autoReasonText } from '../../../shared/auto-messages'
import { useWorkspace } from '../hooks/workspace-context'
import { AUTO_PHASE_TEXT, autoCandidates, autoStartBlock } from '../lib/routing-rules'
import { ConfirmDialog } from './confirm-dialog'
import { Button } from './ui/button'
import { Panel, PanelTitle } from './ui/panel'
import { Select, SelectOption } from './ui/select'

export function AutoFailoverPanel({ backendReady }: { backendReady: boolean }): JSX.Element {
  const headingId = useId()
  const fieldId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const openRef = useRef<HTMLButtonElement>(null)
  const { auto, route, effectiveAdapters, monitor } = useWorkspace()
  const [expanded, setExpanded] = useState(false)
  const [preferredId, setPreferredId] = useState('')
  const [backupId, setBackupId] = useState('')
  const [confirming, setConfirming] = useState(false)
  // A confirmation is for the state it was opened in, so it never comes back by itself.
  if (confirming && (auto.locked || !backendReady)) setConfirming(false)

  const { status } = auto
  const isOff = auto.available && status.phase === 'off'
  const isRunning = auto.available && status.phase !== 'off' && status.phase !== 'recovery'
  const name = (id: string | null): string =>
    effectiveAdapters.find((adapter) => adapter.id === id)?.name ?? 'ยังไม่ทราบ'
  const candidates = autoCandidates(effectiveAdapters, route.status)
  const startBlock = autoStartBlock({
    route: route.status,
    auto,
    preferredId,
    backupId,
    candidateIds: candidates.map((adapter) => adapter.id),
    monitoredIds: backendReady ? monitor.monitoredIds : []
  })
  const pairText =
    status.phase !== 'off' && status.preferredId && status.backupId
      ? `เส้นหลัก ${name(status.preferredId)} · เส้นสำรอง ${name(status.backupId)}`
      : null

  const picker = (
    label: string,
    value: string,
    onChange: (id: string) => void,
    otherId: string
  ): JSX.Element => {
    const labelId = `${fieldId}-${label}`
    return (
      <div className="grid gap-1">
        <span id={labelId}>{label}</span>
        <Select
          aria-labelledby={labelId}
          placeholder="เลือกการ์ด"
          // A card that disappeared is no longer a valid choice.
          value={candidates.some((adapter) => adapter.id === value) ? value : ''}
          onValueChange={onChange}
          disabled={auto.busy}
        >
          {candidates.map((adapter) => (
            <SelectOption key={adapter.id} value={adapter.id} disabled={adapter.id === otherId}>
              {adapter.name}
            </SelectOption>
          ))}
        </Select>
      </div>
    )
  }

  return (
    <Panel aria-labelledby={headingId}>
      <Collapsible.Root open={expanded} onOpenChange={setExpanded} className="grid gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <PanelTitle id={headingId} ref={headingRef}>
              สลับอัตโนมัติ (Auto Failover)
            </PanelTitle>
            <div role="status">
              <p>
                {auto.available ? AUTO_PHASE_TEXT[status.phase] : 'อ่านสถานะสลับอัตโนมัติไม่ได้'}
                {pairText && ` · ${pairText}`}
              </p>
              {/* The phase already says that values are being restored. */}
              {auto.available && status.reason && status.phase !== 'stopping' && (
                <p className="text-ink-2">{autoReasonText(status.reason)}</p>
              )}
            </div>
            {isRunning && status.cooldownRemainingMs > 0 && (
              <p className="text-ink-2">
                รอก่อนสลับอีกครั้ง {Math.ceil(status.cooldownRemainingMs / 1000)} วินาที
              </p>
            )}
          </div>
          {/* Stopping never depends on the Agent or on opening the details. */}
          {isRunning && (
            <Button
              disabled={auto.busy || status.phase === 'stopping'}
              onClick={() => {
                headingRef.current?.focus()
                void auto.stop()
              }}
            >
              หยุดและคืนค่าเดิม
            </Button>
          )}
          <Collapsible.Trigger asChild>
            <Button className="group">
              {expanded ? 'ซ่อนรายละเอียด' : 'ดูรายละเอียด'}
              <ChevronDown
                aria-hidden
                className="size-4 transition-transform duration-120 group-data-[state=open]:rotate-180"
              />
            </Button>
          </Collapsible.Trigger>
        </div>
        {auto.error && (
          <p role="alert" className="text-danger">
            {auto.error}
          </p>
        )}
        <Collapsible.Content className="grid gap-3 border-t border-line pt-3">
          <p className="text-ink-2">
            เมื่อเส้นหลักตรวจไม่ผ่านตามเงื่อนไข TwinEther จะสลับไปเส้นสำรอง
            และกลับมาเมื่อเส้นหลักปกติต่อเนื่อง
          </p>
          {isOff && (
            <>
              <div className="grid gap-3 min-[640px]:grid-cols-2">
                {picker('เส้นหลักที่ต้องการ', preferredId, setPreferredId, backupId)}
                {picker('เส้นสำรอง', backupId, setBackupId, preferredId)}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  ref={openRef}
                  variant="primary"
                  disabled={startBlock !== null || auto.busy}
                  onClick={() => setConfirming(true)}
                >
                  เปิดสลับอัตโนมัติ
                </Button>
                {startBlock && (
                  <p role="status" className="text-ink-2">
                    {startBlock}
                  </p>
                )}
              </div>
            </>
          )}
          {isRunning && <p>หยุดสลับอัตโนมัติก่อน จึงเปลี่ยนคู่ได้</p>}
        </Collapsible.Content>
      </Collapsible.Root>
      <ConfirmDialog
        open={confirming}
        title="เปิดสลับอัตโนมัติ"
        description={`ใช้ ${name(preferredId)} เป็นเส้นหลัก และ ${name(backupId)} เป็นเส้นสำรอง`}
        effects={[
          'Windows จะขอสิทธิ์ Administrator (UAC) หนึ่งครั้ง โปรแกรมช่วยถือสิทธิ์นี้เฉพาะช่วงที่เปิดโหมด',
          'TwinEther จะปรับ Metric ของการ์ดในคู่เพื่อสลับเส้น',
          'Connection เดิมไม่ย้ายเส้น ถ้าเส้นเดิมเสีย แอปนั้นต้องเชื่อมต่อใหม่',
          'เมื่อหยุดโหมดหรือแอปขาดการเชื่อมต่อ ระบบคืน Metric เดิม ซึ่งอาจกลับไปเส้นที่ยังเสีย'
        ]}
        blocked={startBlock}
        confirmLabel="ยืนยันและขอสิทธิ์"
        onConfirm={() => void auto.start(preferredId, backupId)}
        onClose={() => setConfirming(false)}
        openerRef={openRef}
        doneRef={headingRef}
      />
    </Panel>
  )
}
