import type { ReactNode } from 'react'

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string
  hint?: string
  error?: string
  htmlFor?: string
  children: ReactNode
}) {
  return (
    <div className="tl-field">
      <label className="tl-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? <p className="tl-error">{error}</p> : hint ? <p className="tl-hint">{hint}</p> : null}
    </div>
  )
}
