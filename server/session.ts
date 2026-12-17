/**
 * LIVE SIGN-IN (placeholder - pack 03, kept as delivered).
 *
 * PLACEHOLDER: Mariam's session middleware replaces this file. It must set
 * res.locals.u = { id, name, permissions } exactly like this one does, and then
 * every route in the app works unchanged. See MERGE-NOTES.md.
 */
import type { NextFunction, Request, Response } from 'express'
import { pool } from './db.js'
import { fail, wrap } from './common.js'

export const liveSession = wrap(async (req: Request, res: Response, next: NextFunction) => {
  const email = process.env.DEV_USER_EMAIL
  if (!email) {
    return fail(res, 500, 'SERVER_ERROR', 'DEV_USER_EMAIL is not set. See MERGE-NOTES.md.')
  }
  const [[user]]: any = await pool.query(
    "select id, full_name name, role_id from users where email = ? and status = 'active'",
    [email],
  )
  if (!user) return fail(res, 401, 'UNAUTHENTICATED', 'Sign in required.')
  const [permissions]: any = await pool.query(
    'select p.code from role_permissions rp join permissions p on p.id = rp.permission_id where rp.role_id = ?',
    [user.role_id],
  )
  res.locals.u = { id: user.id, name: user.name, permissions: permissions.map((row: any) => row.code) }
  // pack 02's router reads the user from req.user, pack 03's from res.locals.u
  ;(req as any).user = res.locals.u
  next()
})
