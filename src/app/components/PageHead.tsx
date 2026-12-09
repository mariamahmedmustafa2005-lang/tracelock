import type { ReactNode } from 'react'

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <header className="tl-page-head">
      <div>
        <h1 className="tl-page-title">{title}</h1>
        {sub ? <p className="tl-page-sub">{sub}</p> : null}
      </div>
      {children ? <div className="tl-page-actions">{children}</div> : null}
    </header>
  )
}
