import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { Empty, PageHead, StatusBadge, toneForStatus, useToast } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { ApiError, newOperationId } from '../app/api/apiClient'
import { evidenceApi, type CustodyRow, type EvidenceRecord, type VerifyResult } from '../app/api/evidence'
import { actionLabel, bytes, statusLabel, when } from '../app/format'
import { UploadEvidenceModal } from './UploadEvidenceModal'

/**
 * Evidence record. One file: its digest, its metadata, its versions and every
 * handling row recorded against it.
 *
 * Opening the page writes one `viewed` row (one per visit: the operationId is
 * made once per record and reused on a reload). Download and Re-check each send
 * their own operationId, so pressing Download twice answers 409 instead of
 * writing a second row - the page shows that message rather than a broken tab.
 */
export function EvidenceRecordPage() {
  const { evidenceRef = '' } = useParams()
  const location = useLocation() as { state?: { from?: string } }
  const { can } = useMe()
  const toast = useToast()

  const [record, setRecord] = useState<EvidenceRecord | null>(null)
  const [history, setHistory] = useState<CustodyRow[]>([])
  const [check, setCheck] = useState<VerifyResult | null>(null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)
  const [error, setError] = useState('')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [busy, setBusy] = useState<'download' | 'verify' | ''>('')

  const viewOperation = useMemo(() => newOperationId(), [evidenceRef])
  const downloadOperation = useMemo(() => newOperationId(), [evidenceRef])

  const load = () => {
    evidenceApi
      .get(evidenceRef, viewOperation)
      .then((row) => {
        setRecord(row)
        setError('')
      })
      .catch((problem) => setError(problem instanceof Error ? problem.message : 'The record could not be loaded.'))
    evidenceApi
      .custody({ evidenceRef, pageSize: 100 })
      .then((page) => setHistory(page.data))
      .catch(() => setHistory([]))
  }
  useEffect(() => {
    setRecord(null)
    setCheck(null)
    setNotice(null)
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evidenceRef])

  const download = async () => {
    if (!record) return
    setBusy('download')
    setNotice(null)
    try {
      const file = await evidenceApi.download(record.reference, downloadOperation)
      const url = URL.createObjectURL(file.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.filename ?? record.fileName
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 2000)
      setNotice({ tone: 'ok', text: `Downloaded. The download row is in the handling history below.` })
      load()
    } catch (problem) {
      const message = problem instanceof ApiError ? problem.message : 'The download did not start. Try again.'
      setNotice({ tone: 'warn', text: message })
      toast.show(message, 'error')
      load()
    } finally {
      setBusy('')
    }
  }

  const recheck = async () => {
    if (!record) return
    setBusy('verify')
    try {
      const result = await evidenceApi.verify(record.reference, newOperationId())
      setCheck(result)
      load()
    } catch (problem) {
      toast.show(problem instanceof Error ? problem.message : 'The re-check did not finish.', 'error')
    } finally {
      setBusy('')
    }
  }

  const copyDigest = () => {
    if (!record?.sha256) return
    navigator.clipboard.writeText(record.sha256).then(
      () => toast.show('Digest copied', 'success'),
      () => toast.show('The browser would not copy it. Select the digest instead.', 'error'),
    )
  }

  if (error) {
    return (
      <>
        <PageHead title={PAGES.evidenceRecord.name} sub={evidenceRef} />
        <Empty title="This record is not available" sub={error}>
          <Link className="tl-btn" to={PAGES.evidence.path}>
            Back to {PAGES.evidence.name}
          </Link>
        </Empty>
      </>
    )
  }

  if (!record) {
    return <PageHead title={PAGES.evidenceRecord.name} sub="Loading the record." />
  }

  const facts: [string, string][] = [
    ['Evidence id', record.reference],
    ['Original file name', record.fileName],
    ['File type', record.kind],
    ['File size', bytes(record.sizeBytes)],
    ['Version', record.versionLabel],
    ['Uploaded', when(record.uploadedAt)],
    ['Uploader', record.uploader],
    ['Source', record.source || '—'],
    ['Related case', record.caseRef],
    ['Description', record.description || '—'],
  ]

  return (
    <>
      <PageHead
        title={record.fileName}
        sub={`${record.reference} · ${record.kind} · ${bytes(record.sizeBytes)} · version ${record.versionLabel}`}
      >
        <StatusBadge tone={toneForStatus(statusLabel(record.status))}>{statusLabel(record.status)}</StatusBadge>
        <StatusBadge tone="neutral">{record.caseRef}</StatusBadge>
        {can('case.read') ? (
          <Link className="tl-btn" to={`${PAGES.cases.path}/${record.caseRef}`}>
            Open the case
          </Link>
        ) : null}
        <Link className="tl-btn" to={`${PAGES.evidence.path}${location.state?.from ?? ''}`}>
          Back to vault
        </Link>
      </PageHead>

      <div className="tl-cols">
        <div className="tl-stack">
          <section className="tl-card">
            <h2 className="tl-card-title">Integrity</h2>
            <p className="tl-card-sub">SHA-256 digest stored with this record</p>
            {record.sha256 ? (
              <div className="tl-bar">
                <code className="tl-hash">{record.sha256}</code>
                <button type="button" className="tl-btn small" onClick={copyDigest}>
                  Copy
                </button>
              </div>
            ) : (
              <p className="tl-small">
                No digest has been calculated for this record yet.{' '}
                <button type="button" className="tl-btn small" onClick={recheck}>
                  Re-check the digest
                </button>
              </p>
            )}
            <p className="tl-note" style={{ marginTop: 12 }}>
              The digest identifies these exact bytes. Two files with different digests are not identical, but the
              digest does not say what changed or who changed it.
            </p>
            {check ? (
              <div className={`tl-result${check.match ? '' : ' warn'}`} role="status">
                {check.match
                  ? 'Same digest. The file still matches the stored SHA-256.'
                  : 'Different digest. This record needs review. A different digest does not show who changed the file or when.'}
                <p className="tl-label" style={{ marginTop: 8 }}>
                  Expected
                </p>
                <code className="tl-hash">{check.expected}</code>
                <p className="tl-label" style={{ marginTop: 8 }}>
                  Calculated now
                </p>
                <code className="tl-hash">{check.actual}</code>
                <p className="tl-small tl-muted" style={{ margin: '8px 0 0' }}>
                  Checked {when(check.checkedAt)} · recorded by TraceLock
                </p>
              </div>
            ) : null}
          </section>

          <section className="tl-card">
            <h2 className="tl-card-title">Metadata</h2>
            <dl className="tl-facts">
              {facts.map(([label, value]) => (
                <div key={label} style={{ display: 'contents' }}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {record.versions.length > 1 ? (
            <section className="tl-card">
              <h2 className="tl-card-title">Versions</h2>
              <div className="tl-stack" style={{ gap: 6 }}>
                {record.versions.map((version) => (
                  <div key={version.reference} className="tl-small">
                    <Link to={`${PAGES.evidence.path}/${version.reference}`}>{version.reference}</Link> ·{' '}
                    {version.versionLabel}
                    {version.reference === record.reference ? <span className="tl-muted"> · this record</span> : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <div className="tl-stack">
          <section className="tl-card">
            <div className="tl-spread" style={{ marginBottom: 10 }}>
              <h2 className="tl-card-title">Handling history</h2>
              <Link className="tl-small" to={PAGES.custody.path}>
                All records
              </Link>
            </div>
            {history.length === 0 ? (
              <p className="tl-small tl-muted" style={{ margin: 0 }}>
                No handling rows yet.
              </p>
            ) : (
              <div className="tl-timeline">
                {history.map((row) => (
                  <div key={row.id}>
                    <span className="tl-muted">{when(row.at)}</span>
                    <br />
                    <strong>{actionLabel(row.action)}</strong>
                    <br />
                    <span className="tl-muted">
                      {row.user} · {row.reference} · OP-{row.operationId.slice(0, 8)}
                      <br />
                      {row.notes}
                      <br />
                      Recorded by TraceLock
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="tl-card">
            <h2 className="tl-card-title">Actions</h2>
            <div className="tl-actions">
              <button type="button" className="tl-btn" onClick={download} disabled={busy === 'download'}>
                {busy === 'download' ? 'Preparing…' : 'Download'}
              </button>
              <button type="button" className="tl-btn" onClick={recheck} disabled={busy === 'verify'}>
                {busy === 'verify' ? 'Re-checking…' : 'Re-check the digest'}
              </button>
              {can('evidence.upload') ? (
                <button type="button" className="tl-btn" onClick={() => setUploadOpen(true)}>
                  Upload a new version
                </button>
              ) : null}
              {can('comparison.run') ? (
                <Link
                  className="tl-btn"
                  to={`${PAGES.compare.path}?case=${encodeURIComponent(record.caseRef)}&a=${encodeURIComponent(record.reference)}`}
                >
                  Compare this file
                </Link>
              ) : null}
            </div>
            {notice ? (
              <p className={`tl-note${notice.tone === 'warn' ? ' warn' : ''}`} style={{ marginTop: 10 }} role="status">
                {notice.text}
              </p>
            ) : null}
          </section>
        </div>
      </div>

      <UploadEvidenceModal
        open={uploadOpen}
        fixed={record}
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
export function EvidenceRecordRoute() {
  const { user, can } = useMe()
  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.evidence.name, to: PAGES.evidence.path }, { label: PAGES.evidenceRecord.name }]}>
      {can(PAGES.evidenceRecord.permission ?? 'evidence.read') ? (
        <EvidenceRecordPage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.evidenceRecord.permission}. Sign in as an Admin to see it.`}
        />
      )}
    </AppShell>
  )
}
