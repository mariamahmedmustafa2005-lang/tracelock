/**
 * THE REPORT BUILDER - pack 04, shared by both modes.
 *
 * One function per section. Each one reads its own records, returns a heading, a
 * body and the source line that says where the content came from, and nothing
 * else. The two data paths (live SQL in server/routes/reports.ts, the demo store
 * in server/demo/store.ts) only have to produce the ReportData shape below, so
 * a report built in demo mode is built by exactly the same twelve functions as a
 * report built on TiDB.
 *
 * What a report may not do: it shows records, it never concludes that a person
 * did something. Every section keeps that line.
 */

export type SectionCode =
  | 'cover'
  | 'case_information'
  | 'investigation_summary'
  | 'evidence_inventory'
  | 'file_integrity'
  | 'comparison_results'
  | 'log_findings'
  | 'investigation_timeline'
  | 'custody_summary'
  | 'investigator_notes'
  | 'ai_summary'
  | 'limitations'

export interface SectionDef {
  code: SectionCode
  heading: string
  /** Always included, even when the user unticks it. */
  locked?: boolean
}

/** The twelve sections, in the order the report prints them. */
export const SECTION_DEFS: SectionDef[] = [
  { code: 'cover', heading: 'Cover' },
  { code: 'case_information', heading: 'Case information' },
  { code: 'investigation_summary', heading: 'Investigation summary' },
  { code: 'evidence_inventory', heading: 'Evidence inventory' },
  { code: 'file_integrity', heading: 'File integrity results' },
  { code: 'comparison_results', heading: 'File comparison results' },
  { code: 'log_findings', heading: 'Log analysis findings' },
  { code: 'investigation_timeline', heading: 'Investigation timeline' },
  { code: 'custody_summary', heading: 'Chain of custody summary' },
  { code: 'investigator_notes', heading: 'Investigator notes' },
  { code: 'ai_summary', heading: 'AI-assisted summary' },
  { code: 'limitations', heading: 'Limitations and disclaimer', locked: true },
]

export const SECTION_CODES: SectionCode[] = SECTION_DEFS.map((section) => section.code)

export const sectionHeading = (code: string): string =>
  SECTION_DEFS.find((section) => section.code === code)?.heading ?? code

/** Everything the twelve builders are allowed to read, loaded once per report. */
export interface ReportData {
  case: {
    reference: string
    title: string
    caseType: string
    status: string
    priority: string
    lead: string
    summary: string
    tags: string[]
    openedAt: string
    closedAt: string | null
  }
  members: { name: string; caseRole: string }[]
  evidence: {
    reference: string
    fileName: string
    kind: string
    sizeBytes: number
    status: string
    uploadedAt: string
    uploader: string
    digest: string | null
  }[]
  comparisons: {
    reference: string
    evidenceA: string
    evidenceB: string
    outcome: string
    hashMatch: boolean | null
    digestA: string | null
    digestB: string | null
    linesAdded: number
    linesRemoved: number
    linesChanged: number
    runAt: string
    runBy: string
  }[]
  alerts: { reference: string; title: string; severity: string; raisedAt: string; reviewed: boolean }[]
  logEventCount: number
  timeline: {
    reference: string
    occurredAt: string
    category: string
    title: string
    detail: string | null
    timestampSource: string
  }[]
  custody: { action: string; count: number; first: string; last: string }[]
  custodyTotal: number
  notes: { author: string; body: string; createdAt: string; pinned: boolean }[]
  /** True when a model key is configured, so the AI section can say which case applies. */
  traceMindEnabled: boolean
}

export interface BuiltSection {
  code: SectionCode
  heading: string
  body: string
  sources: string[]
  needsHumanInput: boolean
}

const EM_DASH = ' - '
const pad = (value: number) => String(value).padStart(2, '0')

