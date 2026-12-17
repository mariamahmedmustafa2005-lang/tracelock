/**
 * FILE COMPARISON - the live (TiDB) routes for pack 04.
 *
 *   POST /api/comparisons        compare two evidence records, store the row,
 *                                the line diffs and one custody row
 *   GET  /api/comparisons        saved comparisons, newest first, by caseRef
 *   GET  /api/comparisons/:ref   one stored comparison with its diff hunks
 *
 * The rules live in server/comparison.ts, not here: "two different files from
 * one case" is assertTwoDifferentFiles(), and the digests, the text extraction
 * and the line diff are compareBytes(). Demo mode calls the same two functions.
 *
 * Reads evidence_files, evidence_hashes and users. Writes comparisons,
 * comparison_diffs and custody_events (append only, through the helper).
 */
import { Router, type Response } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { pool } from '../db.js'
import { appendCustodyEvent } from '../helpers.js'
import { fail, need, ord, paged, tx, wrap } from '../common.js'
import { assertTwoDifferentFiles, compareBytes, toHunks, ComparisonError, type CompareSide } from '../comparison.js'

export const comparisonsRouter = Router()
const DIR = process.env.STORAGE_DIR ?? 'storage'

const CSEL = `select cm.id, cm.reference, cm.case_id caseId, c.reference caseRef, c.title caseTitle,
    ea.reference evidenceA, ea.file_name fileAName, eb.reference evidenceB, eb.file_name fileBName,
    ha.digest digestA, hb.digest digestB,
    cm.mode, cm.outcome, cm.hash_match hashMatch, cm.lines_added linesAdded, cm.lines_removed linesRemoved,
    cm.lines_changed linesChanged, cm.summary, cm.notes, cm.run_at runAt, u.full_name runBy
  from comparisons cm
  join cases c on c.id = cm.case_id
  join evidence_files ea on ea.id = cm.evidence_a_id
  join evidence_files eb on eb.id = cm.evidence_b_id
  left join evidence_hashes ha on ha.evidence_id = ea.id and ha.is_primary = 1
  left join evidence_hashes hb on hb.evidence_id = eb.id and hb.is_primary = 1
  join users u on u.id = cm.run_by
  where cm.case_id in (select case_id from case_members where user_id = ?)`

const CSORT: Record<string, string> = { runAt: 'cm.run_at', reference: 'cm.reference', outcome: 'cm.outcome' }

const shape = (row: any) => ({
  id: row.id,
  reference: row.reference,
  caseRef: row.caseRef,
  caseTitle: row.caseTitle ?? '',
  evidenceA: { reference: row.evidenceA, fileName: row.fileAName, digest: row.digestA ?? null },
  evidenceB: { reference: row.evidenceB, fileName: row.fileBName, digest: row.digestB ?? null },
  mode: row.mode,
  outcome: row.outcome,
  hashMatch: row.hashMatch === null || row.hashMatch === undefined ? null : Boolean(row.hashMatch),
  linesAdded: Number(row.linesAdded ?? 0),
  linesRemoved: Number(row.linesRemoved ?? 0),
  linesChanged: Number(row.linesChanged ?? 0),
  summary: row.summary ?? '',
  notes: row.notes ?? '',
  runBy: row.runBy,
  runAt: new Date(row.runAt).toISOString(),
})

/** One evidence record inside a case the user may open, with its bytes if they are on disk. */
async function loadSide(userId: string, caseId: string, reference: string): Promise<(CompareSide & { storageKey: string }) | null> {
  const [[row]]: any = await pool.query(
    `select e.id, e.reference, c.reference caseRef, e.file_name fileName, e.kind, e.storage_key storageKey, h.digest
       from evidence_files e
       join cases c on c.id = e.case_id
       left join evidence_hashes h on h.evidence_id = e.id and h.is_primary = 1
      where e.deleted_at is null and e.case_id = ? and e.reference = ?
        and e.case_id in (select case_id from case_members where user_id = ?)`,
    [caseId, reference, userId],
  )
  if (!row) return null
  const stored = path.join(DIR, row.storageKey)
  const bytes = fs.existsSync(stored) ? fs.readFileSync(stored) : null
  return {
    id: row.id,
    reference: row.reference,
    caseRef: row.caseRef,
    fileName: row.fileName,
    kind: row.kind,
    digest: row.digest ?? null,
    bytes,
    storageKey: row.storageKey,
  }
}

