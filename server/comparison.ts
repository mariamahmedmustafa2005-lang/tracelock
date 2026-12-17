/**
 * THE COMPARISON ENGINE - pack 04, shared by both modes and by the seed.
 *
 * Three things live here and nowhere else:
 *
 *   1. assertTwoDifferentFiles() - the "A and B must be different records" rule.
 *      The CHECK constraint was removed for TiDB, so this function is the rule.
 *      Every path that creates a comparison calls it: the live route, the demo
 *      route and the seed.
 *   2. compareBytes() - digests, text extraction, the line diff, the counts and
 *      the one-sentence summary. No database, no HTTP, so both modes compute a
 *      comparison exactly the same way.
 *   3. toHunks() - the diff grouped into hunks, because the page paginates by
 *      hunk instead of rendering a 4000-line diff whole.
 *
 * Wording is part of the contract. A comparison says whether the bytes are
 * identical. It never says why they differ, never says "modified by" and never
 * says "tampered with".
 */
import crypto from 'node:crypto'

export type DiffKind = 'same' | 'added' | 'removed' | 'changed'
export type CompareMode = 'text' | 'pdf' | 'binary'
export type CompareOutcome = 'identical' | 'different' | 'not_comparable'

export interface DiffLine {
  lineType: DiffKind
  aLineNo: number | null
  bLineNo: number | null
  aText: string | null
  bText: string | null
}

export interface Hunk {
  index: number
  aStart: number | null
  bStart: number | null
  aCount: number
  bCount: number
  lines: DiffLine[]
}

/** What the rule needs to know about one side of a comparison. */
export interface CompareSide {
  id: string
  reference: string
  caseRef: string
  fileName: string
  kind: string
  /** The SHA-256 stored in evidence_hashes (primary row), if there is one. */
  digest: string | null
  /** The bytes, when the stored file could be read. */
  bytes: Buffer | null
}

export interface CompareResult {
  mode: CompareMode
  outcome: CompareOutcome
  hashMatch: boolean | null
  digestA: string | null
  digestB: string | null
  linesAdded: number
  linesRemoved: number
  linesChanged: number
  summary: string
  diffs: DiffLine[]
  /** Things a reader has to know about this run, in plain words. */
  notes: string[]
}

/** The 422 the API answers with, carrying the same shape as every other error. */
export class ComparisonError extends Error {
  status: number
  code: string
  details: { field: string; message: string }[]

  constructor(status: number, code: string, message: string, details: { field: string; message: string }[] = []) {
    super(message)
    this.name = 'ComparisonError'
    this.status = status
    this.code = code
    this.details = details
  }
}

/**
 * THE RULE: two files from the same case, and they must be different records.
 *
 * Called from every path that creates a comparison (live route, demo route,
 * seed). Returns nothing when the pair is allowed and throws the 422 the page
 * shows next to the picker when it is not.
 */
export function assertTwoDifferentFiles(a: CompareSide | null | undefined, b: CompareSide | null | undefined): void {
  if (!a) {
    throw new ComparisonError(422, 'VALIDATION_FAILED', 'Choose a file for File A.', [
      { field: 'evidenceA', message: 'Choose a file' },
    ])
  }
  if (!b) {
    throw new ComparisonError(422, 'VALIDATION_FAILED', 'Choose a file for File B.', [
      { field: 'evidenceB', message: 'Choose a file' },
    ])
  }
  if (a.id === b.id || a.reference === b.reference) {
    throw new ComparisonError(422, 'VALIDATION_FAILED', 'Choose two different files.', [
      { field: 'evidenceB', message: 'This is the same file as File A' },
    ])
  }
  if (a.caseRef !== b.caseRef) {
    throw new ComparisonError(422, 'VALIDATION_FAILED', 'Choose two files from the same case.', [
      { field: 'evidenceB', message: 'This file belongs to another case' },
    ])
  }
}

/** The formats this app can read as text without a third-party reader. */
const TEXT_KINDS = new Set(['txt', 'csv', 'email', 'other'])

export const isTextKind = (kind: string): boolean => TEXT_KINDS.has(String(kind ?? '').toLowerCase())

/**
 * The text of a file, or null when this app cannot read it as text.
 *
 * An image, an archive, a PDF, a DOCX or an XLSX is a container: reading it as
 * text would produce noise, so the comparison says "not comparable" for the
 * text part and still compares the digests. A NUL byte in the first block is
 * treated the same way, because a file that looks binary is not diffed.
 */
export function extractText(kind: string, bytes: Buffer | null): string | null {
  if (!bytes) return null
  if (!isTextKind(kind)) return null
  const probe = bytes.subarray(0, Math.min(bytes.length, 8192))
  if (probe.includes(0)) return null
  return bytes.toString('utf8')
}

export const sha256 = (value: Buffer | string): string => crypto.createHash('sha256').update(value).digest('hex')

