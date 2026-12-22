import { useId, useState, type JSX } from 'react'
import type { NetworkInterface } from '../../../shared/backend'
import type { PortalDnsState } from '../hooks/use-portal-dns'
import type { HealthResult } from '../lib/health-tone'
import { PORTAL_PHASE_TEXT } from '../lib/portal-dns'
import { UacNote } from './uac-note'
import { Button } from './ui/button'
import { Disclosure } from './ui/disclosure'
import { Panel, PanelTitle } from './ui/panel'
import { Select, SelectOption } from './ui/select'
import { TextArea, TextField } from './ui/text-field'

function checkText(portal: PortalDnsState, networkAvailable: boolean): string {
  if (!networkAvailable) return 'ยังตรวจ Wi-Fi ไม่ได้'
  if (!portal.observation) return 'เลือก Wi-Fi ก่อน'
  if (portal.checking) return 'กำลังตรวจ'
  if (!portal.evidence) return 'พร้อมตรวจ'
  if (portal.evidence.portal === 'login_required') return 'Wi-Fi นี้ต้องล็อกอิน'
  if (portal.evidence.portal === 'not_detected') return 'ไม่พบหน้าล็อกอินจากการตรวจ'
  return 'ยังสรุปผลไม่ได้'
}

function evidenceRows(portal: PortalDnsState, internet: HealthResult): [string, string][] {
  const { status, stale, evidence, interfaceId, ssid } = portal
  const profile = status?.profiles?.find(
    (item) => item.interfaceId === interfaceId && item.ssid === ssid
  )
  return [
    [
      'กฎ DNS',
      !status || stale
        ? 'ยังยืนยันไม่ได้'
        : profile
          ? (PORTAL_PHASE_TEXT[profile.phase] ?? 'ยังยืนยันไม่ได้')
          : 'ยังไม่ได้ตั้งค่ากฎสำหรับ Wi-Fi นี้'
    ],
    [
      'ค้นหาชื่อเว็บล็อกอิน',
      evidence?.dns === 'resolved'
        ? `พบที่อยู่ของ ${evidence.checkedHostname}`
        : evidence?.dns === 'no_ipv4_answer'
          ? `ไม่พบที่อยู่ IPv4 ของ ${evidence.checkedHostname}`
          : profile
            ? 'ยังยืนยันไม่ได้'
            : 'บันทึกชื่อเว็บล็อกอินก่อนตรวจ'
    ],
    [
      'หน้าล็อกอิน',
      evidence?.portal === 'login_required'
        ? 'ตรวจพบสัญญาณว่าต้องล็อกอิน'
        : evidence?.portal === 'not_detected'
          ? 'ไม่พบหน้าล็อกอินจากการตรวจครั้งนี้'
          : 'ยังยืนยันไม่ได้'
    ],
    [
      'Internet ผ่าน Wi-Fi',
      internet.tone === 'ok'
        ? 'ปลายทางตรวจตอบสำเร็จ'
        : internet.tone === 'problem'
          ? 'ติดต่อปลายทางตรวจไม่สำเร็จ'
          : `ยังยืนยันไม่ได้ (${internet.text})`
    ]
  ]
}

