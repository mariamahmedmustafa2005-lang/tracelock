/** Small display helpers shared by the evidence pages. */

const pad = (value: number) => String(value).padStart(2, '0')

/**
 * A time the way the pack writes it: 2026-11-12 07:40, in the reader's zone.
 * Accepts both what the API sends (ISO, UTC) and the seed's own format.
 */
export function when(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return String(value)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 1842 -> 1.8 KB */
export function bytes(value: number): string {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

/** A digest that fits on one line; the full one is in the title or the record page. */
export function shortHash(value: string | null | undefined): string {
  if (!value) return 'No digest yet'
  return value.length <= 20 ? value : `${value.slice(0, 10)}…${value.slice(-6)}`
}

/** The words the pages show for a status stored in the database. */
export const STATUS_LABEL: Record<string, string> = {
  analyzed: 'Analyzed',
  processing: 'Processing',
  queued: 'Queued',
  integrity_flag: 'Integrity flag',
}

export const statusLabel = (value: string): string => STATUS_LABEL[value] ?? value

/** Custody action words -> the sentence shown next to a row. */
export const ACTION_LABEL: Record<string, string> = {
  upload: 'Evidence uploaded',
  hash: 'SHA-256 calculated',
  view: 'Evidence accessed',
  download: 'Evidence downloaded',
  compare: 'Comparison completed',
  export: 'Records exported',
  delete: 'Evidence deleted',
  verify: 'Digest re-checked',
  analyse: 'Analysis started',
}

export const actionLabel = (value: string): string => ACTION_LABEL[value] ?? value
