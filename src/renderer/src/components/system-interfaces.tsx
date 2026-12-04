import { type JSX } from 'react'
import { ChevronDown, Info } from 'lucide-react'
import type { NetworkInterface } from '../../../shared/backend'
import { AdapterStatus } from './adapter-status'
import { Checkbox } from './ui/checkbox'
import { Tooltip } from './ui/tooltip'

function explain(adapter: NetworkInterface): string {
  const name = (adapter.name + ' ' + adapter.description).toLowerCase()

  if (name.includes('qos packet scheduler'))
    return 'Windows ใช้จัดคิวข้อมูลก่อนส่ง เช่น จัดลำดับข้อมูลของแต่ละโปรแกรม'
  if (name.includes('wfp') && name.includes('filter'))
    return 'ตัวช่วยของ Windows ที่ตรวจและกรองข้อมูลเครือข่าย เช่น ตามกฎไฟร์วอลล์'
  if (name.includes('loopback')) return 'ให้โปรแกรมบนเครื่องคุยกันเอง เช่น เปิดเว็บที่ localhost'
  if (name.includes('kernel debug')) return 'ช่องทางที่นักพัฒนาใช้ตรวจปัญหาในส่วนแกนกลางของ Windows'
  if (name.includes('6to4') || name.includes('teredo'))
    return 'ตัวช่วยส่งข้อมูล IPv6 ผ่านเครือข่าย IPv4'
  if (name.includes('ip-https'))
    return 'ช่องทางส่งข้อมูลเครือข่ายผ่าน HTTPS มักใช้กับการเชื่อมต่อระยะไกล'
  if (name.includes('wan miniport (pppoe)')) return 'Windows ใช้ต่อเน็ตแบบที่ต้องล็อกอินผ่าน PPPoE'
  if (name.includes('wan miniport (network monitor)'))
    return 'Windows ใช้ช่วยตรวจดูข้อมูลที่วิ่งผ่านการเชื่อมต่อ'
  if (name.includes('wan miniport (ip'))
    return 'Windows ใช้รับส่งข้อมูล IP ผ่านการเชื่อมต่อแบบหมุนสายหรือ VPN'
  if (name.includes('wan miniport')) return 'Windows ใช้รองรับการเชื่อมต่อ VPN รูปแบบต่าง ๆ'
  return 'ช่องทางเครือข่ายที่ Windows หรือโปรแกรมสร้างไว้ทำงานเบื้องหลัง'
}

function InterfaceHelp({ adapter }: { adapter: NetworkInterface }): JSX.Element {
  return (
    <Tooltip content={explain(adapter)}>
      <button type="button" aria-label={'เกี่ยวกับ ' + adapter.name} className="help-button">
        <Info className="size-4" aria-hidden />
      </button>
    </Tooltip>
  )
}

interface SystemInterfacesProps {
  adapters: NetworkInterface[]
  selectedIds: string[]
  disabled: boolean
  onSelect(id: string, checked: boolean): void
}

export function SystemInterfaces({
  adapters,
  selectedIds,
  disabled,
  onSelect
}: SystemInterfacesProps): JSX.Element {
  const selectedCount = adapters.filter((adapter) => selectedIds.includes(adapter.id)).length
  return (
    <details className="system-interfaces">
      <summary className="system-summary">
        <ChevronDown className="system-chevron" aria-hidden />
        การ์ดระบบและการ์ดเสมือน
        <span className="system-count">
          {selectedCount ? selectedCount + ' เลือก / ' : ''}
          {adapters.length}
        </span>
      </summary>
      <ul className="system-list">
        {adapters.map((adapter) => (
          <li key={adapter.id} className="system-row">
            <label htmlFor={adapter.id} className="system-label">
              <Checkbox
                id={adapter.id}
                checked={selectedIds.includes(adapter.id)}
                disabled={disabled}
                onCheckedChange={(checked) => onSelect(adapter.id, checked === true)}
                aria-label={'ติดตาม ' + adapter.name}
              />
              <span className="system-name">
                {adapter.name}
                {adapter.description !== adapter.name && (
                  <span className="system-description">{adapter.description}</span>
                )}
              </span>
            </label>
            <div className="system-actions">
              <AdapterStatus status={adapter.status} />
              <InterfaceHelp adapter={adapter} />
            </div>
          </li>
        ))}
      </ul>
    </details>
  )
}
