# Pack 04 - File Comparison and Reports

One page, plain words: what it does, how to test it, and what it does not do.

## What it does

**File Comparison (`/compare`).** Pick a case, pick two evidence records from
it, compare. The answer has two halves:

- the **digest comparison**, which is exact: both files' SHA-256 digests are
  shown, and identical bytes give the same digest;
- the **text comparison**, which shows the lines that differ (added, removed,
  changed), in a side-by-side layout or a unified one, paginated by hunk.

A format the app cannot read as text (an image, an archive, a PDF, an Office
file) still gets its digests compared and says "not comparable" for the text
part instead of failing. "Compare" only looks; "Save this result" stores the
comparison (`comparisons` + `comparison_diffs`) and writes one custody row with
the comparison's reference in it.

**Reports (`/reports`).** Pick a case, tick sections, press Generate. The server
builds a Draft from stored records: twelve sections, each one a function that
reads its own records and returns a title, a body and the source line. The draft
can be regenerated from the records as they are now; Finalising locks the section
list and the content snapshot, stamps the user and the time, and writes an audit
row. A correction is a new report, never an edit of a final one.

## How to test it

Demo mode, no database:

```bash
npm install
npm run dev      # or: npm run build && npm start
```

Sign in as Dana Reyes (Admin) - the page is pre-filled.

1. **File Comparison.** Open File Comparison, choose `TRC-2026-001`, File A
   `EVD-0001 - ransom-note.txt`, File B `EVD-0004 - fs01-scheduled-tasks.txt`,
   press Compare. A result appears with both digests, "Different", and the line
   counts. Switch Side by side / Unified. Press **Save this result**: it appears
   in the table below as `CMP-00NN` and in the Chain of Custody as a
   "Comparison completed" row with that reference in the notes.
2. **The two refusals.** File B cannot offer the file chosen in File A, and the
   server refuses it anyway: `POST /api/comparisons` with the same reference
   twice answers `422 VALIDATION_FAILED "Choose two different files."`. Two files
   from different cases answer the same code with "Choose two files from the same
   case."
3. **The identical pair.** Sign in as Lina Farouk (Analyst) and open File
   Comparison on case `TRC-2026-010`: `CMP-0003` compares `EVD-0027` with
   `EVD-0029`, which the seed holds as one file stored twice, so the result is
   **Identical** with the same digest on both sides.
4. **Reports.** Open Reports, choose `TRC-2026-001`, leave AI-assisted summary
   unticked, press **Generate report**. The draft shows eleven sections with the
   records named under each. Press **Finalise**: the buttons disappear, the badge
   says Final, and `PATCH /api/reports/:ref` answers `409 CONFLICT` from then on.
   **Print view** shows the printable layout; the browser's Print gives a clean
   page (the sidebar, the top bar and the toasts are hidden in print).
5. **Empty sections.** Choose `TRC-2026-008` and preview "File comparison
   results": it says, in one line, "No comparison has been saved for this case."
   Same for log findings, timeline and notes.
6. **The Case detail tab.** Open `TRC-2026-001` → Reports: the same list, with
   Draft/Final, sections, and an Open Reports button.

## Demo data

Seeded at startup by `server/demo/store.ts` → `seedPack04()`, using the same
functions the API uses, so the seed is not hand-written:

| Reference  | Case           | Files                | Result         |
| ---------- | -------------- | -------------------- | -------------- |
| `CMP-0001` | TRC-2026-001   | EVD-0001 vs EVD-0004 | Different      |
| `CMP-0002` | TRC-2026-001   | EVD-0002 vs EVD-0003 | Not comparable |
| `CMP-0003` | TRC-2026-010   | EVD-0027 vs EVD-0029 | Identical      |

Two reports on `TRC-2026-001`: `RPT-0001` Draft (five sections) and `RPT-0002`
Final (ten sections, finalised by Dana Reyes).

Demo evidence bytes are generated from each record's seed digest, which is why
`EVD-0027` and `EVD-0029` - the two records the seed gives the same digest - hold
the same bytes and compare as identical.

## Decisions worth knowing

- **Compare vs Save.** The pack gives them two permissions (`comparison.run`,
  `comparison.save`), so Compare is a look (no rows, no custody) and Save is the
  stored comparison. A caller that leaves `save` out of `POST /api/comparisons`
  gets the stored comparison, which is what the endpoint table says it does.
- **One custody row per comparison**, written against File A, carrying both
  references in `metadata` and in the notes. `custody_events.operation_id` is
  unique per row, so one row keeps the operationId honest and makes a retry
  answer with the first result instead of a second row.
- **Reference formats**: `CMP-0001`, `RPT-0001`, `TL-0001`. All three are derived
  from the highest existing number in the table, inside the same transaction.
- **The reports list needs `report.write`**, as the pack says. A Viewer or an
  Analyst therefore gets a one-line note in the Case detail Reports tab instead of
  the list, rather than a 403 in the middle of a case page.
- **AI-assisted summary** is present but says TraceMind is not enabled. Set
  `TRACEMIND_ENABLED=true` once TraceMind can answer, and replace that one branch
  in `server/report-sections.ts`.

## Not done here

- **Nothing was run against TiDB.** The live routes are written against the DDL
  in `TraceLock-TiDB-Schema-v3.sql` and read only its tables, but this machine has
  no cluster. Expect small column or driver fixes on the first live run.
- **No live seed file.** The three comparisons and two reports exist in demo
  mode. On TiDB, generate them through the pages (or ask me for a seed script
  that runs the real service).
- **PDF text extraction.** PDFs are compared by digest only; a PDF reader is not
  in the dependency list. Adding one changes `extractText()` in
  `server/comparison.ts` and nothing else.
- **Rate limiting** (429) is still not implemented anywhere in the app.
