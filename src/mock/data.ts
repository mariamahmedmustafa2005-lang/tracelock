/**
 * MOCK DATA. Fake records so the starter has something to show.
 * Every screen that uses it must say it is mock data.
 */

export interface MockNotification {
  id: string
  title: string
  body: string
  at: string
  read: boolean
}

export const MOCK_NOTIFICATIONS: MockNotification[] = [
  { id: 'N-001', title: 'Evidence uploaded', body: 'EVD-0412 was added to TRC-2026-014.', at: '2026-12-09 09:12', read: false },
  { id: 'N-002', title: 'Indicator raised', body: 'Repeated failed logins on TRC-2026-014.', at: '2026-12-09 08:40', read: false },
  { id: 'N-003', title: 'Report generated', body: 'A draft report is ready for TRC-2026-011.', at: '2026-12-08 17:05', read: true },
]

export interface MockCase {
  reference: string
  title: string
  status: 'Open' | 'In Progress' | 'Under Review' | 'Closed'
  priority: 'Low' | 'Medium' | 'High' | 'Critical'
  lead: string
  updatedAt: string
}

export const MOCK_CASES: MockCase[] = [
  { reference: 'TRC-2026-014', title: 'Ransomware on the file server', status: 'In Progress', priority: 'Critical', lead: 'Dana Reyes', updatedAt: '2026-12-09 09:12' },
  { reference: 'TRC-2026-013', title: 'Data exfiltration from the CRM', status: 'Under Review', priority: 'High', lead: 'Omar Haddad', updatedAt: '2026-12-08 16:30' },
  { reference: 'TRC-2026-012', title: 'Phishing wave against finance', status: 'Open', priority: 'Medium', lead: 'Lina Farouk', updatedAt: '2026-12-07 11:02' },
  { reference: 'TRC-2026-011', title: 'Unauthorised access to the lab', status: 'In Progress', priority: 'High', lead: 'Dana Reyes', updatedAt: '2026-12-06 14:45' },
]
