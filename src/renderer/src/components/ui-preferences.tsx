import { useEffect, useRef, useState, type JSX } from 'react'
import type { NetworkInterface } from '../../../shared/backend'
import { Button } from './ui/button'
import { suggestedPair, type DetailLevel, type UiPreferences } from '../lib/ui-preferences'

export function DetailChoice({
  value,
  onChange
}: {
  value: DetailLevel
  onChange: (value: DetailLevel) => void
}): JSX.Element {
  return (
    <fieldset className="preference-fieldset">
      <legend>รายละเอียดบนหน้าภาพรวม</legend>
      <label>
        <input
          type="radio"
          name="detail-level"
          checked={value === 'summary'}
          onChange={() => onChange('summary')}
        />{' '}
        แบบสรุป
      </label>
      <label>
        <input
          type="radio"
          name="detail-level"
          checked={value === 'detailed'}
          onChange={() => onChange('detailed')}
        />{' '}
        แบบละเอียด
      </label>
      <p className="muted small">แบบละเอียดเพิ่มข้อมูล latency และ packet loss บนการ์ดเดิม</p>
    </fieldset>
  )
}

export function PairChoice({
  preferences,
  adapters,
  onChange
}: {
  preferences: UiPreferences
  adapters: NetworkInterface[]
  onChange: (value: UiPreferences) => void
}): JSX.Element {
  return (
    <div className="preference-pair">
      {(['wifi', 'ethernet'] as const).map((type) => {
        const key = type === 'wifi' ? 'wifiId' : 'ethernetId'
        const value = preferences[key] ?? ''
        const choices = adapters.filter((a) => a.isPhysical && a.type === type)
        return (
          <label key={type}>
            {type === 'wifi' ? 'Wi-Fi บนหน้าภาพรวม' : 'Ethernet บนหน้าภาพรวม'}
            <select
              value={value}
              onChange={(event) => onChange({ ...preferences, [key]: event.target.value || null })}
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
      <p className="muted small">
        คู่นี้ใช้แสดงผลเท่านั้น ไม่เริ่มติดตามหรือเปลี่ยนเส้นทาง
        การเลือกการ์ดที่ติดตามทำได้ในหน้าวินิจฉัย
      </p>
    </div>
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
  const visibleDraft = pairChosen ? draft : { ...draft, ...suggestedPair(adapters) }
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [step])
  function next(detail = draft.detail): void {
    setDraft({ ...draft, detail })
    setStep(2)
  }
  return (
    <div className="onboarding-overlay">
      <section
        className="onboarding-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-heading"
      >
        <p className="eyebrow">เริ่มต้นใช้งาน · ขั้นตอน {step} จาก 2</p>
        {step === 1 ? (
          <>
            <h1 id="onboarding-heading" ref={heading} tabIndex={-1}>
              เลือกรูปแบบการแสดงผล
            </h1>
            <p className="muted">เลือกแบบที่อ่านสบาย เปลี่ยนภายหลังได้ในตั้งค่า</p>
            <DetailChoice
              value={draft.detail}
              onChange={(detail) => setDraft({ ...draft, detail })}
            />
            <div className="onboarding-actions">
              <Button onClick={() => next()}>ถัดไป</Button>
              <Button variant="ghost" onClick={() => next('summary')}>
                ข้ามขั้นตอนนี้
              </Button>
            </div>
          </>
        ) : (
          <>
            <h1 id="onboarding-heading" ref={heading} tabIndex={-1}>
              เลือกคู่เครือข่าย
            </h1>
            <p className="muted">แอปแนะนำการ์ดจากข้อมูล Windows เลือกใหม่หรือข้ามได้</p>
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
            <div className="onboarding-actions">
              <Button onClick={() => onFinish({ ...visibleDraft, completed: true })}>
                เริ่มใช้งาน
              </Button>
              <Button variant="secondary" onClick={() => setStep(1)}>
                ย้อนกลับ
              </Button>
              <Button
                variant="ghost"
                onClick={() =>
                  onFinish({ ...draft, wifiId: null, ethernetId: null, completed: true })
                }
              >
                ข้ามการเลือกคู่
              </Button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
