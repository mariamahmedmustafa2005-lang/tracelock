# MERGE-NOTES - what Mariam has to do

This folder is **one app**: pack 02 (Dashboard, Cases, Case detail), pack 03
(Evidence Vault, Evidence record, Chain of Custody), pack 04 (File Comparison,
Reports) and TraceMind inside one shell, one server and one sign-in. It builds
clean and runs with no database at all.

```bash
npm install
npm run dev          # API on :3001 + vite on :5173, demo mode, no database
npm run build        # type-checks the front end and the server, then builds dist/
npm start            # one process: API + the built app on http://localhost:3001
```

Demo mode is chosen automatically when no database is configured. Set any of
`DB_HOST` / `DB_USER` / `DB_NAME` (or `DATABASE_URL`) in `.env` and the same app
runs against TiDB instead. `TRACELOCK_MODE=demo|live` forces either one.

---

## 1. The two placeholders you must replace

### 1a. `server/helpers.ts` - `appendCustodyEvent` and `appendAuditLog`

Pack 03 wrote this file as a stand-in for yours. Keep the two function names and
the arguments and nothing else in the app has to change:

```ts
appendCustodyEvent(conn, { caseId, evidenceId, action, userId, label, notes, operationId, metadata })
appendAuditLog(conn,    { userId, action, table, targetId, caseId, metadata })
```

Both are called inside an open transaction (`conn` is a `PoolConnection`), so
your versions must write on that connection and must not commit.

**The hash formula in the file is an assumption.** It fills `chain_seq`,
`prev_hash` and `row_hash` with a simple `sha256(prev|seq|case|evidence|action|
user|operation|metadata)` chain. Replace it with your real chain: nothing else in
the app reads those columns, so only your formula decides what is valid.

Also note `derivedOp(operationId, key)` in the same file: `custody_events.
operation_id` is unique per **row**, so one request that writes several rows
(upload + hashed, export + one row per record) derives one id per row from the
request's `operationId`. If your chain has a better way to keep rows unique per
request, change it there.

### 1b. The temporary sign-in

Today the browser says who it is and the server trusts it. Two halves:

- **Demo mode** (`server/demo/session.ts`): reads the `X-TraceLock-User` header
  (an email from the four demo accounts on the sign-in page) and looks the
  account up in `src/mock/users.ts`.
- **Live mode** (`server/session.ts`): looks up `DEV_USER_EMAIL` in `users` and
  loads the permission codes of that user's role.

Both set the same thing, and that is the contract your session middleware must
keep:

```ts
res.locals.u = { id, name, permissions: string[] }
req.user     = res.locals.u        // pack 02's router reads the user from here
```

What to replace:

1. `server/session.ts` → your session middleware (cookie, JWT, whatever you use).
2. `src/app/auth/useMe.tsx` → `signIn` / `signOut` call `POST /api/auth/login`
   and then `GET /api/me`. Keep the hook's shape (`user`, `permissions`, `can`,
   `mode`, `signIn`, `signOut`) and no page has to change.
3. `src/mock/users.ts` (the role matrix) and the demo accounts on
   `src/pages/Login.tsx` are scaffolding: delete them once `/api/me` is real.
4. `server/demo/*` and the `X-TraceLock-User` header in
   `src/app/api/apiClient.ts` go away with demo mode. Nothing in live mode reads
   that header.

`GET /api/me` is already the shape both modes answer:
`{ id, name, email, role, permissions: string[], mode: 'demo' | 'live' }`.

---

## 2. What was wrong, and what was fixed

**Pack 03 crashed before touching the database.** In `server/routes/evidence.ts`
and `server/routes/custody.ts` the routes were written on a variable called
`router` while the exported router was `evidenceRouter` / `custodyRouter`, so
`npm run dev` threw `router is not defined` on the first request path. The routes
now use their own router name; nothing else in those files changed.

**Pack 02's API was never mounted.** `server/pack02-api.mjs` existed and nothing
imported it, so Dashboard/Cases read demo records and every write (create case,
edit case, archive, add note) failed. It is now mounted at `/api` in
`server/index.ts` and given the pieces it asks for: the signed-in user, the
database pool, and your audit chain (`writeAudit` → `appendAuditLog`).

**Two shells, two sign-ins, two demo datasets.** Pack 03 had its own sidebar, top
bar, theme toggle and toast; pack 02 had the shared shell. The shared shell won
(`src/app/shell/AppShell.tsx`, `src/app/theme.css`). The three pack 03 pages were
rewritten to use the shared components (`PageHead`, `Table`, `StatusBadge`,
`Modal`, `Field`, `Empty`, `Pager`, `Toast`) and their own stylesheet was folded
into `src/app/evidence.css`, which only uses the theme's tokens. Pack 03's
temporary shell files (`src/modules/*`, `src/ui.tsx`, `src/api.ts`,
`src/styles.css`, `src/theme.ts`) are not part of this folder; the pages live in
`src/pages/` like pack 02's.

