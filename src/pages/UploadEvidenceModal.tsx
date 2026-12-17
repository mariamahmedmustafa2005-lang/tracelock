import { useEffect, useRef, useState } from 'react'
import { Field, Modal, useToast } from '../app/components'
import { ApiError, newOperationId, sha256File } from '../app/api/apiClient'
import { evidenceApi, type CaseOption, type EvidenceRecord } from '../app/api/evidence'

/**
 * Upload evidence, or a new version of a record that already exists.
 *
 * The digest is calculated in the browser as the file is chosen and shown
 * before anything is sent; the server calculates it again and stores its own.
 * If the two disagree the record is saved with status integrity_flag and both
 * digests are shown, so nobody has to guess which one is real.
 */
export function UploadEvidenceModal({
  open,
  fixed,
  onClose,
  onDone,
}: {
  open: boolean
  fixed?: EvidenceRecord | null
  onClose: () => void
  onDone: () => void
}) {
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [digest, setDigest] = useState('')
  const [cases, setCases] = useState<CaseOption[]>([])
  const [caseRef, setCaseRef] = useState(fixed?.caseRef ?? '')
  const [source, setSource] = useState('')
  const [description, setDescription] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [percent, setPercent] = useState(0)
  const [mismatch, setMismatch] = useState<{ browser: string; server: string } | null>(null)
  const [over, setOver] = useState(false)
  const operationId = useRef(newOperationId())

  useEffect(() => {
    if (!open) return
    setFile(null)
    setDigest('')
    setSource('')
    setDescription('')
    setErrors({})
    setPercent(0)
    setMismatch(null)
    setCaseRef(fixed?.caseRef ?? '')
    operationId.current = newOperationId()
  }, [open, fixed])

  useEffect(() => {
    if (!open || fixed) return
    evidenceApi
      .caseOptions()
      .then((rows) => setCases(rows))
      .catch(() => setCases([]))
  }, [open, fixed])

  const pick = async (chosen?: File | null) => {
    if (!chosen) return
    setFile(chosen)
    setDigest('')
    setDigest(await sha256File(chosen))
  }

  const submit = async () => {
    const next: Record<string, string> = {}
    if (!file) next.file = 'Choose a file'
    if (!fixed && !caseRef) next.caseRef = 'Choose a case'
    setErrors(next)
    if (Object.keys(next).length > 0 || !file || !digest) return

    const form = new FormData()
    form.append('operationId', operationId.current)
    form.append('clientSha256', digest)
    if (!fixed) form.append('caseRef', caseRef)
    form.append('source', source)
    form.append('description', description)
    form.append('file', file)

    setBusy(true)
    setPercent(0)
    try {
      const record = fixed
        ? await evidenceApi.uploadVersion(fixed.reference, form, setPercent)
        : await evidenceApi.upload(form, setPercent)
      if (record.digestMismatch) {
        setMismatch(record.digestMismatch)
      } else {
        toast.show(`${record.reference} added to the vault`, 'success')
        onDone()
      }
    } catch (error) {
      if (error instanceof ApiError) {
        const details: Record<string, string> = {}
        for (const item of error.details) details[item.field] = item.message
        setErrors(details)
        toast.show(error.message, 'error')
      } else {
        toast.show('The upload did not finish. Try again.', 'error')
      }
    } finally {
      setBusy(false)
    }
  }

  if (mismatch) {
    return (
      <Modal
        open={open}
        title="Added with an integrity flag"
        onClose={onDone}
        footer={
          <button type="button" className="tl-btn primary" onClick={onDone}>
            Close
          </button>
        }
      >
        <p className="tl-small">
          The digest calculated in the browser is different from the one the server calculated. The record was saved and
          needs review.
        </p>
        <p className="tl-label">Browser</p>
        <code className="tl-hash">{mismatch.browser}</code>
        <p className="tl-label" style={{ marginTop: 10 }}>
          Server
        </p>
        <code className="tl-hash">{mismatch.server}</code>
      </Modal>
    )
  }

  return (
    <Modal
      open={open}
      title={fixed ? `Upload a new version of ${fixed.reference}` : 'Upload evidence'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tl-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="tl-btn primary"
            onClick={submit}
            disabled={busy || (Boolean(file) && !digest)}
          >
            {busy ? `Uploading… ${percent}%` : 'Add to vault'}
          </button>
        </>
      }
    >
      <div
        className={`tl-drop${over ? ' over' : ''}`}
        role="button"
        tabIndex={0}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          void pick(event.dataTransfer.files[0])
        }}
        onClick={() => document.getElementById('evidence-file')?.click()}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') document.getElementById('evidence-file')?.click()
        }}
      >
        {file ? file.name : 'Drop a file here, or click to choose one'}
        <input
          id="evidence-file"
          type="file"
          hidden
          onChange={(event) => void pick(event.target.files?.[0])}
        />
      </div>
      {errors.file ? <p className="tl-error">{errors.file}</p> : null}

      {file ? (
        digest ? (
          <div style={{ marginTop: 10 }}>
            <p className="tl-label" style={{ margin: 0 }}>
              SHA-256 calculated in the browser
            </p>
            <code className="tl-hash">{digest}</code>
          </div>
        ) : (
          <p className="tl-hint">Reading the file and calculating its digest…</p>
        )
      ) : null}

      <div style={{ marginTop: 12 }}>
        {fixed ? (
          <Field label="Case" htmlFor="upload-case">
            <input id="upload-case" className="tl-input" value={fixed.caseRef} readOnly />
          </Field>
        ) : (
          <Field label="Case" htmlFor="upload-case" error={errors.caseRef} hint="Only cases you are a member of.">
            <select
              id="upload-case"
              className="tl-select"
              value={caseRef}
              onChange={(event) => setCaseRef(event.target.value)}
            >
              <option value="">Choose a case</option>
              {cases.map((option) => (
                <option key={option.reference} value={option.reference}>
                  {option.reference} · {option.title}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Source" htmlFor="upload-source" hint="Laptop name, mailbox, share… where the file came from.">
          <input
            id="upload-source"
            className="tl-input"
            value={source}
            onChange={(event) => setSource(event.target.value)}
          />
        </Field>

        <Field label="Description" htmlFor="upload-description">
          <textarea
            id="upload-description"
            className="tl-input"
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
      </div>

      {busy ? <progress className="tl-progress" value={percent} max={100} /> : null}
    </Modal>
  )
}
