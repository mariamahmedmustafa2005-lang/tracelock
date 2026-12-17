/**
 * DEMO RECORDS FOR PACK 02 (Dashboard, Cases, Case detail).
 *
 * Every value in this file is copied from db/seed.sql, the same seed the
 * database is loaded with, so the demo screens show the records the team will
 * see once /api/dashboard and /api/cases answer. Nothing here is invented:
 *   users, cases, case_members, case_notes, evidence_files, evidence_hashes,
 *   alerts, alert_reviews.
 *
 * Two tables are empty in the seed, so their tabs are empty in the demo too:
 * timeline_events and reports.
 *
 * When the server is running, src/app/api/pack02.ts asks it first and only
 * falls back to these records when it does not answer.
 */

export type CaseStatus = 'Open' | 'In Progress' | 'Under Review' | 'Closed'
export type CasePriority = 'Low' | 'Medium' | 'High' | 'Critical'
export type EvidenceStatus = 'Queued' | 'Processing' | 'Analyzed' | 'Integrity flag'

export interface DemoUser {
  id: string
  name: string
  email: string
  role: 'Admin' | 'Investigator' | 'Analyst' | 'Viewer'
}

export interface DemoCase {
  id: string
  reference: string
  title: string
  caseType: string
  priority: CasePriority
  status: CaseStatus
  leadId: string | null
  leadName: string
  summary: string
  /** Null or absent on most seeded cases: both fields are optional on the form. */
  clientName?: string | null
  clientContact?: string | null
  tags: string[]
  openedAt: string
  closedAt: string | null
  updatedAt: string
  deletedAt: string | null
}

export interface DemoMember {
  caseRef: string
  userId: string
  userName: string
  caseRole: 'lead' | 'member' | 'observer'
  workspaceRole: string
  access: 'Read and write' | 'Read only'
  addedAt: string
}

export interface DemoNote {
  caseRef: string
  authorId: string
  authorName: string
  body: string
  pinned: boolean
  createdAt: string
}

export interface DemoEvidence {
  reference: string
  caseRef: string
  fileName: string
  kind: string
  mimeType: string
  sizeBytes: number
  status: EvidenceStatus
  versionLabel: string
  uploadedByName: string
  uploadedAt: string
  sha256: string
}

export interface DemoAlert {
  reference: string
  caseRef: string
  severity: CasePriority
  title: string
  detail: string
  raisedAt: string
  reviewed: boolean
  decision: string | null
}


