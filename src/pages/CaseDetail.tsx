import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Empty,
  PageHead,
  StatusBadge,
  Table,
  Tabs,
  toneForStatus,
  useToast,
  type Column,
  type Tone,
} from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import {
  addCaseNote,
  loadCase,
  loadCaseEvidence,
  loadCaseMembers,
  loadCaseNotes,
  type CaseDetailData,
} from '../app/api/pack02'
import { demoUserByName, type CasePriority, type DemoEvidence, type DemoMember, type DemoNote } from '../mock/pack02'
import { CaseEditModal, type CaseEditValues } from './CaseEditModal'

/**
 * Case detail. One case, six tabs. It is a reading screen: almost everything
 * on it belongs to another module, so it shows their records and links out.
 *
 * Each tab asks for its own data the first time it opens, never all six at
 * once. The tab lives in the URL (?tab=Evidence), so a reload keeps it.
 */

const TABS = ['Overview', 'Evidence', 'Activity', 'Timeline', 'Reports', 'Team']

const PRIORITY_TONE: Record<CasePriority, Tone> = {
  Critical: 'danger',
  High: 'warn',
  Medium: 'warn',
  Low: 'success',
}

const EVIDENCE_TONE: Record<string, Tone> = {
  Queued: 'warn',
  Processing: 'warn',
  Analyzed: 'success',
  'Integrity flag': 'danger',
}

function bytes(value: number): string {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ minWidth: 160 }}>
      <p className="tl-label" style={{ margin: 0 }}>
        {label}
      </p>
      <p style={{ margin: '4px 0 0' }}>{value}</p>
    </div>
  )
}

