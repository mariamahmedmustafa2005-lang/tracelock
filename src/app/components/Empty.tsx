import type { ReactNode } from 'react'

export function Empty({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="tl-empty">
      <p className="tl-empty-title">{title}</p>
      {sub ? <p className="tl-empty-sub">{sub}</p> : null}
      {children ? <div style={{ marginTop: 12 }}>{children}</div> : null}
    </div>
  )
}
