import { useEffect, useId, useRef, useState, type JSX } from 'react'
import { EthernetPort, Wifi } from 'lucide-react'
import type { NetworkInterface } from '../../../shared/backend'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { Label } from './ui/label'
import { Select, SelectOption } from './ui/select'
import { RadioGroup, RadioGroupItem } from './ui/radio-group'
import { suggestedPair, type DetailLevel, type UiPreferences } from '../lib/ui-preferences'

export function DetailChoice({
  value,
  onChange
}: {
  value: DetailLevel
  onChange: (value: DetailLevel) => void
}): JSX.Element {
  const id = useId()
  return (
    <RadioGroup
      aria-label="รายละเอียดบนหน้าภาพรวม"
      value={value}
      onValueChange={(choice) => onChange(choice === 'detailed' ? 'detailed' : 'summary')}
      className="my-[18px] grid gap-[9px]"
    >
      {(
        [
          ['summary', 'แบบสรุป', 'ดูสถานะและ traffic ที่สำคัญก่อน'],
          ['detailed', 'แบบละเอียด', 'เพิ่ม latency และ packet loss บนการ์ด']
        ] as const
      ).map(([choice, title, description]) => (
        <div key={choice} className="relative">
          <RadioGroupItem
            id={`${id}-${choice}`}
            value={choice}
            aria-labelledby={`${id}-${choice}-title`}
            className="!absolute left-3 top-3"
          />
          <Label
            htmlFor={`${id}-${choice}`}
            className="grid cursor-pointer rounded-[10px] border border-[var(--line)] bg-[var(--raised)] p-3 pl-9 text-xs leading-[normal] text-[var(--ink-3)]"
          >
            <strong id={`${id}-${choice}-title`} className="text-[var(--ink)]">
              {title}
            </strong>
            {description}
          </Label>
        </div>
      ))}
    </RadioGroup>
  )
}

export function PairChoice({
  preferences,
  adapters,
  onChange,
  settings = false
}: {
  preferences: UiPreferences
  adapters: NetworkInterface[]
  onChange: (value: UiPreferences) => void
  settings?: boolean
}): JSX.Element {
  const id = useId()
  return (
    <>
      <div className={settings ? '' : 'my-5 grid gap-3 min-[540px]:grid-cols-2'}>
        {(['wifi', 'ethernet'] as const).map((type) => {
          const key = type === 'wifi' ? 'wifiId' : 'ethernetId'
          const value = preferences[key] ?? ''
          const choices = adapters.filter((a) => a.isPhysical && a.type === type)
          const name = type === 'wifi' ? 'Wi-Fi' : 'Ethernet'
          const Icon = type === 'wifi' ? Wifi : EthernetPort
          const noAvailableCard = choices.length === 0 && !value
          const selectId = `${id}-${type}`
          const select = (
            <Select
              id={selectId}
              aria-label={settings ? `${name} คู่หลัก` : `${name} บนหน้าภาพรวม`}
              className={settings ? 'border-[var(--line)] bg-[var(--raised)]' : undefined}
              disabled={!settings && noAvailableCard}
              value={value}
              onValueChange={(next) => onChange({ ...preferences, [key]: next || null })}
            >
              <SelectOption value="">ยังไม่เลือก</SelectOption>
              {value && !choices.some((a) => a.id === value) && (
                <SelectOption value={value}>ไม่พบการ์ดที่เคยเลือก</SelectOption>
              )}
              {choices.map((item) => (
                <SelectOption value={item.id} key={item.id}>
                  {item.name}
                  {item.status !== 'connected' ? ' (ไม่ได้เชื่อมต่อ)' : ''}
                </SelectOption>
              ))}
            </Select>
          )

          if (settings) {
            return (
              <div
                key={type}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] py-4"
              >
                <Label htmlFor={selectId}>
                  {name}
                  <small className="mt-1 block text-xs leading-[normal] text-[var(--ink-3)]">
                    adapter สำหรับการ์ด {name}
                  </small>
                </Label>
                {select}
              </div>
            )
          }

          return (
            <Card
              key={type}
              className="grid content-start gap-3 !rounded-xl !bg-[var(--raised)] p-4 !shadow-none"
            >
              <span className="grid size-8 place-items-center rounded-lg bg-[var(--tint)] text-[var(--brand)]">
                <Icon aria-hidden className="size-[18px]" />
              </span>
              <Label htmlFor={selectId} className="text-base font-bold">
                {name}
              </Label>
              {noAvailableCard && (
                <small className="text-xs text-[var(--ink-3)]">ไม่พบการ์ดประเภทนี้</small>
              )}
              {select}
            </Card>
          )
        })}
      </div>
      <p className="mt-3 text-xs leading-[1.7] text-[var(--ink-3)]">
        {settings
          ? 'คู่นี้ใช้แสดงผลเท่านั้น ไม่เริ่มติดตามหรือเปลี่ยนเส้นทาง การเลือกการ์ดที่ติดตามทำได้ในหน้าวินิจฉัย'
          : 'คู่นี้ใช้จัดหน้าภาพรวม เปลี่ยนภายหลังได้ในตั้งค่า'}
      </p>
    </>
  )
}

