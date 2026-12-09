// Reads the .env file once and exposes it as a plain object.
// Every other file imports `config` instead of touching process.env directly,
// so there is one place that knows what settings exist.

import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 4001),
  databaseUrl: process.env.DATABASE_URL || 'mysql://root@127.0.0.1:4000/tracelock',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-4-hydrogen').trim(),
  // Tried in order when the first model is busy (503) or rate limited (429).
  // Different families on purpose: a demand spike hits one model, not all of them.
  geminiFallbackModels: (process.env.GEMINI_FALLBACK_MODELS || 'gemini-3.5-flash-lite,gemini-3.8-flash')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean),
  geminiEndpoint: (process.env.GEMINI_ENDPOINT || 'https://generativelanguage.googleapis.com/v1beta/interactions').trim(),
  geminiRetryDelayMs: Number(process.env.GEMINI_RETRY_DELAY_MS || 1200),
};

// Offline mode is a real feature, not an error: with no key the service still
// reads the database and answers from the rows it found.
export const hasModel = config.geminiApiKey.length > 0;
