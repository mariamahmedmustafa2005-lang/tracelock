import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Empty, Field, PageHead, Pager, StatusBadge, useToast } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { errorMessage, newOperationId } from '../app/api/apiClient'
import { evidenceApi, type CaseOption, type EvidenceRow } from '../app/api/evidence'
import {
  DIGEST_RULE,
  comparisonApi,
  outcomeLabel,
  type ComparisonDetail,
  type ComparisonRow,
  type Hunk,
} from '../app/api/pack04'
import { when } from '../app/format'
import { SourceNote } from '../app/SourceNote'

/**
 * File Comparison (/compare).
 *
 * Pick a case, pick two files from it, compare. The digest comparison is exact;
 * the text comparison shows the lines that differ. The page never says why two
 * files differ, and never says that a different hash means someone changed
 * something.
 */
const HUNKS_PER_PAGE = 3

const tone = (outcome: string) =>
  outcome === 'identical' ? 'success' : outcome === 'different' ? 'warn' : 'neutral'

export function ComparePage() {
  const { can } = useMe()
  const toast = useToast()
  const [search] = useSearchParams()

  const [cases, setCases] = useState<CaseOption[]>([])
  const [caseRef, setCaseRef] = useState(search.get('case') ?? '')
  const [files, setFiles] = useState<EvidenceRow[]>([])
  const [fileA, setFileA] = useState(search.get('a') ?? '')
  const [fileB, setFileB] = useState('')
  const [layout, setLayout] = useState<'side' | 'unified'>('side')
  const [result, setResult] = useState<ComparisonDetail | null>(null)
  const [saved, setSaved] = useState<ComparisonRow[]>([])
  const [savedTotal, setSavedTotal] = useState(0)
  const [savedPage, setSavedPage] = useState(1)
  const [hunkPage, setHunkPage] = useState(1)
  const [busy, setBusy] = useState<'compare' | 'save' | null>(null)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const operationId = useRef(newOperationId())

  useEffect(() => {
    evidenceApi
      .caseOptions()
      .then(setCases)
      .catch((problem) => setError(errorMessage(problem)))
  }, [])

  useEffect(() => {
    setFileA(search.get('a') ?? '')
    setFileB('')
    setResult(null)
    setFieldErrors({})
    setHunkPage(1)
    if (!caseRef) {
      setFiles([])
      return
    }
    evidenceApi
      .list({ caseRef, pageSize: 100 })
      .then((page) => setFiles(page.data))
      .catch((problem) => {
        setFiles([])
        setError(errorMessage(problem))
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseRef])

  const loadSaved = () => {
    comparisonApi
      .list({ caseRef: caseRef || undefined, page: savedPage, pageSize: 10 })
      .then((page) => {
        setSaved(page.data)
        setSavedTotal(page.meta.total)
      })
      .catch((problem) => setError(errorMessage(problem)))
  }
  useEffect(loadSaved, [caseRef, savedPage])

  const fileBChoices = useMemo(() => files.filter((row) => row.reference !== fileA), [files, fileA])

  const localCheck = (): boolean => {
    const problems: Record<string, string> = {}
    if (!caseRef) problems.caseRef = 'Choose a case'
    if (!fileA) problems.evidenceA = 'Choose a file'
    if (!fileB) problems.evidenceB = 'Choose a file'
    if (fileA && fileB && fileA === fileB) problems.evidenceB = 'Choose two different files.'
    setFieldErrors(problems)
    if (Object.keys(problems).length) {
      setError('')
      return false
    }
    return true
  }

  const run = async (save: boolean) => {
    if (!localCheck()) return
    setBusy(save ? 'save' : 'compare')
    setError('')
    try {
      if (save) operationId.current = newOperationId()
      const answer = await comparisonApi.run({
        caseRef,
        evidenceA: fileA,
        evidenceB: fileB,
        operationId: save ? operationId.current : newOperationId(),
        save,
      })
      setResult(answer)
      setHunkPage(1)
      if (save) {
        toast.show(answer.repeated ? `Already saved as ${answer.reference}` : `Saved as ${answer.reference}`, 'success')
        loadSaved()
      }
    } catch (problem: any) {
      const details = problem?.details as { field: string; message: string }[] | undefined
      if (details?.length) {
        const next: Record<string, string> = {}
        for (const detail of details) next[detail.field] = detail.message
        setFieldErrors(next)
      }
      setError(errorMessage(problem))
    } finally {
      setBusy(null)
    }
  }

  const open = async (reference: string) => {
    setError('')
    try {
      const detail = await comparisonApi.get(reference)
      setResult(detail)
      setHunkPage(1)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (problem) {
      setError(errorMessage(problem))
    }
  }

  const hunks = result?.hunks ?? []
  const hunkPages = Math.max(1, Math.ceil(hunks.length / HUNKS_PER_PAGE))
  const shownHunks = hunks.slice((hunkPage - 1) * HUNKS_PER_PAGE, hunkPage * HUNKS_PER_PAGE)

  return (
    <>
      <PageHead
        title={PAGES.compare.name}
        sub="Pick a case, then two files from it. The digest comparison is exact; the text comparison shows the lines that differ."
      />

      <section className="tl-card" style={{ marginBottom: 12 }}>
        <h2 className="tl-card-title">Two files from one case</h2>
        <p className="tl-card-sub">{DIGEST_RULE}</p>

        <div className="tl-grid cols-3">
          <Field label="Case" htmlFor="cmp-case" error={fieldErrors.caseRef}>
            <select
              id="cmp-case"
              className="tl-select"
              value={caseRef}
              onChange={(event) => {
                setCaseRef(event.target.value)
                setSavedPage(1)
              }}
            >
              <option value="">Choose a case</option>
              {cases.map((row) => (
                <option key={row.reference} value={row.reference}>
                  {row.reference} - {row.title}
                </option>
              ))}
            </select>
          </Field>

          <Field label="File A" htmlFor="cmp-a" error={fieldErrors.evidenceA} hint="Evidence records in this case">
            <select
              id="cmp-a"
              className="tl-select"
              value={fileA}
              disabled={!caseRef}
              onChange={(event) => {
                setFileA(event.target.value)
                if (event.target.value === fileB) setFileB('')
                setResult(null)
              }}
            >
              <option value="">Choose a file</option>
              {files.map((row) => (
                <option key={row.reference} value={row.reference}>
                  {row.reference} - {row.fileName}
                </option>
              ))}
            </select>
          </Field>

          <Field label="File B" htmlFor="cmp-b" error={fieldErrors.evidenceB} hint="The same list, minus File A">
            <select
              id="cmp-b"
              className="tl-select"
              value={fileB}
              disabled={!caseRef}
              onChange={(event) => {
                setFileB(event.target.value)
                setResult(null)
              }}
            >
              <option value="">Choose a file</option>
              {fileBChoices.map((row) => (
                <option key={row.reference} value={row.reference}>
                  {row.reference} - {row.fileName}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="tl-spread">
          <div className="tl-bar">
            <button type="button" className="tl-btn primary" onClick={() => run(false)} disabled={busy !== null}>
              {busy === 'compare' ? 'Comparing...' : 'Compare'}
            </button>
            <div className="tl-bar" style={{ marginLeft: 6 }}>
              <button
                type="button"
                className={`tl-btn tl-pill${layout === 'side' ? ' on' : ''}`}
                aria-pressed={layout === 'side'}
                onClick={() => setLayout('side')}
              >
                Side by side
              </button>
              <button
                type="button"
                className={`tl-btn tl-pill${layout === 'unified' ? ' on' : ''}`}
                aria-pressed={layout === 'unified'}
                onClick={() => setLayout('unified')}
              >
                Unified
              </button>
            </div>
          </div>

          {can('comparison.save') ? (
            <div>
              <button
                type="button"
                className="tl-btn"
                onClick={() => run(true)}
                disabled={busy !== null || !result || Boolean(result.reference)}
              >
                {busy === 'save' ? 'Saving...' : 'Save this result'}
              </button>
              <p className="tl-hint" style={{ textAlign: 'right' }}>
                {result?.reference
                  ? `Saved as ${result.reference}. The custody row is written with it.`
                  : 'Saving stores this comparison and writes a chain-of-custody row.'}
              </p>
            </div>
          ) : null}
        </div>

        {error ? <p className="tl-error">{error}</p> : null}
      </section>

      {result ? (
        <section className="tl-card" style={{ marginBottom: 12 }}>
          <div className="tl-spread" style={{ marginBottom: 10 }}>
            <div>
              <h2 className="tl-card-title">
                Result{' '}
                <StatusBadge tone={tone(result.outcome)}>{outcomeLabel(result.outcome)}</StatusBadge>
              </h2>
              <p className="tl-card-sub" style={{ marginBottom: 0 }}>
                {result.evidenceA.reference} vs {result.evidenceB.reference}
                {result.reference ? ` · saved as ${result.reference}` : ' · not saved yet'}
              </p>
            </div>
            <span className="tl-small tl-muted">{result.runBy} · {when(result.runAt)}</span>
          </div>

          <div className="tl-grid cols-2" style={{ marginBottom: 10 }}>
            <div>
              <p className="tl-label">File A · {result.evidenceA.fileName}</p>
              <code className="tl-hash">{result.evidenceA.digest ?? 'No digest stored'}</code>
            </div>
            <div>
              <p className="tl-label">File B · {result.evidenceB.fileName}</p>
              <code className="tl-hash">{result.evidenceB.digest ?? 'No digest stored'}</code>
            </div>
          </div>

          <p className={`tl-result${result.outcome === 'identical' ? '' : ' warn'}`}>{result.summary}</p>

          {result.outcome === 'different' || result.outcome === 'not_comparable' ? (
            <div className="tl-bar" style={{ marginTop: 10 }}>
              <span className="tl-badge neutral">{result.linesAdded} added</span>
              <span className="tl-badge neutral">{result.linesRemoved} removed</span>
              <span className="tl-badge neutral">{result.linesChanged} changed</span>
              <span className="tl-small tl-muted">Lines that differ, from the text comparison.</span>
            </div>
          ) : null}

          {result.notes ? (
            <p className="tl-note warn" style={{ marginTop: 10 }}>
              {result.notes}
            </p>
          ) : null}

          <div style={{ marginTop: 12 }}>
            {hunks.length === 0 ? (
              <p className="tl-small tl-muted">
                {result.outcome === 'identical'
                  ? 'The bytes are identical, so there are no differing lines.'
                  : 'The text comparison has no lines to show for this pair.'}
              </p>
            ) : (
              <>
                <div className="tl-spread" style={{ marginBottom: 8 }}>
                  <p className="tl-label" style={{ margin: 0 }}>
                    {layout === 'side' ? 'Side by side' : 'Unified'} · {hunks.length} hunk
                    {hunks.length === 1 ? '' : 's'} · {result.diffLineCount ?? 0} lines compared
                  </p>
                  <span className="tl-small tl-muted">
                    Hunk {Math.min((hunkPage - 1) * HUNKS_PER_PAGE + 1, hunks.length)}-
                    {Math.min(hunkPage * HUNKS_PER_PAGE, hunks.length)} of {hunks.length}
                  </span>
                </div>

                {shownHunks.map((hunk) => (
                  <HunkView key={hunk.index} hunk={hunk} layout={layout} />
                ))}

                {hunkPages > 1 ? (
                  <div className="tl-pager">
                    <button
                      type="button"
                      className="tl-btn small"
                      disabled={hunkPage <= 1}
                      onClick={() => setHunkPage((page) => Math.max(1, page - 1))}
                    >
                      Previous hunks
                    </button>
                    <span>
                      Page {hunkPage} of {hunkPages}
                    </span>
                    <button
                      type="button"
                      className="tl-btn small"
                      disabled={hunkPage >= hunkPages}
                      onClick={() => setHunkPage((page) => Math.min(hunkPages, page + 1))}
                    >
                      Next hunks
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </section>
      ) : null}

      <section className="tl-card">
        <div className="tl-spread" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="tl-card-title">Saved comparisons</h2>
            <p className="tl-card-sub" style={{ margin: 0 }}>
              {savedTotal} stored{caseRef ? ` for ${caseRef}` : ' across your cases'}. Open a row to read the stored result.
            </p>
          </div>
          <Link className="tl-btn small" to={PAGES.custody.path}>
            {PAGES.custody.name}
          </Link>
        </div>

        {saved.length === 0 ? (
          <Empty
            title="No comparison saved yet"
            sub="Compare two files and press Save this result. The stored comparison appears here and in the chain of custody."
          />
        ) : (
          <>
            <div className="tl-table-wrap">
              <table className="tl-table">
                <thead>
                  <tr>
                    {['Comparison', 'Case', 'Files', 'Digests', 'Result', 'Investigator', 'Date'].map((head) => (
                      <th key={head}>{head}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {saved.map((row) => (
                    <tr key={row.id} className="tl-row-link" onClick={() => open(row.reference)}>
                      <td className="tl-mono-small">{row.reference}</td>
                      <td>{row.caseRef}</td>
                      <td>
                        {row.evidenceA.reference} / {row.evidenceB.reference}
                        <br />
                        <span className="tl-small tl-muted">
                          {row.evidenceA.fileName} / {row.evidenceB.fileName}
                        </span>
                      </td>
                      <td className="tl-mono-small">
                        {row.evidenceA.digest ? row.evidenceA.digest.slice(0, 8) : 'none'} /{' '}
                        {row.evidenceB.digest ? row.evidenceB.digest.slice(0, 8) : 'none'}
                      </td>
                      <td>
                        <StatusBadge tone={tone(row.outcome)}>{outcomeLabel(row.outcome)}</StatusBadge>
                      </td>
                      <td>{row.runBy}</td>
                      <td className="tl-small tl-muted">{when(row.runAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={savedPage} pageSize={10} total={savedTotal} onPage={setSavedPage} />
          </>
        )}
        <SourceNote path="/api/comparisons" />
      </section>
    </>
  )
}

function HunkView({ hunk, layout }: { hunk: Hunk; layout: 'side' | 'unified' }) {
  const header = `@@ -${hunk.aStart ?? 0},${hunk.aCount} +${hunk.bStart ?? 0},${hunk.bCount} @@`
  if (layout === 'unified') {
    return (
      <div className="tl-diff">
        <div className="tl-diff-head">{header}</div>
        {hunk.lines.flatMap((line, index) => {
          if (line.lineType === 'changed') {
            return [
              <div key={`${index}-a`} className="tl-diff-line removed">
                <span className="tl-diff-no">{line.aLineNo ?? ''}</span>
                <span className="tl-diff-sign">-</span>
                <span className="tl-diff-text">{line.aText}</span>
              </div>,
              <div key={`${index}-b`} className="tl-diff-line added">
                <span className="tl-diff-no">{line.bLineNo ?? ''}</span>
                <span className="tl-diff-sign">+</span>
                <span className="tl-diff-text">{line.bText}</span>
              </div>,
            ]
          }
          const sign = line.lineType === 'added' ? '+' : line.lineType === 'removed' ? '-' : ' '
          return [
            <div key={`${index}-u`} className={`tl-diff-line ${line.lineType}`}>
              <span className="tl-diff-no">{line.lineType === 'added' ? line.bLineNo ?? '' : line.aLineNo ?? ''}</span>
              <span className="tl-diff-sign">{sign}</span>
              <span className="tl-diff-text">{line.lineType === 'added' ? line.bText : line.aText}</span>
            </div>,
          ]
        })}
      </div>
    )
  }

  return (
    <div className="tl-diff">
      <div className="tl-diff-head">{header}</div>
      <div className="tl-diff-cols">
        <div className="tl-diff-head">File A</div>
        <div className="tl-diff-head">File B</div>
        {hunk.lines.flatMap((line, index) => {
          const left = line.lineType === 'same' || line.lineType === 'changed' ? line.aText : line.lineType === 'removed' ? line.aText : null
          const right = line.lineType === 'same' || line.lineType === 'changed' ? line.bText : line.lineType === 'added' ? line.bText : null
          return [
            <div key={`${index}-l`} className={`tl-diff-cell left ${line.lineType}`}>
              <span className="tl-diff-no">{line.aLineNo ?? ''}</span>
              <span className="tl-diff-text">{left}</span>
            </div>,
            <div key={`${index}-r`} className={`tl-diff-cell right ${line.lineType}`}>
              <span className="tl-diff-no">{line.bLineNo ?? ''}</span>
              <span className="tl-diff-text">{right}</span>
            </div>,
          ]
        })}
      </div>
    </div>
  )
}

/** The route wrapper: sign in, permission, shell, then the page. */
export function CompareRoute() {
  const { user, can } = useMe()
  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.compare.name }]}>
      {can(PAGES.compare.permission ?? 'comparison.run') ? (
        <ComparePage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.compare.permission}. Sign in as an Admin to see it.`}
        />
      )}
    </AppShell>
  )
}
