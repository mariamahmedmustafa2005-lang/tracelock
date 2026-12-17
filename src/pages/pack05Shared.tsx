/**
 * The one case chooser both pack 05 pages use.
 *
 * The pack sketch had `caseRef = 'TRC-2026-014'` written into the page. Every
 * screen here is about one case, so the case comes from the URL (?case=…), the
 * picker writes it back, and the list of cases is pack 02's own list: the same
 * cases the rest of the app shows, from the server or from the demo records.
 */

import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { loadCases, type CaseRow } from '../app/api/pack02'
import { useMe } from '../app/auth/useMe'
import { demoUserByName } from '../mock/pack02'

export interface CaseChoice {
  caseRef: string
  cases: CaseRow[]
  choose: (reference: string) => void
}

/** The case the demo records were written for, used until a real case is picked. */
const FALLBACK_CASE = 'TRC-2026-014'

export function useCaseChoice(): CaseChoice {
  const { user } = useMe()
  const [params, setParams] = useSearchParams()
  const [cases, setCases] = useState<CaseRow[]>([])

  // The mock session gives 'U-001'; the demo records are keyed by the seed user ids,
  // so the name is what maps one to the other. A real server ignores this.
  const seedUserId = user ? demoUserByName(user.name)?.id : undefined

  useEffect(() => {
    let alive = true
    loadCases(seedUserId, { page: 1, pageSize: 100 })
      .then((result) => {
        if (alive) setCases(result.data.rows)
      })
      .catch(() => {
        if (alive) setCases([])
      })
    return () => {
      alive = false
    }
  }, [seedUserId])

  const fromUrl = params.get('case') ?? ''
  const caseRef = fromUrl || cases[0]?.reference || FALLBACK_CASE

  const choose = (reference: string) => {
    const next = new URLSearchParams(params)
    next.set('case', reference)
    setParams(next, { replace: true })
  }

  return { caseRef, cases, choose }
}

export function CaseSelect({ choice }: { choice: CaseChoice }) {
  if (choice.cases.length === 0) {
    return <span className="tl-small tl-muted">Case {choice.caseRef}</span>
  }
  return (
    <label className="tl-small tl-muted">
      Case{' '}
      <select className="tl-select" value={choice.caseRef} onChange={(event) => choice.choose(event.target.value)}>
        {choice.cases.map((row) => (
          <option key={row.reference} value={row.reference}>
            {row.reference} — {row.title}
          </option>
        ))}
      </select>
    </label>
  )
}

/** '2026-11-27 02:00' -> '27 Nov 2026, 02:00'. Never a bare ISO string on screen. */
export function formatStamp(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return value
  const day = `${String(date.getDate()).padStart(2, '0')} ${date.toLocaleString('en-GB', { month: 'short' })} ${date.getFullYear()}`
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  return `${day}, ${time}`
}

export function formatDay(value: string): string {
  const date = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return value
  return `${String(date.getDate()).padStart(2, '0')} ${date.toLocaleString('en-GB', { month: 'long', year: 'numeric' })}`
}
