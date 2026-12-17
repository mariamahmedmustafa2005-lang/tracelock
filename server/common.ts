import { Request, Response, NextFunction } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import { pool } from './db.js';
export const fail = (r: Response, s: number, code: string, message: string, details: unknown[] = []) => r.status(s).json({ error: { code, message, details } });
type H = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
export const wrap = (fn: H) => (req: Request, res: Response, next: NextFunction) => fn(req, res, next).catch((e: any) => e.code === 'ER_DUP_ENTRY'
  ? fail(res, 409, 'CONFLICT', 'This operation was already recorded.') : (console.error(e), fail(res, 500, 'SERVER_ERROR', 'Something went wrong on our side.')));
export async function tx<T>(fn: (c: PoolConnection) => Promise<T>) {
  const c = await pool.getConnection();
  try { await c.beginTransaction(); const r = await fn(c); await c.commit(); return r; } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
}

export const need = (code: string) => (_: Request, r: Response, n: NextFunction) => r.locals.u.permissions.includes(code) ? n() : fail(r, 403, 'FORBIDDEN', 'You do not have permission for this action.');
export const paged = (q: any) => ({ n: Math.min(+q.pageSize || 25, 100), p: Math.max(1, +q.page || 1) });
// sort=-uploadedAt style: only whitelisted columns reach the SQL
export const ord = (s: unknown, cols: Record<string, string>, dflt: string) => { const k = String(s ?? '').replace(/^-/, ''); return cols[k] ? ` order by ${cols[k]} ${String(s).startsWith('-') ? 'desc' : 'asc'}` : dflt; };
