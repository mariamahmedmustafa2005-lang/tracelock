import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import {
  Empty,
  Field,
  Modal,
  PageHead,
  Pager,
  StatusBadge,
  Table,
  toneForStatus,
  useToast,
  type Column,
  type Tone,
} from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { ApiError } from '../app/api/apiClient'
import {
  CASE_TYPES,
  PAGE_SIZE,
  PRIORITIES,
  STATUSES,
  archiveCase,
  createCase,
  loadCases,
  updateCase,
  type CaseListPage,
  type CaseRow,
} from '../app/api/pack02'
import { SourceNote } from '../app/SourceNote'
import { demoUserByName, type CasePriority, type CaseStatus } from '../mock/pack02'
import { CaseEditModal, type CaseEditValues } from './CaseEditModal'

/**
 * Cases. Every case the user is a member of, with the search, the three
 * filters, the sort and the three modals the build pack asks for.
 *
 * The filters live in the URL (?status=Open&q=ransom), so a filtered list can
 * be shared and survives a reload.
 */

const STATUS_OPTIONS = ['All statuses', ...STATUSES]
const PRIORITY_OPTIONS = ['All priorities', ...PRIORITIES]
const SORT_OPTIONS = ['Updated newest', 'Created newest', 'Case id']

const PRIORITY_TONE: Record<CasePriority, Tone> = {
  Critical: 'danger',
  High: 'warn',
  Medium: 'warn',
  Low: 'success',
}

type ModalMode = 'none' | 'create' | 'edit' | 'archive'

interface FormState {
  title: string
  caseType: string
  priority: CasePriority
  description: string
  status: CaseStatus
  clientName: string
  clientContact: string
}

const EMPTY_FORM: FormState = {
  title: '',
  caseType: CASE_TYPES[0],
  priority: 'Medium',
  description: '',
  status: 'Open',
  clientName: '',
  clientContact: '',
}

