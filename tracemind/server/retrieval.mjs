// Retrieval: the part that decides WHICH ROWS answer the question.
//
// Everything the model is allowed to say comes from here. If a fact is not in
// these rows, the model is told to say it is not in the data. That is what
// keeps the answers grounded instead of invented.
//
// Three shapes of question are handled:
//   1. a case is named (TRC-2026-004)        -> the whole case bundle
//   2. a list is asked for (open, critical)  -> the matching case rows
//   3. anything else                          -> a text search over the cases

import { query } from './db.mjs';

const CASE_REF = /\bTRC-\d{4}-\d{3}\b/i;

export function caseRefIn(question) {
  const match = String(question || '').match(CASE_REF);
  return match ? match[0].toUpperCase() : null;
}

// How many rows of each kind go into one prompt. Small on purpose: the model
// answers better from a short, relevant list than from everything at once.
const LIMITS = { evidence: 12, custody: 15, comparisons: 5, alerts: 5, logs: 8, notes: 5 };

async function caseByReference(reference) {
  const rows = await query(
    `select c.id, c.reference, c.slug, c.title, c.case_type, c.priority, c.status,
            c.summary, c.opened_at, c.closed_at, c.findings, c.tags,
            u.full_name as lead_name
       from cases c
       left join users u on u.id = c.lead_user_id
      where c.reference = ? or c.slug = ?
      limit 1`,
    [reference, reference],
  );
  return rows[0] || null;
}

export async function listCases({ status, priority, text }) {
  const where = [];
  const params = [];
  if (status) { where.push('c.status = ?'); params.push(status); }
  if (priority) { where.push('c.priority = ?'); params.push(priority); }
  if (text) {
    // Every word may match the title, the summary, the type or the tags.
    // One word per OR group, so 'dns lab' finds a case called
    // "Data leaving the lab network over DNS" without needing the exact phrase.
    const words = String(text).toLowerCase().split(/\s+/).filter((w) => w.length > 2).slice(0, 5);
    for (const word of words) {
      where.push('(lower(c.title) like ? or lower(c.summary) like ? or lower(c.case_type) like ? or lower(c.tags) like ?)');
      const like = `%${word}%`;
      params.push(like, like, like, like);
    }
  }
  const sql = `select c.reference, c.title, c.case_type, c.priority, c.status,
                      c.opened_at, c.closed_at, u.full_name as lead_name,
                      (select count(*) from evidence_files e where e.case_id = c.id) as evidence_count,
                      (select count(*) from alerts a where a.case_id = c.id) as alert_count
                 from cases c
                 left join users u on u.id = c.lead_user_id
                ${where.length ? 'where ' + where.join(' and ') : ''}
                order by field(c.priority, 'critical', 'high', 'medium', 'low'), c.opened_at desc
                limit 20`;
  const cases = await query(sql, params);
  const totals = await query(
    `select status, priority, count(*) as n from cases group by status, priority order by status, priority`,
  );
  return { cases, totals };
}

