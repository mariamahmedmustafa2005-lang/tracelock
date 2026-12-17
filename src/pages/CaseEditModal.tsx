import { useEffect, useState } from 'react'
import { Field, Modal, useToast } from '../app/components'
import { ApiError } from '../app/api/apiClient'
import { CASE_TYPES, PRIORITIES, STATUSES, updateCase } from '../app/api/pack02'
import type { CasePriority, CaseStatus } from '../mock/pack02'

/**
 * The Edit case modal, shared by Cases and Case detail so the two screens save
 * a case the same way. Field errors come from the error envelope.
 */

export interface CaseEditValues {
  reference: string
  title: string
  caseType: string
  priority: CasePriority
  status: CaseStatus
  description?: string
  clientName?: string | null
  clientContact?: string | null
}

export function CaseEditModal({
  open,
  values,
  onClose,
  onSaved,
  live,
}: {
  open: boolean
  values: CaseEditValues | null
  onClose: () => void
  onSaved: () => void
  live: boolean
}) {
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [caseType, setCaseType] = useState(CASE_TYPES[0])
  const [priority, setPriority] = useState<CasePriority>('Medium')
  const [status, setStatus] = useState<CaseStatus>('Open')
  const [description, setDescription] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientContact, setClientContact] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!values) return
    setTitle(values.title)
    setCaseType(values.caseType)
    setPriority(values.priority)
    setStatus(values.status)
    setDescription(values.description ?? '')
    setClientName(values.clientName ?? '')
    setClientContact(values.clientContact ?? '')
    setFieldErrors({})
    setFormError('')
  }, [values])

  const save = async () => {
    if (!values) return
    if (!title.trim()) return setFieldErrors({ title: 'Give the case a title.' })
    setSaving(true)
    setFieldErrors({})
    setFormError('')
    try {
      await updateCase(values.reference, {
        title: title.trim(),
        caseType,
        priority,
        status,
        description: description.trim(),
        clientName: clientName.trim(),
        clientContact: clientContact.trim(),
      })
      toast.show(`Case ${values.reference} saved.`, 'success')
      onSaved()
    } catch (error) {
      if (error instanceof ApiError) {
        const details: Record<string, string> = {}
        for (const item of error.details) details[item.field] = item.message
        setFieldErrors(details)
        setFormError(error.message)
      } else {
        setFormError(
          live
            ? 'The server did not answer. Try again.'
            : 'The API is not running yet, so nothing was saved. This form saves once /api/cases answers.',
        )
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title={`Edit case ${values?.reference ?? ''}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tl-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="tl-btn primary" onClick={save} disabled={saving}>
            Save changes
          </button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <Field label="Title" htmlFor="edit-title" error={fieldErrors.title}>
          <input id="edit-title" className="tl-input" value={title} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label="Case type" htmlFor="edit-type" error={fieldErrors.caseType}>
          <select id="edit-type" className="tl-select" value={caseType} onChange={(event) => setCaseType(event.target.value)}>
            {CASE_TYPES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority" htmlFor="edit-priority" error={fieldErrors.priority}>
          <select
            id="edit-priority"
            className="tl-select"
            value={priority}
            onChange={(event) => setPriority(event.target.value as CasePriority)}
          >
            {PRIORITIES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status" htmlFor="edit-status" error={fieldErrors.status} hint="Closing a case asks for a reason and writes it to the audit log.">
          <select id="edit-status" className="tl-select" value={status} onChange={(event) => setStatus(event.target.value as CaseStatus)}>
            {STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Description" htmlFor="edit-description" error={fieldErrors.description}>
          <textarea
            id="edit-description"
            className="tl-input"
            rows={4}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Field label="Client" htmlFor="edit-client-name" error={fieldErrors.clientName} hint="Optional. The organisation this case is opened for.">
          <input
            id="edit-client-name"
            className="tl-input"
            maxLength={160}
            value={clientName}
            onChange={(event) => setClientName(event.target.value)}
          />
        </Field>
        <Field label="Client contact" htmlFor="edit-client-contact" error={fieldErrors.clientContact} hint="Optional. A phone number or an email address.">
          <input
            id="edit-client-contact"
            className="tl-input"
            maxLength={180}
            value={clientContact}
            onChange={(event) => setClientContact(event.target.value)}
          />
        </Field>
        {formError ? <p className="tl-error">{formError}</p> : null}
      </div>
    </Modal>
  )
}
