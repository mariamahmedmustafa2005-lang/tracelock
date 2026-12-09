import { useEffect, type ReactNode } from 'react'

export function Modal({
  open,
  title,
  onClose,
  footer,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  footer?: ReactNode
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="tl-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="tl-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <div className="tl-modal-head">
          <h2 className="tl-modal-title">{title}</h2>
        </div>
        {children}
        {footer ? <div className="tl-modal-foot">{footer}</div> : null}
      </div>
    </div>
  )
}
