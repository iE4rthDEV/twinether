import type { JSX } from 'react'

/** Place next to every button that opens a UAC prompt without a confirmation dialog. */
export function UacNote(): JSX.Element {
  return <span className="text-ink-2">Windows จะขอสิทธิ์ Administrator (UAC) หนึ่งครั้ง</span>
}