// The whole picture of one case, read with several small queries.
// Each query is one table, which is why the result is easy to explain.
async function caseBundle(kase) {
  const [evidence, custody, comparisons, alerts, logs, notes, members] = await Promise.all([
    query(
      `select e.reference, e.file_name, e.kind, e.size_bytes, e.status, e.uploaded_at,
              h.digest as sha256
         from evidence_files e
         left join evidence_hashes h on h.evidence_id = e.id and h.is_primary = 1
        where e.case_id = ?
        order by e.uploaded_at
        limit ${LIMITS.evidence}`,
      [kase.id],
    ),
    query(
      `select ce.chain_seq, ce.occurred_at, ce.action, ce.actor_label,
              e.reference as evidence_ref
         from custody_events ce
         join evidence_files e on e.id = ce.evidence_id
        where ce.case_id = ?
        order by ce.chain_seq desc
        limit ${LIMITS.custody}`,
      [kase.id],
    ),
    query(
      `select c.reference, c.outcome, c.mode, c.lines_added, c.lines_removed, c.lines_changed,
              c.summary, ea.reference as evidence_a, eb.reference as evidence_b
         from comparisons c
         join evidence_files ea on ea.id = c.evidence_a_id
         join evidence_files eb on eb.id = c.evidence_b_id
        where c.case_id = ?
        order by c.run_at desc
        limit ${LIMITS.comparisons}`,
      [kase.id],
    ),
    query(
      `select a.reference, a.severity, a.title, a.raised_at, r.code as rule_code,
              (select count(*) from alert_reviews ar where ar.alert_id = a.id) as review_count
         from alerts a
         left join alert_rules r on r.id = a.rule_id
        where a.case_id = ?
        order by a.raised_at
        limit ${LIMITS.alerts}`,
      [kase.id],
    ),
    query(
      `select event_code, event_label, status, count(*) as n,
              min(occurred_at) as first_seen, max(occurred_at) as last_seen
         from log_events
        where case_id = ?
        group by event_code, event_label, status
        order by n desc
        limit ${LIMITS.logs}`,
      [kase.id],
    ),
    query(
      `select n.body, n.pinned, n.created_at, u.full_name as author
         from case_notes n
         join users u on u.id = n.author_id
        where n.case_id = ?
        order by n.pinned desc, n.created_at desc
        limit ${LIMITS.notes}`,
      [kase.id],
    ),
    query(
      `select u.full_name, cm.case_role
         from case_members cm
         join users u on u.id = cm.user_id
        where cm.case_id = ?
        order by field(cm.case_role, 'lead', 'member', 'observer')`,
      [kase.id],
    ),
  ]);

  const counts = {
    evidence: evidence.length,
    custody: custody.length,
    comparisons: comparisons.length,
    alerts: alerts.length,
    log_shapes: logs.length,
    notes: notes.length,
  };

  return { kase, evidence, custody, comparisons, alerts, logs, notes, members, counts };
}

function statusWord(text) {
  const t = text.toLowerCase();
  if (t.includes('in progress') || t.includes('in_progress')) return 'in_progress';
  if (t.includes('under review') || t.includes('under_review')) return 'under_review';
  if (t.includes('closed')) return 'closed';
  if (t.includes('open')) return 'open';
  return null;
}

function priorityWord(text) {
  const t = text.toLowerCase();
  for (const p of ['critical', 'high', 'medium', 'low']) if (t.includes(p)) return p;
  return null;
}

// The single entry point the route calls.
export async function retrieve(question, caseReference) {
  const reference = (caseReference || caseRefIn(question) || '').trim();
  const sources = [];

  if (reference) {
    const kase = await caseByReference(reference);
    if (!kase) {
      const near = await query(
        `select reference, title from cases order by abs(cast(substring(reference, 10) as signed) - cast(? as signed)) limit 3`,
        [reference.slice(-3)],
      ).catch(() => []);
      return { intent: 'missing_case', reference, bundle: null, sources: [], counts: {}, near };
    }
    const bundle = await caseBundle(kase);
    sources.push({ table: 'cases', reference: kase.reference, label: kase.title });
    for (const e of bundle.evidence) sources.push({ table: 'evidence_files', reference: e.reference, label: e.file_name });
    for (const a of bundle.alerts) sources.push({ table: 'alerts', reference: a.reference, label: a.title });
    for (const c of bundle.comparisons) sources.push({ table: 'comparisons', reference: c.reference, label: c.outcome });
    for (const n of bundle.notes) sources.push({ table: 'case_notes', reference: null, label: 'note by ' + n.author });
    return { intent: 'case', reference: kase.reference, bundle, sources, counts: bundle.counts };
  }

  const status = statusWord(question);
  const priority = priorityWord(question);
  const wantsList = Boolean(status || priority) || /how many|which|list|show|cases?\b/i.test(question);

  if (wantsList) {
    const { cases, totals } = await listCases({ status, priority });
    for (const c of cases) sources.push({ table: 'cases', reference: c.reference, label: c.title });
    return { intent: 'list', bundle: { cases, totals }, sources, counts: { cases: cases.length }, filters: { status, priority } };
  }

  const words = question.replace(/[^\p{L}\p{N} ]+/gu, ' ').trim();
  const { cases, totals } = await listCases({ text: words });
  for (const c of cases) sources.push({ table: 'cases', reference: c.reference, label: c.title });
  return { intent: 'search', bundle: { cases, totals }, sources, counts: { cases: cases.length }, search: words };
}
