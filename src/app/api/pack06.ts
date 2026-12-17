/**
 * PACK 06 data: /api/map, /api/users, /api/notifications.
 *
 * Same contract as the other packs: ask the server first, fall back to the demo
 * records in src/mock/pack06.ts, and say which one answered.
 */

import { api } from './apiClient'
import type { Loaded } from './pack02'
import { demoGraph, demoNotifications, demoUsers, type AppNotification, type AppUser, type CaseGraph } from '../../mock/pack06'

export type { AppNotification, AppUser, CaseGraph }
export type { GraphEdge, GraphNode, NodeKind } from '../../mock/pack06'

async function ask<T>(path: string, demo: () => T): Promise<Loaded<T>> {
  try {
    const data = await api.get<T>(path)
    if (data && typeof data === 'object') return { data, live: true }
  } catch {
    // No server, or it refused. The demo records fill the same shape.
  }
  return { data: demo(), live: false }
}

export function loadGraph(caseRef: string): Promise<Loaded<CaseGraph>> {
  return ask(`/map?caseRef=${encodeURIComponent(caseRef)}`, () => demoGraph(caseRef))
}

export function loadUsers(): Promise<Loaded<AppUser[]>> {
  return ask('/users', () => demoUsers())
}

export function loadNotifications(caseRefs: string[]): Promise<Loaded<AppNotification[]>> {
  const search = caseRefs.map((ref) => `caseRef=${encodeURIComponent(ref)}`).join('&')
  return ask(`/notifications${search ? `?${search}` : ''}`, () => demoNotifications(caseRefs))
}
