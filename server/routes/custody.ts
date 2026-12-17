import { Router } from 'express';
import { pool } from '../db.js';
import { appendCustodyEvent, appendAuditLog, derivedOp } from '../helpers.js';
import { fail, need, ord, paged, tx, wrap } from '../common.js';

export const custodyRouter = Router();
// Database enum words (custody_events.action) <-> the words shown in the UI
const ACT: Record<string, string> = { uploaded: 'upload', hashed: 'hash', viewed: 'view', downloaded: 'download', analysed: 'analyse', compared: 'compare', exported: 'export', deleted: 'delete', hash_reverified: 'verify' };
const ACT_DB = Object.fromEntries(Object.entries(ACT).map(([k, v]) => [v, k]));
const CSORT: Record<string, string> = { at: 'c.occurred_at', action: 'c.action', user: 'c.actor_label' };
const CSEL = `select c.id, c.chain_seq seq, c.case_id caseId, c.evidence_id evidenceId, e.reference evidenceRef, c.action, c.actor_user_id userId, c.actor_label user, c.occurred_at at, c.operation_id operationId, c.notes, json_unquote(json_extract(c.metadata, '$.corrects')) correctsId
  from custody_events c join evidence_files e on e.id = c.evidence_id where c.case_id in (select case_id from case_members where user_id = ?)`;
const cfilter = (q: any, uid: string) => {
  const w: string[] = [], a: any[] = [uid], add = (s: string, v: any) => (w.push(' and ' + s), a.push(v));
  if (q.evidenceRef) add('e.reference = ?', q.evidenceRef); if (q.userId) add('c.actor_user_id = ?', q.userId); if (q.user) add('c.actor_label = ?', q.user);
  if (q.action) add('c.action = ?', ACT_DB[q.action] ?? q.action); if (q.from) add('c.occurred_at >= ?', q.from);
  if (q.to) add('c.occurred_at <= ?', q.to.length === 10 ? q.to + ' 23:59:59.999999' : q.to);
  return { where: w.join(''), a };
};
// custody_events has no "reference" column: COC-NNNN is shown from chain_seq (it counts per case).
const cshape = ({ seq, caseId, evidenceId, ...r }: any) => ({ ...r, reference: 'COC-' + String(seq).padStart(4, '0'), action: ACT[r.action] ?? r.action, at: new Date(r.at).toISOString(), notes: r.notes ?? '' });
const CORDER = ' order by c.occurred_at desc, c.chain_seq desc';

custodyRouter.get('/custody', need('custody.read'), wrap(async (req, res) => {
  const { where, a } = cfilter(req.query, res.locals.u.id), { n, p } = paged(req.query);
  const [rows]: any = await pool.query(CSEL + where + ord(req.query.sort, CSORT, CORDER) + ' limit ? offset ?', [...a, n, (p - 1) * n]);
  const [[t]]: any = await pool.query('select count(*) n from (' + CSEL + where + ') x', a);
  res.json({ data: rows.map(cshape), meta: { page: p, pageSize: n, total: t.n } });
}));

custodyRouter.post('/custody/export', need('custody.export'), wrap(async (req, res) => {
  const b = req.body, u = res.locals.u; if (!b.operationId) return fail(res, 422, 'VALIDATION_FAILED', 'operationId is required.');
  const { where, a } = cfilter(b, u.id), [rows]: any = await pool.query(CSEL + where + CORDER + ' limit 5000', a);
  await tx(async c => { // exporting is handling: one export row per exported record, then the CSV
    const seen = new Map<string, any>(); rows.forEach((r: any) => seen.set(r.evidenceId, r));
    for (const [evidenceId, r] of seen) await appendCustodyEvent(c, { caseId: r.caseId, evidenceId, action: 'exported', userId: u.id, label: u.name, notes: `Included in a CSV export of ${rows.length} rows`, operationId: derivedOp(b.operationId, evidenceId) });
    await appendAuditLog(c, { userId: u.id, action: 'custody.export', metadata: { rows: rows.length } });
  });
  const q = (v: string) => `"${String(v).replace(/"/g, '""')}"`, list = rows.map(cshape);
  const head = ['Record', 'Evidence', 'Action', 'User', 'Timestamp', 'Operation', ...(b.includeNotes ? ['Notes'] : [])];
  const csv = [head.join(','), ...list.map((r: any) => [r.reference, r.evidenceRef, r.action, r.user, r.at, r.operationId, ...(b.includeNotes ? [r.notes] : [])].map(q).join(','))].join('\n');
  res.setHeader('X-Row-Count', rows.length).type('text/csv').send(csv);
}));

