# TraceLock - handover note for 03 Evidence (Rawan)

**See also:** RULES-CHECK.md (each rule of the pack and its status). **Server:** server/routes/evidence.ts and custody.ts, shared helpers in server/common.ts.

**Pages:** Evidence Vault `/evidence`, Evidence record `/evidence/:evidenceRef`, Chain of Custody `/custody`. React + TypeScript front end in `src/modules`, Node + Express back end in `server/`, reading and writing only the tables from TraceLock-TiDB-Schema-v3.sql (evidence_files, evidence_hashes, custody_events, cases, case_members, users). No table or column was added or renamed.

## What it does, in plain words
- **Upload:** the browser and the server each calculate the SHA-256. If they differ, the record is saved with status integrity_flag and both digests are shown. One transaction writes the file record, the hash row, the custody rows (uploaded, hashed) and the audit row.
- **Versions:** a new file for an existing record becomes a new record with the next version label.
- **Opening a record** writes a `viewed` custody row (one per visit). **Download / Re-check:** both write a custody row first (downloaded / hash_reverified). Every write carries an operationId, so a repeated request answers 409 and writes nothing.
- **Chain of Custody:** read-only table or timeline, four filters, row detail, CSV export (max 5,000 rows, one `exported` custody row per record).
- Buttons that lead to another teammate's page (Open the case, Compare this file) show the page name only.

## How to test
1. `npm install`, copy `.env.example` to `.env` and fill it, then `npm run dev` and open http://localhost:5173/evidence. `npm run seed` adds 12 demo records (3 cases, two versions of one file, one integrity flag).
2. Upload a file: the digest on screen must equal `sha256sum` of the file; the record appears in the vault; custody has `upload` and `hash` rows.
3. Download the same record, then open the same download URL twice: only one `download` row exists and the second request answers 409.
4. Open the flagged record and press Re-check the digest: it shows a different digest with the words "needs review".
5. Try to UPDATE a custody_events row with the app's database user: it must be refused (needs the restricted user, set up by Mariam).

## Needs Mariam
- `server/helpers.ts` is a placeholder for appendCustodyEvent / appendAuditLog (the hash formula is my assumption). Replace it with hers, same names.
- Sign-in is a temporary lookup of DEV_USER_EMAIL; her session middleware must set `res.locals.u = { id, name, permissions }`.
- No version-link column exists, so versions are linked by `metadata.versionRoot` on the `uploaded` custody row. custody_events has no reference column, so COC-NNNN is shown from chain_seq (counts per case). Database action words (uploaded, downloaded, hash_reverified) are mapped to the PDF's words (upload, download, verify).

## Known bugs and gaps
1. Not yet run against a real TiDB: expect small column or connection fixes when it is first connected.
2. Corrections: a custody row that has `metadata.corrects` shows "Corrects ..." in its detail, but nothing creates one yet. The schema has no correction action word and the pack gives no endpoint or permission for it. Needs Mariam's decision.
3. Status stays `queued` after upload: there is no analysis step in this module.
4. Layout choice (grid/table) is remembered per signed-in user in the browser, not in the database (no table for preferences).
5. Uploads are read into memory (200 MB limit). The custody page shows the latest 100 rows.
6. The sidebar and top bar are a temporary shell; Mariam's shell replaces them.

## Added later
- The sun button in the top bar switches dark/light and is remembered. The light colours are my own (the pack only has the dark palette): Mariam to confirm. The top bar and sidebar are a temporary shell.