const splitLines = (text: string): string[] => text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')

/** A cap so a 200 000-line CSV cannot lock the process up. */
export const MAX_DIFF_LINES = 1500

interface Op {
  type: 'same' | 'added' | 'removed'
  aLineNo: number | null
  bLineNo: number | null
  aText: string | null
  bText: string | null
}

/**
 * A line diff: the longest common subsequence of the two files, then runs of
 * removals and additions that sit next to each other are paired as "changed".
 *
 * Above MAX_DIFF_LINES lines on either side the files are compared line by line
 * by position instead of by LCS, and the caller says so in the summary.
 */
export function diffLines(aText: string, bText: string): { lines: DiffLine[]; truncated: boolean } {
  const aAll = splitLines(aText)
  const bAll = splitLines(bText)
  const truncated = aAll.length > MAX_DIFF_LINES || bAll.length > MAX_DIFF_LINES
  const a = truncated ? aAll.slice(0, MAX_DIFF_LINES) : aAll
  const b = truncated ? bAll.slice(0, MAX_DIFF_LINES) : bAll

  const ops: Op[] = []
  if (truncated) {
    const width = Math.max(a.length, b.length)
    for (let i = 0; i < width; i += 1) {
      const left = i < a.length ? a[i] : null
      const right = i < b.length ? b[i] : null
      if (left === null) ops.push({ type: 'added', aLineNo: null, bLineNo: i + 1, aText: null, bText: right })
      else if (right === null) ops.push({ type: 'removed', aLineNo: i + 1, bLineNo: null, aText: left, bText: null })
      else if (left === right) ops.push({ type: 'same', aLineNo: i + 1, bLineNo: i + 1, aText: left, bText: right })
      else ops.push({ type: 'removed', aLineNo: i + 1, bLineNo: null, aText: left, bText: null })
      if (left !== null && right !== null && left !== right) {
        ops.push({ type: 'added', aLineNo: null, bLineNo: i + 1, aText: null, bText: right })
      }
    }
    return { lines: pairChanges(ops), truncated }
  }

  const n = a.length
  const m = b.length
  // lcs[i][j] = length of the LCS of a[i:] and b[j:]
  const lcs: Uint32Array[] = []
  for (let i = 0; i <= n; i += 1) lcs.push(new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }

  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: 'same', aLineNo: i + 1, bLineNo: j + 1, aText: a[i], bText: b[j] })
      i += 1
      j += 1
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      ops.push({ type: 'removed', aLineNo: i + 1, bLineNo: null, aText: a[i], bText: null })
      i += 1
    } else {
      ops.push({ type: 'added', aLineNo: null, bLineNo: j + 1, aText: null, bText: b[j] })
      j += 1
    }
  }
  while (i < n) {
    ops.push({ type: 'removed', aLineNo: i + 1, bLineNo: null, aText: a[i], bText: null })
    i += 1
  }
  while (j < m) {
    ops.push({ type: 'added', aLineNo: null, bLineNo: j + 1, aText: null, bText: b[j] })
    j += 1
  }
  return { lines: pairChanges(ops), truncated }
}

/**
 * A removed line followed by an added line is one changed line, not two.
 * Keeps the diff readable and keeps lines_changed honest.
 */
function pairChanges(ops: Op[]): DiffLine[] {
  const out: DiffLine[] = []
  let index = 0
  while (index < ops.length) {
    if (ops[index].type !== 'removed') {
      const op = ops[index]
      out.push({ lineType: op.type, aLineNo: op.aLineNo, bLineNo: op.bLineNo, aText: op.aText, bText: op.bText })
      index += 1
      continue
    }
    const removed: Op[] = []
    while (index < ops.length && ops[index].type === 'removed') {
      removed.push(ops[index])
      index += 1
    }
    const added: Op[] = []
    while (index < ops.length && ops[index].type === 'added') {
      added.push(ops[index])
      index += 1
    }
    const pairs = Math.min(removed.length, added.length)
    for (let k = 0; k < pairs; k += 1) {
      out.push({
        lineType: 'changed',
        aLineNo: removed[k].aLineNo,
        bLineNo: added[k].bLineNo,
        aText: removed[k].aText,
        bText: added[k].bText,
      })
    }
    for (let k = pairs; k < removed.length; k += 1) {
      out.push({ lineType: 'removed', aLineNo: removed[k].aLineNo, bLineNo: null, aText: removed[k].aText, bText: null })
    }
    for (let k = pairs; k < added.length; k += 1) {
      out.push({ lineType: 'added', aLineNo: null, bLineNo: added[k].bLineNo, aText: null, bText: added[k].bText })
    }
  }
  return out
}

/**
 * One comparison, from two files with their bytes.
 *
 * The digest comparison is exact. The text comparison is a separate answer and
 * is allowed to be "not comparable" while the digest comparison still works.
 */
