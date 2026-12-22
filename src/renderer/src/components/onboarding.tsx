import { useEffect, useRef, useState, type JSX } from 'react'
import { Cable, Wifi } from 'lucide-react'
import { useWorkspace } from '../hooks/workspace-context'
import { suggestedPair, type UiPreferences } from '../lib/ui-preferences'
import { DetailField, PairFields } from './preference-fields'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'

/** The two lanes from the home page, as decoration only. */
function LanesPicture(): JSX.Element {
  return (
    <div aria-hidden className="grid gap-3 rounded-panel bg-bg p-4">
      <div className="flex items-center gap-3">
        <Wifi className="size-5 text-wifi" />
        <span className="h-1.5 flex-1 rounded-full bg-wifi" />
      </div>
      <div className="flex items-center gap-3">
        <Cable className="size-5 text-ethernet" />
        <span className="h-px flex-1 bg-ethernet" />
      </div>
    </div>
  )
}

export function Onboarding({
  preferences,
  unavailable,
  onFinish
}: {
  preferences: UiPreferences
  /** The adapter list cannot be read, so step 2 can only be postponed. */
  unavailable: boolean
  onFinish: (preferences: UiPreferences) => void
}): JSX.Element {
  const { adapters } = useWorkspace()
  const [step, setStep] = useState<1 | 2>(1)
  const [draft, setDraft] = useState(preferences)
  const [pairChosen, setPairChosen] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  // Suggestions follow the adapter list until the user makes a choice.
  const shown =
    pairChosen || preferences.completed ? draft : { ...draft, ...suggestedPair(adapters) }

  useEffect(() => {
    heading.current?.focus()
  }, [step])

  return (
    <Dialog open>
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          heading.current?.focus()
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <LanesPicture />
        <p className="text-xs text-ink-2">ขั้นตอน {step} จาก 2</p>
        {step === 1 ? (
          <>
            <DialogTitle ref={heading}>อยากดูข้อมูลแบบไหน</DialogTitle>
            <DialogDescription>
              เลือกรายละเอียดบนหน้าหลัก เปลี่ยนภายหลังในตั้งค่าได้
            </DialogDescription>
            <DetailField
              value={draft.detail}
              onChange={(detail) => setDraft({ ...draft, detail })}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={() => onFinish({ ...shown, detail: 'summary', completed: true })}>
                ข้ามการตั้งค่า
              </Button>
              <Button variant="primary" onClick={() => setStep(2)}>
                ถัดไป
              </Button>
            </div>
          </>
        ) : (
          <>
            <DialogTitle ref={heading}>เลือกคู่เครือข่าย</DialogTitle>
            <DialogDescription>
              เลือกการ์ดที่อยากเห็นบนหน้าหลัก จะเลือกแค่เส้นเดียวก็ได้
              ขั้นนี้ไม่เริ่มติดตามและไม่เปลี่ยนเส้นทาง
            </DialogDescription>
            {unavailable && <p role="status">ยังอ่านรายการการ์ดไม่ได้ เลือกภายหลังในตั้งค่าได้</p>}
            <PairFields
              preferences={shown}
              adapters={adapters}
              onChange={(next) => {
                setPairChosen(true)
                setDraft(next)
              }}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={() => setStep(1)}>ย้อนกลับ</Button>
              <Button
                onClick={() =>
                  onFinish({
                    ...draft,
                    wifiId: preferences.wifiId,
                    ethernetId: preferences.ethernetId,
                    completed: true
                  })
                }
              >
                ไว้ทีหลัง
              </Button>
              <Button variant="primary" onClick={() => onFinish({ ...shown, completed: true })}>
                เริ่มใช้งาน
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
