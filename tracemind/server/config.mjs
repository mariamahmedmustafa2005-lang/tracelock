// Reads the .env file once and exposes it as a plain object.
// Every other file imports `config` instead of touching process.env directly,
// so there is one place that knows what settings exist.

import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 4001),
  databaseUrl: process.env.DATABASE_URL || 'mysql://root@127.0.0.1:4000/tracelock',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-4-hydrogen').trim(),
};

// Offline mode is a real feature, not an error: with no key the service still
// reads the database and answers from the rows it found.
export const hasModel = config.geminiApiKey.length > 0;
