// Two ways to answer, same rows:
//   askGemini()      sends the rows and the question to the Gemini API
//   offlineAnswer()  writes the answer from the rows with plain code, no model
//
// The offline answer is what runs when there is no API key, and it is also the
// fallback when the API call fails. It never invents anything: it only repeats
// what the database returned.

import { config } from './config.mjs';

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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One request to one model. A failed call keeps its HTTP status on the error so
// the caller can tell "this model is busy" from "this key is wrong".
async function callModel(model, { system, user }) {
  const response = await fetch(config.geminiEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': config.geminiApiKey,
    },
    body: JSON.stringify({
      model,
      input: user,
      system_instruction: system,
    }),
  });

  const text = await response.text();
  if (!response.ok) {
    const error = new Error('Gemini returned ' + response.status + ': ' + text.slice(0, 300));
    error.status = response.status;
    throw error;
  }
  const data = JSON.parse(text);
  const answer = readText(data);
  if (!answer) throw new Error('Gemini returned no text');
  return { answer, model: data.model || model, usage: data.usage || null, id: data.id || null };
}

// Models in the order we try them: the one in .env first, then the fallbacks.
// Duplicates are dropped so a misconfigured list cannot double the wait.
function modelOrder() {
  return [config.geminiModel, ...config.geminiFallbackModels].filter((m, i, all) => m && all.indexOf(m) === i);
}

// A busy model (503) or a rate limit (429) is worth one retry after a short
// pause, then worth a different model. A bad key (401/403) is not: no other
// model will accept it, so that error goes straight back.
export async function askGemini({ system, user }) {
  const models = modelOrder();
  const attempts = [];

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const tries = i === 0 ? 2 : 1;
    for (let t = 0; t < tries; t++) {
      if (t > 0) await sleep(config.geminiRetryDelayMs);
      try {
        const reply = await callModel(model, { system, user });
        return { ...reply, attempts };
      } catch (error) {
        const status = error.status || 0;
        attempts.push({ model, status: status || null, message: String(error.message).slice(0, 160) });
        if (status === 400 || status === 401 || status === 403) throw error;
        const worthAnotherModel = status === 404 || status === 429 || status === 503 || status >= 500;
        if (!worthAnotherModel) throw error;
      }
    }
  }

  const last = attempts[attempts.length - 1];
  const error = new Error(
    'Gemini did not answer after ' + attempts.length + ' attempt(s): ' + (last ? last.message : 'no model was tried'),
  );
  error.attempts = attempts;
  throw error;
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
