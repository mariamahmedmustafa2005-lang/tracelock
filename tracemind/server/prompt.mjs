// Turns the retrieved rows into two things: a system instruction that sets the
// rules, and a user message that carries the rows and the question.
//
// Keeping this in one file means the "rules of the assistant" are readable in
// one place, which is exactly what a defence asks about.

export const SYSTEM_INSTRUCTION = `You are TraceMind, the assistant inside TraceLock, a digital forensics workspace.

Rules you must follow:
1. Answer only from the ROWS section of the message. If the rows do not contain
   the answer, say plainly that the data does not include it and name what is
   missing. Never fill a gap with a guess.
2. Cite the reference of every row you use, in square brackets, for example
   [TRC-2026-001] or [EVD-0004]. Do not cite a reference that is not in the rows.
3. Never say or imply that a person is guilty. An alert, a hash difference or a
   comparison result is a lead for an investigator, not proof of wrongdoing.
4. Keep the three kinds of time apart: recorded (uploaded, opened), imported
   (log timestamps) and entered by an investigator (notes).
5. If a case reference in the question does not appear in the rows, say that no
   such case exists in the database. Do not describe a case you cannot see.
6. Answer in the language the question was asked in, Arabic or English. Keep it
   short: three to six sentences, or a short list. Plain words, no filler.`;

function line(label, value) {
  if (value === null || value === undefined || value === '') return '';
  return `${label}: ${value}\n`;
}

function jsonText(value) {
  if (value === null || value === undefined) return '';
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return JSON.stringify(parsed);
  } catch {
    return String(value);
  }
}

// One case, written out as the model will read it.
function caseRows(bundle) {
  const { kase, evidence, custody, comparisons, alerts, logs, notes, members } = bundle;
  let out = '\n[CASE] ' + kase.reference + ' | ' + kase.title + '\n';
  out += line('type', kase.case_type);
  out += line('priority', kase.priority);
  out += line('status', kase.status);
  out += line('lead', kase.lead_name);
  out += line('opened', kase.opened_at);
  out += line('closed', kase.closed_at);
  out += line('summary', kase.summary);
  out += line('tags', jsonText(kase.tags));
  out += line('findings recorded by the team', jsonText(kase.findings));
  if (members.length) out += line('members', members.map((m) => `${m.full_name} (${m.case_role})`).join(', '));

  out += '\n[EVIDENCE] ' + evidence.length + ' file(s) in this case\n';
  for (const e of evidence) {
    out += `- ${e.reference} | ${e.file_name} | ${e.kind} | ${e.size_bytes} bytes | status ${e.status} | uploaded ${e.uploaded_at} | sha256 ${e.sha256 || 'not recorded'}\n`;
  }

  out += '\n[CUSTODY] latest ' + custody.length + ' chain entries, newest first\n';
  for (const c of custody) {
    out += `- chain ${c.chain_seq} | ${c.occurred_at} | ${c.action} | ${c.actor_label} | on ${c.evidence_ref}\n`;
  }

  if (comparisons.length) {
    out += '\n[COMPARISONS]\n';
    for (const c of comparisons) {
      out += `- ${c.reference} | ${c.evidence_a} vs ${c.evidence_b} | ${c.mode} | outcome ${c.outcome} | +${c.lines_added} -${c.lines_removed} ~${c.lines_changed} | ${c.summary}\n`;
    }
  }

  if (alerts.length) {
    out += '\n[ALERTS]\n';
    for (const a of alerts) {
      out += `- ${a.reference} | ${a.severity} | ${a.title} | rule ${a.rule_code || 'none'} | raised ${a.raised_at} | reviews ${a.review_count}\n`;
    }
  }

  if (logs.length) {
    out += '\n[LOGS] grouped by event code\n';
    for (const l of logs) {
      out += `- ${l.event_code} | ${l.event_label} | ${l.status} | ${l.n} event(s) | from ${l.first_seen} to ${l.last_seen}\n`;
    }
  }

  if (notes.length) {
    out += '\n[NOTES] written by investigators\n';
    for (const n of notes) {
      out += `- ${n.created_at} | ${n.author}${n.pinned ? ' (pinned)' : ''}: ${n.body}\n`;
    }
  }
  return out;
}

function listRows(bundle, filters) {
  const { cases, totals } = bundle;
  let out = '\n[CASE LIST] ' + cases.length + ' case(s) matched';
  if (filters && (filters.status || filters.priority)) {
    out += ' (filter: ' + [filters.status && 'status ' + filters.status, filters.priority && 'priority ' + filters.priority].filter(Boolean).join(', ') + ')';
  }
  out += '\n';
  for (const c of cases) {
    out += `- ${c.reference} | ${c.title} | ${c.case_type} | ${c.priority} | ${c.status} | lead ${c.lead_name || 'none'} | opened ${c.opened_at}${c.closed_at ? ' | closed ' + c.closed_at : ''} | evidence ${c.evidence_count} | alerts ${c.alert_count}\n`;
  }
  out += '\n[CASE COUNTS] every case in the database, grouped\n';
  for (const t of totals) out += `- status ${t.status} | priority ${t.priority} | ${t.n} case(s)\n`;
  return out;
}

export function buildUserMessage(question, result) {
  let rows = '';
  if (result.intent === 'case') rows = caseRows(result.bundle);
  else if (result.intent === 'list') rows = listRows(result.bundle, result.filters);
  else if (result.intent === 'search') rows = listRows(result.bundle, {}) + '\n(search words: ' + result.search + ')\n';
  else if (result.intent === 'missing_case') {
    rows = '\n[CASE LOOKUP] no case has the reference ' + result.reference + '. Nothing was found.\n';
    if (result.near && result.near.length) {
      rows += 'The closest references in the database are: ' + result.near.map((n) => n.reference + ' (' + n.title + ')').join('; ') + '\n';
    }
  } else {
    rows = '\n[NO ROWS] nothing matched the question.\n';
  }

  return `ROWS FROM THE DATABASE (this is everything you may use):
${rows}
QUESTION
${question}`;
}
