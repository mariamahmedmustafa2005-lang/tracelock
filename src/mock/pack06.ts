/**
 * PACK 06 demo records: relationship map, users, notifications.
 *
 * Everything here is derived from the records the app already ships: the demo
 * cases, members and evidence from src/mock/pack02.ts, the demo log events from
 * src/mock/pack05.ts and the role matrix from src/mock/users.ts. Nothing is
 * invented, so the map shows the same people and files the other pages show.
 */

import { DEMO_ALERTS, DEMO_CASES, DEMO_MEMBERS, demoCaseByRef, demoEvidenceFor, demoMembersFor } from './pack02'
import { demoEventsFor } from './pack05'
import { MOCK_USERS, ROLE_PERMISSIONS, type Role } from './users'

export type NodeKind = 'case' | 'person' | 'evidence' | 'account' | 'address' | 'alert' | 'device'

export interface GraphNode {
  id: string
  label: string
  kind: NodeKind
  detail: string
}

export interface GraphEdge {
  id: string
  from: string
  to: string
  label: string
}

export interface CaseGraph {
  caseRef: string
  title: string
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface AppUser {
  id: string
  name: string
  email: string
  role: Role
  permissions: string[]
  active: boolean
}

export interface AppNotification {
  id: string
  kind: 'alert' | 'evidence' | 'case'
  caseRef: string
  title: string
  detail: string
  severity: 'low' | 'medium' | 'high' | 'critical'
  at: string
}

const PRIORITY_TO_SEVERITY: Record<string, AppNotification['severity']> = {
  Low: 'low',
  Medium: 'medium',
  High: 'high',
  Critical: 'critical',
}

const KIND_LABEL: Record<NodeKind, string> = {
  case: 'Case',
  person: 'Person',
  evidence: 'Evidence',
  account: 'Account',
  address: 'Address',
  alert: 'Indicator',
  device: 'Device',
}

export function nodeKindLabel(kind: NodeKind): string {
  return KIND_LABEL[kind]
}

/** People, evidence, log accounts, addresses and indicators, all wired to the case. */
export function demoGraph(caseRef: string): CaseGraph {
  const found = demoCaseByRef(caseRef)
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  const seen = new Set<string>()

  const addNode = (node: GraphNode) => {
    if (seen.has(node.id)) return
    seen.add(node.id)
    nodes.push(node)
  }
  const addEdge = (from: string, to: string, label: string) => {
    edges.push({ id: `${from}->${to}`, from, to, label })
  }

  const caseNode = `case:${caseRef}`
  addNode({
    id: caseNode,
    label: caseRef,
    kind: 'case',
    detail: found ? found.title : 'Case',
  })

  for (const member of demoMembersFor(caseRef)) {
    const personId = `person:${member.userName}`
    addNode({ id: personId, label: member.userName, kind: 'person', detail: `${member.caseRole} on this case, ${member.workspaceRole}` })
    addEdge(caseNode, personId, member.caseRole)
  }

  for (const evidence of demoEvidenceFor(caseRef)) {
    const evidenceId = `evidence:${evidence.reference}`
    addNode({
      id: evidenceId,
      label: evidence.fileName,
      kind: 'evidence',
      detail: `${evidence.reference} · ${evidence.kind} · ${evidence.status}`,
    })
    addEdge(caseNode, evidenceId, 'evidence')
    const uploader = `person:${evidence.uploadedByName}`
    if (seen.has(uploader)) addEdge(uploader, evidenceId, 'uploaded')
  }

  const accounts = new Map<string, { events: number; addresses: Set<string>; failures: number }>()
  for (const event of demoEventsFor(caseRef)) {
    const account = accounts.get(event.actor) ?? { events: 0, addresses: new Set<string>(), failures: 0 }
    account.events += 1
    if (event.actorIp) account.addresses.add(event.actorIp)
    if (event.status === 'failure') account.failures += 1
    accounts.set(event.actor, account)
  }

  for (const [actor, account] of accounts) {
    const accountId = `account:${actor}`
    addNode({
      id: accountId,
      label: actor,
      kind: 'account',
      detail: `${account.events} log events${account.failures ? `, ${account.failures} failed` : ''}`,
    })
    addEdge(caseNode, accountId, 'logged')
    for (const address of account.addresses) {
      const addressId = `address:${address}`
      addNode({ id: addressId, label: address, kind: 'address', detail: `Used by ${actor}` })
      addEdge(accountId, addressId, 'from')
    }
  }

  for (const alert of DEMO_ALERTS.filter((row) => row.caseRef === caseRef)) {
    const alertId = `alert:${alert.reference}`
    addNode({ id: alertId, label: alert.reference, kind: 'alert', detail: `${alert.title} · ${alert.severity}` })
    addEdge(caseNode, alertId, 'raised')
  }

  return { caseRef, title: found ? found.title : caseRef, nodes, edges }
}

export function demoUsers(): AppUser[] {
  return MOCK_USERS.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: ROLE_PERMISSIONS[user.role],
    active: true,
  }))
}

/** Indicators and recent case activity, newest first, across the cases this user can see. */
export function demoNotifications(caseRefs: string[]): AppNotification[] {
  const allowed = new Set(caseRefs)
  const rows: AppNotification[] = []

  for (const alert of DEMO_ALERTS) {
    if (!allowed.has(alert.caseRef)) continue
    rows.push({
      id: `alert:${alert.reference}`,
      kind: 'alert',
      caseRef: alert.caseRef,
      title: `${alert.reference}: ${alert.title}`,
      detail: alert.reviewed ? 'Reviewed' : 'Waiting for a review',
      severity: PRIORITY_TO_SEVERITY[alert.severity],
      at: alert.raisedAt,
    })
  }

  for (const found of DEMO_CASES) {
    if (!allowed.has(found.reference)) continue
    rows.push({
      id: `case:${found.reference}`,
      kind: 'case',
      caseRef: found.reference,
      title: `${found.reference} updated`,
      detail: `${found.status} · ${found.priority} priority · lead ${found.leadName}`,
      severity: PRIORITY_TO_SEVERITY[found.priority],
      at: found.updatedAt,
    })
    for (const evidence of demoEvidenceFor(found.reference)) {
      rows.push({
        id: `evidence:${evidence.reference}`,
        kind: 'evidence',
        caseRef: found.reference,
        title: `${evidence.fileName} in the evidence vault`,
        detail: `${evidence.reference} · ${evidence.status} · ${evidence.uploadedByName}`,
        severity: 'low',
        at: evidence.uploadedAt,
      })
    }
  }

  return rows.sort((a, b) => b.at.localeCompare(a.at))
}
