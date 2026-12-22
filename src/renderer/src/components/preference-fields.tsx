import { useId, type JSX } from 'react'
import type { NetworkInterface } from '../../../shared/backend'
import type { DetailLevel, UiPreferences } from '../lib/ui-preferences'
import { RadioGroup, RadioGroupItem } from './ui/radio-group'
import { Select, SelectOption } from './ui/select'

const DETAIL_CHOICES = [
  { value: 'summary', title: 'แบบสรุป', description: 'ดูสถานะและความเร็วที่สำคัญ' },
  {
    value: 'detailed',
    title: 'แบบละเอียด',
    description: 'เพิ่มเวลาตอบสนอง HTTPS และ Packet loss ในแต่ละเส้น'
  }
] as const

export function DetailField({
  value,
  onChange
}: {
  value: DetailLevel
  onChange: (value: DetailLevel) => void
}): JSX.Element {
  const id = useId()
  return (
    <RadioGroup
      aria-label="รายละเอียดบนหน้าหลัก"
      value={value}
      onValueChange={(next) => onChange(next === 'detailed' ? 'detailed' : 'summary')}
      className="grid gap-2"
    >
      {DETAIL_CHOICES.map((choice) => (
        <label
          key={choice.value}
          className="flex items-start gap-3 rounded-control border border-line bg-surface-subtle p-3"
        >
          <RadioGroupItem
            value={choice.value}
            aria-labelledby={`${id}-${choice.value}`}
            aria-describedby={`${id}-${choice.value}-description`}
          />
          <span>
            <span id={`${id}-${choice.value}`} className="block font-semibold">
              {choice.title}
            </span>
            <span id={`${id}-${choice.value}-description`} className="text-ink-2">
              {choice.description}
            </span>
          </span>
        </label>
      ))}
    </RadioGroup>
  )
}

// Radix Select reserves the empty string, so "no card" needs its own value.
const NO_CARD = 'none'

/** Chooses only what the home page shows. It never starts monitoring or changes a route. */
export function PairFields({
  preferences,
  adapters,
  onChange
}: {
  preferences: UiPreferences
  adapters: readonly NetworkInterface[]
  onChange: (preferences: UiPreferences) => void
}): JSX.Element {
  const id = useId()
  return (
    <div className="grid gap-3 min-[640px]:grid-cols-2">
      {(['wifi', 'ethernet'] as const).map((type) => {
        const key = type === 'wifi' ? 'wifiId' : 'ethernetId'
        const value = preferences[key]
        const choices = adapters.filter((adapter) => adapter.isPhysical && adapter.type === type)
        const labelId = `${id}-${type}`
        return (
          <div key={type} className="grid content-start gap-1">
            <span id={labelId}>{type === 'wifi' ? 'Wi-Fi' : 'Ethernet'} บนหน้าหลัก</span>
            <Select
              aria-labelledby={labelId}
              data-value={value ?? NO_CARD}
              placeholder="ยังไม่เลือก"
              value={value ?? NO_CARD}
              onValueChange={(next) =>
                onChange({ ...preferences, [key]: next === NO_CARD ? null : next })
              }
            >
              <SelectOption value={NO_CARD}>ยังไม่เลือก</SelectOption>
              {value && !choices.some((adapter) => adapter.id === value) && (
                <SelectOption value={value}>ไม่พบการ์ดที่เคยเลือก</SelectOption>
              )}
              {choices.map((adapter) => (
                <SelectOption key={adapter.id} value={adapter.id}>
                  {adapter.name}
                  {adapter.status !== 'connected' && ' (ไม่ได้เชื่อมต่อ)'}
                </SelectOption>
              ))}
            </Select>
          </div>
        )
      })}
    </div>
  )
}
