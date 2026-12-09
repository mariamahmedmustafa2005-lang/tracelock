// Smoke test: runs a few questions straight through the retrieval code and
// checks that the answers are grounded in rows that really exist.
// It needs the database but no API key and no running server:  npm test

import { retrieve } from '../server/retrieval.mjs';
import { offlineAnswer } from '../server/llm.mjs';
import { buildUserMessage } from '../server/prompt.mjs';
import { closePool } from '../server/db.mjs';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
}

function refsIn(text) {
  return [...String(text).matchAll(/\b(?:TRC-\d{4}-\d{3}|EVD-\d{4}|ALR-\d{4}|CMP-\d{4})\b/g)].map((m) => m[0]);
}

// 1. A case that exists: the answer must name only references that were read.
{
  const question = 'What is the status of TRC-2026-001 and what evidence is on it?';
  const result = await retrieve(question);
  const answer = offlineAnswer(result);
  const sourceRefs = new Set(result.sources.map((s) => s.reference));
  const cited = refsIn(answer);
  const invented = cited.filter((ref) => !sourceRefs.has(ref));
  check('case question finds the case', result.intent === 'case' && result.reference === 'TRC-2026-001');
  check('case question reads evidence rows', result.counts.evidence >= 3, String(result.counts.evidence));
  check('case answer cites only rows that were read', invented.length === 0, invented.join(', '));
  check('prompt carries the rows', buildUserMessage(question, result).includes('[EVIDENCE]'));
}

// 2. A case that does not exist: no invention, no sources.
{
  const result = await retrieve('Tell me about TRC-2026-099');
  const answer = offlineAnswer(result);
  check('missing case is reported as missing', result.intent === 'missing_case');
  check('missing case reads no rows', result.sources.length === 0);
  check('missing case answer says so', /no case/i.test(answer), answer.slice(0, 60));
  // Naming the closest existing references is fine; describing evidence or
  // alerts for a case that does not exist is not.
  check('missing case answer invents no evidence or alerts', refsIn(answer).filter((r) => !r.startsWith('TRC-')).length === 0);
}

// 3. A list question: every returned case is critical.
{
  const result = await retrieve('Which cases are critical?');
  const allCritical = result.bundle.cases.every((c) => c.priority === 'critical');
  check('list question returns only critical cases', result.intent === 'list' && allCritical, String(result.bundle.cases.length));
}

// 4. A text search that needs more than one word.
{
  const result = await retrieve('dns queries lab');
  check('search finds the DNS case', result.bundle.cases.some((c) => c.reference === 'TRC-2026-015'));
}

// 5. A case chosen in the page wins over the text of the question.
{
  const result = await retrieve('what evidence is there?', 'TRC-2026-008');
  check('selected case overrides the wording', result.intent === 'case' && result.reference === 'TRC-2026-008');
}

const failed = results.filter((r) => !r.ok);
for (const r of results) {
  console.log((r.ok ? 'pass  ' : 'FAIL  ') + r.name + (r.detail ? '  (' + r.detail + ')' : ''));
}
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');

await closePool();
process.exit(failed.length ? 1 : 0);