**Two demo datasets.** Pack 02's seed records (`src/mock/pack02.ts`, copied from
`db/seed.sql`) are now the single demo dataset, and demo mode serves them **from
the server** so both halves see the same cases, the same evidence and the same
custody rows. Pack 03's separate in-memory store (`server/store.ts`,
`server/demo.ts`, 3 cases) is gone; `server/demo/store.ts` replaces it.

**A real integration bug found by running it.** Pack 02's `loadCases` read a list
answer as if it were the page object. The API answers
`{ data: rows, meta: { page, pageSize, total } }`, so once its API was actually
mounted the Cases table showed "No cases match these filters" with 0 records.
`src/app/api/pack02.ts` now reads `data` and `meta` together. This is exactly the
class of bug that only appears when the two halves run together.

**Smaller fixes**

- `vite.config.ts` proxies `/api` to `:3001` (pack 03 had it, pack 02 did not),
  so there is one address in the browser: `http://localhost:5173`.
- The server is TypeScript run by `tsx`; `npm run build` now also type-checks it
  (`tsconfig.server.json`).
- The file-kind mapping stored the display label instead of the database word, so
  an uploaded `.txt` showed as "Other" in the vault while the case tab said TXT.
  Fixed in `server/demo/store.ts`.
- The sign-in now writes the session to `localStorage` **before** the pages mount,
  so the first request carries the account instead of answering 401.
- Every data page ends with a line saying where its records came from
  (`src/app/SourceNote.tsx`), and the top bar shows a **Demo mode** chip while the
  API keeps records in memory.
- Buttons that used to say "belongs to another pack" now really navigate where
  the page exists: Dashboard → Evidence Vault, Case detail → Evidence Vault /
  Evidence record, Evidence record → Case detail. Pack 04's two pages now exist
  as well, so Dashboard → File Comparison / Reports, Case detail → Reports (and
  its Reports tab), Evidence record → Compare this file (?case=&a=) are real
  links, and so is Dashboard -> Ask TraceMind. Buttons for packs 05 and 06 (Log
  Analysis, Investigation Timeline, Relationship Map) still carry the page name
  only.

---

## 3. The real-database path

It is wired but **not run here** - there is no TiDB cluster in this environment.
What to do on your machine:

1. `cp .env.example .env` and fill `DB_HOST`, `DB_PORT`, `DB_USER`,
   `DB_PASSWORD`, `DB_NAME`, `DB_SSL`, plus `DEV_USER_EMAIL` (an active row in
   `users` that is a member of at least one case).
2. `npm run db:load` (schema + seed), then `npm run seed` for the twelve evidence
   records with real bytes in `storage/`.
3. `npm run dev` - the server logs `live mode, TiDB`.
4. Check in this order: `/api/me`, `/api/dashboard`, `/api/cases`, `/api/evidence`,
   `/api/custody`. Pack 03's own note still applies: it was never run against a
   real TiDB, so expect small column or connection fixes on the first run.

`server/routes/*.ts` and `server/pack02-api.mjs` are the live implementation and
were left as their authors wrote them, except for the router-name fix. They read
only the tables in `db/schema.sql`; no table was added or renamed, and the only
columns added since the merge are the two client columns in section 8.

---

## 4. Still open (pack 03's own list, unchanged)

- **Corrections**: the custody page shows "Corrects ..." if a row carries
  `metadata.corrects`, but nothing creates one - the schema has no action word for
  a correction. Needs your decision.
- **Rate limiting** (429 `RATE_LIMITED`) is not implemented; the rule is marked
  "not done" in `docs/pack-03-evidence/RULES-CHECK.md`.
- **Status stays `queued`** after upload: this pack has no analysis step.
- **Light theme colours** for the evidence pages were pack 03's own guess (the
  pack only defines the dark palette). Worth a look in `src/app/evidence.css`.
- The grid/table choice on the vault is remembered per user in the browser
  (`localStorage`), not in the database - there is no preferences table.
- Uploads are read into memory (200 MB limit per file), as in pack 03.

---

## 5. Pack 04 - File Comparison and Reports (merged)

### What was added

| Front end | Server |
| --- | --- |
| `src/pages/Compare.tsx`, `src/pages/Reports.tsx` | `server/routes/comparisons.ts`, `server/routes/reports.ts` (live, TiDB) |
| `src/app/api/pack04.ts`, `src/app/pack04.css` | `server/demo/pack04.ts` (demo mode) |
| routes wired in `src/App.tsx` | `server/comparison.ts` (the rules), `server/report-sections.ts` (the twelve sections) |
| Case detail Reports tab | `server/demo/store.ts` gains comparisons, reports, timeline and `seedPack04()` |

