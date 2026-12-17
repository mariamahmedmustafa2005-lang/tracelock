import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Empty, Field, Modal, PageHead, useToast } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { newOperationId } from '../app/api/apiClient'
import { CUSTODY_ACTIONS, evidenceApi, type CustodyQuery, type CustodyRow } from '../app/api/evidence'
import { actionLabel, when } from '../app/format'

/**
 * Chain of Custody. The append-only handling history for every evidence record
 * the signed-in person may see: table or timeline, four filters, row detail and
 * a CSV export that writes one `exported` row per exported record.
 *
 * Nothing on this page edits or deletes a row, because nothing anywhere does.
 */
const EMPTY_FILTERS: CustodyQuery = { evidenceRef: '', userId: '', action: '', from: '', to: '' }

export function CustodyPage() {
  const { can } = useMe()
  const toast = useToast()
  const [layout, setLayout] = useState<'table' | 'timeline'>('table')
  const [filters, setFilters] = useState<CustodyQuery>(EMPTY_FILTERS)
  const [rows, setRows] = useState<CustodyRow[]>([])
  const [total, setTotal] = useState(0)
  const [evidenceRefs, setEvidenceRefs] = useState<string[]>([])
  const [people, setPeople] = useState<{ id: string; name: string }[]>([])
  const [detail, setDetail] = useState<CustodyRow | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    evidenceApi
      .list({ pageSize: 100 })
      .then((page) => setEvidenceRefs(page.data.map((row) => row.reference)))
      .catch(() => setEvidenceRefs([]))
    evidenceApi
      .custody({ pageSize: 100 })
      .then((page) => {
        const seen = new Map<string, string>()
        for (const row of page.data) if (row.userId) seen.set(row.userId, row.user)
        setPeople([...seen].map(([id, name]) => ({ id, name })))
      })
      .catch(() => setPeople([]))
  }, [])

  const key = JSON.stringify(filters)
  const load = () => {
    setError('')
    evidenceApi
      .custody({ ...filters, pageSize: 100 })
      .then((page) => {
        setRows(page.data)
        setTotal(page.meta.total)
      })
      .catch((problem) => {
        setRows([])
        setError(problem instanceof Error ? problem.message : 'The history could not be loaded.')
      })
  }
  useEffect(load, [key])

  const setFilter = (name: keyof CustodyQuery, value: string) => setFilters((current) => ({ ...current, [name]: value }))

  const days = rows.reduce<Record<string, CustodyRow[]>>((groups, row) => {
    const day = row.at.slice(0, 10)
    groups[day] = groups[day] ?? []
    groups[day].push(row)
    return groups
  }, {})

  return (
    <>
      <PageHead
        title={PAGES.custody.name}
        sub="Append-only handling history for every evidence record. Each entry names the action, the person, the time and the operation."
      >
        {can('custody.export') ? (
          <button type="button" className="tl-btn" onClick={() => setExportOpen(true)}>
            Export records
          </button>
        ) : null}
      </PageHead>

      <p className="tl-note warn" style={{ marginBottom: 12 }}>
        This history is an application audit trail. It is not cryptographically signed and it is not tamper-proof. It is
        stored in an append-only table, and the limits of that guarantee are documented in MERGE-NOTES.md.
      </p>

      <section className="tl-card">
        <div className="tl-spread" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="tl-card-title">Handling records</h2>
            <p className="tl-card-sub" style={{ margin: 0 }}>
              {rows.length} of {total} shown
            </p>
          </div>
          <div className="tl-bar">
            <button
              type="button"
              className={`tl-btn tl-pill${layout === 'table' ? ' on' : ''}`}
              onClick={() => setLayout('table')}
              aria-pressed={layout === 'table'}
            >
              Table
            </button>
            <button
              type="button"
              className={`tl-btn tl-pill${layout === 'timeline' ? ' on' : ''}`}
              onClick={() => setLayout('timeline')}
              aria-pressed={layout === 'timeline'}
            >
              Timeline
            </button>
          </div>
        </div>

        <div className="tl-filters">
          <select
            className="tl-select"
            aria-label="Evidence"
            value={filters.evidenceRef ?? ''}
            onChange={(event) => setFilter('evidenceRef', event.target.value)}
          >
            <option value="">All evidence</option>
            {evidenceRefs.map((reference) => (
              <option key={reference} value={reference}>
                {reference}
              </option>
            ))}
          </select>
          <select
            className="tl-select"
            aria-label="User"
            value={filters.userId ?? ''}
            onChange={(event) => setFilter('userId', event.target.value)}
          >
            <option value="">All users</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
          <select
            className="tl-select"
            aria-label="Action"
            value={filters.action ?? ''}
            onChange={(event) => setFilter('action', event.target.value)}
          >
            <option value="">All actions</option>
            {CUSTODY_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
          <input
            className="tl-input"
            style={{ minWidth: 150 }}
            type="date"
            aria-label="From"
            value={filters.from ?? ''}
            onChange={(event) => setFilter('from', event.target.value)}
          />
          <input
            className="tl-input"
            style={{ minWidth: 150 }}
            type="date"
            aria-label="To"
            value={filters.to ?? ''}
            onChange={(event) => setFilter('to', event.target.value)}
          />
          <button type="button" className="tl-btn" onClick={() => setFilters(EMPTY_FILTERS)}>
            Reset
          </button>
        </div>

        {error ? <p className="tl-error">{error}</p> : null}

        {rows.length === 0 ? (
          <Empty title="No handling records match these filters" sub="Clear the filters to see the whole history.">
            <button type="button" className="tl-btn" onClick={() => setFilters(EMPTY_FILTERS)}>
              Reset filters
            </button>
          </Empty>
        ) : layout === 'table' ? (
          <div className="tl-table-wrap">
            <table className="tl-table">
              <thead>
                <tr>
                  {['Record', 'Evidence', 'Action', 'User', 'Timestamp', 'Operation', 'Notes'].map((head) => (
                    <th key={head}>{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="tl-row-link" onClick={() => setDetail(row)}>
                    <td className="tl-mono-small">{row.reference}</td>
                    <td>
                      <Link to={`${PAGES.evidence.path}/${row.evidenceRef}`} onClick={(event) => event.stopPropagation()}>
                        {row.evidenceRef}
                      </Link>
                    </td>
                    <td>{actionLabel(row.action)}</td>
                    <td>{row.user}</td>
                    <td className="tl-small tl-muted">{when(row.at)}</td>
                    <td className="tl-mono-small">OP-{row.operationId.slice(0, 8)}</td>
                    <td className="tl-small tl-muted">{row.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="tl-stack">
            {Object.entries(days).map(([day, list]) => (
              <div key={day}>
                <p className="tl-label" style={{ margin: '0 0 8px' }}>
                  {new Date(day).toLocaleDateString()}
                </p>
                <div className="tl-timeline">
                  {list.map((row) => (
                    <div key={row.id} onClick={() => setDetail(row)} style={{ cursor: 'pointer' }}>
                      <span className="tl-muted">{new Date(row.at).toLocaleTimeString()}</span>
                      <br />
                      <strong>{actionLabel(row.action)}</strong> · {row.evidenceRef}
                      <br />
                      <span className="tl-muted">
                        {row.user} · {row.reference} · recorded by TraceLock
                        <br />
                        {row.notes}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal
        open={detail !== null}
        title={detail?.reference ?? ''}
        onClose={() => setDetail(null)}
        footer={
          <button type="button" className="tl-btn" onClick={() => setDetail(null)}>
            Close
          </button>
        }
      >
        {detail ? (
          <dl className="tl-facts">
            <dt>Action</dt>
            <dd>{actionLabel(detail.action)}</dd>
            <dt>User</dt>
            <dd>{detail.user}</dd>
            <dt>Time</dt>
            <dd>{when(detail.at)}</dd>
            <dt>Operation</dt>
            <dd>
              <code className="tl-hash">{detail.operationId}</code>
            </dd>
            <dt>Notes</dt>
            <dd>{detail.notes || '—'}</dd>
            <dt>Source</dt>
            <dd>Recorded by TraceLock</dd>
            {detail.correctsId ? (
              <>
                <dt>Corrects</dt>
                <dd>{detail.correctsId}</dd>
              </>
            ) : null}
            <dt>Record</dt>
            <dd>
              <Link to={`${PAGES.evidence.path}/${detail.evidenceRef}`}>{detail.evidenceRef}</Link>
            </dd>
          </dl>
        ) : null}
      </Modal>

      <ExportModal
        open={exportOpen}
        filters={filters}
        onClose={() => setExportOpen(false)}
        onExported={(count) => {
          setExportOpen(false)
          toast.show(`Exported ${count} rows to CSV`, 'success')
          load()
        }}
      />
    </>
  )
}

function ExportModal({
  open,
  filters,
  onClose,
  onExported,
}: {
  open: boolean
  filters: CustodyQuery
  onClose: () => void
  onExported: (rows: number) => void
}) {
  const toast = useToast()
  const [from, setFrom] = useState(filters.from ?? '')
  const [to, setTo] = useState(filters.to ?? '')
  const [notes, setNotes] = useState(true)
  const [busy, setBusy] = useState(false)
  const operationId = useRef(newOperationId())

  useEffect(() => {
    if (open) {
      setFrom(filters.from ?? '')
      setTo(filters.to ?? '')
      operationId.current = newOperationId()
    }
  }, [open, filters.from, filters.to])

  const run = async () => {
    setBusy(true)
    try {
      const file = await evidenceApi.exportCustody({
        ...filters,
        from,
        to,
        includeNotes: notes,
        operationId: operationId.current,
      })
      const url = URL.createObjectURL(file.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.filename ?? 'custody-export.csv'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 2000)
      onExported(file.rowCount ?? 0)
    } catch (problem) {
      toast.show(problem instanceof Error ? problem.message : 'The export did not finish.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      title="Export handling records"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tl-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="tl-btn primary" onClick={run} disabled={busy}>
            {busy ? 'Preparing…' : 'Mark as exported'}
          </button>
        </>
      }
    >
      <Field label="From" htmlFor="export-from">
        <input
          id="export-from"
          className="tl-input"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
      </Field>
      <Field label="To" htmlFor="export-to">
        <input
          id="export-to"
          className="tl-input"
          type="date"
          value={to}
          onChange={(event) => setTo(event.target.value)}
        />
      </Field>
      <label className="tl-small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={notes} onChange={(event) => setNotes(event.target.checked)} /> Include notes
      </label>
      <p className="tl-hint">Exporting is handling: one export row is written for each exported record.</p>
    </Modal>
  )
}

/** The route wrapper: sign in, permission, shell, then the page. */
export function CustodyRoute() {
  const { user, can } = useMe()
  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.custody.name }]}>
      {can(PAGES.custody.permission ?? 'custody.read') ? (
        <CustodyPage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.custody.permission}. Sign in as an Admin to see it.`}
        />
      )}
    </AppShell>
  )
}