const respond = (res: Response, error: unknown) => {
  if (error instanceof ComparisonError) return fail(res, error.status, error.code, error.message, error.details)
  throw error
}

comparisonsRouter.get(
  '/comparisons',
  need('comparison.run'),
  wrap(async (req, res) => {
    const { n, p } = paged(req.query)
    const where: string[] = []
    const args: any[] = [res.locals.u.id]
    if (req.query.caseRef) {
      where.push(' and c.reference = ?')
      args.push(String(req.query.caseRef))
    }
    if (req.query.outcome) {
      where.push(' and cm.outcome = ?')
      args.push(String(req.query.outcome))
    }
    const clause = where.join('')
    const [rows]: any = await pool.query(
      CSEL + clause + ord(req.query.sort, CSORT, ' order by cm.run_at desc') + ' limit ? offset ?',
      [...args, n, (p - 1) * n],
    )
    const [[count]]: any = await pool.query(`select count(*) n from (${CSEL}${clause}) x`, args)
    res.json({ data: rows.map(shape), meta: { page: p, pageSize: n, total: Number(count.n) } })
  }),
)

comparisonsRouter.get(
  '/comparisons/:ref',
  need('comparison.run'),
  wrap(async (req, res) => {
    const [[row]]: any = await pool.query(CSEL + ' and cm.reference = ?', [res.locals.u.id, req.params.ref])
    if (!row) return fail(res, 404, 'NOT_FOUND', 'No comparison with that reference.')
    const [diffs]: any = await pool.query(
      `select line_no lineNo, line_type lineType, a_line_no aLineNo, b_line_no bLineNo, a_text aText, b_text bText
         from comparison_diffs where comparison_id = ? order by line_no`,
      [row.id],
    )
    const lines = diffs.map((line: any) => ({
      lineType: line.lineType,
      aLineNo: line.aLineNo === null ? null : Number(line.aLineNo),
      bLineNo: line.bLineNo === null ? null : Number(line.bLineNo),
      aText: line.aText,
      bText: line.bText,
    }))
    res.json({ data: { ...shape(row), hunks: toHunks(lines), diffLineCount: lines.length } })
  }),
)

