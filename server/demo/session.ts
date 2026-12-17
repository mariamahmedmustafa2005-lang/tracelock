/**
 * DEMO SIGN-IN (temporary).
 *
 * Demo mode has no users table, so the browser says who it is with the
 * X-TraceLock-User header: the email of one of the four demo accounts on the
 * sign-in page (src/mock/users.ts). The server looks that account up in the
 * demo store and puts it on res.locals.u, with the permissions of its role.
 *
 * This is the demo half of the one placeholder in MERGE-NOTES.md: live mode
 * replaces it with Mariam's session middleware (server/session.ts), which sets
 * the same res.locals.u = { id, name, permissions } from a real session.
 */
import type { NextFunction, Request, Response } from 'express'
import { userByEmail } from './store.js'

export function demoSession(req: Request, res: Response, next: NextFunction) {
  const email = String(req.header('x-tracelock-user') ?? '')
  const user = userByEmail(email)
  if (!user) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Sign in first. Demo mode reads the demo account from the X-TraceLock-User header.',
        details: [],
      },
    })
  }
  res.locals.u = user
  next()
}
