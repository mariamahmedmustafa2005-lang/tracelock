# TraceLock - 03 Evidence (Evidence Vault, Evidence record, Chain of Custody)

## Run with the real database (TiDB made from TraceLock-TiDB-Schema-v3.sql)
1. `npm install`
2. Copy `.env.example` to `.env`, fill the DB values from Mariam, and set DEV_USER_EMAIL to an active user who is a member of at least one case.
3. `npm run dev`, then open http://localhost:5173/evidence
No database yet? `npm run dev:demo` uses an in-memory demo with the same response shapes.

## What it does
Upload: SHA-256 in the browser and again on the server (mismatch => status integrity_flag), one transaction writes
evidence_files, evidence_hashes, custody rows (uploaded + hashed) and audit_log. Versions are new records.
Download writes its custody row before the first byte. Verify recomputes the digest and writes a hash_reverified row.
Custody page: table/timeline, filters, row detail, CSV export (max 5,000 rows, one exported row per record).
operationId on every write: a repeat answers 409.

## Decisions to confirm with Mariam
1. server/helpers.ts is a placeholder for her appendCustodyEvent / appendAuditLog (the hash formula there is an assumption). Replace it with hers.
2. Sign-in is a temporary DEV_USER_EMAIL lookup; her session middleware must set res.locals.u = { id, name, permissions }.
3. custody_events.operation_id is unique per row, so rows written by one request (hashed, exported) use ids derived from the request's operationId.
4. The schema has no version-link column, so versions are linked by metadata.versionRoot on the 'uploaded' custody event.
5. custody_events has no reference column: COC-NNNN is shown from chain_seq (counts per case).
6. Action words in the database (uploaded, downloaded, hash_reverified...) are mapped to the words in the PDF (upload, download, verify...).

## Tests
(1) Upload a file, compare the shown digest with `sha256sum`, check the vault and the custody row "upload".
(2) Open the same download URL twice: the second answers 409.
(3) In TiDB, try to UPDATE a custody_events row with the app's user: it must be refused (restricted user, set up by Mariam).
