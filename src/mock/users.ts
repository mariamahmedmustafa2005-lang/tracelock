/**
 * MOCK USERS. Nothing here is real and no password is checked by a server.
 * The password is printed on the sign-in page on purpose, because this starter
 * has no backend yet. Delete this file once the real auth exists.
 */

export type Role = 'Admin' | 'Investigator' | 'Analyst' | 'Viewer'

export interface MockUser {
  id: string
  name: string
  email: string
  role: Role
  password: string
}

export const MOCK_USERS: MockUser[] = [
  { id: 'U-001', name: 'Dana Reyes', email: 'dana@ghostbyte.demo', role: 'Admin', password: 'trace123' },
  { id: 'U-002', name: 'Omar Haddad', email: 'omar@ghostbyte.demo', role: 'Investigator', password: 'trace123' },
  { id: 'U-003', name: 'Lina Farouk', email: 'lina@ghostbyte.demo', role: 'Analyst', password: 'trace123' },
  { id: 'U-004', name: 'Samir Khoury', email: 'samir@ghostbyte.demo', role: 'Viewer', password: 'trace123' },
]

const ALL = [
  'case.read', 'case.create', 'case.update', 'case.close',
  'evidence.read', 'evidence.upload', 'evidence.delete',
  'comparison.run', 'comparison.save',
  'custody.read', 'custody.export',
  'logs.read', 'logs.import', 'alert.review',
  'report.write', 'report.finalise',
  'timeline.read', 'timeline.write',
  'ai.ask', 'user.manage', 'settings.manage',
]

/** The permission matrix from the build pack, as data. */
export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  Admin: ALL,
  Investigator: [
    'case.read', 'case.create', 'case.update', 'case.close',
    'evidence.read', 'evidence.upload',
    'comparison.run', 'comparison.save',
    'custody.read', 'custody.export',
    'logs.read', 'logs.import', 'alert.review',
    'report.write', 'report.finalise',
    'timeline.read', 'timeline.write', 'ai.ask',
  ],
  Analyst: [
    'case.read', 'evidence.read',
    'comparison.run', 'comparison.save',
    'custody.read',
    'logs.read', 'logs.import', 'alert.review',
    'timeline.read', 'timeline.write', 'ai.ask',
  ],
  Viewer: ['case.read', 'evidence.read', 'custody.read', 'logs.read', 'timeline.read', 'ai.ask'],
}
