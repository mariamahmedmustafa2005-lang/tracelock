/**
 * PACK 06 server side (live mode): /api/map, /api/users, /api/notifications.
 *
 * Demo mode answers none of these; the front end falls back to
 * src/mock/pack06.ts, which builds the same shapes from the demo records.
 * Here they come from the real tables.
 */
import { Router } from 'express'
import { pool } from '../db.js'
import { need, wrap } from '../common.js'

export const pack06Router = Router()

type NodeKind = 'case' | 'person' | 'evidence' | 'account' | 'address' | 'alert' | 'device'

interface GraphNode {
  id: string
  label: string
  kind: NodeKind
  detail: string
}

/* --------------------------------------------------------------------- map */

pack06Router.get(
  '/map',
  need('case.read'),
  wrap(async (req: any, res: any) => {
    const caseRef = String(req.query.caseRef ?? '')
    const [[found]]: any = await pool.query(
      `select c.id, c.reference, c.title
         from cases c
         join case_members m on m.case_id = c.id and m.user_id = ?
        where c.reference = ? and c.deleted_at is null`,
      [res.locals.u.id, caseRef],
    )
    if (!found) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'No case with that reference.', details: [] } })

    const [members]: any = await pool.query(
      `select u.full_name as name, m.case_role as role
         from case_members m join users u on u.id = m.user_id where m.case_id = ?`,
      [found.id],
    )
    const [evidence]: any = await pool.query(
      `select reference, file_name, kind, status, uploaded_by
         from evidence_files where case_id = ? and deleted_at is null`,
      [found.id],
    )
    const [accounts]: any = await pool.query(
      `select actor_name as name, actor_ip as ip, count(*) as events, sum(status = 'failure') as failures
         from log_events where case_id = ? group by actor_name, actor_ip`,
      [found.id],
    )
    const [alerts]: any = await pool.query(`select reference, title, severity from alerts where case_id = ?`, [found.id])

    const nodes: GraphNode[] = []
    const edges: { id: string; from: string; to: string; label: string }[] = []
    const seen = new Set<string>()
    const addNode = (node: GraphNode) => {
      if (seen.has(node.id)) return
      seen.add(node.id)
      nodes.push(node)
    }
    const addEdge = (from: string, to: string, label: string) => edges.push({ id: `${from}->${to}`, from, to, label })

    const caseNode = `case:${found.reference}`
    addNode({ id: caseNode, label: found.reference, kind: 'case', detail: found.title })

    for (const member of members) {
      const id = `person:${member.name}`
      addNode({ id, label: member.name, kind: 'person', detail: `${member.role} on this case` })
      addEdge(caseNode, id, member.role)
    }

    for (const file of evidence) {
      const id = `evidence:${file.reference}`
      addNode({ id, label: file.file_name, kind: 'evidence', detail: `${file.reference} · ${file.kind} · ${file.status}` })
      addEdge(caseNode, id, 'evidence')
    }

    for (const account of accounts) {
      const accountId = `account:${account.name}`
      addNode({
        id: accountId,
        label: String(account.name ?? 'unknown'),
        kind: 'account',
        detail: `${account.events} log events${Number(account.failures) ? `, ${account.failures} failed` : ''}`,
      })
      addEdge(caseNode, accountId, 'logged')
      if (account.ip) {
        const addressId = `address:${account.ip}`
        addNode({ id: addressId, label: account.ip, kind: 'address', detail: `Used by ${account.name ?? 'unknown'}` })
        addEdge(accountId, addressId, 'from')
      }
    }

    for (const alert of alerts) {
      const id = `alert:${alert.reference}`
      addNode({ id, label: alert.reference, kind: 'alert', detail: `${alert.title} · ${alert.severity}` })
      addEdge(caseNode, id, 'raised')
    }

    res.json({ data: { caseRef: found.reference, title: found.title, nodes, edges } })
  }),
)

/* ------------------------------------------------------------------- users */

pack06Router.get(
  '/users',
  need('user.manage'),
  wrap(async (_req: any, res: any) => {
    const [rows]: any = await pool.query(
      `select u.id, u.full_name as name, u.email, r.code as role, r.name as roleName, u.status, u.role_id
         from users u left join roles r on r.id = u.role_id
        order by u.full_name`,
    )
    const [grants]: any = await pool.query(
      `select rp.role_id, p.code from role_permissions rp join permissions p on p.id = rp.permission_id`,
    )
    const byRole = new Map<string, string[]>()
    for (const grant of grants) {
      const list = byRole.get(grant.role_id) ?? []
      list.push(grant.code)
      byRole.set(grant.role_id, list)
    }
    res.json({
      data: rows.map((row: any) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.roleName ?? row.role ?? 'Member',
        permissions: byRole.get(row.role_id) ?? [],
        active: row.status === 'active',
      })),
    })
  }),
)

/* ----------------------------------------------------------- notifications */

pack06Router.get(
  '/notifications',
  wrap(async (req: any, res: any) => {
    const refs = [req.query.caseRef ?? []].flat().map((value: unknown) => String(value)).filter(Boolean)
    const [memberships]: any = await pool.query(
      `select c.reference from cases c join case_members m on m.case_id = c.id and m.user_id = ? where c.deleted_at is null`,
      [res.locals.u.id],
    )
    const allowed = refs.length > 0 ? refs : memberships.map((row: any) => row.reference)
    if (allowed.length === 0) return res.json({ data: [] })

    const placeholders = allowed.map(() => '?').join(', ')
    const [alerts]: any = await pool.query(
      `select a.reference, a.title, a.detail, a.severity, a.raised_at as at, c.reference as caseRef,
              exists(select 1 from alert_reviews r where r.alert_id = a.id) as reviewed
         from alerts a join cases c on c.id = a.case_id
        where c.reference in (${placeholders}) order by a.raised_at desc limit 50`,
      allowed,
    )
    const [evidence]: any = await pool.query(
      `select e.reference, e.file_name, e.status, e.uploaded_at as at, c.reference as caseRef, u.full_name as by
         from evidence_files e join cases c on c.id = e.case_id left join users u on u.id = e.uploaded_by
        where c.reference in (${placeholders}) and e.deleted_at is null order by e.uploaded_at desc limit 50`,
      allowed,
    )

    const rows = [
      ...alerts.map((row: any) => ({
        id: `alert:${row.reference}`,
        kind: 'alert',
        caseRef: row.caseRef,
        title: `${row.reference}: ${row.title}`,
        detail: row.reviewed ? 'Reviewed' : 'Waiting for a review',
        severity: row.severity,
        at: String(row.at).slice(0, 16),
      })),
      ...evidence.map((row: any) => ({
        id: `evidence:${row.reference}`,
        kind: 'evidence',
        caseRef: row.caseRef,
        title: `${row.file_name} in the evidence vault`,
        detail: `${row.reference} · ${row.status}${row.by ? ` · ${row.by}` : ''}`,
        severity: 'low',
        at: String(row.at).slice(0, 16),
      })),
    ].sort((a, b) => b.at.localeCompare(a.at))

    res.json({ data: rows })
  }),
)