export function Onboarding({
  preferences,
  adapters,
  unavailable,
  onFinish
}: {
  preferences: UiPreferences
  adapters: NetworkInterface[]
  unavailable: boolean
  onFinish: (value: UiPreferences) => void
}): JSX.Element {
  const [draft, setDraft] = useState(preferences)
  const [step, setStep] = useState<1 | 2>(1)
  const [pairChosen, setPairChosen] = useState(false)
  const visibleDraft =
    pairChosen || preferences.completed ? draft : { ...draft, ...suggestedPair(adapters) }
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [step])
  function next(detail = draft.detail): void {
    setDraft({ ...draft, detail })
    setStep(2)
  }
  return (
    <Dialog open>
      <DialogContent
        showClose={false}
        className={
          step === 1
            ? 'max-w-[470px] rounded-[18px] p-[26px]'
            : 'max-w-[640px] rounded-[18px] p-[18px] min-[540px]:p-[26px]'
        }
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          heading.current?.focus()
        }}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <p className="eyebrow">ขั้นตอน {step} / 2</p>
        {step === 1 ? (
          <>
            <DialogTitle asChild>
              <h1
                id="onboarding-heading"
                ref={heading}
                tabIndex={-1}
                className="mb-[14px] mt-3 !text-[21px] !leading-[normal] font-bold focus-visible:!outline-none"
              >
                อยากดูข้อมูลแบบไหน?
              </h1>
            </DialogTitle>
            <DialogDescription className="muted leading-[1.7]">
              เลือกระดับรายละเอียดบนหน้าภาพรวม เปลี่ยนภายหลังในตั้งค่าได้
            </DialogDescription>
            <DetailChoice
              value={draft.detail}
              onChange={(detail) => setDraft({ ...draft, detail })}
            />
            <div className="flex justify-end gap-2.5">
              <Button
                variant="secondary"
                onClick={() => onFinish({ ...visibleDraft, detail: 'summary', completed: true })}
              >
                ข้ามการตั้งค่า
              </Button>
              <Button onClick={() => next()}>ถัดไป</Button>
            </div>
          </>
        ) : (
          <>
            <DialogTitle asChild>
              <h1
                id="onboarding-heading"
                ref={heading}
                tabIndex={-1}
                className="mb-[14px] mt-3 !text-[21px] !leading-[normal] font-bold focus-visible:!outline-none"
              >
                เลือกคู่เครือข่าย
              </h1>
            </DialogTitle>
            <DialogDescription className="muted leading-[1.7]">
              เลือกการ์ดที่อยากเห็นบนหน้าภาพรวม จะเลือกแค่เส้นเดียวก็ได้
            </DialogDescription>
            {unavailable && (
              <p role="status">ยังอ่านรายการการ์ดไม่ได้ ข้ามและเลือกภายหลังในตั้งค่าได้</p>
            )}
            <PairChoice
              preferences={visibleDraft}
              adapters={adapters}
              onChange={(next) => {
                setPairChosen(true)
                setDraft(next)
              }}
            />
            <div className="mt-3 flex flex-wrap justify-end gap-2.5">
              <Button variant="secondary" onClick={() => setStep(1)}>
                ย้อนกลับ
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  onFinish({
                    ...visibleDraft,
                    wifiId: preferences.wifiId,
                    ethernetId: preferences.ethernetId,
                    completed: true
                  })
                }
              >
                ไว้ทีหลัง
              </Button>
              <Button onClick={() => onFinish({ ...visibleDraft, completed: true })}>
                เริ่มใช้งาน
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
