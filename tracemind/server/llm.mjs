// Two ways to answer, same rows:
//   askGemini()      sends the rows and the question to the Gemini API
//   offlineAnswer()  writes the answer from the rows with plain code, no model
//
// The offline answer is what runs when there is no API key, and it is also the
// fallback when the API call fails. It never invents anything: it only repeats
// what the database returned.

import { config } from './config.mjs';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

// The response is a list of steps; the text we want is inside model_output.
function readText(data) {
  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
  const parts = [];
  for (const step of data.steps || []) {
    if (step.type && step.type !== 'model_output') continue;
    for (const block of step.content || []) {
      if (block.type === 'text' && block.text) parts.push(block.text);
    }
  }
  return parts.join('\n').trim();
}

export async function askGemini({ system, user }) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': config.geminiApiKey,
    },
    body: JSON.stringify({
      model: config.geminiModel,
      input: user,
      system_instruction: system,
    }),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error('Gemini returned ' + response.status + ': ' + text.slice(0, 300));
  }
  const data = JSON.parse(text);
  const answer = readText(data);
  if (!answer) throw new Error('Gemini returned no text');
  return { answer, model: data.model || config.geminiModel, usage: data.usage || null, id: data.id || null };
}

function shortList(items, limit = 4) {
  const shown = items.slice(0, limit).join(', ');
  return items.length > limit ? shown + ' and ' + (items.length - limit) + ' more' : shown;
}

// A written answer built only from the rows. Same facts, no model.
export function offlineAnswer(result) {
  if (result.intent === 'missing_case') {
    let answer = 'There is no case with the reference ' + result.reference + ' in the database, so I have nothing to report on it.';
    if (result.near && result.near.length) {
      answer += ' The closest references are ' + result.near.map((n) => n.reference + ' (' + n.title + ')').join('; ') + '.';
    }
    return answer;
  }

  if (result.intent === 'list') {
    const { cases, totals } = result.bundle;
    const byStatus = {};
    for (const t of totals) byStatus[t.status] = (byStatus[t.status] || 0) + Number(t.n);
    const totalLine = Object.entries(byStatus).map(([s, n]) => n + ' ' + s.replace('_', ' ')).join(', ');
    if (!cases.length) {
      return 'No case matches that filter. The database holds ' + totalLine + ' in total.';
    }
    let answer = 'The database holds ' + totalLine + '. Matching this question: ';
    answer += cases.map((c) => c.reference + ' ' + c.title + ' (' + c.priority + ', ' + c.status.replace('_', ' ') + ', ' + c.evidence_count + ' evidence file(s))').join('; ') + '.';
    return answer;
  }

  if (result.intent === 'search') {
    const { cases } = result.bundle;
    if (!cases.length) return 'Nothing in the case table matches those words.';
    return 'Closest cases: ' + cases.map((c) => c.reference + ' ' + c.title + ' (' + c.status.replace('_', ' ') + ')').join('; ') + '.';
  }

  if (result.intent !== 'case') return 'Nothing in the database matched that question.';

  const { kase, evidence, custody, alerts, comparisons, notes } = result.bundle;
  let answer = kase.reference + ', ' + kase.title + ', is ' + kase.status.replace('_', ' ') +
    ' with ' + kase.priority + ' priority, opened ' + kase.opened_at +
    (kase.closed_at ? ' and closed ' + kase.closed_at : '') +
    '. The lead is ' + (kase.lead_name || 'not assigned') + '.';
  if (kase.summary) answer += ' ' + kase.summary;

  if (evidence.length) {
    answer += ' Evidence on file: ' + evidence.length + ' file(s), ' + shortList(evidence.map((e) => e.reference + ' ' + e.file_name), 4) + '.';
  } else {
    answer += ' No evidence has been uploaded to this case yet.';
  }
  if (custody.length) {
    const last = custody[0];
    answer += ' The last custody entry is ' + last.action + ' by ' + last.actor_label + ' on ' + last.occurred_at + '.';
  }
  if (alerts.length) {
    answer += ' Alerts raised: ' + shortList(alerts.map((a) => a.reference + ' (' + a.severity + ', ' + a.title + ')'), 3) + '.';
  }
  if (comparisons.length) {
    answer += ' Comparisons: ' + shortList(comparisons.map((c) => c.reference + ' ' + c.outcome), 3) + '.';
  }
  if (notes.length) answer += ' There are ' + notes.length + ' investigator note(s) on the case.';
  answer += ' Nothing here is a finding of wrongdoing; it is what the case file records.';
  return answer;
}