comparisonsRouter.post(
  '/comparisons',
  need('comparison.run'),
  wrap(async (req, res) => {
    const user = res.locals.u
    const body = req.body ?? {}
    const caseRef = String(body.caseRef ?? '').trim()
    const refA = String(body.evidenceA ?? '').trim()
    const refB = String(body.evidenceB ?? '').trim()
    const operationId = String(body.operationId ?? '').trim()
    const save = body.save !== false

    const details: { field: string; message: string }[] = []
    if (!caseRef) details.push({ field: 'caseRef', message: 'Choose a case' })
    if (!refA) details.push({ field: 'evidenceA', message: 'Choose a file' })
    if (!refB) details.push({ field: 'evidenceB', message: 'Choose a file' })
    if (!operationId) details.push({ field: 'operationId', message: 'Required' })
    if (details.length) return fail(res, 422, 'VALIDATION_FAILED', 'Check the highlighted fields.', details)

    // Saving writes a custody row, so the two codes are both required on that
    // path. In the shipped role matrix nobody has one without the other.
    if (save && !user.permissions.includes('comparison.save')) {
      return fail(res, 403, 'FORBIDDEN', 'Saving a comparison needs comparison.save.')
    }

    // A retry with the same operationId answers with the first result.
    const [[seen]]: any = await pool.query(
      `select json_unquote(json_extract(metadata, '$.comparisonRef')) ref
         from custody_events where operation_id = ? limit 1`,
      [operationId],
    )
    if (seen?.ref) {
      const [[existing]]: any = await pool.query(CSEL + ' and cm.reference = ?', [user.id, seen.ref])
      if (existing) return res.json({ data: { ...shape(existing), hunks: [], repeated: true } })
    }

    const [[caseRow]]: any = await pool.query(
      `select c.id, c.reference, c.title from cases c join case_members m on m.case_id = c.id
        where c.reference = ? and c.deleted_at is null and m.user_id = ?`,
      [caseRef, user.id],
    )
    if (!caseRow) return fail(res, 404, 'NOT_FOUND', 'No case with that reference.')

    const a = await loadSide(user.id, caseRow.id, refA)
    const b = await loadSide(user.id, caseRow.id, refB)
    try {
      assertTwoDifferentFiles(a, b)
    } catch (error) {
      return respond(res, error)
    }
    if (!a || !b) return fail(res, 404, 'NOT_FOUND', 'Evidence not found.')

    const result = compareBytes(a, b)

    // "Compare" only looks; "Save this result" is what stores the row and the
    // custody row. A caller that leaves `save` out gets the stored comparison,
    // which is what the endpoint does by default.
    if (!save) {
      return res.json({
        data: {
          id: '',
          reference: '',
          caseRef: caseRow.reference,
          caseTitle: caseRow.title,
          evidenceA: { reference: a.reference, fileName: a.fileName, digest: result.digestA },
          evidenceB: { reference: b.reference, fileName: b.fileName, digest: result.digestB },
          mode: result.mode,
          outcome: result.outcome,
          hashMatch: result.hashMatch,
          linesAdded: result.linesAdded,
          linesRemoved: result.linesRemoved,
          linesChanged: result.linesChanged,
          summary: result.summary,
          notes: result.notes.join('\n'),
          runBy: user.name,
          runAt: new Date().toISOString(),
          hunks: toHunks(result.diffs),
          diffLineCount: result.diffs.length,
          saved: false,
        },
      })
    }

    const outcomeWord =
      result.outcome === 'identical' ? 'identical' : result.outcome === 'different' ? 'different hash' : 'not comparable'

    const id = crypto.randomUUID()
    let reference = ''

    await tx(async (connection) => {
      const [[max]]: any = await connection.query(
        'select coalesce(max(cast(substr(reference, 5) as unsigned)), 0) + 1 n from comparisons',
      )
      reference = `CMP-${String(max.n).padStart(4, '0')}`

      await connection.query(
        `insert into comparisons (id, reference, case_id, evidence_a_id, evidence_b_id, mode, outcome, hash_match,
           lines_added, lines_removed, lines_changed, summary, notes, run_by)
         values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id,
          reference,
          caseRow.id,
          a.id,
          b.id,
          result.mode,
          result.outcome,
          result.hashMatch === null ? null : result.hashMatch ? 1 : 0,
          result.linesAdded,
          result.linesRemoved,
          result.linesChanged,
          result.summary,
          result.notes.length ? result.notes.join('\n') : null,
          user.id,
        ],
      )

      // The diffs are stored one row per line so a saved comparison can be read
      // back exactly as it was run.
      for (let index = 0; index < result.diffs.length; index += 1) {
        const line = result.diffs[index]
        await connection.query(
          `insert into comparison_diffs (comparison_id, line_no, line_type, a_line_no, b_line_no, a_text, b_text)
           values (?,?,?,?,?,?,?)`,
          [id, index + 1, line.lineType, line.aLineNo, line.bLineNo, line.aText, line.bText],
        )
      }

      // One custody row for the comparison, written on the evidence A record and
      // carrying both references, so the custody page shows the comparison's
      // reference and the operation id stays unique per row.
      await appendCustodyEvent(connection, {
        caseId: caseRow.id,
        evidenceId: a.id,
        action: 'compared',
        userId: user.id,
        label: user.name,
        notes: `Comparison ${reference}: ${a.reference} vs ${b.reference} (${outcomeWord})`,
        operationId,
        metadata: {
          comparisonRef: reference,
          comparisonId: id,
          evidenceA: a.reference,
          evidenceB: b.reference,
          outcome: result.outcome,
          hashMatch: result.hashMatch,
        },
      })
    })

    const [[row]]: any = await pool.query(CSEL + ' and cm.reference = ?', [user.id, reference])
    res.status(201).json({ data: { ...shape(row), hunks: toHunks(result.diffs), notes: result.notes.join('\n') } })
  }),
)
