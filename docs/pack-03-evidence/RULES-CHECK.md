# TraceLock 03 Evidence - check against the pack's rules (Rawan)

Status words: **Done** = in the code. **Placeholder** = works, but Mariam's real piece replaces it. **Not done** = open. Nothing here was run against a real TiDB yet.

## Shared rules (pages 6-8 of the pack)
| Rule | Status |
|---|---|
| 2 Stack: React + TypeScript, Node + Express, TiDB | Done |
| 3-4 Palette, Inter + system fonts, 14px body, 12.5-13px table text, 10.5-11px capital labels, 22-24px titles, mono hashes, radius 12 / 8 | Done (Inter is used when installed, else the pack's fallback fonts) |
| 5 No "proves" wording; a different digest says "needs review"; times say where they came from | Done in the Custody page, row detail, Handling history and Re-check result. Not written next to every date in the Vault |
| 6 Naming: snake_case tables, camelCase API, id + reference, PascalCase.tsx, src/modules/<name>, server/routes/<name>.ts, lower-case plural /api paths, ISO UTC dates shown in the viewer's time zone | Done (server/routes/evidence.ts and custody.ts) |
| 7 Success `{data, meta}`, lists accept page, pageSize (max 100), q, sort; errors always `{error:{code,message,details}}`, never plain text | Done (including 400 for unreadable requests and 422 for files over 200 MB). **Not done:** 429 RATE_LIMITED (no rate limiting) |
| 8 The server checks a permission on every request; pages check permission codes from /api/me, never role names; outside the case = 404 | Done. Uploading to a case you are not in answers 422 "Choose one of your cases" instead of 404 |
| 9.1 Every upload, view, download, export and verify writes one custody row in the same transaction | Done (upload and new version: uploaded + hashed rows; opening a record: viewed; download; verify; export). No delete action exists in this pack |
| 9.2 custody_events and audit_log are append-only, written only through Mariam's helpers | **Placeholder:** server/helpers.ts stands in for appendCustodyEvent / appendAuditLog. There is no update or delete anywhere |
| 9.3 No hard deletes (deleted_at) | Done (nothing here deletes) |
| 9.4 operationId on every write that creates a custody row | Done. A repeat answers 409 CONFLICT |
| 9.5 All times UTC in the database | Done |
| 11 No table or column added or renamed | Done. Where the schema has no column (version link, COC reference) the way around is listed in HANDOVER.md |

## This section (pages 1-5)
| Item | Status |
|---|---|
| Routes /evidence, /evidence/:evidenceRef, /custody | Done |
| Every record has a SHA-256 digest; computed in the browser and again on the server; a mismatch saves the record as integrity_flag and shows both | Done |
| Never store a digest the browser sent without checking it | Done (the stored digest is the server's) |
| All endpoints in the pack's table, with the tables it names | Done |
| Download writes its custody row before the first byte and streams the file | Done |
| Re-check shows the result in place, not in a modal, and never says "tampering" | Done |
| Upload modal: drop zone, case, source, description, digest readout, progress, field errors | Done |
| Vault: grid and table, filters in the URL, search with 300 ms delay, two empty states, status badges with a word, long digests monospace and wrapping | Done. The grid/table choice is remembered per user in the browser |
| Chain of Custody: table and timeline, four filters, row detail, export modal, CSV, at most 5,000 rows, one export row per record | Done |
| "A correction is a new row that points at the one it corrects, and the page shows both" | **Not done:** the page shows "Corrects ..." if a row carries it, but nothing creates one (no action word for it in the schema). Question for Mariam |
| Buttons to other people's pages carry the page name only | Done |
| Seed: 12 records, 3 cases, two versions of one file, one integrity_flag, custody rows | Done: `npm run seed` |
| Test 1 (digest = sha256sum, record in vault, upload row) and test 2 (same operationId twice gives 409) | Done in code; not yet run on a real database |
| Test 3 (the database refuses to change a custody row) | **Needs Mariam:** it depends on the restricted database user and the hash chain she sets up |
