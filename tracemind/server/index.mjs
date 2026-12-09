// TraceMind service: one page, three routes.
//
//   GET  /api/health   is the service up, is the database reachable, is a key set
//   GET  /api/cases    the case list the page puts in its dropdown
//   POST /api/chat     the one endpoint that matters: question in, grounded answer out
//
// The order inside /api/chat is the whole design:
//   retrieve rows  ->  build the prompt  ->  ask the model  ->  return answer + sources

import express from 'express';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { config, hasModel } from './config.mjs';
import { query, closePool, explainDatabaseError } from './db.mjs';
import { retrieve } from './retrieval.mjs';
import { SYSTEM_INSTRUCTION, buildUserMessage } from './prompt.mjs';
import { askGemini, offlineAnswer } from './llm.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(here, '..', 'public')));

// up        connected, tables there, rows in cases
// empty     connected and the tables are there, but cases has no rows
// no-tables connected, but the TraceLock tables were never created
// down      could not connect at all
app.get('/api/health', async (_req, res) => {
  let database = 'up';
  let cases = null;
  let problem = null;
  try {
    await query('select 1');
  } catch (error) {
    database = 'down';
    problem = explainDatabaseError(error);
  }
  if (database === 'up') {
    try {
      const rows = await query('select count(*) as n from cases');
      cases = Number(rows[0].n);
      if (cases === 0) {
        database = 'empty';
        problem = {
          error: 'TiDB is connected and the tables are there, but they are empty.',
          hint: 'In the project folder run:  npm run db:load',
        };
      }
    } catch (error) {
      database = 'no-tables';
      problem = explainDatabaseError(error);
    }
  }
  res.json({
    ok: database === 'up',
    database,
    cases,
    problem,
    provider: hasModel ? 'gemini' : 'offline',
    model: hasModel ? config.geminiModel : null,
  });
});

app.get('/api/cases', async (_req, res) => {
  try {
    const rows = await query(
      'select reference, title, status, priority from cases order by opened_at desc limit 100',
    );
    res.json({ cases: rows });
  } catch (error) {
    res.status(503).json({ ...explainDatabaseError(error), detail: error.message });
  }
});

app.post('/api/chat', async (req, res) => {
  const question = String(req.body?.question || '').trim();
  const caseReference = String(req.body?.case || '').trim() || null;

  if (!question) return res.status(400).json({ error: 'Ask a question first.' });
  if (question.length > 1000) return res.status(400).json({ error: 'Please keep the question under 1000 characters.' });

  const started = Date.now();
  let result;
  try {
    result = await retrieve(question, caseReference);
  } catch (error) {
    return res.status(503).json({ ...explainDatabaseError(error), detail: error.message });
  }

  const userMessage = buildUserMessage(question, result);
  let answer;
  let provider = 'offline';
  let model = null;
  let note = null;

  if (hasModel && result.intent !== 'missing_case') {
    try {
      const reply = await askGemini({ system: SYSTEM_INSTRUCTION, user: userMessage });
      answer = reply.answer;
      provider = 'gemini';
      model = reply.model;
      if (reply.attempts && reply.attempts.length) {
        note = reply.attempts[0].model + ' was busy (' + (reply.attempts[0].status || 'error') +
          '), so this answer came from ' + reply.model + ' instead.';
      }
    } catch (error) {
      // A model failure must not lose the retrieved rows: answer from them instead.
      answer = offlineAnswer(result);
      note = 'The model call failed, so this answer was written from the rows: ' + error.message;
    }
  } else {
    answer = offlineAnswer(result);
    if (!hasModel) note = 'No GEMINI_API_KEY is set, so this answer was written from the rows without a model.';
  }

  res.json({
    answer,
    sources: result.sources,
    intent: result.intent,
    case: result.reference || null,
    meta: {
      provider,
      model,
      note,
      rows_read: result.counts || {},
      latency_ms: Date.now() - started,
      timestamp: new Date().toISOString(),
    },
  });
});

const server = app.listen(config.port, () => {
  console.log('TraceMind listening on http://localhost:' + config.port);
  console.log('Database: ' + config.databaseUrl.replace(/:[^:@/]*@/, ':***@'));
  console.log('Answering with: ' + (hasModel
    ? 'Gemini ' + [config.geminiModel, ...config.geminiFallbackModels].join(' -> ')
    : 'offline mode (no API key)'));
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    server.close();
    await closePool().catch(() => {});
    process.exit(0);
  });
}
