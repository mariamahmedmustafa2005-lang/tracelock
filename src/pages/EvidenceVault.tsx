import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Empty, PageHead, Pager, StatusBadge, Table, toneForStatus, type Column } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { evidenceApi, EVIDENCE_KINDS, EVIDENCE_STATUSES, type CaseOption, type EvidenceRow } from '../app/api/evidence'
import { bytes, shortHash, statusLabel, when } from '../app/format'
import { UploadEvidenceModal } from './UploadEvidenceModal'

/**
 * Evidence Vault. Every collected file the signed-in person may see, with its
 * digest, its case and its status, in a grid or a table.
 *
 * The filters live in the URL (?q=&caseRef=&kind=&status=), so a filtered list
 * can be shared and survives a reload. The grid/table choice is remembered per
 * signed-in user, in this browser.
 */
const LAYOUT_PREFIX = 'tracelock.evidence.layout.'

export function EvidenceVaultPage() {
  const { can, user } = useMe()
  const [params, setParams] = useSearchParams()

  const filterValue = (key: string) => params.get(key) ?? ''
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (!value) next.delete(key)
    else next.set(key, value)
    if (key !== 'page') next.delete('page')
    setParams(next)
  }

  const [text, setText] = useState(filterValue('q'))
  const [rows, setRows] = useState<EvidenceRow[] | null>(null)
  const [meta, setMeta] = useState<{ page: number; pageSize: number; total: number } | null>(null)
  const [cases, setCases] = useState<CaseOption[]>([])
  const [error, setError] = useState('')
  const [uploadOpen, setUploadOpen] = useState(false)

  const layoutKey = LAYOUT_PREFIX + (user?.id ?? 'guest')
  const [layout, setLayout] = useState<'grid' | 'table'>('grid')
  useEffect(() => {
    setLayout(localStorage.getItem(layoutKey) === 'table' ? 'table' : 'grid')
  }, [layoutKey])
  const pickLayout = (next: 'grid' | 'table') => {
    setLayout(next)
    localStorage.setItem(layoutKey, next)
  }

  useEffect(() => {
    evidenceApi
      .caseOptions()
      .then(setCases)
      .catch(() => setCases([]))
  }, [])

  // The search box waits 300 ms after the last key before it changes the URL.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (text !== filterValue('q')) setFilter('q', text)
    }, 300)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  const query = params.toString()
  const load = () => {
    setError('')
    evidenceApi
      .list({
        q: filterValue('q'),
        caseRef: filterValue('caseRef'),
        kind: filterValue('kind'),
        status: filterValue('status'),
        page: Number(filterValue('page') || 1),
        pageSize: 24,
      })
      .then((page) => {
        setRows(page.data)
        setMeta(page.meta)
      })
      .catch((problem) => {
        setRows([])
        setError(problem instanceof Error ? problem.message : 'The vault could not be loaded.')
      })
  }
  useEffect(load, [query])

  const filtered = ['q', 'caseRef', 'kind', 'status'].some((key) => filterValue(key))
  const reset = () => {
    setText('')
    setParams(new URLSearchParams())
  }
  const backState = { from: query ? `?${query}` : '' }

  const columns: Column<EvidenceRow>[] = [
    {
      key: 'reference',
      label: 'Evidence',
      render: (row) => (
        <div>
          <Link to={`${PAGES.evidence.path}/${row.reference}`} state={backState} style={{ fontWeight: 600 }}>
            {row.reference}
          </Link>
          <div className="tl-small tl-muted">{row.fileName}</div>
        </div>
      ),
    },
    { key: 'caseRef', label: 'Case' },
    { key: 'kind', label: 'Type' },
    { key: 'sizeBytes', label: 'Size', render: (row) => bytes(row.sizeBytes) },
    { key: 'uploadedAt', label: 'Uploaded', render: (row) => when(row.uploadedAt) },
    { key: 'uploader', label: 'Uploader' },
    {
      key: 'sha256',
      label: 'SHA-256',
      render: (row) => (
        <span className="tl-hash" title={row.sha256 ?? ''}>
          {row.sha256 ?? 'No digest yet'}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge tone={toneForStatus(statusLabel(row.status))}>{statusLabel(row.status)}</StatusBadge>,
    },
  ]

  return (
    <>
      <PageHead title={PAGES.evidence.name} sub="Every collected file with its digest, its case and its handling history.">
        {can('evidence.upload') ? (
          <button type="button" className="tl-btn primary" onClick={() => setUploadOpen(true)}>
            Upload evidence
          </button>
        ) : null}
      </PageHead>

      <section className="tl-card">
        <div className="tl-spread" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="tl-card-title">Evidence records</h2>
            <p className="tl-card-sub" style={{ margin: 0 }}>
              {rows && meta ? `${rows.length} of ${meta.total} shown` : 'Loading…'}
            </p>
          </div>
          <div className="tl-bar">
            <button
              type="button"
              className={`tl-btn tl-pill${layout === 'grid' ? ' on' : ''}`}
              onClick={() => pickLayout('grid')}
              aria-pressed={layout === 'grid'}
            >
              Grid
            </button>
            <button
              type="button"
              className={`tl-btn tl-pill${layout === 'table' ? ' on' : ''}`}
              onClick={() => pickLayout('table')}
              aria-pressed={layout === 'table'}
            >
              Table
            </button>
          </div>
        </div>

        <div className="tl-filters">
          <input
            className="tl-input"
            placeholder="Search id, file name or uploader"
            aria-label="Search evidence"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <select
            className="tl-select"
            aria-label="Case"
            value={filterValue('caseRef')}
            onChange={(event) => setFilter('caseRef', event.target.value)}
          >
            <option value="">All cases</option>
            {cases.map((option) => (
              <option key={option.reference} value={option.reference}>
                {option.reference}
              </option>
            ))}
          </select>
          <select
            className="tl-select"
            aria-label="File type"
            value={filterValue('kind')}
            onChange={(event) => setFilter('kind', event.target.value)}
          >
            <option value="">All types</option>
            {EVIDENCE_KINDS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            className="tl-select"
            aria-label="Status"
            value={filterValue('status')}
            onChange={(event) => setFilter('status', event.target.value)}
          >
            <option value="">All statuses</option>
            {EVIDENCE_STATUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button type="button" className="tl-btn" onClick={reset}>
            Reset
          </button>
        </div>

        {error ? <p className="tl-error">{error}</p> : null}

        {rows && rows.length === 0 ? (
          filtered ? (
            <Empty title="No evidence matches these filters" sub="Clear the filters to see every record you may read.">
              <button type="button" className="tl-btn" onClick={reset}>
                Reset filters
              </button>
            </Empty>
          ) : (
            <Empty title="No evidence has been added yet" sub="The first upload appears here with its digest.">
              {can('evidence.upload') ? (
                <button type="button" className="tl-btn primary" onClick={() => setUploadOpen(true)}>
                  Upload evidence
                </button>
              ) : null}
            </Empty>
          )
        ) : null}

        {rows && rows.length > 0 ? (
          layout === 'grid' ? (
            <div className="tl-ev-grid">
              {rows.map((row) => (
                <Link key={row.id} className="tl-ev-card" to={`${PAGES.evidence.path}/${row.reference}`} state={backState}>
                  <div className="tl-ev-card-top">
                    <span className="tl-chip">{row.kind}</span>
                    <div style={{ minWidth: 0 }}>
                      <strong>{row.fileName}</strong>
                      <div className="tl-small tl-muted">
                        {row.reference} · {bytes(row.sizeBytes)}
                      </div>
                    </div>
                  </div>
                  <code className="tl-hash" title={row.sha256 ?? ''}>
                    {shortHash(row.sha256)}
                  </code>
                  <div className="tl-bar">
                    <StatusBadge tone={toneForStatus(statusLabel(row.status))}>{statusLabel(row.status)}</StatusBadge>
                    <StatusBadge tone="neutral">{row.caseRef}</StatusBadge>
                  </div>
                  <span className="tl-small tl-muted">
                    {when(row.uploadedAt)} · {row.uploader}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <Table columns={columns} rows={rows} getKey={(row) => row.id} />
          )
        ) : null}

        {meta && meta.total > meta.pageSize ? (
          <div style={{ marginTop: 12 }}>
            <Pager
              page={meta.page}
              pageSize={meta.pageSize}
              total={meta.total}
              onPage={(next) => setFilter('page', String(next))}
            />
          </div>
        ) : null}
      </section>

      <UploadEvidenceModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onDone={() => {
          setUploadOpen(false)
          load()
        }}
      />
    </>
  )
}

/** The route wrapper: sign in, permission, shell, then the page. */
export function EvidenceVaultRoute() {
  const { user, can } = useMe()
  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.evidence.name }]}>
      {can(PAGES.evidence.permission ?? 'evidence.read') ? (
        <EvidenceVaultPage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.evidence.permission}. Sign in as an Admin to see it.`}
        />
      )}
    </AppShell>
  )
}
