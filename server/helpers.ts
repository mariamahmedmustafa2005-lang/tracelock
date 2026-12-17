// PLACEHOLDERS for Mariam's appendCustodyEvent / appendAuditLog. Replace this file with hers (same names).
// The hash formula below is only an assumption so the chain columns (chain_seq, prev_hash, row_hash) are filled.
import crypto from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
const h = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
// custody_events.operation_id is unique per ROW, so one request that writes several rows gets one derived id per row.
export const derivedOp = (op: string, key: string) => { const x = h(op + ':' + key); return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`; };

export async function appendCustodyEvent(c: PoolConnection, e: { caseId: string; evidenceId: string; action: string; userId: string | null; label: string; notes?: string; operationId: string; metadata?: object }) {
  const [rows]: any = await c.query('select chain_seq, row_hash from custody_events where case_id = ? order by chain_seq desc limit 1 for update', [e.caseId]);
  const seq = (rows[0]?.chain_seq ?? 0) + 1, prev = rows[0]?.row_hash ?? null, meta = JSON.stringify(e.metadata ?? {});
  const row = h([prev, seq, e.caseId, e.evidenceId, e.action, e.userId, e.operationId, meta].join('|'));
  await c.query('insert into custody_events (case_id, evidence_id, action, actor_user_id, actor_label, notes, operation_id, metadata, chain_seq, prev_hash, row_hash) values (?,?,?,?,?,?,?,?,?,?,?)',
    [e.caseId, e.evidenceId, e.action, e.userId, e.label, e.notes ?? null, e.operationId, meta, seq, prev, row]);
}

export async function appendAuditLog(c: PoolConnection, a: { userId: string; action: string; table?: string; targetId?: string; caseId?: string; metadata?: object }) {
  const [rows]: any = await c.query('select chain_seq, row_hash from audit_log order by chain_seq desc limit 1 for update');
  const seq = (rows[0]?.chain_seq ?? 0) + 1, prev = rows[0]?.row_hash ?? null, meta = JSON.stringify(a.metadata ?? {});
  const row = h([prev, seq, a.userId, a.action, a.targetId, meta].join('|'));
  await c.query('insert into audit_log (actor_user_id, action, target_table, target_id, case_id, metadata, chain_seq, prev_hash, row_hash) values (?,?,?,?,?,?,?,?,?)',
    [a.userId, a.action, a.table ?? null, a.targetId ?? null, a.caseId ?? null, meta, seq, prev, row]);
}