export function compareBytes(a: CompareSide, b: CompareSide): CompareResult {
  const digestA = a.bytes ? sha256(a.bytes) : a.digest
  const digestB = b.bytes ? sha256(b.bytes) : b.digest
  const hashMatch = digestA !== null && digestB !== null ? digestA === digestB : null

  const textA = extractText(a.kind, a.bytes)
  const textB = extractText(b.kind, b.bytes)
  const notes: string[] = []

  if (!a.bytes) notes.push(`${a.reference}: the stored file is not available, so the stored digest was used.`)
  if (!b.bytes) notes.push(`${b.reference}: the stored file is not available, so the stored digest was used.`)
  if (a.bytes && a.digest && digestA && a.digest !== digestA) {
    notes.push(`${a.reference}: the stored digest is not the digest of the bytes on disk. That is an integrity indicator and needs review.`)
  }
  if (b.bytes && b.digest && digestB && b.digest !== digestB) {
    notes.push(`${b.reference}: the stored digest is not the digest of the bytes on disk. That is an integrity indicator and needs review.`)
  }

  const comparable = textA !== null && textB !== null
  const mode: CompareMode = comparable ? 'text' : a.kind === 'pdf' && b.kind === 'pdf' ? 'pdf' : 'binary'

  if (hashMatch === true) {
    return {
      mode,
      outcome: 'identical',
      hashMatch,
      digestA,
      digestB,
      linesAdded: 0,
      linesRemoved: 0,
      linesChanged: 0,
      summary:
        'SHA-256 comparison is exact: it tells you whether the bytes are identical. Both files have the same SHA-256 digest.',
      diffs: [],
      notes,
    }
  }

  if (!comparable) {
    return {
      mode,
      outcome: 'not_comparable',
      hashMatch,
      digestA,
      digestB,
      linesAdded: 0,
      linesRemoved: 0,
      linesChanged: 0,
      summary:
        'Different hash. This format cannot be read as text here, so only the digests were compared and the text part is not comparable.',
      diffs: [],
      notes,
    }
  }

  const diff = diffLines(textA, textB)
  const linesAdded = diff.lines.filter((line) => line.lineType === 'added').length
  const linesRemoved = diff.lines.filter((line) => line.lineType === 'removed').length
  const linesChanged = diff.lines.filter((line) => line.lineType === 'changed').length
  const total = linesAdded + linesRemoved + linesChanged
  if (diff.truncated) notes.push(`Only the first ${MAX_DIFF_LINES} lines of each file were compared.`)

  return {
    mode: 'text',
    outcome: 'different',
    hashMatch,
    digestA,
    digestB,
    linesAdded,
    linesRemoved,
    linesChanged,
    summary:
      total === 0
        ? 'Different hash. The text comparison found no differing lines, which means the difference is outside the text: line endings, encoding or bytes this view does not show.'
        : `Different hash. The text comparison shows ${total} line${total === 1 ? '' : 's'} that differ (${linesAdded} added, ${linesRemoved} removed, ${linesChanged} changed).`,
    diffs: diff.lines,
    notes,
  }
}

/** The diff grouped into hunks with `context` unchanged lines around each run. */
export function toHunks(lines: DiffLine[], context = 3): Hunk[] {
  const interesting: number[] = []
  lines.forEach((line, index) => {
    if (line.lineType !== 'same') interesting.push(index)
  })
  if (interesting.length === 0) return []

  const ranges: { from: number; to: number }[] = []
  for (const index of interesting) {
    const from = Math.max(0, index - context)
    const to = Math.min(lines.length - 1, index + context)
    const last = ranges[ranges.length - 1]
    if (last && from <= last.to + 1) last.to = Math.max(last.to, to)
    else ranges.push({ from, to })
  }

  return ranges.map((range, position) => {
    const slice = lines.slice(range.from, range.to + 1)
    const first = slice[0]
    const aNumbers = slice.map((line) => line.aLineNo).filter((value): value is number => value !== null)
    const bNumbers = slice.map((line) => line.bLineNo).filter((value): value is number => value !== null)
    return {
      index: position + 1,
      aStart: aNumbers.length ? Math.min(...aNumbers) : first.aLineNo,
      bStart: bNumbers.length ? Math.min(...bNumbers) : first.bLineNo,
      aCount: aNumbers.length,
      bCount: bNumbers.length,
      lines: slice,
    }
  })
}

/** The hunk header a unified diff shows: @@ -1,4 +1,6 @@ */
export function hunkHeader(hunk: Hunk): string {
  const a = `${hunk.aStart ?? 0},${hunk.aCount}`
  const b = `${hunk.bStart ?? 0},${hunk.bCount}`
  return `@@ -${a} +${b} @@`
}

/** The word the saved tables show for an outcome. */
export const outcomeLabel = (outcome: string): string =>
  outcome === 'identical' ? 'Identical' : outcome === 'different' ? 'Different' : 'Not comparable'