export function CasesPage() {
  const { user, can } = useMe()
  const toast = useToast()
  const [params, setParams] = useSearchParams()

  const query = {
    q: params.get('q') ?? '',
    status: params.get('status') ?? 'All statuses',
    priority: params.get('priority') ?? 'All priorities',
    sort: params.get('sort') ?? 'Updated newest',
    page: Number(params.get('page') ?? '1'),
  }

  const seedUserId = useMemo(() => (user ? demoUserByName(user.name)?.id : undefined), [user])

  const [search, setSearch] = useState(query.q)
  const [state, setState] = useState<{ page: CaseListPage | null; live: boolean; loading: boolean }>({
    page: null,
    live: false,
    loading: true,
  })

  const [mode, setMode] = useState<ModalMode>(params.get('new') === '1' ? 'create' : 'none')
  const [target, setTarget] = useState<CaseRow | null>(null)
  const [editValues, setEditValues] = useState<CaseEditValues | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  /** Write one filter to the URL and go back to page 1. */
  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (!value || value.startsWith('All ')) next.delete(key)
    else next.set(key, value)
    if (key !== 'page') next.delete('page')
    next.delete('new')
    setParams(next)
  }

  // The search box waits 300 ms after the last key before it changes the URL.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (search !== query.q) setParam('q', search)
    }, 300)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  useEffect(() => {
    let alive = true
    setState((current) => ({ ...current, loading: true }))
    loadCases(seedUserId, query).then((loaded) => {
      if (!alive) return
      setState({ page: loaded.data, live: loaded.live, loading: false })
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedUserId, params.toString()])

  const page = state.page
  const rows = page?.rows ?? []

  const openCreate = () => {
    setForm(EMPTY_FORM)
    setFieldErrors({})
    setFormError('')
    setTarget(null)
    setMode('create')
  }

  const openEdit = (row: CaseRow) => {
    setEditValues({
      reference: row.reference,
      title: row.title,
      caseType: row.caseType,
      priority: row.priority,
      status: row.status,
      clientName: row.clientName ?? '',
      clientContact: row.clientContact ?? '',
    })
    setFieldErrors({})
    setFormError('')
    setTarget(row)
    setMode('edit')
  }

  const openArchive = (row: CaseRow) => {
    setFieldErrors({})
    setFormError('')
    setTarget(row)
    setMode('archive')
  }

  const closeModal = () => {
    setMode('none')
    setTarget(null)
  }

  /** Field errors come from the error envelope the api client throws. */
  const readError = (error: unknown) => {
    if (error instanceof ApiError) {
      const details: Record<string, string> = {}
      for (const item of error.details) details[item.field] = item.message
      setFieldErrors(details)
      setFormError(error.message)
      return
    }
    setFormError(
      state.live
        ? 'The server did not answer. Try again.'
        : 'The API is not running yet, so nothing was saved. This form saves once /api/cases answers.',
    )
  }

  const submitCreate = async () => {
    if (!form.title.trim()) return setFieldErrors({ title: 'Give the case a title.' })
    setSaving(true)
    setFormError('')
    setFieldErrors({})
    try {
      const created = await createCase({
        title: form.title.trim(),
        caseType: form.caseType,
        priority: form.priority,
        description: form.description.trim(),
        clientName: form.clientName.trim(),
        clientContact: form.clientContact.trim(),
      })
      toast.show(`Case ${created.reference} created.`, 'success')
      closeModal()
      setParam('sort', 'Updated newest')
    } catch (error) {
      readError(error)
    } finally {
      setSaving(false)
    }
  }

  const submitArchive = async () => {
    if (!target) return
    setSaving(true)
    setFormError('')
    try {
      await archiveCase(target.reference)
      toast.show(`Case ${target.reference} archived. The record is kept and can be restored.`, 'success')
      closeModal()
      setParam('sort', query.sort)
    } catch (error) {
      readError(error)
    } finally {
      setSaving(false)
    }
  }

  const columns: Column<CaseRow>[] = [
    {
      key: 'reference',
      label: 'Case',
      render: (row) => (
        <div>
          <Link to={`${PAGES.cases.path}/${row.reference}`} style={{ color: 'var(--tl-blue-2)', fontWeight: 600 }}>
            {row.reference}
          </Link>
          <div className="tl-small tl-muted">{row.title}</div>
        </div>
      ),
    },
    { key: 'caseType', label: 'Type' },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge tone={toneForStatus(row.status)}>{row.status}</StatusBadge> },
    {
      key: 'priority',
      label: 'Priority',
      render: (row) => <StatusBadge tone={PRIORITY_TONE[row.priority]}>{row.priority}</StatusBadge>,
    },
    { key: 'lead', label: 'Lead' },
    { key: 'evidenceCount', label: 'Evidence' },
    { key: 'updatedAt', label: 'Updated' },
    {
      key: 'actions',
      label: '',
      render: (row) => (
        <div style={{ display: 'flex', gap: 6 }}>
          {can('case.update') ? (
            <button type="button" className="tl-btn small" onClick={() => openEdit(row)}>
              Edit
            </button>
          ) : null}
          {can('case.close') ? (
            <button type="button" className="tl-btn small" onClick={() => openArchive(row)}>
              Archive
            </button>
          ) : null}
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHead title={PAGES.cases.name} sub="Every case you are a member of.">
        {can('case.create') ? (
          <button type="button" className="tl-btn primary" onClick={openCreate}>
            + Create case
          </button>
        ) : null}
      </PageHead>

      <section className="tl-card" style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 240px' }}>
            <Field label="Search" htmlFor="case-search" hint="Reference, title, type or lead name.">
              <input
                id="case-search"
                className="tl-input"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="TRC-2026-014, ransomware, Dana Reyes"
              />
            </Field>
          </div>
          <div style={{ flex: '0 1 170px' }}>
            <Field label="Status" htmlFor="case-status">
              <select
                id="case-status"
                className="tl-select"
                value={query.status}
                onChange={(event) => setParam('status', event.target.value)}
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div style={{ flex: '0 1 170px' }}>
            <Field label="Priority" htmlFor="case-priority">
              <select
                id="case-priority"
                className="tl-select"
                value={query.priority}
                onChange={(event) => setParam('priority', event.target.value)}
              >
                {PRIORITY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div style={{ flex: '0 1 170px' }}>
            <Field label="Sort" htmlFor="case-sort">
              <select id="case-sort" className="tl-select" value={query.sort} onChange={(event) => setParam('sort', event.target.value)}>
                {SORT_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <button
            type="button"
            className="tl-btn"
            onClick={() => {
              setSearch('')
              setParams(new URLSearchParams())
            }}
          >
            Reset filters
          </button>
        </div>
      </section>

      <section className="tl-card">
        {state.loading ? (
          <p className="tl-small tl-muted" style={{ margin: 0 }}>
            Loading rows…
          </p>
        ) : rows.length === 0 ? (
          <Empty title="No cases match these filters" sub="Clear the filters to see every case you are a member of.">
            <button
              type="button"
              className="tl-btn"
              onClick={() => {
                setSearch('')
                setParams(new URLSearchParams())
              }}
            >
              Reset filters
            </button>
          </Empty>
        ) : (
          <Table columns={columns} rows={rows} getKey={(row) => row.reference} />
        )}

        <Pager
          page={page?.page ?? 1}
          pageSize={page?.pageSize ?? PAGE_SIZE}
          total={page?.total ?? 0}
          onPage={(next) => setParam('page', String(next))}
        />
      </section>

      <SourceNote path="GET /api/cases" />

      {/* Create a case */}
      <Modal
        open={mode === 'create'}
        title="Create a case"
        onClose={closeModal}
        footer={
          <>
            <button type="button" className="tl-btn" onClick={closeModal}>
              Cancel
            </button>
            <button type="button" className="tl-btn primary" onClick={submitCreate} disabled={saving}>
              Create case
            </button>
          </>
        }
      >
        <div style={{ display: 'grid', gap: 12 }}>
          <Field label="Title" htmlFor="new-title" error={fieldErrors.title} hint="What happened, in one line.">
            <input
              id="new-title"
              className="tl-input"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
          </Field>
          <Field label="Case type" htmlFor="new-type" error={fieldErrors.caseType}>
            <select
              id="new-type"
              className="tl-select"
              value={form.caseType}
              onChange={(event) => setForm({ ...form, caseType: event.target.value })}
            >
              {CASE_TYPES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Priority" htmlFor="new-priority" error={fieldErrors.priority}>
            <select
              id="new-priority"
              className="tl-select"
              value={form.priority}
              onChange={(event) => setForm({ ...form, priority: event.target.value as CasePriority })}
            >
              {PRIORITIES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Description" htmlFor="new-description" error={fieldErrors.description} hint="Optional. The summary people read first.">
            <textarea
              id="new-description"
              className="tl-input"
              rows={4}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </Field>
          <Field label="Client" htmlFor="new-client-name" error={fieldErrors.clientName} hint="Optional. The organisation this case is opened for.">
            <input
              id="new-client-name"
              className="tl-input"
              maxLength={160}
              value={form.clientName}
              onChange={(event) => setForm({ ...form, clientName: event.target.value })}
            />
          </Field>
          <Field label="Client contact" htmlFor="new-client-contact" error={fieldErrors.clientContact} hint="Optional. A phone number or an email address.">
            <input
              id="new-client-contact"
              className="tl-input"
              maxLength={180}
              value={form.clientContact}
              onChange={(event) => setForm({ ...form, clientContact: event.target.value })}
            />
          </Field>
          <p className="tl-hint">The reference TRC-YYYY-NNN comes from the server, never from this form.</p>
          {formError ? <p className="tl-error">{formError}</p> : null}
        </div>
      </Modal>

      <CaseEditModal
        open={mode === 'edit'}
        values={editValues}
        live={state.live}
        onClose={closeModal}
        onSaved={() => {
          closeModal()
          setParam('sort', query.sort)
        }}
      />

      {/* Archive case */}
      <Modal
        open={mode === 'archive'}
        title={`Archive case ${target?.reference ?? ''}`}
        onClose={closeModal}
        footer={
          <>
            <button type="button" className="tl-btn" onClick={closeModal}>
              Keep the case
            </button>
            <button type="button" className="tl-btn primary" onClick={submitArchive} disabled={saving}>
              Archive case
            </button>
          </>
        }
      >
        <p className="tl-small" style={{ margin: 0 }}>
          The record is kept and can be restored. Every list hides an archived case by default.
        </p>
        {formError ? <p className="tl-error">{formError}</p> : null}
      </Modal>
    </>
  )
}

/** The route wrapper: sign in, permission, shell, then the page. */
export function CasesRoute() {
  const { user, can } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.cases.name }]}>
      {can(PAGES.cases.permission ?? 'case.read') ? (
        <CasesPage />
      ) : (
        <Empty
          title="You need another permission"
          sub={`This page needs ${PAGES.cases.permission}. Sign in as an Admin to see it.`}
        />
      )}
    </AppShell>
  )
}