Both modes answer the same shapes from the same functions, so a page cannot tell
which one it is in. `docs/pack-04-comparison-reports/` has the one-page handover
and a rules check against the PDF.

### Decisions you may want to change

1. **Compare vs Save.** The pack gives them two permissions, so Compare only
   looks (no rows, no custody) and Save stores the comparison plus one custody
   row. A caller that leaves `save` out of `POST /api/comparisons` gets the
   stored comparison, which is what the endpoint table in the PDF says.
2. **One custody row per comparison**, on File A, with both references in
   `metadata` and in the notes ("Comparison CMP-0004: EVD-0001 vs EVD-0004
   (different hash)"). One row keeps `operation_id` unique per request, which is
   what makes a retry answer with the first result instead of a second row.
3. **Reference formats** `CMP-0001`, `RPT-0001`, `TL-0001`, each derived from the
   highest number in its table inside the transaction.
4. **The reports list is `report.write`**, as the pack says. An Analyst or a
   Viewer therefore gets a one-line note in the Case detail Reports tab instead
   of the list (not a 403 in the middle of a case page).
5. **Demo evidence bytes are generated from each record's seed digest**, so the
   two records the seed gives the same digest (`EVD-0027` and `EVD-0029`, one
   file stored twice in `TRC-2026-010`) really hold the same bytes. That is what
   makes the seeded "identical" comparison an honest one.
6. **AI-assisted summary** is in the report but says TraceMind is not enabled.
   Set `TRACEMIND_ENABLED=true` and replace that one branch in
   `server/report-sections.ts` when TraceMind can answer.

### What is still not run here

- **Nothing was run against TiDB.** The live routes are written against
  `db/schema.sql` and read only its tables, but there is no cluster in this
  environment. Expect small column or driver fixes on the first live run.
- **No live seed file.** The three seeded comparisons and two reports exist in
  demo mode only (`seedPack04()`); on TiDB, generate them through the pages.
- **PDF text extraction** is not implemented: PDFs compare by digest only. A PDF
  reader would change `extractText()` in `server/comparison.ts` and nothing else.
- **Rate limiting** (`429`) is still missing across the whole app.

### The three checks at the end of the pack

1. Compare a file with itself, then two files from different cases: both refused
   in the browser and by the API with `422 VALIDATION_FAILED`.
2. Save a comparison and open Chain of Custody: a "Comparison completed" row with
   the comparison's reference in the notes.
3. Generate a report with AI-assisted summary off: the report is complete, the
   section is absent, and Finalising makes it read-only (`409` on any edit).

### Bugs found while merging

- The pack's endpoint table and its control table disagree about whether Compare
  stores the row (see decision 1). Resolved with the `save` flag; nothing else
  needed changing.
- `comparisons` has no `operation_id` column, so the "same operationId twice"
  rule is implemented by reading the custody row the save wrote. If you add the
  column later, the rule can move into the table.
- The Case detail Reports tab used to show a name-only button. It now asks
  `/api/reports?caseRef=` and degrades to a one-line note for roles without
  `report.write`.

---

---

## 6. TraceMind (merged)

TraceMind is her own module: `tracemind/` keeps its README, its tests and its own
server, and it still runs on its own with `cd tracemind && npm start` on port 4001.
The merged app reuses it instead of copying it:

- **One process.** `server/index.ts` mounts `server/tracemind/router.mjs` at
  `/api/tracemind`, so the assistant shares the session, the permissions and the
  `.env`. Its three endpoints are `GET /api/tracemind/health`,
  `GET /api/tracemind/cases` and `POST /api/tracemind/chat`, with TraceMind's own
  body shapes (not the app's `{ data }` envelope), so her README and her smoke
  test still describe the truth.
- **Her files are untouched.** The router imports `tracemind/server/retrieval.mjs`,
  `prompt.mjs`, `llm.mjs`, `config.mjs` and `db.mjs` as they are. The rules, the
  grounding and the model fallback are exactly what she wrote.
- **The page** is `src/pages/TraceMind.tsx` at `/tracemind`, inside the shared
  shell with the nav item she already had. It shows the provider badge (Gemini or
  offline), the case picker, the suggestions, and under every answer the rows it
  was read from; a case reference in those rows opens the case.
- **Demo mode.** With no database configured the rows come from
  `server/demo/store.ts` through `server/tracemind/demo-source.ts`, and the same
  prompt and the same offline answer are used. So TraceMind answers in demo mode
  too, from the same seeded cases the other pages show.
- **Buttons.** The Dashboard's "Ask TraceMind" now opens the page, and the
  sidebar item was already a real link.
- **`DATABASE_URL`** is now accepted by the app's own pool (`server/db.ts`), not
  only by TraceMind, so one connection string in `.env` serves both. `DB_HOST` /
  `DB_USER` / `DB_NAME` still work; `DATABASE_URL` wins when both are set.

### The variables it needs

Nothing is shipped in `.env`; only `.env.example` (root, for the whole app) and
`tracemind/.env.example` (for the standalone service). In the root `.env`:

| Variable | Needed? | What it does |
| --- | --- | --- |
| `DATABASE_URL` | for the database | `mysql://user:password@host:port/database[?ssl=true]`. The app and TraceMind both read it. TLS is automatic for `?ssl=true` and for any `tidbcloud.com` host |
| `GEMINI_API_KEY` | optional | From Google AI Studio. Empty means offline mode: TraceMind still reads the case file and writes the answer from the rows |
| `GEMINI_MODEL` | optional | First model to call, default `gemini-4-hydrogen` |
| `GEMINI_FALLBACK_MODELS` | optional | Tried in order when a model is busy (503) or rate limited (429) |
| `GEMINI_ENDPOINT`, `GEMINI_RETRY_DELAY_MS` | optional | Only if Google moves the endpoint or you want a different pause before the retry |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` / `DB_SSL` | alternative | The field-by-field form of the same database, for the rest of the app |
| `DEV_USER_EMAIL` | live mode only | The temporary sign-in (see section 1b) |

`PORT` in `tracemind/.env.example` is only for the standalone service; inside the
merged app TraceMind is on the app's own port and `PORT` sets that.

### What to check, and what is still open

- The chat was run in demo mode with no key: it answers from the seeded rows and
  says so ("Offline answer ... no GEMINI_API_KEY"). With a key set, `/health`
  reports `gemini` and the model, and a bad key falls back to the row-written
  answer with a note, which is her design.
- **No real Gemini key and no TiDB cluster here**, so the live model call and the
  SQL retrieval were not run end to end. The wiring around them was: the request
  path, the fallback, and the same flow her `tracemind/server/index.mjs` uses.
- **TraceMind reads the whole case table, not only the signed-in person's cases**,
  which is how her module was built and tested. If she wants it scoped, the filter
  is one line in `tracemind/server/retrieval.mjs` (add
  `and c.id in (select case_id from case_members where user_id = ?)` to the three
  entry queries) plus the same filter in `server/tracemind/demo-source.ts`.
- The AI-assisted summary in a report no longer says "TraceMind is not enabled":
  it now says that nothing is written into a report automatically, which is true.

---

## 7. Demo data, so nobody is surprised

- Records live in `server/demo/store.ts` and reset when the API restarts.
- Uploaded files are written to `storage/` (git-ignored) and the seeded demo
  records get small generated files at startup, so **Download** and **Re-check**
  have real bytes to work with. Their digests are calculated from those bytes at
  startup; the two `Integrity flag` records keep a deliberately different stored
  digest so the "needs review" path can be demonstrated.
- Demo sizes are the real size of the generated file, not the size in the seed
  rows.
- Pack 04 seeds three saved comparisons and two reports at startup, through the
  same functions the API uses (`seedPack04()` in `server/demo/store.ts`).
- The chain of custody also holds the seeded comparisons' `compare` rows, so the
  custody page shows them next to the uploads.
- TraceMind answers from the same demo records: 20 cases, their evidence, custody,
  comparisons, alerts and notes. No log events, because pack 05 is not merged.

---

## 8. The two client columns on `cases` (added 12 Dec 2026)

Mariam approved adding the client fields to the case record. This is the only
schema change since the merge.

- **Schema.** `db/schema.sql` creates `cases` with `client_name varchar(160) null`
  and `client_contact varchar(180) null`, right after `summary`. Both are
  nullable and nothing else changed.
- **A database that already exists needs one migration.** `db/load.mjs` never
  alters a table that is already there - it stops and lists the missing columns -
  so on the TiDB database that already holds the 27 tables, run
  `db/migrations/001-cases-client-fields.sql` once in the SQL Editor. A fresh
  database needs nothing: the loader creates the columns from `schema.sql`.
- **Seed.** Five seeded cases carry a client (TRC-2026-001, -002, -005, -008,
  -014); the other fifteen stay `NULL`. `src/mock/pack02.ts` holds the same five,
  so demo mode and a seeded TiDB show the same records.
- **Code, both modes.** Create case (`POST /api/cases`), edit case
  (`PATCH /api/cases/:ref`), one case (`GET /api/cases/:ref`) and the case list
  rows (so the Edit modal opens with the client filled in) all carry the two
  fields. They are optional, trimmed, stored as `NULL` when left empty, and each
  is refused with `422 VALIDATION_FAILED` past its column length. No permission
  changed: they ride on `case.create` / `case.update` / `case.read` like the other
  case fields.
- **Pages.** Create case and Edit case both have the two fields; Case detail's
  Case facts show "Client" and "Client contact", and "Not set" while they are
  empty.