export function CaseDetailPage() {
  const { caseRef = '' } = useParams()
  const { user, can } = useMe()
  const toast = useToast()
  const [params, setParams] = useSearchParams()

  const tab = params.get('tab') ?? 'Overview'
  const seedUserId = useMemo(() => (user ? demoUserByName(user.name)?.id : undefined), [user])

  const [state, setState] = useState<{ detail: CaseDetailData | null; live: boolean; loading: boolean }>({
    detail: null,
    live: false,
    loading: true,
  })
  const [evidence, setEvidence] = useState<DemoEvidence[] | null>(null)
  const [notes, setNotes] = useState<DemoNote[] | null>(null)
  const [members, setMembers] = useState<DemoMember[] | null>(null)
  const [noteBody, setNoteBody] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [editOpen, setEditOpen] = useState(false)

  useEffect(() => {
    let alive = true
    setState({ detail: null, live: false, loading: true })
    setEvidence(null)
    setNotes(null)
    setMembers(null)
    loadCase(seedUserId, caseRef).then((loaded) => {
      if (alive) setState({ detail: loaded.data, live: loaded.live, loading: false })
    })
    return () => {
      alive = false
    }
  }, [seedUserId, caseRef])

  // Each tab loads the first time it opens.
  useEffect(() => {
    let alive = true
    if (tab === 'Evidence' && evidence === null) {
      loadCaseEvidence(caseRef).then((loaded) => alive && setEvidence(loaded.data))
    }
    if (tab === 'Activity' && notes === null) {
      loadCaseNotes(caseRef).then((loaded) => alive && setNotes(loaded.data))
    }
    if (tab === 'Team' && members === null) {
      loadCaseMembers(caseRef).then((loaded) => alive && setMembers(loaded.data))
    }
    return () => {
      alive = false
    }
  }, [tab, caseRef, evidence, notes, members])

  const detail = state.detail

  const nameOnly = (pageName: string) => () =>
    toast.show(`${pageName} belongs to another pack, so this is the name only until integration.`, 'success')

  if (state.loading) {
    return <PageHead title={PAGES.caseDetail.name} sub="Loading the case." />
  }

  if (!detail) {
    return (
      <>
        <PageHead title={PAGES.caseDetail.name} sub={caseRef} />
        <Empty title="Case not found" sub="It may be archived, or you are not a member of it.">
          <Link className="tl-btn" to={PAGES.cases.path}>
            Back to {PAGES.cases.name}
          </Link>
        </Empty>
      </>
    )
  }

  const row = detail.case

  const saveNote = async () => {
    if (!noteBody.trim()) return
    setSavingNote(true)
    try {
      await addCaseNote(caseRef, noteBody.trim())
      toast.show('Note saved.', 'success')
      setNoteBody('')
      const reloaded = await loadCaseNotes(caseRef)
      setNotes(reloaded.data)
    } catch {
      toast.show(
        state.live
          ? 'The server did not answer. Try again.'
          : 'The API is not running yet, so the note was not saved.',
        'error',
      )
    } finally {
      setSavingNote(false)
    }
  }

  const evidenceColumns: Column<DemoEvidence>[] = [
    { key: 'reference', label: 'Evidence' },
    {
      key: 'fileName',
      label: 'File',
      render: (item) => (
        <div>
          <span className="tl-mono">{item.fileName}</span>
          <div className="tl-small tl-muted">{item.versionLabel}</div>
        </div>
      ),
    },
    { key: 'kind', label: 'Type' },
    { key: 'sizeBytes', label: 'Size', render: (item) => bytes(item.sizeBytes) },
    { key: 'uploadedAt', label: 'Uploaded' },
    { key: 'uploadedByName', label: 'Uploader' },
    {
      key: 'sha256',
      label: 'SHA-256',
      render: (item) => (
        <span className="tl-small tl-mono" title={item.sha256}>
          {item.sha256 ? `${item.sha256.slice(0, 12)}…` : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (item) => <StatusBadge tone={EVIDENCE_TONE[item.status] ?? 'neutral'}>{item.status}</StatusBadge>,
    },
  ]

  const memberColumns: Column<DemoMember>[] = [
    { key: 'userName', label: 'Name' },
    { key: 'caseRole', label: 'Role on the case' },
    { key: 'workspaceRole', label: 'Workspace role' },
    { key: 'access', label: 'Access' },
  ]

  const editValues: CaseEditValues = {
    reference: row.reference,
    title: row.title,
    caseType: row.caseType,
    priority: row.priority,
    status: row.status,
    description: row.summary,
  }

  return (
    <>
      <PageHead title={`${row.reference} · ${row.title}`} sub={row.summary}>
        <StatusBadge tone={toneForStatus(row.status)}>{row.status}</StatusBadge>
        <StatusBadge tone={PRIORITY_TONE[row.priority]}>{row.priority}</StatusBadge>
        {can('case.update') ? (
          <button type="button" className="tl-btn" onClick={() => setEditOpen(true)}>
            Edit case
          </button>
        ) : null}
        {can('report.write') ? (
          <button type="button" className="tl-btn" onClick={nameOnly(PAGES.reports.name)}>
            Export
          </button>
        ) : null}
      </PageHead>

      <Tabs
        tabs={TABS}
        active={tab}
        onChange={(next) => {
          const updated = new URLSearchParams(params)
          if (next === 'Overview') updated.delete('tab')
          else updated.set('tab', next)
          setParams(updated)
        }}
      />

      {tab === 'Overview' ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <section className="tl-card">
            <h2 className="tl-card-title">Case facts</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, marginTop: 10 }}>
              <Fact label="Case id" value={<span className="tl-mono tl-small">{row.id}</span>} />
              <Fact label="Case type" value={row.caseType} />
              <Fact label="Status" value={<StatusBadge tone={toneForStatus(row.status)}>{row.status}</StatusBadge>} />
              <Fact label="Priority" value={<StatusBadge tone={PRIORITY_TONE[row.priority]}>{row.priority}</StatusBadge>} />
              <Fact label="Lead investigator" value={row.leadName || 'Not set'} />
              <Fact label="Client contact" value={<span className="tl-muted">Not in the schema yet</span>} />
              <Fact label="Evidence records" value={detail.evidenceRecords} />
              <Fact label="Open alerts" value={detail.openAlerts} />
            </div>
            <p className="tl-small tl-muted" style={{ marginTop: 12, marginBottom: 0 }}>
              Opened {row.openedAt}
              {row.closedAt ? ` · Closed ${row.closedAt}` : ''}
            </p>
          </section>

          <section className="tl-card">
            <h2 className="tl-card-title">Add note</h2>
            <p className="tl-card-sub">Notes are labelled “entered by an investigator”.</p>
            <textarea
              className="tl-input"
              rows={3}
              value={noteBody}
              onChange={(event) => setNoteBody(event.target.value)}
              placeholder="What did you find?"
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="tl-btn primary" onClick={saveNote} disabled={savingNote || !noteBody.trim()}>
                Save note
              </button>
            </div>
          </section>

          <section className="tl-card">
            <h2 className="tl-card-title">Where to next</h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <button type="button" className="tl-btn" onClick={nameOnly(PAGES.evidence.name)}>
                Open {PAGES.evidence.name}
              </button>
              <button type="button" className="tl-btn" onClick={nameOnly(PAGES.timeline.name)}>
                Open {PAGES.timeline.name}
              </button>
              <button type="button" className="tl-btn" onClick={nameOnly(PAGES.reports.name)}>
                Report builder
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {tab === 'Evidence' ? (
        <section className="tl-card">
          <h2 className="tl-card-title">Evidence</h2>
          <p className="tl-card-sub">The evidence module owns these rows.</p>
          {evidence === null ? (
            <p className="tl-small tl-muted">Loading rows…</p>
          ) : evidence.length === 0 ? (
            <Empty title="No evidence yet" sub="Upload the first file from the Evidence Vault.">
              <button type="button" className="tl-btn" onClick={nameOnly(PAGES.evidence.name)}>
                Open {PAGES.evidence.name}
              </button>
            </Empty>
          ) : (
            <>
              <Table columns={evidenceColumns} rows={evidence.slice(0, 10)} getKey={(item) => item.reference} />
              <p className="tl-small tl-muted" style={{ marginTop: 8 }}>
                Showing {Math.min(10, evidence.length)} of {evidence.length}.{' '}
                <button type="button" className="tl-btn small" onClick={nameOnly(PAGES.evidence.name)}>
                  {PAGES.evidence.name}
                </button>
              </p>
            </>
          )}
        </section>
      ) : null}

      {tab === 'Activity' ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <section className="tl-card">
            <h2 className="tl-card-title">Add note</h2>
            <textarea
              className="tl-input"
              rows={3}
              value={noteBody}
              onChange={(event) => setNoteBody(event.target.value)}
              placeholder="Stamped with the current time and your name."
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="tl-btn primary" onClick={saveNote} disabled={savingNote || !noteBody.trim()}>
                Save note
              </button>
            </div>
          </section>

          <section className="tl-card">
            <h2 className="tl-card-title">Notes and events</h2>
            <p className="tl-card-sub">Newest first, each labelled with where it came from.</p>
            {notes === null ? (
              <p className="tl-small tl-muted">Loading…</p>
            ) : notes.length === 0 ? (
              <Empty title="Nothing here yet" sub="The first note will show up here." />
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
                {notes.map((note) => (
                  <li key={`${note.caseRef}-${note.createdAt}-${note.authorName}`} style={{ borderTop: '1px solid var(--tl-border)', paddingTop: 10 }}>
                    <p className="tl-small tl-muted" style={{ margin: 0 }}>
                      Note · {note.authorName} · {note.createdAt}
                      {note.pinned ? ' · Pinned' : ''}
                    </p>
                    <p style={{ margin: '6px 0 0' }}>{note.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}

      {tab === 'Timeline' ? (
        <section className="tl-card">
          <h2 className="tl-card-title">Timeline</h2>
          <p className="tl-card-sub">The newest timeline events for this case.</p>
          <Empty title="No timeline events yet" sub="The timeline module fills this tab.">
            <button type="button" className="tl-btn" onClick={nameOnly(PAGES.timeline.name)}>
              Full {PAGES.timeline.name.toLowerCase()}
            </button>
          </Empty>
        </section>
      ) : null}

      {tab === 'Reports' ? (
        <section className="tl-card">
          <h2 className="tl-card-title">Reports</h2>
          <p className="tl-card-sub">Reports attached to this case, with status Draft or Final.</p>
          <Empty title="No reports yet" sub="The reports module fills this tab.">
            <button type="button" className="tl-btn" onClick={nameOnly(PAGES.reports.name)}>
              {PAGES.reports.name}
            </button>
          </Empty>
        </section>
      ) : null}

      {tab === 'Team' ? (
        <section className="tl-card">
          <h2 className="tl-card-title">Team</h2>
          <p className="tl-card-sub">Everyone who is a member of this case.</p>
          {members === null ? (
            <p className="tl-small tl-muted">Loading rows…</p>
          ) : members.length === 0 ? (
            <Empty title="No members yet" sub="Case members are added when the case is created." />
          ) : (
            <Table columns={memberColumns} rows={members} getKey={(item) => item.userId} />
          )}
        </section>
      ) : null}

      <p className="tl-small tl-muted" style={{ marginTop: 12 }}>
        {state.live
          ? 'Reading /api/cases/' + row.reference + '.'
          : 'Demo records from the database seed. Start the API and this screen reads /api/cases/' + row.reference + '.'}
      </p>

      <CaseEditModal
        open={editOpen}
        values={editValues}
        live={state.live}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setEditOpen(false)
          loadCase(seedUserId, caseRef).then((loaded) => setState({ detail: loaded.data, live: loaded.live, loading: false }))
        }}
      />
    </>
  )
}

/** The route wrapper: sign in, permission, shell, then the page. */
export function CaseDetailRoute() {
  const { user, can } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.cases.name, to: PAGES.cases.path }, { label: PAGES.caseDetail.name }]}>
      {can(PAGES.caseDetail.permission ?? 'case.read') ? (
        <CaseDetailPage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.caseDetail.permission}. Sign in as an Admin to see it.`}
        />
      )}
    </AppShell>
  )
}