/** 1. choose Wi-Fi, 2. check it, 3. configure it only when needed. */
export function PortalSteps({
  portal,
  adapters,
  networkAvailable,
  locked,
  internet,
  configuring,
  onConfiguringChange,
  onSaved
}: {
  portal: PortalDnsState
  adapters: readonly NetworkInterface[]
  networkAvailable: boolean
  /** True while any Portal or hosts command runs. */
  locked: boolean
  internet: HealthResult
  configuring: boolean
  onConfiguringChange: (open: boolean) => void
  onSaved: () => void
}): JSX.Element {
  const ids = { choose: useId(), check: useId(), configure: useId(), wifi: useId(), dns: useId() }
  // The answer belongs to one check result, so a new check asks again.
  const [answeredCheck, setAnsweredCheck] = useState<number>()
  const { observation, evidence, editing } = portal
  const suggestion =
    evidence && evidence.checkedAt !== answeredCheck ? evidence.suggestedHostname : null
  const dnsOffered = portal.dnsOptions.includes(portal.dnsServer)
  const pointsError =
    portal.accessPoints.trim() && !portal.validAccessPoints
      ? 'AP ต้องเป็น MAC address ที่ถูกต้อง ไม่ซ้ำ และมีไม่เกิน 16 รายการ'
      : null
  const missing = !portal.validHostname
    ? 'กรอกชื่อเว็บล็อกอินก่อน'
    : !dnsOffered
      ? 'เลือก DNS ที่ Wi-Fi นี้ให้มาก่อน'
      : !portal.validAccessPoints
        ? 'ตรวจรายการจุดเชื่อมต่อที่อนุญาต'
        : null

  return (
    <>
      <Panel aria-labelledby={ids.choose}>
        <PanelTitle id={ids.choose}>1. เลือก Wi-Fi</PanelTitle>
        {editing ? (
          <p>
            กำลังแก้ไข <strong>{editing.ssid}</strong>
          </p>
        ) : (
          <div className="grid max-w-sm gap-1">
            <span id={ids.wifi}>การ์ด Wi-Fi</span>
            <Select
              aria-labelledby={ids.wifi}
              placeholder={adapters.length ? 'เลือกการ์ด Wi-Fi' : 'ไม่พบ Wi-Fi ที่เชื่อมต่ออยู่'}
              value={portal.interfaceId}
              disabled={locked || !networkAvailable || !adapters.length}
              onValueChange={(id) => {
                onConfiguringChange(false)
                void portal.choose(id)
              }}
            >
              {adapters.map((adapter) => (
                <SelectOption key={adapter.id} value={adapter.id}>
                  {adapter.name}
                </SelectOption>
              ))}
            </Select>
          </div>
        )}
        {observation && (
          <p>
            เครือข่าย: <strong>{observation.ssid}</strong>
          </p>
        )}
        {!observation && portal.interfaceId && networkAvailable && !locked && (
          <Button
            className="justify-self-start"
            onClick={() => void portal.choose(portal.interfaceId, editing)}
          >
            อ่าน Wi-Fi อีกครั้ง
          </Button>
        )}
      </Panel>

      <Panel aria-labelledby={ids.check}>
        <PanelTitle id={ids.check}>2. ตรวจการเชื่อมต่อ</PanelTitle>
        <p role="status" className="font-semibold">
          {checkText(portal, networkAvailable)}
        </p>
        {evidence?.portal === 'login_required' && (
          <p className="text-ink-2">ล็อกอินผ่านเบราว์เซอร์ แล้วกลับมากดตรวจอีกครั้ง</p>
        )}
        <Button
          variant="primary"
          className="justify-self-start"
          disabled={!observation || locked}
          onClick={() => void portal.check()}
        >
          {portal.checking ? 'กำลังตรวจ…' : 'ตรวจการเชื่อมต่อ'}
        </Button>
        {suggestion && (
          <div
            role="group"
            aria-label="ชื่อเว็บล็อกอินที่พบ"
            className="grid gap-3 border-t border-line pt-3"
          >
            <p className="[overflow-wrap:anywhere]">
              พบชื่อเว็บล็อกอิน: <strong>{suggestion}</strong>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={locked}
                onClick={() => {
                  portal.setHostname(suggestion)
                  setAnsweredCheck(evidence?.checkedAt)
                  onConfiguringChange(true)
                }}
              >
                ใช้ชื่อที่เสนอ
              </Button>
              <Button onClick={() => setAnsweredCheck(evidence?.checkedAt)}>
                ไม่ใช้ชื่อที่เสนอ
              </Button>
            </div>
          </div>
        )}
        <Disclosure label="ดูผลตรวจแบบละเอียด">
          {observation && (
            <p className="text-ink-2">
              จุดเชื่อมต่อ: <span className="font-mono">{observation.accessPoint}</span>
            </p>
          )}
          <dl className="grid gap-x-6 gap-y-1 min-[640px]:grid-cols-[auto_minmax(0,1fr)]">
            {evidenceRows(portal, internet).map(([label, result]) => (
              <div key={label} data-evidence={label} className="contents">
                <dt className="text-ink-2">{label}</dt>
                <dd className="[overflow-wrap:anywhere]">{result}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-ink-2">
            ถ้าผลในเบราว์เซอร์ต่างจากแอป ให้ตรวจการตั้งค่า Secure DNS ในเบราว์เซอร์
          </p>
        </Disclosure>
      </Panel>

      <Panel aria-labelledby={ids.configure}>
        <PanelTitle id={ids.configure}>3. ตั้งค่าเมื่อจำเป็น</PanelTitle>
        <p className="text-ink-2">
          ใช้เมื่อหน้าล็อกอินเปิดไม่ขึ้น TwinEther จะให้ Windows ถาม DNS ของ Wi-Fi
          นี้เฉพาะชื่อเว็บล็อกอิน
        </p>
        <Disclosure
          label={editing ? 'แก้ค่าของ Wi-Fi นี้' : 'ตั้งค่า Wi-Fi นี้'}
          open={configuring}
          onOpenChange={onConfiguringChange}
          disabled={!observation && !editing}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (locked) return
              void portal.save().then((saved) => {
                if (saved) onSaved()
              })
            }}
          >
            <fieldset disabled={locked} className="grid gap-3">
              <TextField
                label="ชื่อเว็บล็อกอิน"
                placeholder="login.example.net"
                maxLength={253}
                value={portal.hostname}
                onChange={(event) => portal.setHostname(event.target.value)}
                error={
                  portal.hostname.trim() && !portal.validHostname
                    ? 'กรอกเฉพาะชื่อเว็บ เช่น login.example.net'
                    : null
                }
              />
              <div className="grid gap-1">
                <span id={ids.dns}>DNS ที่ Wi-Fi ให้มา</span>
                <Select
                  aria-labelledby={ids.dns}
                  placeholder="เลือก DNS"
                  value={dnsOffered ? portal.dnsServer : ''}
                  disabled={locked || !portal.dnsOptions.length}
                  onValueChange={portal.setDnsServer}
                >
                  {portal.dnsOptions.map((server) => (
                    <SelectOption key={server} value={server}>
                      {server}
                    </SelectOption>
                  ))}
                </Select>
                {portal.dnsServer && !dnsOffered && (
                  <p className="text-ink-2">
                    Wi-Fi นี้ไม่ได้ให้ DNS ที่เคยเลือก ({portal.dnsServer})
                  </p>
                )}
              </div>
              <Disclosure label="จุดเชื่อมต่อที่อนุญาต">
                <TextArea
                  label="AP ที่อนุญาต (หนึ่ง MAC address ต่อบรรทัด)"
                  rows={3}
                  maxLength={288}
                  value={portal.accessPoints}
                  onChange={(event) => portal.setAccessPoints(event.target.value)}
                  error={pointsError}
                />
              </Disclosure>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" variant="primary" disabled={!portal.canSave}>
                  {editing ? 'บันทึกเครือข่าย' : 'เพิ่มเครือข่าย'}
                </Button>
                {editing && (
                  <Button
                    onClick={() => {
                      onConfiguringChange(false)
                      void portal.choose('')
                    }}
                  >
                    ยกเลิกแก้ไข
                  </Button>
                )}
                {observation && missing ? (
                  <span className="text-ink-2">{missing}</span>
                ) : (
                  <UacNote />
                )}
              </div>
            </fieldset>
          </form>
        </Disclosure>
      </Panel>
    </>
  )
}