/** 2026-11-12 07:40 in the reader's zone, from an ISO string or the seed format. */
export function when(value: string | null | undefined): string {
  if (!value) return 'not recorded'
  const date = new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return String(value)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const bytesLabel = (value: number): string => {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

/** The database's status words and the words a reader sees. */
const STATUS_WORD: Record<string, string> = {
  queued: 'Queued',
  processing: 'Processing',
  analyzed: 'Analyzed',
  integrity_flag: 'Integrity flag',
}

const statusWord = (status: string): string => STATUS_WORD[status] ?? status

const shortDigest = (digest: string | null): string =>
  !digest ? 'no stored digest' : digest.length <= 20 ? digest : `${digest.slice(0, 12)}...${digest.slice(-6)}`

const list = (items: string[], empty: string): string => (items.length ? items.join('\n') : empty)

/**
 * One section, built from the records as they are now.
 *
 * `reportMeta` carries the cover details that only exist once the report has a
 * reference and an author.
 */
export function buildSection(
  code: SectionCode,
  data: ReportData,
  reportMeta: { reference: string; title: string; author: string; status: string; createdAt: string },
): BuiltSection {
  const heading = sectionHeading(code)
  const make = (body: string, sources: string[], needsHumanInput = false): BuiltSection => ({
    code,
    heading,
    body,
    sources,
    needsHumanInput,
  })

  switch (code) {
    case 'cover':
      return make(
        [
          `Report: ${reportMeta.title}`,
          `Report reference: ${reportMeta.reference || 'not saved yet'}`,
          `Case: ${data.case.reference}${EM_DASH}${data.case.title}`,
          `Status: ${reportMeta.status === 'final' ? 'Final' : 'Draft'}`,
          `Prepared by: ${reportMeta.author || 'not recorded'}`,
          `Prepared at: ${when(reportMeta.createdAt)}`,
          '',
          'Every section below was filled from records held by TraceLock. Each section names the records it read.',
        ].join('\n'),
        ['reports', 'cases'],
      )

    case 'case_information':
      return make(
        [
          `Case reference: ${data.case.reference}`,
          `Title: ${data.case.title}`,
          `Case type: ${data.case.caseType}`,
          `Status: ${data.case.status}`,
          `Priority: ${data.case.priority}`,
          `Lead: ${data.case.lead || 'not recorded'}`,
          `Opened: ${when(data.case.openedAt)}`,
          `Closed: ${data.case.closedAt ? when(data.case.closedAt) : 'not closed'}`,
          `Tags: ${data.case.tags.length ? data.case.tags.join(', ') : 'none'}`,
          '',
          `Members (${data.members.length}):`,
          list(
            data.members.map((member) => `${member.name}${EM_DASH}${member.caseRole}`),
            'No case member is recorded.',
          ),
        ].join('\n'),
        ['cases', 'case_members', 'users'],
      )

    case 'investigation_summary':
      return make(
        [
          'Case summary, entered by the case lead:',
          data.case.summary?.trim() || 'No summary has been entered for this case.',
          '',
          'What the records currently hold:',
          `${data.evidence.length} evidence record${data.evidence.length === 1 ? '' : 's'}.`,
          `${data.comparisons.length} saved comparison${data.comparisons.length === 1 ? '' : 's'}.`,
          `${data.alerts.length} indicator${data.alerts.length === 1 ? '' : 's'} raised, ${
            data.alerts.filter((alert) => !alert.reviewed).length
          } waiting for review.`,
          `${data.timeline.length} timeline event${data.timeline.length === 1 ? '' : 's'}.`,
          `${data.notes.length} case note${data.notes.length === 1 ? '' : 's'}.`,
          '',
          'This section repeats what the records say. It does not draw a conclusion.',
        ].join('\n'),
        ['cases.summary', 'counts from evidence_files, comparisons, alerts, timeline_events, case_notes'],
      )

    case 'evidence_inventory': {
      const shown = data.evidence.slice(0, 40)
      const lines = shown.map(
        (item) =>
          `${item.reference} | ${item.fileName} | ${item.kind.toUpperCase()} | ${bytesLabel(item.sizeBytes)} | ${statusWord(
            item.status,
          )} | uploaded ${when(item.uploadedAt)} by ${item.uploader} | SHA-256 ${shortDigest(item.digest)}`,
      )
      if (data.evidence.length > shown.length) lines.push(`... and ${data.evidence.length - shown.length} more records.`)
      return make(
        [`${data.evidence.length} evidence record${data.evidence.length === 1 ? '' : 's'} in this case.`, '', list(lines, 'No evidence record has been uploaded to this case.')].join(
          '\n',
        ),
        ['evidence_files', 'evidence_hashes', 'users'],
      )
    }

    case 'file_integrity': {
      const flagged = data.evidence.filter((item) => item.status === 'integrity_flag')
      const withDigest = data.evidence.filter((item) => item.digest)
      const reverified = data.custody.find((row) => row.action === 'verify')?.count ?? 0
      return make(
        [
          `${withDigest.length} of ${data.evidence.length} records have a stored SHA-256 digest.`,
          `${flagged.length} record${flagged.length === 1 ? ' has' : 's have'} the status Integrity flag.`,
          flagged.length
            ? list(
                flagged.map((item) => `${item.reference} | ${item.fileName} | needs review`),
                '',
              )
            : 'No record in this case carries the Integrity flag.',
          reverified === 0
            ? 'No digest re-check is recorded in the chain of custody.'
            : `${reverified} digest re-check${reverified === 1 ? '' : 's'} recorded in the chain of custody.`,
          '',
          'SHA-256 comparison is exact: it tells you whether the bytes are identical. A different hash is an indicator that needs a person to review it. It does not say what changed the file.',
        ].join('\n'),
        ['evidence_hashes', 'evidence_files.status', 'custody_events (hash_reverified)'],
      )
    }

    case 'comparison_results': {
      if (data.comparisons.length === 0) {
        return make('No comparison has been saved for this case.', ['comparisons'], false)
      }
      const word = (outcome: string) =>
        outcome === 'identical' ? 'identical' : outcome === 'different' ? 'different hash' : 'not comparable'
      const lines = data.comparisons.map(
        (item) =>
          `${item.reference} | ${item.evidenceA} vs ${item.evidenceB} | ${word(item.outcome)} | ${item.linesAdded} added, ${
            item.linesRemoved
          } removed, ${item.linesChanged} changed | run ${when(item.runAt)} by ${item.runBy}`,
      )
      return make(
        [
          `${data.comparisons.length} saved comparison${data.comparisons.length === 1 ? '' : 's'} for this case.`,
          '',
          list(lines, ''),
          '',
          'Each comparison states whether the two files have the same SHA-256 digest. Where both files could be read as text, it also counts the lines that differ.',
        ].join('\n'),
        ['comparisons', 'comparison_diffs', 'evidence_hashes'],
      )
    }

    case 'log_findings': {
      const open = data.alerts.filter((alert) => !alert.reviewed)
      const lines = data.alerts.map(
        (alert) =>
          `${alert.reference} | ${alert.severity} | ${alert.title} | raised ${when(alert.raisedAt)} | ${
            alert.reviewed ? 'reviewed' : 'waiting for review'
          }`,
      )
      const head: string[] = []
      if (data.logEventCount === 0 && data.alerts.length === 0) {
        head.push('No log event has been imported and no indicator has been raised for this case.')
      } else {
        head.push(
          data.logEventCount === 0
            ? 'No log event has been imported for this case.'
            : `${data.logEventCount} log event${data.logEventCount === 1 ? '' : 's'} recorded for this case.`,
        )
        head.push(
          data.alerts.length === 0
            ? 'No indicator has been raised for this case.'
            : `${data.alerts.length} indicator${data.alerts.length === 1 ? '' : 's'} raised, ${open.length} waiting for review.`,
        )
      }
      const body = [head.join('\n'), lines.length ? lines.join('\n') : '', "An indicator is a pattern in the records that is worth a person's attention. It needs a person to review it before it means anything."]
        .filter((block) => block !== '')
        .join('\n\n')
      return make(body, ['alerts', 'log_events'])
    }

    case 'investigation_timeline': {
      const lines = data.timeline.map(
        (item) =>
          `${when(item.occurredAt)} | ${item.category} | ${item.title} | ${
            item.timestampSource === 'recorded'
              ? 'recorded by TraceLock'
              : item.timestampSource === 'imported'
                ? 'imported from a log file'
                : 'entered by an investigator'
          }`,
      )
      return make(
        data.timeline.length === 0
          ? 'No timeline event has been recorded for this case.'
          : [
              `${data.timeline.length} timeline event${data.timeline.length === 1 ? '' : 's'} for this case.`,
              '',
              list(lines, ''),
            ].join('\n'),
        ['timeline_events'],
      )
    }

    case 'custody_summary': {
      if (data.custodyTotal === 0) {
        return make('No handling record has been written for this case.', ['custody_events'])
      }
      const lines = data.custody.map(
        (row) => `${row.action}: ${row.count} (${when(row.first)} to ${when(row.last)})`,
      )
      return make(
        [
          `${data.custodyTotal} handling record${data.custodyTotal === 1 ? '' : 's'} in the chain of custody for this case.`,
          '',
          list(lines, ''),
          '',
          'The custody record is an application audit trail kept by TraceLock. It is not a signed or notarised record.',
        ].join('\n'),
        ['custody_events'],
      )
    }

    case 'investigator_notes':
      return make(
        [
          `${data.notes.length} case note${data.notes.length === 1 ? '' : 's'}, entered by an investigator.`,
          '',
          list(
            data.notes.map(
              (note) => `${note.author}, ${when(note.createdAt)}${note.pinned ? ' (pinned)' : ''}: ${note.body}`,
            ),
            'No case note has been entered.',
          ),
        ].join('\n'),
        ['case_notes'],
      )

    case 'ai_summary':
      return make(
        data.traceMindEnabled
          ? 'AI-assisted. TraceMind is available in this build and has its own page (/tracemind), but this section is not generated automatically: a report shows records, and any AI-written summary is added by a person and reviewed before the report is finalised.'
          : 'AI-assisted summary: nothing is generated for this report. TraceMind reads the case file on its own page, and nothing it writes is added to a report automatically. The report is complete without this section.',
        ['ai_messages (TraceMind)', 'ai_message_sources', 'tracemind/ (the assistant)'],
        true,
      )

    case 'limitations':
      return make(
        [
          'This report was generated by TraceLock from the records named against each section.',
          'The chain of custody is an application audit trail. It is not a signed or notarised record, and TraceLock does not claim that it is.',
          'A different hash, an indicator or an AI suggestion is not proof that a person did something. Each one needs a person to review it.',
          'Times are shown in the reader\'s time zone; the records store UTC.',
          'This report shows records. It does not conclude who did anything.',
        ].join('\n'),
        ['this report'],
      )

    default:
      return make('This section is not defined.', [])
  }
}

/**
 * The sections a report is built from: the ticked ones, in the fixed order, plus
 * the ones that are always included even when they were unticked.
 */
export function buildSections(
  codes: string[],
  data: ReportData,
  reportMeta: { reference: string; title: string; author: string; status: string; createdAt: string },
): BuiltSection[] {
  const wanted = new Set<string>(codes)
  for (const section of SECTION_DEFS) if (section.locked) wanted.add(section.code)
  return SECTION_DEFS.filter((section) => wanted.has(section.code)).map((section) =>
    buildSection(section.code, data, reportMeta),
  )
}
