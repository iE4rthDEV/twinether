import { useId, type JSX } from 'react'
import type { NetworkInterface } from '../../../shared/backend'
import { DetailField, PairFields } from '../components/preference-fields'
import { Button } from '../components/ui/button'
import { Checkbox } from '../components/ui/checkbox'
import { Disclosure } from '../components/ui/disclosure'
import { Panel, PanelTitle } from '../components/ui/panel'
import { Select, SelectOption } from '../components/ui/select'
import { useWorkspace } from '../hooks/workspace-context'
import type { Theme } from '../lib/theme'
import type { UiPreferences } from '../lib/ui-preferences'

export function SettingsPage({
  backendReady,
  preferences,
  onPreferencesChange,
  theme,
  onThemeChange,
  onShowOnboarding
}: {
  backendReady: boolean
  preferences: UiPreferences
  onPreferencesChange: (preferences: UiPreferences) => void
  theme: Theme
  onThemeChange: (theme: Theme) => void
  onShowOnboarding: () => void
}): JSX.Element {
  const ids = { display: useId(), theme: useId(), cards: useId(), about: useId() }
  const { adapters } = useWorkspace()
  return (
    <>
      <Panel aria-labelledby={ids.display}>
        <PanelTitle id={ids.display}>การแสดงผล</PanelTitle>
        <div className="grid max-w-48 gap-1">
          <span id={ids.theme}>ธีม</span>
          <Select
            aria-labelledby={ids.theme}
            placeholder="เลือกธีม"
            value={theme}
            onValueChange={(next) => onThemeChange(next === 'dark' ? 'dark' : 'light')}
          >
            <SelectOption value="light">สว่าง</SelectOption>
            <SelectOption value="dark">มืด</SelectOption>
          </Select>
        </div>
        <h3>รายละเอียดบนหน้าหลัก</h3>
        <DetailField
          value={preferences.detail}
          onChange={(detail) => onPreferencesChange({ ...preferences, detail })}
        />
      </Panel>

      <Panel aria-labelledby={ids.cards}>
        <PanelTitle id={ids.cards}>การ์ดเครือข่าย</PanelTitle>
        <h3 className="font-semibold">คู่ที่แสดงบนหน้าหลัก</h3>
        <p className="text-ink-2">ใช้จัดหน้าหลักเท่านั้น ไม่เริ่มติดตามและไม่เปลี่ยนเส้นทาง</p>
        <PairFields preferences={preferences} adapters={adapters} onChange={onPreferencesChange} />
        <MonitoredCards backendReady={backendReady} preferences={preferences} />
      </Panel>

      <Panel aria-labelledby={ids.about}>
        <PanelTitle id={ids.about}>เกี่ยวกับ TwinEther</PanelTitle>
        <p className="text-ink-2">ดู Wi-Fi และ Ethernet แยกกัน และเลือกเส้นที่ Windows ใช้</p>
        <Button className="justify-self-start" onClick={onShowOnboarding}>
          ดูขั้นตอนเริ่มต้นอีกครั้ง
        </Button>
      </Panel>
    </>
  )
}

/** Changes the saved monitoring list. It is separate from the pair shown on the home page. */
function MonitoredCards({
  backendReady,
  preferences
}: {
  backendReady: boolean
  preferences: UiPreferences
}): JSX.Element {
  const headingId = useId()
  const workspace = useWorkspace()
  const { selection, systemAdapters, monitoring, auto } = workspace
  // Wi-Fi comes first here as on every other page.
  const primaryAdapters = workspace.primaryAdapters.toSorted((a, b) =>
    a.type === b.type ? 0 : a.type === 'wifi' ? -1 : 1
  )
  const systemSelected = systemAdapters.filter(({ id }) => selection?.includes(id)).length
  const lockReason = !backendReady
    ? 'ตัวตรวจเครือข่ายไม่พร้อม จึงยังเปลี่ยนรายการไม่ได้'
    : !auto.available
      ? 'ยังอ่านสถานะสลับอัตโนมัติไม่ได้ จึงยังเปลี่ยนรายการไม่ได้'
      : auto.locked
        ? 'หยุดสลับอัตโนมัติและหยุดติดตามก่อน จึงเปลี่ยนรายการได้'
        : monitoring
          ? 'หยุดติดตามก่อน จึงเปลี่ยนรายการได้'
          : null
  const notMonitored =
    selection === null
      ? []
      : primaryAdapters.filter(
          ({ id }) =>
            (id === preferences.wifiId || id === preferences.ethernetId) && !selection.includes(id)
        )

  const card = (adapter: NetworkInterface): JSX.Element => (
    <li key={adapter.id}>
      <label className="flex items-center gap-3 rounded-control border border-line bg-surface-subtle p-3">
        <Checkbox
          aria-label={`ติดตาม ${adapter.name}`}
          checked={selection?.includes(adapter.id) ?? false}
          disabled={lockReason !== null || workspace.selectionLocked}
          onCheckedChange={(checked) => void workspace.select(adapter.id, checked === true)}
        />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="block font-semibold">{adapter.name}</span>
          <span className="text-xs text-ink-2">{adapter.description}</span>
        </span>
      </label>
    </li>
  )

  return (
    <div role="group" aria-labelledby={headingId} className="grid gap-3 border-t border-line pt-3">
      <h3 id={headingId} className="font-semibold">
        การ์ดที่ติดตาม
      </h3>
      <p className="text-ink-2">TwinEther ตรวจเฉพาะการ์ดที่เลือกไว้ เมื่อกดเริ่มติดตามในหน้าหลัก</p>
      {lockReason && <p role="status">{lockReason}</p>}
      {workspace.selectionError && (
        <p role="alert" className="text-danger">
          {workspace.selectionError}
        </p>
      )}
      {notMonitored.length > 0 && (
        <p role="status">
          {notMonitored.map(({ name }) => name).join(' และ ')} แสดงบนหน้าหลัก
          แต่ยังไม่อยู่ในการ์ดที่ติดตาม เลือกเพิ่มด้านล่างถ้าต้องการผลตรวจ
        </p>
      )}
      {primaryAdapters.length + systemAdapters.length === 0 ? (
        <p>
          {!backendReady || workspace.loadError
            ? 'ยังอ่านรายการการ์ดไม่ได้'
            : workspace.loading
              ? 'กำลังอ่านรายการการ์ด'
              : 'ไม่พบการ์ดเครือข่าย'}
        </p>
      ) : (
        <ul className="grid gap-2">{primaryAdapters.map(card)}</ul>
      )}
      {systemAdapters.length > 0 && (
        // Windows can report dozens of these, and most people never need them.
        <Disclosure
          label={`การ์ดของระบบและการ์ดเสมือน (${systemAdapters.length})${
            systemSelected ? ` · เลือกไว้ ${systemSelected}` : ''
          }`}
        >
          <ul className="grid gap-2">{systemAdapters.map(card)}</ul>
        </Disclosure>
      )}
    </div>
  )
}
