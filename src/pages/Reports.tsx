import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Empty, Field, PageHead, StatusBadge, useToast } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { errorMessage, newOperationId } from '../app/api/apiClient'
import { evidenceApi, type CaseOption } from '../app/api/evidence'
import { reportApi, type ReportDetail, type ReportRow, type SectionDef, type SectionPreview } from '../app/api/pack04'
import { when } from '../app/format'
import { SourceNote } from '../app/SourceNote'

/**
 * Reports (/reports).
 *
 * Choose a case, tick the sections, generate a draft, read it, then finalise.
 * Every section is filled from stored records and names the records it read.
 * A draft can be regenerated; a final report is locked and a correction is a
 * new report.
 */
const DEFAULT_TICKED = [
  'cover',
  'case_information',
  'investigation_summary',
  'evidence_inventory',
  'file_integrity',
  'comparison_results',
  'log_findings',
  'investigation_timeline',
  'custody_summary',
  'investigator_notes',
  'limitations',
]

const statusTone = (status: string) => (status === 'final' ? 'success' : 'warn')

export function ReportsPage() {
  const { can } = useMe()
  const toast = useToast()
  const [search] = useSearchParams()

  const [cases, setCases] = useState<CaseOption[]>([])
  const [caseRef, setCaseRef] = useState(search.get('case') ?? '')
  const [defs, setDefs] = useState<SectionDef[]>([])
  const [ticked, setTicked] = useState<string[]>(DEFAULT_TICKED)
  const [title, setTitle] = useState('')
  const [previewCode, setPreviewCode] = useState('')
  const [preview, setPreview] = useState<SectionPreview | null>(null)
  const [previewBusy, setPreviewBusy] = useState(false)
  const [report, setReport] = useState<ReportDetail | null>(null)
  const [list, setList] = useState<ReportRow[]>([])
  const [busy, setBusy] = useState<null | 'generate' | 'finalise' | 'regenerate' | 'title'>(null)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [printMode, setPrintMode] = useState(false)
  const operationId = useRef(newOperationId())

  useEffect(() => {
    evidenceApi
      .caseOptions()
      .then(setCases)
      .catch((problem) => setError(errorMessage(problem)))
    reportApi
      .sections()
      .then((rows) => {
        setDefs(rows)
        setTicked(rows.filter((row) => row.locked || DEFAULT_TICKED.includes(row.code)).map((row) => row.code))
      })
      .catch((problem) => setError(errorMessage(problem)))
  }, [])

  const loadList = () => {
    reportApi
      .list({ caseRef: caseRef || undefined, pageSize: 20 })
      .then((page) => setList(page.data))
      .catch((problem) => setError(errorMessage(problem)))
  }
  useEffect(loadList, [caseRef])

  useEffect(() => {
    setPreview(null)
    setPreviewCode('')
    setReport(null)
    setFieldErrors({})
    if (caseRef) setTitle((current) => (current.trim() ? current : `${caseRef} investigation report`))
  }, [caseRef])

  const showPreview = async (code: string) => {
    setPreviewCode(code)
    if (!caseRef) {
      setFieldErrors({ caseRef: 'Choose a case first' })
      return
    }
    setPreviewBusy(true)
    setError('')
    try {
      setPreview(await reportApi.preview(caseRef, code))
    } catch (problem) {
      setPreview(null)
      setError(errorMessage(problem))
    } finally {
      setPreviewBusy(false)
    }
  }

  const toggle = (code: string) => {
    setTicked((current) => (current.includes(code) ? current.filter((item) => item !== code) : [...current, code]))
  }

  const generate = async () => {
    const problems: Record<string, string> = {}
    if (!caseRef) problems.caseRef = 'Choose a case'
    if (!title.trim()) problems.title = 'Give the report a title'
    setFieldErrors(problems)
    if (Object.keys(problems).length) return

    setBusy('generate')
    setError('')
    try {
      operationId.current = newOperationId()
      const created = await reportApi.create({
        caseRef,
        title: title.trim(),
        sections: ticked,
        operationId: operationId.current,
      })
      setReport(created)
      toast.show(`Draft ${created.reference} generated from ${created.sections.length} sections`, 'success')
      loadList()
    } catch (problem) {
      setError(errorMessage(problem))
    } finally {
      setBusy(null)
    }
  }

  const regenerate = async () => {
    if (!report) return
    setBusy('regenerate')
    setError('')
    try {
      const updated = await reportApi.update(report.reference, { title: title.trim() || report.title, sections: ticked })
      setReport(updated)
      toast.show(`Draft ${updated.reference} rebuilt from the records now`, 'success')
      loadList()
    } catch (problem) {
      setError(errorMessage(problem))
    } finally {
      setBusy(null)
    }
  }

  const saveTitle = async () => {
    if (!report) return
    setBusy('title')
    setError('')
    try {
      const updated = await reportApi.update(report.reference, { title: title.trim() || report.title })
      setReport(updated)
      loadList()
      toast.show('Title saved', 'success')
    } catch (problem) {
      setError(errorMessage(problem))
    } finally {
      setBusy(null)
    }
  }

  const finalise = async () => {
    if (!report) return
    setBusy('finalise')
    setError('')
    try {
      const updated = await reportApi.finalise(report.reference)
      setReport(updated)
      toast.show(`${updated.reference} is final. The section list and the content are locked.`, 'success')
      loadList()
    } catch (problem) {
      setError(errorMessage(problem))
    } finally {
      setBusy(null)
    }
  }

  const openReport = async (reference: string) => {
    setError('')
    try {
      const detail = await reportApi.get(reference)
      setReport(detail)
      setTitle(detail.title)
      setTicked(detail.sections.map((section) => section.code))
      setCaseRef(detail.caseRef)
      setPrintMode(false)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (problem) {
      setError(errorMessage(problem))
    }
  }

  const lockedCount = defs.filter((def) => def.locked).length
  const printable = report

  if (printMode && printable) {
    return <PrintView report={printable} onBack={() => setPrintMode(false)} />
  }

  return (
    <>
      <PageHead
        title={PAGES.reports.name}
        sub="Choose a case, tick the sections, generate a draft, read it, then finalise. Every section is filled from stored records and says which records it read."
      >
        {report ? (
          <button type="button" className="tl-btn" onClick={() => setPrintMode(true)}>
            Print view
          </button>
        ) : null}
      </PageHead>

      <section className="tl-card" style={{ marginBottom: 12 }}>
        <div className="tl-spread" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="tl-card-title">Build a report</h2>
            <p className="tl-card-sub" style={{ margin: 0 }}>
              {ticked.length} of {defs.length || 12} sections ticked. {lockedCount || 1} is always included.
            </p>
          </div>
          <button type="button" className="tl-btn primary" onClick={generate} disabled={busy !== null}>
            {busy === 'generate' ? 'Generating...' : 'Generate report'}
          </button>
        </div>

        <div className="tl-grid cols-2">
          <Field label="Case" htmlFor="rpt-case" error={fieldErrors.caseRef}>
            <select id="rpt-case" className="tl-select" value={caseRef} onChange={(event) => setCaseRef(event.target.value)}>
              <option value="">Choose a case</option>
              {cases.map((row) => (
                <option key={row.reference} value={row.reference}>
                  {row.reference} - {row.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Report title" htmlFor="rpt-title" error={fieldErrors.title}>
            <input
              id="rpt-title"
              className="tl-input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="2026-11-12 ransomware investigation report"
            />
          </Field>
        </div>

        <p className="tl-label">Sections · click a name to preview what it will contain</p>
        <div className="tl-sections">
          {defs.map((def) => (
            <div key={def.code} className={`tl-section-row${previewCode === def.code ? ' on' : ''}`}>
              <label className="tl-section-pick">
                <input
                  type="checkbox"
                  checked={ticked.includes(def.code)}
                  disabled={def.locked}
                  onChange={() => toggle(def.code)}
                />
                <span title={def.heading}>{def.heading}</span>
                {def.locked ? <span className="tl-small tl-muted">locked</span> : null}
              </label>
              <button type="button" className="tl-btn small" onClick={() => showPreview(def.code)}>
                Preview
              </button>
            </div>
          ))}
        </div>

        {error ? <p className="tl-error">{error}</p> : null}
      </section>

      <div className="tl-cols">
        <div className="tl-stack">
          <section className="tl-card">
            <div className="tl-spread" style={{ marginBottom: 8 }}>
              <div>
                <h2 className="tl-card-title">Section preview</h2>
                <p className="tl-card-sub" style={{ margin: 0 }}>
                  Built from the records as they are now.
                </p>
              </div>
              {preview ? <StatusBadge tone="info">{preview.heading}</StatusBadge> : null}
            </div>

            {previewBusy ? (
              <p className="tl-small tl-muted">Reading the records...</p>
            ) : !preview ? (
              <Empty
                title="Pick a section"
                sub="Press Preview next to any section to see exactly what it will say, and which records it reads."
              />
            ) : (
              <div>
                <pre className="tl-doc-body">{preview.body}</pre>
                <p className="tl-small tl-muted" style={{ marginTop: 10 }}>
                  Read from {preview.sources.join(', ')}. Recorded by TraceLock.
                  {preview.needsHumanInput ? ' A person should add the written text.' : ''}
                </p>
              </div>
            )}
          </section>

          {report ? (
            <section className="tl-card">
              <div className="tl-spread" style={{ marginBottom: 10 }}>
                <div>
                  <h2 className="tl-card-title">
                    {report.reference} <StatusBadge tone={statusTone(report.status)}>{report.status === 'final' ? 'Final' : 'Draft'}</StatusBadge>
                  </h2>
                  <p className="tl-card-sub" style={{ margin: 0 }}>
                    {report.title} · {report.caseRef} · {report.sections.length} sections ·{' '}
                    {report.status === 'final'
                      ? `finalised by ${report.finalisedBy} on ${when(report.finalisedAt)}`
                      : `created by ${report.author} on ${when(report.createdAt)}`}
                  </p>
                </div>
              </div>

              {report.status === 'draft' ? (
                <div className="tl-bar" style={{ marginBottom: 12 }}>
                  <button type="button" className="tl-btn" onClick={regenerate} disabled={busy !== null}>
                    {busy === 'regenerate' ? 'Rebuilding...' : 'Regenerate from records'}
                  </button>
                  <button type="button" className="tl-btn" onClick={saveTitle} disabled={busy !== null}>
                    {busy === 'title' ? 'Saving...' : 'Save title'}
                  </button>
                  {can('report.finalise') ? (
                    <button type="button" className="tl-btn primary" onClick={finalise} disabled={busy !== null}>
                      {busy === 'finalise' ? 'Finalising...' : 'Finalise'}
                    </button>
                  ) : null}
                  <span className="tl-small tl-muted">
                    Finalising locks the section list and the content. A correction is a new report.
                  </span>
                </div>
              ) : (
                <p className="tl-note" style={{ marginBottom: 12 }}>
                  This report is final. The section list and the content snapshot cannot be edited; a correction is a
                  new report.
                </p>
              )}

              <div className="tl-doc">
                {report.sections.map((section) => (
                  <article key={section.code} className="tl-doc-section">
                    <h3 className="tl-doc-heading">{section.heading}</h3>
                    <pre className="tl-doc-body">{section.body}</pre>
                    <p className="tl-small tl-muted">Read from {section.sources.join(', ')}. Recorded by TraceLock.</p>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <section className="tl-card">
          <h2 className="tl-card-title">Saved reports</h2>
          <p className="tl-card-sub">{caseRef ? `For ${caseRef}` : 'Across your cases'}. The same list the Case detail Reports tab shows.</p>
          {list.length === 0 ? (
            <Empty title="No report yet" sub="Generate a draft and it appears here with its status." />
          ) : (
            <div className="tl-stack">
              {list.map((row) => (
                <div key={row.id} className="tl-report-row">
                  <div>
                    <strong>{row.title}</strong>
                    <p className="tl-small tl-muted" style={{ margin: '2px 0 0' }}>
                      {row.reference} · {row.caseRef} · {row.sectionCount ?? 0} sections · {when(row.createdAt)}
                    </p>
                  </div>
                  <div className="tl-bar">
                    <StatusBadge tone={statusTone(row.status)}>{row.status === 'final' ? 'Final' : 'Draft'}</StatusBadge>
                    <button type="button" className="tl-btn small" onClick={() => openReport(row.reference)}>
                      Open
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <SourceNote path="/api/reports" />
        </section>
      </div>
    </>
  )
}

/** The printable layout of a saved report, in the browser. */
function PrintView({ report, onBack }: { report: ReportDetail; onBack: () => void }) {
  return (
    <>
      <div className="tl-bar tl-no-print" style={{ marginBottom: 12 }}>
        <button type="button" className="tl-btn" onClick={onBack}>
          Back to Reports
        </button>
        <button type="button" className="tl-btn primary" onClick={() => window.print()}>
          Print
        </button>
        <span className="tl-small tl-muted">
          {report.reference} · {report.status === 'final' ? 'Final' : 'Draft'} · print or save as PDF from the browser
        </span>
      </div>

      <div className="tl-paper">
        <header className="tl-paper-head">
          <p className="tl-paper-brand">TraceLock</p>
          <h1>{report.title}</h1>
          <p>
            {report.reference} · {report.caseRef} · {report.status === 'final' ? 'Final' : 'Draft'}
          </p>
          <p>
            {report.status === 'final'
              ? `Finalised by ${report.finalisedBy} on ${when(report.finalisedAt)}`
              : `Draft by ${report.author}, ${when(report.createdAt)}`}
          </p>
        </header>
        {report.sections.map((section) => (
          <section key={section.code} className="tl-paper-section">
            <h2>{section.heading}</h2>
            <pre className="tl-doc-body">{section.body}</pre>
            <p className="tl-paper-source">Read from {section.sources.join(', ')}. Recorded by TraceLock.</p>
          </section>
        ))}
      </div>
    </>
  )
}

/** The route wrapper: sign in, permission, shell, then the page. */
export function ReportsRoute() {
  const { user, can } = useMe()
  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.reports.name }]}>
      {can(PAGES.reports.permission ?? 'report.write') ? (
        <ReportsPage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.reports.permission}. Sign in as an Admin or an Investigator to see it.`}
        />
      )}
    </AppShell>
  )
}