export const DEMO_USERS: DemoUser[] = [
  { id: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", name: "Dana Reyes", email: "dana.reyes@ghostbyte.example", role: "Admin" },
  { id: "8fbd4ca1-a800-5b30-b179-f4aab460f0b0", name: "Karim Fahmy", email: "karim.fahmy@ghostbyte.example", role: "Admin" },
  { id: "84c4906f-c25b-51d6-9f03-0604bcef891d", name: "Omar Haddad", email: "omar.haddad@ghostbyte.example", role: "Investigator" },
  { id: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", name: "Nadia Salem", email: "nadia.salem@ghostbyte.example", role: "Investigator" },
  { id: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", name: "Yousef Amin", email: "yousef.amin@ghostbyte.example", role: "Investigator" },
  { id: "413ac964-3958-5796-b1ce-e5ee45d2c58d", name: "Rania Youssef", email: "rania.youssef@ghostbyte.example", role: "Investigator" },
  { id: "fa8e5fec-5198-5245-8dd1-4449082479ed", name: "Lina Farouk", email: "lina.farouk@ghostbyte.example", role: "Analyst" },
  { id: "7d548d41-6b9c-5892-82e7-252589639063", name: "Hala Mansour", email: "hala.mansour@ghostbyte.example", role: "Analyst" },
  { id: "6b41255e-d147-54b1-9486-5cdfec7c7cb5", name: "Samir Khoury", email: "samir.khoury@ghostbyte.example", role: "Viewer" },
  { id: "9fbcea2b-3acb-5c69-bdfe-a8d34ed0a6bd", name: "Tarek Saleh", email: "tarek.saleh@ghostbyte.example", role: "Viewer" },
]

export const DEMO_CASES: DemoCase[] = [
  { id: "f754827a-3e5d-51c8-8067-5ff788b11fe6", reference: "TRC-2026-001", title: "Ransomware on the head-office file server", caseType: "Ransomware", priority: "Critical", status: "In Progress",
    leadId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", leadName: "Dana Reyes", summary: "Shares on FS-01 renamed to .lockd and a ransom note left in every root folder. Backups were reachable from the same server account.", tags: ["ransomware","server","backup"],
    openedAt: "2026-11-12 06:40", closedAt: null, updatedAt: "2026-11-12 06:40", deletedAt: null,
    clientName: "Nile Delta Foods", clientContact: "security@niledelta.example" },
  { id: "97b15d7c-a3ac-5056-bb02-bf6e3d4cabcd", reference: "TRC-2026-002", title: "Customer list offered for sale after a CRM export", caseType: "Data exfiltration", priority: "High", status: "Under Review",
    leadId: "84c4906f-c25b-51d6-9f03-0604bcef891d", leadName: "Omar Haddad", summary: "A 41,000-row customer export left the CRM on a Friday evening and appeared on a forum the next week.", tags: ["exfiltration","crm","customer-data"],
    openedAt: "2026-11-18 09:15", closedAt: null, updatedAt: "2026-11-18 09:15", deletedAt: null,
    clientName: "Cairo Retail Group", clientContact: "+20 100 555 0142" },
  { id: "04020a5d-323f-549d-b04f-0d98f4fe9074", reference: "TRC-2026-003", title: "Phishing wave against the finance team", caseType: "Phishing", priority: "Medium", status: "Open",
    leadId: "fa8e5fec-5198-5245-8dd1-4449082479ed", leadName: "Lina Farouk", summary: "Nine finance mailboxes received the same payment-redirect message from a spoofed supplier address.", tags: ["phishing","finance"],
    openedAt: "2026-12-02 11:05", closedAt: null, updatedAt: "2026-12-02 11:05", deletedAt: null,
    clientName: "Suez Canal Logistics", clientContact: "it@suezlogistics.example" },
  { id: "d6ed627e-cd7c-58b9-bc3d-43ecc33e1327", reference: "TRC-2026-004", title: "Unauthorised access to the research lab workstations", caseType: "Unauthorised access", priority: "High", status: "In Progress",
    leadId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", leadName: "Nadia Salem", summary: "Two lab machines were unlocked and used outside working hours with a shared local account.", tags: ["unauthorised-access","lab"],
    openedAt: "2026-10-27 14:20", closedAt: null, updatedAt: "2026-10-27 14:20", deletedAt: null,
    clientName: "Nile University Research Lab", clientContact: "lab@nileuniversity.example" },
  { id: "52c3acf9-ef55-53bd-bfcd-c4cd446ffc01", reference: "TRC-2026-005", title: "Payroll register edited before the November run", caseType: "Other", priority: "High", status: "Closed",
    leadId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", leadName: "Yousef Amin", summary: "One bank account in the payroll register was replaced two days before the run. The payment was stopped in time.", tags: ["payroll","insider"],
    openedAt: "2026-10-05 08:50", closedAt: "2026-11-02 16:10", updatedAt: "2026-11-02 16:10", deletedAt: null,
    clientName: "Delta Textiles", clientContact: "hr@deltatextiles.example" },
  { id: "b871320c-daef-5f7c-a8b6-c17de39f2802", reference: "TRC-2026-006", title: "USB drive used to copy accounting files", caseType: "Data exfiltration", priority: "Medium", status: "Open",
    leadId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", leadName: "Yousef Amin", summary: "A USB drive was mounted on the accounting laptop and 1,180 files were copied in eleven minutes.", tags: ["usb","accounting"],
    openedAt: "2026-12-06 13:35", closedAt: null, updatedAt: "2026-12-06 13:35", deletedAt: null,
    clientName: "Cairo Accounting Partners", clientContact: "office@cairoaccounting.example" },
  { id: "32356059-d62c-591f-8557-b05109daa16f", reference: "TRC-2026-007", title: "Pricing sheet posted on a public forum", caseType: "Data exfiltration", priority: "High", status: "Under Review",
    leadId: "84c4906f-c25b-51d6-9f03-0604bcef891d", leadName: "Omar Haddad", summary: "The Q4 price list appeared on a reseller forum with our internal margin column still attached.", tags: ["pricing","leak"],
    openedAt: "2026-09-21 10:10", closedAt: null, updatedAt: "2026-09-21 10:10", deletedAt: null,
    clientName: "Zamalek Furniture", clientContact: "sales@zamalekfurniture.example" },
  { id: "5cbf9dd1-db31-5390-86cf-e3ff281c81e4", reference: "TRC-2026-008", title: "Card-stealing malware on the shop terminals", caseType: "Other", priority: "Critical", status: "Closed",
    leadId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", leadName: "Dana Reyes", summary: "Memory-scraping malware found on three point-of-sale terminals in the Cairo shop.", tags: ["malware","pos","payments"],
    openedAt: "2026-07-14 07:30", closedAt: "2026-08-19 12:00", updatedAt: "2026-08-19 12:00", deletedAt: null,
    clientName: "Zahra Pharmacies", clientContact: "+20 122 555 0188" },
  { id: "49ce9129-5956-51c7-aa25-d48cab14d630", reference: "TRC-2026-009", title: "Mailbox forwarding set up before a resignation", caseType: "Policy violation", priority: "Medium", status: "In Progress",
    leadId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", leadName: "Nadia Salem", summary: "A hidden forwarding rule sent every inbound message to a personal address for nineteen days.", tags: ["email","insider","policy"],
    openedAt: "2026-11-24 15:45", closedAt: null, updatedAt: "2026-11-24 15:45", deletedAt: null,
    clientName: "Pyramids Media", clientContact: "it@pyramidsmedia.example" },
  { id: "f30e8e7f-5a31-5e9d-bba9-c650f346cb2c", reference: "TRC-2026-010", title: "Shared drive open to the whole company for eight months", caseType: "Policy violation", priority: "Low", status: "Closed",
    leadId: "fa8e5fec-5198-5245-8dd1-4449082479ed", leadName: "Lina Farouk", summary: "The contracts share was readable by every account, including two contractor logins.", tags: ["permissions","policy"],
    openedAt: "2026-06-09 09:00", closedAt: "2026-07-01 11:30", updatedAt: "2026-07-01 11:30", deletedAt: null,
    clientName: "Nile Delta Hospital", clientContact: "records@niledeltahospital.example" },
  { id: "45602e12-43e9-56cc-938b-05df3b04c6f3", reference: "TRC-2026-011", title: "Password spraying against the VPN gateway", caseType: "Unauthorised access", priority: "High", status: "In Progress",
    leadId: "84c4906f-c25b-51d6-9f03-0604bcef891d", leadName: "Omar Haddad", summary: "Six hundred failed sign-ins across forty accounts in one hour from a single address range.", tags: ["vpn","brute-force"],
    openedAt: "2026-11-30 22:05", closedAt: null, updatedAt: "2026-11-30 22:05", deletedAt: null,
    clientName: "Tanta Textiles", clientContact: "hr@tantatextiles.example" },
  { id: "94fa337b-035f-5013-a837-5f01605bdd5e", reference: "TRC-2026-012", title: "Admin account signed in from two countries in one hour", caseType: "Unauthorised access", priority: "Critical", status: "Under Review",
    leadId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", leadName: "Dana Reyes", summary: "The backup admin account signed in from Cairo and from Frankfurt fifty-one minutes apart.", tags: ["admin","account-takeover"],
    openedAt: "2026-12-04 08:20", closedAt: null, updatedAt: "2026-12-04 08:20", deletedAt: null,
    clientName: "Cairo Airport Services", clientContact: "security@cairoairport.example" },
  { id: "ea026108-22fe-5797-81a4-631219afe267", reference: "TRC-2026-013", title: "Fake invoice from a look-alike supplier domain", caseType: "Phishing", priority: "Medium", status: "Open",
    leadId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", leadName: "Yousef Amin", summary: "An invoice arrived from a domain one character away from a real supplier, with new bank details.", tags: ["phishing","invoice","finance"],
    openedAt: "2026-12-01 10:40", closedAt: null, updatedAt: "2026-12-01 10:40", deletedAt: null,
    clientName: "Mansoura Engineering", clientContact: "office@mansouraeng.example" },
  { id: "6e374e34-0247-5768-b446-23f7260f3ab8", reference: "TRC-2026-014", title: "Ransomware on the Alexandria branch NAS", caseType: "Ransomware", priority: "High", status: "In Progress",
    leadId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", leadName: "Nadia Salem", summary: "The branch NAS encrypted overnight. The same note text as the July shop incident.", tags: ["ransomware","nas","branch"],
    openedAt: "2026-08-30 05:55", closedAt: null, updatedAt: "2026-08-30 05:55", deletedAt: null,
    clientName: "Alexandria Shipping Co.", clientContact: "it@alexshipping.example" },
  { id: "10b6ba06-2ed8-583a-bccc-4e4dd123c1b9", reference: "TRC-2026-015", title: "Data leaving the lab network over DNS", caseType: "Data exfiltration", priority: "High", status: "Open",
    leadId: "84c4906f-c25b-51d6-9f03-0604bcef891d", leadName: "Omar Haddad", summary: "One lab workstation sent 60,000 TXT queries to a single domain over two nights.", tags: ["dns","exfiltration","lab"],
    openedAt: "2026-12-07 16:25", closedAt: null, updatedAt: "2026-12-07 16:25", deletedAt: null,
    clientName: "Port Said Freight", clientContact: "ops@portsaidfreight.example" },
  { id: "9a6a98ab-b882-555a-9e82-c111f10f7e36", reference: "TRC-2026-016", title: "Pricing sheet copied to a personal drive before a handover", caseType: "Policy violation", priority: "Medium", status: "Under Review",
    leadId: "fa8e5fec-5198-5245-8dd1-4449082479ed", leadName: "Lina Farouk", summary: "A pricing workbook was downloaded to a personal cloud folder the day before a role handover.", tags: ["pricing","insider"],
    openedAt: "2026-10-13 12:00", closedAt: null, updatedAt: "2026-10-13 12:00", deletedAt: null,
    clientName: "Helwan Steel", clientContact: "it@helwansteel.example" },
  { id: "53906e82-1562-56a5-9948-f5aa505fae86", reference: "TRC-2026-017", title: "Credential stuffing on the customer portal", caseType: "Unauthorised access", priority: "Medium", status: "Closed",
    leadId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", leadName: "Dana Reyes", summary: "Eleven thousand sign-in attempts against the customer portal from a residential proxy pool.", tags: ["portal","credential-stuffing"],
    openedAt: "2026-07-28 03:10", closedAt: "2026-09-03 10:45", updatedAt: "2026-09-03 10:45", deletedAt: null,
    clientName: "Nile Bank Customer Portal", clientContact: "security@nilebank.example" },
  { id: "1c1c4a06-6bbb-5ddf-b570-1ec8d54d41cb", reference: "TRC-2026-018", title: "Backup retention shortened two days before the outage", caseType: "Other", priority: "High", status: "Under Review",
    leadId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", leadName: "Yousef Amin", summary: "The nightly backup job was edited to keep one copy instead of thirty, two days before the disk failure.", tags: ["backup","insider"],
    openedAt: "2026-09-08 09:40", closedAt: null, updatedAt: "2026-09-08 09:40", deletedAt: null,
    clientName: "Aswan Tourism Group", clientContact: "+20 122 555 0199" },
  { id: "bb4f0274-f3f1-52ea-adde-8cb61c19497a", reference: "TRC-2026-019", title: "Encrypted laptop left on a train", caseType: "Other", priority: "Low", status: "Closed",
    leadId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", leadName: "Nadia Salem", summary: "A sales laptop was left on the Alexandria to Cairo service. Disk encryption was confirmed on.", tags: ["laptop","loss"],
    openedAt: "2026-06-22 18:30", closedAt: "2026-06-30 09:15", updatedAt: "2026-06-30 09:15", deletedAt: null,
    clientName: "Giza Logistics", clientContact: "ops@gizalogistics.example" },
  { id: "ee30bff8-09e8-5f2e-aba2-6f5c6fd7074a", reference: "TRC-2026-020", title: "QR code on a fake HR portal page", caseType: "Phishing", priority: "Low", status: "Open",
    leadId: "fa8e5fec-5198-5245-8dd1-4449082479ed", leadName: "Lina Farouk", summary: "Staff were sent a link to a copy of the HR portal that asked them to scan a QR code to keep their leave balance.", tags: ["phishing","hr","qr"],
    openedAt: "2026-12-08 09:05", closedAt: null, updatedAt: "2026-12-08 09:05", deletedAt: null,
    clientName: "Sphinx Pharmaceuticals", clientContact: "it@sphinxpharma.example" },
]

export const DEMO_MEMBERS: DemoMember[] = [
  { caseRef: "TRC-2026-001", userId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", userName: "Dana Reyes", caseRole: "lead", workspaceRole: "Admin", access: "Read and write", addedAt: "2026-11-12 06:40" },
  { caseRef: "TRC-2026-001", userId: "84c4906f-c25b-51d6-9f03-0604bcef891d", userName: "Omar Haddad", caseRole: "member", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-11-12 06:50" },
  { caseRef: "TRC-2026-001", userId: "7d548d41-6b9c-5892-82e7-252589639063", userName: "Hala Mansour", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-11-12 07:00" },
  { caseRef: "TRC-2026-002", userId: "84c4906f-c25b-51d6-9f03-0604bcef891d", userName: "Omar Haddad", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-11-18 09:15" },
  { caseRef: "TRC-2026-002", userId: "7d548d41-6b9c-5892-82e7-252589639063", userName: "Hala Mansour", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-11-18 09:25" },
  { caseRef: "TRC-2026-002", userId: "6b41255e-d147-54b1-9486-5cdfec7c7cb5", userName: "Samir Khoury", caseRole: "observer", workspaceRole: "Viewer", access: "Read only", addedAt: "2026-11-18 09:35" },
  { caseRef: "TRC-2026-003", userId: "fa8e5fec-5198-5245-8dd1-4449082479ed", userName: "Lina Farouk", caseRole: "lead", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-12-02 11:05" },
  { caseRef: "TRC-2026-003", userId: "8fbd4ca1-a800-5b30-b179-f4aab460f0b0", userName: "Karim Fahmy", caseRole: "observer", workspaceRole: "Admin", access: "Read only", addedAt: "2026-12-02 11:15" },
  { caseRef: "TRC-2026-004", userId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", userName: "Nadia Salem", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-10-27 14:20" },
  { caseRef: "TRC-2026-004", userId: "84c4906f-c25b-51d6-9f03-0604bcef891d", userName: "Omar Haddad", caseRole: "member", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-10-27 14:30" },
  { caseRef: "TRC-2026-004", userId: "7d548d41-6b9c-5892-82e7-252589639063", userName: "Hala Mansour", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-10-27 14:40" },
  { caseRef: "TRC-2026-005", userId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", userName: "Yousef Amin", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-10-05 08:50" },
  { caseRef: "TRC-2026-005", userId: "fa8e5fec-5198-5245-8dd1-4449082479ed", userName: "Lina Farouk", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-10-05 09:00" },
  { caseRef: "TRC-2026-006", userId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", userName: "Yousef Amin", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-12-06 13:35" },
  { caseRef: "TRC-2026-006", userId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", userName: "Nadia Salem", caseRole: "member", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-12-06 13:45" },
  { caseRef: "TRC-2026-007", userId: "84c4906f-c25b-51d6-9f03-0604bcef891d", userName: "Omar Haddad", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-09-21 10:10" },
  { caseRef: "TRC-2026-007", userId: "7d548d41-6b9c-5892-82e7-252589639063", userName: "Hala Mansour", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-09-21 10:20" },
  { caseRef: "TRC-2026-008", userId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", userName: "Dana Reyes", caseRole: "lead", workspaceRole: "Admin", access: "Read and write", addedAt: "2026-07-14 07:30" },
  { caseRef: "TRC-2026-008", userId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", userName: "Yousef Amin", caseRole: "member", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-07-14 07:40" },
  { caseRef: "TRC-2026-008", userId: "7d548d41-6b9c-5892-82e7-252589639063", userName: "Hala Mansour", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-07-14 07:50" },
  { caseRef: "TRC-2026-009", userId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", userName: "Nadia Salem", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-11-24 15:45" },
  { caseRef: "TRC-2026-009", userId: "fa8e5fec-5198-5245-8dd1-4449082479ed", userName: "Lina Farouk", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-11-24 15:55" },
  { caseRef: "TRC-2026-010", userId: "fa8e5fec-5198-5245-8dd1-4449082479ed", userName: "Lina Farouk", caseRole: "lead", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-06-09 09:00" },
  { caseRef: "TRC-2026-010", userId: "8fbd4ca1-a800-5b30-b179-f4aab460f0b0", userName: "Karim Fahmy", caseRole: "observer", workspaceRole: "Admin", access: "Read only", addedAt: "2026-06-09 09:10" },
  { caseRef: "TRC-2026-011", userId: "84c4906f-c25b-51d6-9f03-0604bcef891d", userName: "Omar Haddad", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-11-30 22:05" },
  { caseRef: "TRC-2026-011", userId: "7d548d41-6b9c-5892-82e7-252589639063", userName: "Hala Mansour", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-11-30 22:15" },
  { caseRef: "TRC-2026-012", userId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", userName: "Dana Reyes", caseRole: "lead", workspaceRole: "Admin", access: "Read and write", addedAt: "2026-12-04 08:20" },
  { caseRef: "TRC-2026-012", userId: "8fbd4ca1-a800-5b30-b179-f4aab460f0b0", userName: "Karim Fahmy", caseRole: "observer", workspaceRole: "Admin", access: "Read only", addedAt: "2026-12-04 08:30" },
  { caseRef: "TRC-2026-012", userId: "84c4906f-c25b-51d6-9f03-0604bcef891d", userName: "Omar Haddad", caseRole: "member", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-12-04 08:40" },
  { caseRef: "TRC-2026-013", userId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", userName: "Yousef Amin", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-12-01 10:40" },
  { caseRef: "TRC-2026-013", userId: "fa8e5fec-5198-5245-8dd1-4449082479ed", userName: "Lina Farouk", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-12-01 10:50" },
  { caseRef: "TRC-2026-014", userId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", userName: "Nadia Salem", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-08-30 05:55" },
  { caseRef: "TRC-2026-014", userId: "84c4906f-c25b-51d6-9f03-0604bcef891d", userName: "Omar Haddad", caseRole: "member", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-08-30 06:05" },
  { caseRef: "TRC-2026-015", userId: "84c4906f-c25b-51d6-9f03-0604bcef891d", userName: "Omar Haddad", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-12-07 16:25" },
  { caseRef: "TRC-2026-015", userId: "7d548d41-6b9c-5892-82e7-252589639063", userName: "Hala Mansour", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-12-07 16:35" },
  { caseRef: "TRC-2026-016", userId: "fa8e5fec-5198-5245-8dd1-4449082479ed", userName: "Lina Farouk", caseRole: "lead", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-10-13 12:00" },
  { caseRef: "TRC-2026-016", userId: "8fbd4ca1-a800-5b30-b179-f4aab460f0b0", userName: "Karim Fahmy", caseRole: "observer", workspaceRole: "Admin", access: "Read only", addedAt: "2026-10-13 12:10" },
  { caseRef: "TRC-2026-017", userId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", userName: "Dana Reyes", caseRole: "lead", workspaceRole: "Admin", access: "Read and write", addedAt: "2026-07-28 03:10" },
  { caseRef: "TRC-2026-017", userId: "7d548d41-6b9c-5892-82e7-252589639063", userName: "Hala Mansour", caseRole: "member", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-07-28 03:20" },
  { caseRef: "TRC-2026-018", userId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", userName: "Yousef Amin", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-09-08 09:40" },
  { caseRef: "TRC-2026-018", userId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", userName: "Nadia Salem", caseRole: "member", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-09-08 09:50" },
  { caseRef: "TRC-2026-019", userId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", userName: "Nadia Salem", caseRole: "lead", workspaceRole: "Investigator", access: "Read and write", addedAt: "2026-06-22 18:30" },
  { caseRef: "TRC-2026-019", userId: "8fbd4ca1-a800-5b30-b179-f4aab460f0b0", userName: "Karim Fahmy", caseRole: "observer", workspaceRole: "Admin", access: "Read only", addedAt: "2026-06-22 18:40" },
  { caseRef: "TRC-2026-020", userId: "fa8e5fec-5198-5245-8dd1-4449082479ed", userName: "Lina Farouk", caseRole: "lead", workspaceRole: "Analyst", access: "Read and write", addedAt: "2026-12-08 09:05" },
  { caseRef: "TRC-2026-020", userId: "8fbd4ca1-a800-5b30-b179-f4aab460f0b0", userName: "Karim Fahmy", caseRole: "observer", workspaceRole: "Admin", access: "Read only", addedAt: "2026-12-08 09:15" },
]

export const DEMO_NOTES: DemoNote[] = [
  { caseRef: "TRC-2026-001", authorId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", authorName: "Dana Reyes", body: "Backups on the tape library were not reachable from FS-01, only the disk copies were. Two tapes are clean.", pinned: true, createdAt: "2026-11-12 09:10" },
  { caseRef: "TRC-2026-001", authorId: "84c4906f-c25b-51d6-9f03-0604bcef891d", authorName: "Omar Haddad", body: "The server account that ran the encryption was used from a scheduled task created at 06:02.", pinned: false, createdAt: "2026-11-13 11:40" },
  { caseRef: "TRC-2026-002", authorId: "84c4906f-c25b-51d6-9f03-0604bcef891d", authorName: "Omar Haddad", body: "The export matches the row count in the forum sample. Same column order, same two blank columns.", pinned: true, createdAt: "2026-11-19 10:05" },
  { caseRef: "TRC-2026-002", authorId: "7d548d41-6b9c-5892-82e7-252589639063", authorName: "Hala Mansour", body: "Comparing the 14 November export against the 7 November baseline now.", pinned: false, createdAt: "2026-11-20 08:30" },
  { caseRef: "TRC-2026-003", authorId: "fa8e5fec-5198-5245-8dd1-4449082479ed", authorName: "Lina Farouk", body: "Two of the nine recipients opened the message. No credentials entered as far as the proxy logs show.", pinned: false, createdAt: "2026-12-02 16:20" },
  { caseRef: "TRC-2026-004", authorId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", authorName: "Nadia Salem", body: "The shared local account has no owner. Facilities and two students know the password.", pinned: false, createdAt: "2026-10-28 09:15" },
  { caseRef: "TRC-2026-005", authorId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", authorName: "Yousef Amin", body: "Payment stopped at the bank on 5 October. No money left the account.", pinned: true, createdAt: "2026-10-06 12:00" },
  { caseRef: "TRC-2026-005", authorId: "fa8e5fec-5198-5245-8dd1-4449082479ed", authorName: "Lina Farouk", body: "The register was opened from the HR workstation, not from payroll. Row 214 was the only change.", pinned: false, createdAt: "2026-10-09 14:35" },
  { caseRef: "TRC-2026-006", authorId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", authorName: "Yousef Amin", body: "The USB serial matches a device bought on the company card in September.", pinned: false, createdAt: "2026-12-07 08:20" },
  { caseRef: "TRC-2026-007", authorId: "84c4906f-c25b-51d6-9f03-0604bcef891d", authorName: "Omar Haddad", body: "The forum post carries our internal margin column, so the file came from inside.", pinned: true, createdAt: "2026-09-22 13:00" },
  { caseRef: "TRC-2026-008", authorId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", authorName: "Dana Reyes", body: "Three terminals reimaged. Acquirer asked for the memory dump and the hash list.", pinned: true, createdAt: "2026-07-16 10:45" },
  { caseRef: "TRC-2026-009", authorId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", authorName: "Nadia Salem", body: "Rule created 4 November, removed 23 November, two days before the resignation was filed.", pinned: false, createdAt: "2026-11-25 09:30" },
  { caseRef: "TRC-2026-010", authorId: "fa8e5fec-5198-5245-8dd1-4449082479ed", authorName: "Lina Farouk", body: "Permissions were inherited from the parent folder, not set on the share itself.", pinned: false, createdAt: "2026-06-11 15:10" },
  { caseRef: "TRC-2026-011", authorId: "84c4906f-c25b-51d6-9f03-0604bcef891d", authorName: "Omar Haddad", body: "The spray used 40 real account names. Two accounts locked, none signed in.", pinned: false, createdAt: "2026-12-01 07:50" },
  { caseRef: "TRC-2026-012", authorId: "858dbaf3-6483-5d9f-b2d7-d4703de7a3ff", authorName: "Dana Reyes", body: "The Frankfurt session used a valid session token. Asking the account owner for a statement.", pinned: true, createdAt: "2026-12-04 12:30" },
  { caseRef: "TRC-2026-012", authorId: "8fbd4ca1-a800-5b30-b179-f4aab460f0b0", authorName: "Karim Fahmy", body: "Forced sign-out of all sessions for that account at 09:05 on 4 December.", pinned: false, createdAt: "2026-12-04 09:10" },
  { caseRef: "TRC-2026-014", authorId: "90b7c799-93b1-5027-9887-d6d2f5fe71ef", authorName: "Nadia Salem", body: "Same note text as TRC-2026-008. Comparing the two note files word by word.", pinned: false, createdAt: "2026-08-30 11:20" },
  { caseRef: "TRC-2026-015", authorId: "7d548d41-6b9c-5892-82e7-252589639063", authorName: "Hala Mansour", body: "The domain was registered 3 December. Every query carries a base32 label.", pinned: false, createdAt: "2026-12-08 10:40" },
  { caseRef: "TRC-2026-016", authorId: "fa8e5fec-5198-5245-8dd1-4449082479ed", authorName: "Lina Farouk", body: "The sync client is a personal account, not one of ours. Owner has been asked for a statement.", pinned: false, createdAt: "2026-10-14 09:00" },
  { caseRef: "TRC-2026-018", authorId: "4e59ae82-39bf-5b1d-b0d2-2d48381be32b", authorName: "Yousef Amin", body: "The job was edited from the backup admin account, which the same person also uses for the console.", pinned: false, createdAt: "2026-09-09 16:15" },
]

export const DEMO_EVIDENCE: DemoEvidence[] = [
  { reference: "EVD-0001", caseRef: "TRC-2026-001", fileName: "ransom-note.txt", kind: "txt", mimeType: "text/plain", sizeBytes: 1842,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-11-12 07:40", sha256: "94ca984ddb976b18344b4764cd6bea82ea228936ab7041edbd3ad04bd1236e18" },
  { reference: "EVD-0002", caseRef: "TRC-2026-001", fileName: "fs01-security-events.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 8412337,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-11-12 12:53", sha256: "20eae5e9ef9793c61ab1a0cbdfe0a0136e316025ae04b594a17b2b7e92887f85" },
  { reference: "EVD-0003", caseRef: "TRC-2026-001", fileName: "encrypted-files-sample.zip", kind: "archive", mimeType: "application/zip", sizeBytes: 24118902,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-11-12 18:06", sha256: "655265fc5b758b36923e781d92553d6dc9f0624762e0afa4a69ba8a84fa6f933" },
  { reference: "EVD-0004", caseRef: "TRC-2026-001", fileName: "fs01-scheduled-tasks.txt", kind: "txt", mimeType: "text/plain", sizeBytes: 6210,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-11-12 23:19", sha256: "bd912a7213d8d282932b604ebe0559cb3cef5d5ff4f0e2787dbe2fe538a0a617" },
  { reference: "EVD-0005", caseRef: "TRC-2026-002", fileName: "crm-export-2026-11-14.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 12884112,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Omar Haddad", uploadedAt: "2026-11-19 07:07", sha256: "41af6f45629c3e9373b7f833d73757e1567a270e12deee1e9c3b3e01775f36c9" },
  { reference: "EVD-0006", caseRef: "TRC-2026-002", fileName: "crm-export-2026-11-07.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 11990230,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Omar Haddad", uploadedAt: "2026-11-19 11:21", sha256: "59779898856089aba3a9f580df11285c663b1aa618fdb8345a870957dd6ce94c" },
  { reference: "EVD-0007", caseRef: "TRC-2026-002", fileName: "mail-gateway-recipients.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 418820,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Omar Haddad", uploadedAt: "2026-11-18 10:34", sha256: "4de0f9a3edda3058bcea29a07f4b8fbd269aa5eef894322040975cf974cd49ad" },
  { reference: "EVD-0008", caseRef: "TRC-2026-003", fileName: "phishing-message-01.eml", kind: "email", mimeType: "message/rfc822", sizeBytes: 41233,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Lina Farouk", uploadedAt: "2026-12-02 17:37", sha256: "d5755709a7bebf75d0e8a4afaf2ab83887e9fdee80f2ec461fb292001f1afb22" },
  { reference: "EVD-0009", caseRef: "TRC-2026-004", fileName: "lab-ws03-security-log.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 3390212,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-10-28 02:05", sha256: "e74d53828a8e6a4c3f34165f92c30c7117d38bb5ad3ad8cb164e4ce15b40e2e6" },
  { reference: "EVD-0010", caseRef: "TRC-2026-004", fileName: "lab-ws07-screen-01.png", kind: "image", mimeType: "image/png", sizeBytes: 1204882,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-10-28 07:18", sha256: "3c4ec763723da2d842373b1694bf118ff95c6eccee5920936a9aa13d2c63130c" },
  { reference: "EVD-0011", caseRef: "TRC-2026-004", fileName: "shared-account-sessions.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 51204,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-10-28 11:32", sha256: "0b0824470f88cbaac323d0f2a1c24a2f3f72f69ade3ea5dede104dfbedcf78e5" },
  { reference: "EVD-0012", caseRef: "TRC-2026-004", fileName: "lab-access-policy.pdf", kind: "pdf", mimeType: "application/pdf", sizeBytes: 284511,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-10-28 16:45", sha256: "fd44d59498cfdf038a8e0284807fec977e03caeed0adf0fe691ead4ececfccf9" },
  { reference: "EVD-0013", caseRef: "TRC-2026-005", fileName: "payroll-register-nov.xlsx", kind: "xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sizeBytes: 268441,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-10-05 10:28", sha256: "60ff9af0d29fcc1b14148394542e3f9b960048bcb796ca87727c35120667a1a7" },
  { reference: "EVD-0014", caseRef: "TRC-2026-005", fileName: "payroll-register-oct.xlsx", kind: "xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sizeBytes: 261903,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-10-05 15:41", sha256: "7c1d134f80816d08f26974e0c446fb92067aa58cecab33c540d647210810fc76" },
  { reference: "EVD-0015", caseRef: "TRC-2026-005", fileName: "hr-workstation-log.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 1892233,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-10-05 19:55", sha256: "ba82b5570b6721643fdb30cda30a8c03be063c417a84236263b8fa005e4f2690" },
  { reference: "EVD-0016", caseRef: "TRC-2026-006", fileName: "usb-device-report.pdf", kind: "pdf", mimeType: "application/pdf", sizeBytes: 174882,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-12-07 05:53", sha256: "a771c5c0211969cd9f394b6ccfbbc2a3457ba852836dc8b819e3f2c3e41ae066" },
  { reference: "EVD-0017", caseRef: "TRC-2026-006", fileName: "copied-file-list.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 88421,
    status: "Integrity flag", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-12-07 11:06", sha256: "a944ca048d9eb9acc5e50f32cf4a4887b3d67e69bad96a84e0d86f9ceb9ea2ae" },
  { reference: "EVD-0018", caseRef: "TRC-2026-006", fileName: "accounting-laptop-usb-log.txt", kind: "txt", mimeType: "text/plain", sizeBytes: 44112,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-12-07 16:19", sha256: "3da2bf409356c28efb69f6b3ab7218173be8a138e16a49feee5a8d8c26dc39b1" },
  { reference: "EVD-0019", caseRef: "TRC-2026-007", fileName: "q4-price-list-internal.xlsx", kind: "xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sizeBytes: 198442,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Omar Haddad", uploadedAt: "2026-09-21 12:07", sha256: "15233e62c106e2ecb916ef9ab4b1b81f1a09d2921534463c36a837fb737e683a" },
  { reference: "EVD-0020", caseRef: "TRC-2026-007", fileName: "forum-post-screenshot.png", kind: "image", mimeType: "image/png", sizeBytes: 892114,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Omar Haddad", uploadedAt: "2026-09-21 16:21", sha256: "ee745d13b0c1cc32df520811c5e40a5f45e396b828b33438994bc8445f915c0a" },
  { reference: "EVD-0021", caseRef: "TRC-2026-007", fileName: "q4-price-list-sent.xlsx", kind: "xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sizeBytes: 184022,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Omar Haddad", uploadedAt: "2026-09-21 21:34", sha256: "b92d27b04f13e8c5748a935e51ac9479872e6395fec2ae6cdd01aaf2c8e50d29" },
  { reference: "EVD-0022", caseRef: "TRC-2026-008", fileName: "pos01-memory-dump.raw", kind: "binary", mimeType: "application/octet-stream", sizeBytes: 536870912,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-07-15 00:07", sha256: "e0faac232107519c3217fd4d9d4c57332ae04b6bf9af19098f56d8d47fc04c1e" },
  { reference: "EVD-0023", caseRef: "TRC-2026-008", fileName: "malware-hash-list.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 3321,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-07-15 05:20", sha256: "a145ffb0c108362970876e59271de493091b53950f8e0d0d3dacc0344f2fec85" },
  { reference: "EVD-0024", caseRef: "TRC-2026-008", fileName: "terminal-03-disk-hash.txt", kind: "txt", mimeType: "text/plain", sizeBytes: 512,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-07-15 09:34", sha256: "273248ce3d74f96acc36ecf6292c2466c8febea6d6adf7257a58162e1dfa017c" },
  { reference: "EVD-0025", caseRef: "TRC-2026-009", fileName: "mailbox-forwarding-rules.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 20481,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-11-24 17:02", sha256: "f428c838498b02550c37fdb085374fa3b8fcb1e6e6ae8fc167c8b0689218b22c" },
  { reference: "EVD-0026", caseRef: "TRC-2026-009", fileName: "resignation-letter.pdf", kind: "pdf", mimeType: "application/pdf", sizeBytes: 96442,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-11-24 22:15", sha256: "7ca07fbc6e02acdcb387b3b282b9b0b16af20fe2aa186e2ffb8aa6c8d846781e" },
  { reference: "EVD-0027", caseRef: "TRC-2026-010", fileName: "contracts-share-acl.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 72104,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Lina Farouk", uploadedAt: "2026-06-09 20:43", sha256: "6e90cc01a48f1a7a8b69e5c0bd73c3b1fd900d7a73ba9118064e28ac155a0540" },
  { reference: "EVD-0028", caseRef: "TRC-2026-010", fileName: "permission-review-2026-06.pdf", kind: "pdf", mimeType: "application/pdf", sizeBytes: 318442,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Lina Farouk", uploadedAt: "2026-06-10 01:56", sha256: "61830971e7516fe3a8a6cbb5687bb4075304fe0ff292fa4559f76d73783341dd" },
  { reference: "EVD-0029", caseRef: "TRC-2026-010", fileName: "contracts-share-acl-copy.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 72104,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Lina Farouk", uploadedAt: "2026-06-10 06:10", sha256: "6e90cc01a48f1a7a8b69e5c0bd73c3b1fd900d7a73ba9118064e28ac155a0540" },
  { reference: "EVD-0030", caseRef: "TRC-2026-011", fileName: "vpn-auth-log-2026-11-30.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 15884220,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Omar Haddad", uploadedAt: "2026-12-02 00:28", sha256: "8865cdc72a1989373c83ef5b71a9b86099f8228985170ec28a97c5a810e0bd52" },
  { reference: "EVD-0031", caseRef: "TRC-2026-011", fileName: "blocked-ip-ranges.txt", kind: "txt", mimeType: "text/plain", sizeBytes: 1842,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Omar Haddad", uploadedAt: "2026-11-30 23:41", sha256: "d30838da866773bd9499c964be569b7ff245e5a64fa5efebf522fb1692dd4607" },
  { reference: "EVD-0032", caseRef: "TRC-2026-012", fileName: "admin-session-log.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 442180,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-12-04 15:09", sha256: "cd9a728977c8824580bc27bc54030093c624acc0fc5b380dff10ca27b44b585c" },
  { reference: "EVD-0033", caseRef: "TRC-2026-012", fileName: "travel-requests-2026.xlsx", kind: "xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sizeBytes: 88412,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-12-04 19:23", sha256: "303ba913dba06883ebbb71ab906f393244241528b25ab9d2c5784624d9d0a748" },
  { reference: "EVD-0034", caseRef: "TRC-2026-012", fileName: "mfa-events.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 22041,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-12-05 00:36", sha256: "0e629c66d56e6f68d63437d97c82355854ec65fbc3fde45c85ca749577a95861" },
  { reference: "EVD-0035", caseRef: "TRC-2026-013", fileName: "fake-invoice-2026-11-28.eml", kind: "email", mimeType: "message/rfc822", sizeBytes: 62411,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-12-02 08:09", sha256: "fad3ea401f5a061e5d4aa098b36aaabfef319586466aa9cfe758121748c5abe0" },
  { reference: "EVD-0036", caseRef: "TRC-2026-013", fileName: "invoice-pdf.pdf", kind: "pdf", mimeType: "application/pdf", sizeBytes: 142882,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-12-02 13:22", sha256: "16dd8a19ae43eb1372a715926d354e8753583501cc73ed52e4fd251afed4fdb4" },
  { reference: "EVD-0037", caseRef: "TRC-2026-014", fileName: "nas-audit-log.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 2210883,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-08-30 07:50", sha256: "be4e9262f55e151462b7cba6a2f314c4200f2d0659ccef19ada011a60e05742d" },
  { reference: "EVD-0038", caseRef: "TRC-2026-014", fileName: "ransom-note-branch.txt", kind: "txt", mimeType: "text/plain", sizeBytes: 1798,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-08-30 12:04", sha256: "255450e8de4eaea4cad2d3c630885677185cd1ddbde2d84f672f7384902929cb" },
  { reference: "EVD-0039", caseRef: "TRC-2026-014", fileName: "encrypted-share-listing.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 640211,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-08-30 17:17", sha256: "53a909f95ee441cc548a873a553d8e003414013434b7ed9764c69873480988aa" },
  { reference: "EVD-0040", caseRef: "TRC-2026-015", fileName: "dns-queries-lab.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 9982114,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Omar Haddad", uploadedAt: "2026-12-08 09:00", sha256: "b5c660d2d3de76a4f4a62bebc9c11a5d5e2c09933777fb8859d78756bca9a088" },
  { reference: "EVD-0041", caseRef: "TRC-2026-015", fileName: "workstation-netstat.txt", kind: "txt", mimeType: "text/plain", sizeBytes: 8842,
    status: "Processing", versionLabel: "v1", uploadedByName: "Omar Haddad", uploadedAt: "2026-12-08 14:13", sha256: "4a37874c8d36db9694495bb6c69935e3fbb5bdd39931576c9acd5f922b7226e3" },
  { reference: "EVD-0042", caseRef: "TRC-2026-016", fileName: "pricing-workbook-access.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 120841,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Lina Farouk", uploadedAt: "2026-10-14 14:02", sha256: "80060d6392f1ad69419b960d82b129c3aa4f379d89942785c0eb9ca708151bc4" },
  { reference: "EVD-0043", caseRef: "TRC-2026-016", fileName: "personal-drive-sync-log.txt", kind: "txt", mimeType: "text/plain", sizeBytes: 33120,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Lina Farouk", uploadedAt: "2026-10-13 13:15", sha256: "d13681fb6cef2239b921d2e2119c21fe7aca5da92255d8560b7eae51fb807dbb" },
  { reference: "EVD-0044", caseRef: "TRC-2026-017", fileName: "portal-auth-log.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 4210883,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-07-28 09:38", sha256: "1b0b94c145bb7d26473bb771cb4c7e0a00ea81527841cf1ec7173b8da7ed4149" },
  { reference: "EVD-0045", caseRef: "TRC-2026-017", fileName: "waf-blocked-requests.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 1840221,
    status: "Integrity flag", versionLabel: "v1", uploadedByName: "Dana Reyes", uploadedAt: "2026-07-28 14:51", sha256: "7c53a9d3745c420c575a422f9ce6487d0e68ac909381b7b5ee8643f381323348" },
  { reference: "EVD-0046", caseRef: "TRC-2026-018", fileName: "backup-job-config.json", kind: "other", mimeType: "application/json", sizeBytes: 18412,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-09-09 02:34", sha256: "5e92dccd2720173a874f13efa142a75e5404d05a54a846315e0bb17e7e449acf" },
  { reference: "EVD-0047", caseRef: "TRC-2026-018", fileName: "backup-job-config-previous.json", kind: "other", mimeType: "application/json", sizeBytes: 18377,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-09-09 06:48", sha256: "411e6a15a3ac1a1474ee57b39d32587c0ab5f24c8a6e55344a453c02d7ba1852" },
  { reference: "EVD-0048", caseRef: "TRC-2026-018", fileName: "job-history.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 88012,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Yousef Amin", uploadedAt: "2026-09-09 12:01", sha256: "6b157e49965150162b8347c6e6be3e373c637ec8ec243eb15ebfc7f832bce73c" },
  { reference: "EVD-0049", caseRef: "TRC-2026-019", fileName: "laptop-encryption-report.pdf", kind: "pdf", mimeType: "application/pdf", sizeBytes: 112044,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-06-22 20:04", sha256: "55b3b5a15c69187a19df50b4f6ced6651be016a7942b88fdb8608a6efd64ffae" },
  { reference: "EVD-0050", caseRef: "TRC-2026-019", fileName: "asset-register-row.csv", kind: "csv", mimeType: "text/csv", sizeBytes: 4120,
    status: "Analyzed", versionLabel: "v1", uploadedByName: "Nadia Salem", uploadedAt: "2026-06-23 01:17", sha256: "b64f8b2fbaa711f48fd117e809af5dfab43eee2601fc2272de07d234d9738055" },
]

export const DEMO_ALERTS: DemoAlert[] = [
  { reference: "ALR-0001", caseRef: "TRC-2026-001", severity: "Critical", title: "Service account created a scheduled task at 06:02", detail: "The backup service account created a task that started the encryption eleven minutes later.",
    raisedAt: "2026-11-12 06:20", reviewed: true, decision: "True positive" },
  { reference: "ALR-0002", caseRef: "TRC-2026-001", severity: "High", title: "Six failed sign-ins on the file server before the encryption", detail: "Six failures for one account between 05:41 and 05:58, then a success.",
    raisedAt: "2026-11-12 06:05", reviewed: false, decision: null },
  { reference: "ALR-0003", caseRef: "TRC-2026-002", severity: "High", title: "CRM export of 41,000 rows on a Friday evening", detail: "The analyst account exported the full customer report at 19:42 and again at 19:58.",
    raisedAt: "2026-11-14 20:05", reviewed: true, decision: "True positive" },
  { reference: "ALR-0004", caseRef: "TRC-2026-004", severity: "Medium", title: "Shared local account used on two lab machines after midnight", detail: "The shared account signed in on WS-03 and WS-07 between 01:10 and 02:40.",
    raisedAt: "2026-10-28 02:55", reviewed: true, decision: "Needs more data" },
  { reference: "ALR-0005", caseRef: "TRC-2026-006", severity: "High", title: "1,180 files copied to a USB drive in eleven minutes", detail: "The endpoint agent recorded a removable device write burst on the accounting laptop.",
    raisedAt: "2026-12-06 14:02", reviewed: true, decision: "True positive" },
  { reference: "ALR-0006", caseRef: "TRC-2026-009", severity: "Medium", title: "Forwarding rule to a personal address stayed for nineteen days", detail: "Every inbound message was copied to an address outside the company domain.",
    raisedAt: "2026-11-25 09:12", reviewed: true, decision: "True positive" },
  { reference: "ALR-0007", caseRef: "TRC-2026-011", severity: "High", title: "Six hundred failed VPN sign-ins across forty accounts", detail: "A single address range tried forty real account names in one hour. Two accounts locked.",
    raisedAt: "2026-11-30 22:20", reviewed: true, decision: "False positive" },
  { reference: "ALR-0008", caseRef: "TRC-2026-012", severity: "Critical", title: "Admin account signed in from Frankfurt without a travel request", detail: "The same account signed in from Cairo fifty-one minutes earlier. The second session used a valid token.",
    raisedAt: "2026-12-04 08:35", reviewed: true, decision: "Needs more data" },
  { reference: "ALR-0009", caseRef: "TRC-2026-014", severity: "High", title: "NAS audit shows 3,400 renames between 01:00 and 05:00", detail: "The branch NAS renamed files overnight from a workstation account.",
    raisedAt: "2026-08-30 06:10", reviewed: false, decision: null },
  { reference: "ALR-0010", caseRef: "TRC-2026-015", severity: "High", title: "60,000 TXT queries to one domain from a lab workstation", detail: "WS-11 sent base32 TXT queries to a domain registered three days earlier.",
    raisedAt: "2026-12-08 02:30", reviewed: false, decision: null },
  { reference: "ALR-0011", caseRef: "TRC-2026-018", severity: "Medium", title: "Backup retention changed to one copy at 02:14", detail: "The job settings changed from thirty copies to one, two days before the disk failure.",
    raisedAt: "2026-09-06 02:30", reviewed: true, decision: "True positive" },
  { reference: "ALR-0012", caseRef: "TRC-2026-017", severity: "Medium", title: "Eleven thousand portal sign-in attempts in one hour", detail: "Attempts came from a residential proxy pool. Forty reached the application.",
    raisedAt: "2026-07-28 03:40", reviewed: true, decision: "True positive" },
]

/* ---------------------------------------------------------------- helpers */

/** The seed user behind a mock sign-in account, matched on the full name. */
export function demoUserByName(name: string): DemoUser | undefined {
  return DEMO_USERS.find((user) => user.name === name)
}

/** The cases this user is a member of, archived ones hidden. */
export function demoCasesFor(userId: string | undefined): DemoCase[] {
  if (!userId) return []
  const refs = new Set(DEMO_MEMBERS.filter((m) => m.userId === userId).map((m) => m.caseRef))
  return DEMO_CASES.filter((row) => refs.has(row.reference) && !row.deletedAt)
}

export function demoCaseByRef(reference: string): DemoCase | undefined {
  return DEMO_CASES.find((row) => row.reference === reference && !row.deletedAt)
}

export function demoEvidenceFor(reference: string): DemoEvidence[] {
  return DEMO_EVIDENCE.filter((row) => row.caseRef === reference)
}

export function demoNotesFor(reference: string): DemoNote[] {
  return DEMO_NOTES.filter((row) => row.caseRef === reference)
}

export function demoMembersFor(reference: string): DemoMember[] {
  return DEMO_MEMBERS.filter((row) => row.caseRef === reference)
}

export function demoAlertsFor(reference: string): DemoAlert[] {
  return DEMO_ALERTS.filter((row) => row.caseRef === reference)
}
