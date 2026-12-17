import { Router, Request, Response } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pool } from '../db.js';
import { appendCustodyEvent, appendAuditLog, derivedOp } from '../helpers.js';
import { fail, need, ord, paged, tx, wrap } from '../common.js';

export const evidenceRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024 } });
const DIR = process.env.STORAGE_DIR ?? 'storage'; fs.mkdirSync(DIR, { recursive: true });
const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');
const LABEL: Record<string, string> = { pdf: 'PDF', docx: 'DOCX', xlsx: 'XLSX', csv: 'CSV', txt: 'TXT', image: 'Image', email: 'Email', archive: 'Archive', binary: 'Binary', other: 'Other' };
const EXT: Record<string, string> = { pdf: 'pdf', docx: 'docx', xlsx: 'xlsx', csv: 'csv', txt: 'txt', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', eml: 'email', msg: 'email', zip: 'archive', rar: 'archive', '7z': 'archive', bin: 'binary', exe: 'binary' };
const kindOf = (n: string) => EXT[n.split('.').pop()!.toLowerCase()] ?? 'other';
const ESORT: Record<string, string> = { uploadedAt: 'e.uploaded_at', fileName: 'e.file_name', sizeBytes: 'e.size_bytes', reference: 'e.reference', status: 'e.status' };
// Evidence of cases the user is a member of (outside the case = 404). Digest = the primary evidence_hashes row.
const SEL = `select e.id, e.reference, e.case_id caseId, c.reference caseRef, e.file_name fileName, e.kind, e.size_bytes sizeBytes, e.status, e.version_label versionLabel,
  e.source, e.notes description, e.storage_key storageKey, e.uploaded_at uploadedAt, u.full_name uploader, h.digest sha256
  from evidence_files e join cases c on c.id = e.case_id join users u on u.id = e.uploaded_by
  left join evidence_hashes h on h.evidence_id = e.id and h.is_primary = 1
  where e.deleted_at is null and e.case_id in (select case_id from case_members where user_id = ?)`;
const shape = ({ caseId, storageKey, ...r }: any) => ({ ...r, kind: LABEL[r.kind], sizeBytes: +r.sizeBytes, uploadedAt: new Date(r.uploadedAt).toISOString(), source: r.source ?? '', description: r.description ?? '', sha256: r.sha256 ?? null });
const one = async (ref: string, uid: string) => { const [[r]]: any = await pool.query(SEL + ' and e.reference = ?', [uid, ref]); return r; };
// No "version" column exists, so versions are linked by custody_events.metadata.versionRoot on the 'uploaded' event.
const versionsOf = async (id: string) => (await pool.query(`select e.reference, e.version_label versionLabel, json_unquote(json_extract(c.metadata, '$.versionRoot')) root
  from custody_events c join evidence_files e on e.id = c.evidence_id where c.action = 'uploaded'
  and json_unquote(json_extract(c.metadata, '$.versionRoot')) = (select json_unquote(json_extract(metadata, '$.versionRoot')) from custody_events where evidence_id = ? and action = 'uploaded' limit 1)
  order by e.uploaded_at`, [id]))[0] as any[];

evidenceRouter.get('/evidence', need('evidence.read'), wrap(async (req, res) => {
  const { q = '', caseRef = '', kind = '', status = '' } = req.query as Record<string, string>, w: string[] = [], a: any[] = [res.locals.u.id];
  if (caseRef) { w.push('c.reference = ?'); a.push(caseRef); } if (kind) { w.push('e.kind = ?'); a.push(kind.toLowerCase()); } if (status) { w.push('e.status = ?'); a.push(status); }
  if (q) { w.push('(e.reference like ? or e.file_name like ? or u.full_name like ?)'); a.push(...Array(3).fill(`%${q}%`)); }
  const where = w.map(x => ' and ' + x).join(''), { n, p } = paged(req.query);
  const [rows]: any = await pool.query(SEL + where + ord(req.query.sort, ESORT, ' order by e.uploaded_at desc') + ' limit ? offset ?', [...a, n, (p - 1) * n]);
  const [[t]]: any = await pool.query('select count(*) n from (' + SEL + where + ') x', a);
  res.json({ data: rows.map(shape), meta: { page: p, pageSize: n, total: t.n } });
}));

// New upload and new version share one transaction: bytes, SHA-256 (checked against the browser's), record, hash row, custody rows, audit row.
async function ingest(req: Request, res: Response, base?: any) {
  const f = req.file, b = req.body, op = b.operationId, u = res.locals.u, d: unknown[] = [];
  let caseId = base?.caseId, caseRef = base?.caseRef;
  if (!f) d.push({ field: 'file', message: 'Choose a file' }); if (!op) d.push({ field: 'operationId', message: 'Required' });
  if (!base) {
    const [[c]]: any = b.caseRef ? await pool.query('select c.id, c.reference from cases c join case_members m on m.case_id = c.id where c.reference = ? and c.deleted_at is null and m.user_id = ?', [b.caseRef, u.id]) : [[]];
    if (!c) d.push({ field: 'caseRef', message: 'Choose one of your cases' }); else { caseId = c.id; caseRef = c.reference; }
  }
  if (d.length) return fail(res, 422, 'VALIDATION_FAILED', 'Please fix the highlighted fields.', d);
  const digest = sha(f!.buffer), bad = !!b.clientSha256 && b.clientSha256 !== digest, key = crypto.randomUUID();
  let ref = '';
  try {
    await tx(async c => {
      const [[m]]: any = await c.query("select coalesce(max(cast(substr(reference, 5) as unsigned)), 0) + 1 n from evidence_files");
      ref = 'EVD-' + String(m.n).padStart(4, '0');
      const id = crypto.randomUUID(), vs = base ? await versionsOf(base.id) : [], root = vs[0]?.root ?? base?.reference ?? ref;
      await c.query('insert into evidence_files (id, reference, case_id, file_name, kind, mime_type, size_bytes, storage_key, status, version_label, source, notes, uploaded_by) values (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [id, ref, caseId, f!.originalname, kindOf(f!.originalname), f!.mimetype || 'application/octet-stream', f!.size, key, bad ? 'integrity_flag' : 'queued', 'v' + (vs.length + 1), b.source || null, b.description || null, u.id]);
      await c.query("insert into evidence_hashes (evidence_id, algorithm, digest, is_primary, computed_by, source) values (?, 'sha256', ?, 1, ?, 'calculated_at_upload')", [id, digest, u.id]);
      await appendCustodyEvent(c, { caseId, evidenceId: id, action: 'uploaded', userId: u.id, label: u.name, notes: base ? `New version of ${base.reference}` : 'Evidence uploaded', operationId: op, metadata: { versionRoot: root, versionOf: base?.reference ?? null } });
      await appendCustodyEvent(c, { caseId, evidenceId: id, action: 'hashed', userId: null, label: 'TraceLock', notes: 'SHA-256 calculated and stored.', operationId: derivedOp(op, 'hashed'), metadata: { algorithm: 'sha256', digest } });
      await appendAuditLog(c, { userId: u.id, action: 'evidence.upload', table: 'evidence_files', targetId: id, caseId, metadata: { reference: ref, integrityFlag: bad } });
      fs.writeFileSync(path.join(DIR, key), f!.buffer); // file written last, inside the transaction: a failure rolls the rows back
    });
  } catch (e) { fs.rmSync(path.join(DIR, key), { force: true }); throw e; }
  res.status(201).json({ data: { ...shape(await one(ref, u.id)), digestMismatch: bad ? { browser: b.clientSha256, server: digest } : null } });
}
evidenceRouter.post('/evidence', need('evidence.upload'), upload.single('file'), wrap((req, res) => ingest(req, res)));
evidenceRouter.post('/evidence/:ref/versions', need('evidence.upload'), upload.single('file'), wrap(async (req, res) => { const r = await one(req.params.ref, res.locals.u.id); return r ? ingest(req, res, r) : fail(res, 404, 'NOT_FOUND', 'Evidence not found.'); }));

evidenceRouter.get('/evidence/:ref', need('evidence.read'), wrap(async (req, res) => {
  const r = await one(req.params.ref, res.locals.u.id); if (!r) return fail(res, 404, 'NOT_FOUND', 'Evidence not found.');
  const vop = String(req.query.operationId ?? ''); // opening a record is handling: one 'viewed' row per visit (a repeat of the same operationId is ignored)
  if (vop) try { await tx(c => appendCustodyEvent(c, { caseId: r.caseId, evidenceId: r.id, action: 'viewed', userId: res.locals.u.id, label: res.locals.u.name, notes: 'Evidence record opened', operationId: vop })); } catch (e: any) { if (e.code !== 'ER_DUP_ENTRY') throw e; }
  res.json({ data: { ...shape(r), versions: (await versionsOf(r.id)).map(v => ({ reference: v.reference, versionLabel: v.versionLabel })) } });
}));

evidenceRouter.get('/evidence/:ref/download', need('evidence.read'), wrap(async (req, res) => {
  const r = await one(req.params.ref, res.locals.u.id), op = String(req.query.operationId ?? '');
  if (!r) return fail(res, 404, 'NOT_FOUND', 'Evidence not found.'); if (!op) return fail(res, 422, 'VALIDATION_FAILED', 'operationId is required.');
  const p = path.join(DIR, r.storageKey); if (!fs.existsSync(p)) return fail(res, 404, 'NOT_FOUND', 'The stored file is not available.');
  await tx(c => appendCustodyEvent(c, { caseId: r.caseId, evidenceId: r.id, action: 'downloaded', userId: res.locals.u.id, label: res.locals.u.name, notes: 'Downloaded from the vault', operationId: op })); // row first, bytes after
  res.attachment(r.fileName); fs.createReadStream(p).on('error', () => res.destroy()).pipe(res); // streamed, after the custody row
}));

evidenceRouter.post('/evidence/:ref/verify', need('evidence.read'), wrap(async (req, res) => {
  const r = await one(req.params.ref, res.locals.u.id), op = req.body.operationId;
  if (!r) return fail(res, 404, 'NOT_FOUND', 'Evidence not found.'); if (!op) return fail(res, 422, 'VALIDATION_FAILED', 'operationId is required.');
  const p = path.join(DIR, r.storageKey); if (!fs.existsSync(p)) return fail(res, 404, 'NOT_FOUND', 'The stored file is not available.');
  const actual = sha(fs.readFileSync(p)), expected = r.sha256 ?? actual, match = expected === actual;
  await tx(async c => {
    if (!r.sha256) await c.query("insert into evidence_hashes (evidence_id, algorithm, digest, is_primary, computed_by, source) values (?, 'sha256', ?, 1, ?, 'calculated_at_recheck')", [r.id, actual, res.locals.u.id]);
    await appendCustodyEvent(c, { caseId: r.caseId, evidenceId: r.id, action: 'hash_reverified', userId: res.locals.u.id, label: res.locals.u.name, notes: match ? 'Digest matches the stored value.' : 'Different digest, needs review.', operationId: op, metadata: { match, expected, actual } });
  });
  res.json({ data: { match, expected, actual, checkedAt: new Date().toISOString() } });
}));

