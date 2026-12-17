// Demo data for the evidence module: 12 records across up to 3 cases, two versions of one file, one integrity flag,
// custody rows for each (written with the same helpers as real uploads). Run once on an empty evidence table: npm run seed
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pool } from './db.js';
import { appendCustodyEvent, derivedOp } from './helpers.js';

const DIR = process.env.STORAGE_DIR ?? 'storage'; fs.mkdirSync(DIR, { recursive: true });
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const KIND: Record<string, string> = { pdf: 'pdf', xlsx: 'xlsx', csv: 'csv', txt: 'txt', eml: 'email', zip: 'archive' };
const FILES: { n: string; c: number; s: string; src: string; v?: number }[] = [
  { n: 'backup-schedule-v1.xlsx', c: 0, s: 'analyzed', src: 'File server copy' },
  { n: 'backup-schedule-v2.xlsx', c: 0, s: 'analyzed', src: 'File server copy', v: 0 },
  { n: 'auth-export-2026-11-27.csv', c: 0, s: 'analyzed', src: 'Domain controller' },
  { n: 'ransom-note.txt', c: 0, s: 'analyzed', src: 'Reception laptop' },
  { n: 'share-audit-27nov.csv', c: 0, s: 'processing', src: 'File server' },
  { n: 'assay-register-19nov.xlsx', c: 1, s: 'analyzed', src: 'Lab share' },
  { n: 'assay-register-21nov.xlsx', c: 1, s: 'integrity_flag', src: 'Lab share' },
  { n: 'reported-phish-11nov.eml', c: 2, s: 'analyzed', src: 'Reported by staff' },
  { n: 'proxy-log-11nov.csv', c: 2, s: 'analyzed', src: 'Proxy server' },
  { n: 'key-rotation-record.pdf', c: 2, s: 'analyzed', src: 'Security team' },
  { n: 'usb-device-history.csv', c: 2, s: 'queued', src: 'Workstation export' },
  { n: 'reception-workstation.zip', c: 2, s: 'queued', src: 'Disk triage' },
];

const [[u]]: any = await pool.query('select id, full_name name from users where email = ?', [process.env.DEV_USER_EMAIL]);
if (!u) { console.error('DEV_USER_EMAIL is not an existing user.'); process.exit(1); }
const [[t]]: any = await pool.query('select count(*) n from evidence_files');
if (t.n > 0) { console.log('Evidence already exists: seed not run.'); process.exit(0); }
const [cs]: any = await pool.query('select c.id, c.reference from cases c join case_members m on m.case_id = c.id where m.user_id = ? and c.deleted_at is null order by c.reference limit 3', [u.id]);
if (!cs.length) { console.error('This user is not a member of any case.'); process.exit(1); }

const made: { ref: string; root: string; n: number }[] = [];
for (const [i, f] of FILES.entries()) {
  const c = cs[f.c % cs.length], ref = 'EVD-' + String(i + 1).padStart(4, '0'), id = crypto.randomUUID(), key = crypto.randomUUID(), op = crypto.randomUUID();
  const body = `Demo evidence ${ref}\n${f.n}\n` + 'sample line\n'.repeat(20 + i * 7), digest = sha(body);
  const stored = f.s === 'integrity_flag' ? sha('original ' + body) : digest; // flagged record: stored digest differs from the file
  const base = f.v !== undefined ? made[f.v] : undefined, root = base?.root ?? ref, ver = base ? base.n + 1 : 1;
  made.push({ ref, root, n: ver });
  fs.writeFileSync(path.join(DIR, key), body);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('insert into evidence_files (id, reference, case_id, file_name, kind, mime_type, size_bytes, storage_key, status, version_label, source, notes, uploaded_by, uploaded_at) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [id, ref, c.id, f.n, KIND[f.n.split('.').pop()!] ?? 'other', 'application/octet-stream', Buffer.byteLength(body), key, f.s, 'v' + ver, f.src, null, u.id, new Date(Date.UTC(2026, 10, 10 + i, 9, i * 5))]);
    await conn.query("insert into evidence_hashes (evidence_id, algorithm, digest, is_primary, computed_by, source) values (?, 'sha256', ?, 1, ?, 'calculated_at_upload')", [id, stored, u.id]);
    await appendCustodyEvent(conn, { caseId: c.id, evidenceId: id, action: 'uploaded', userId: u.id, label: u.name, notes: base ? `New version of ${base.ref}` : 'Evidence uploaded', operationId: op, metadata: { versionRoot: root, versionOf: base?.ref ?? null } });
    await appendCustodyEvent(conn, { caseId: c.id, evidenceId: id, action: 'hashed', userId: null, label: 'TraceLock', notes: 'SHA-256 calculated and stored.', operationId: derivedOp(op, 'hashed'), metadata: { algorithm: 'sha256', digest: stored } });
    if (f.s === 'integrity_flag') await appendCustodyEvent(conn, { caseId: c.id, evidenceId: id, action: 'hash_reverified', userId: null, label: 'TraceLock', notes: 'Different digest, needs review.', operationId: derivedOp(op, 'reverify'), metadata: { match: false, expected: stored, actual: digest } });
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}
console.log(`Seeded ${FILES.length} evidence records across ${cs.length} case(s).`);
process.exit(0);
