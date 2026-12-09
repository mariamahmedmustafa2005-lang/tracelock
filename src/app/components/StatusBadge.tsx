import type { ReactNode } from 'react'

export type Tone = 'neutral' | 'success' | 'warn' | 'danger' | 'info'

export function StatusBadge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`tl-badge ${tone}`}>{children}</span>
}

/** Colour never carries the meaning alone: the badge always shows the word too. */
export function toneForStatus(status: string): Tone {
  const value = status.toLowerCase()
  if (['analyzed', 'verified', 'identical', 'closed', 'active', 'final'].includes(value)) return 'success'
  if (['processing', 'under review', 'queued', 'pending', 'draft', 'invited'].includes(value)) return 'warn'
  if (['integrity flag', 'critical', 'failed', 'failure', 'deactivated'].includes(value)) return 'danger'
  if (['open', 'in progress', 'in review'].includes(value)) return 'info'
  return 'neutral'
}
