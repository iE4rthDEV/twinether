import { useEffect, useRef, useState, type JSX } from 'react'
import type { NetworkInterface } from '../../../shared/backend'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { suggestedPair, type DetailLevel, type UiPreferences } from '../lib/ui-preferences'

export function DetailChoice({
  value,
  onChange
}: {
  value: DetailLevel
  onChange: (value: DetailLevel) => void
}): JSX.Element {
  return (
    <fieldset className="my-[18px] grid gap-[9px]">
      <legend className="sr-only">รายละเอียดบนหน้าภาพรวม</legend>
      {(
        [
          ['summary', 'แบบสรุป', 'ดูสถานะและ traffic ที่สำคัญก่อน'],
          ['detailed', 'แบบละเอียด', 'เพิ่ม latency และ packet loss บนการ์ด']
        ] as const
      ).map(([choice, title, description]) => (
        <label
          key={choice}
          className="flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-[var(--line)] bg-[var(--raised)] p-3"
        >
          <input
            type="radio"
            name="detail-level"
            aria-label={title}
            checked={value === choice}
            onChange={() => onChange(choice)}
          />
          <span className="grid text-xs leading-[normal] text-[var(--ink-3)]">
            <strong className="text-[var(--ink)]">{title}</strong>
            {description}
          </span>
        </label>
      ))}
    </fieldset>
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
  return (
    <>
      <div className={settings ? '' : 'my-[18px] grid gap-[9px]'}>
        {(['wifi', 'ethernet'] as const).map((type) => {
          const key = type === 'wifi' ? 'wifiId' : 'ethernetId'
          const value = preferences[key] ?? ''
          const choices = adapters.filter((a) => a.isPhysical && a.type === type)
          return (
            <label
              key={type}
              className={
                settings
                  ? 'flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] py-4'
                  : 'flex flex-wrap items-center gap-3'
              }
            >
              <span>
                {settings
                  ? type === 'wifi'
                    ? 'Wi-Fi'
                    : 'Ethernet'
                  : type === 'wifi'
                    ? 'Wi-Fi'
                    : 'Ethernet'}
                {settings && (
                  <small className="mt-1 block text-xs leading-[normal] text-[var(--ink-3)]">
                    adapter สำหรับการ์ด {type === 'wifi' ? 'Wi-Fi' : 'Ethernet'}
                  </small>
                )}
              </span>
              <select
                aria-label={
                  settings
                    ? `${type === 'wifi' ? 'Wi-Fi' : 'Ethernet'} คู่หลัก`
                    : `${type === 'wifi' ? 'Wi-Fi' : 'Ethernet'} บนหน้าภาพรวม`
                }
                className={
                  settings
                    ? 'max-w-full rounded-lg border border-[var(--line)] bg-[var(--raised)] px-3 py-2 text-sm'
                    : 'max-w-full appearance-auto rounded-[2px] border border-[#767676] bg-[Field] px-[2px] py-0 text-sm leading-[normal] text-[FieldText]'
                }
                value={value}
                onChange={(event) =>
                  onChange({ ...preferences, [key]: event.target.value || null })
                }
              >
                <option value="">ยังไม่เลือก</option>
                {value && !choices.some((a) => a.id === value) && (
                  <option value={value}>ไม่พบการ์ดที่เคยเลือก</option>
                )}
                {choices.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                    {item.status !== 'connected' ? ' (ไม่ได้เชื่อมต่อ)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )
        })}
      </div>
      <p className="mt-3 text-xs leading-[1.7] text-[var(--ink-3)]">
        {settings
          ? 'คู่นี้ใช้แสดงผลเท่านั้น ไม่เริ่มติดตามหรือเปลี่ยนเส้นทาง การเลือกการ์ดที่ติดตามทำได้ในหน้าวินิจฉัย'
          : 'การเลือกคู่นี้ไม่เปลี่ยน route'}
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
        className="max-w-[470px] rounded-[18px] p-[26px]"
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
              เลือก Wi-Fi และ Ethernet ที่อยากดูคู่กัน เปลี่ยนภายหลังได้ในตั้งค่า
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
