# Pack 04 - rules check

Every control and behaviour the PDF lists, and where it is implemented. "Done"
means the flow was run in a browser against the merged app in demo mode.

## File Comparison

| Item from the pack | State | Where |
| --- | --- | --- |
| Case picker, only cases the user is a member of | Done | `src/pages/Compare.tsx`, `GET /api/case-options`, membership re-checked on the server |
| File A picker: evidence records by reference and file name | Done | `Compare.tsx` |
| File B picker: same list minus File A | Done | `Compare.tsx` (`fileBChoices`) |
| Changing the case clears both pickers | Done | `Compare.tsx` effect on `caseRef` |
| Compare requires two files from the same case, and different records | Done | `assertTwoDifferentFiles()` in `server/comparison.ts`, called by the live route, the demo route and the seed |
| Side by side layout | Done | `HunkView` + `.tl-diff-cols` |
| Unified layout | Done | `HunkView` + `.tl-diff-line` |
| Save this result, with the warning line under the button | Done | `Compare.tsx`, one line under the button before it is pressed |
| Result panel: Identical or Different, both digests, lines added / removed / changed | Done | `Compare.tsx` result card |
| Saved comparisons table: reference, case, files, digests, result, investigator, date | Done | `Compare.tsx` |
| A row opens the stored comparison | Done | `GET /api/comparisons/:ref`, `open()` |
| Large diffs paginated by hunk | Done | `HUNKS_PER_PAGE = 3`, `toHunks()` on the server |
| Same file twice refused in the browser and on the server, `VALIDATION_FAILED`, "Choose two different files." | Done | `localCheck()` + `assertTwoDifferentFiles()` |
| Two files from different cases refused the same way | Done | same function, `VALIDATION_FAILED` |
| A format that cannot be read as text still compares digests and says "not comparable" | Done | `extractText()` returns null, outcome `not_comparable` |
| Saving twice with the same operationId returns the first result and writes no second custody row | Done | operationId lookup in the live route, `comparisons.find` in the demo route |
| Wording: "SHA-256 comparison is exact...", "different hash", "lines that differ" | Done | `server/comparison.ts` summaries, `DIGEST_RULE` in `src/app/api/pack04.ts` |
| `POST /api/comparisons` (comparison.run), stores row, diffs, custody row | Done | `server/routes/comparisons.ts` |
| `GET /api/comparisons` newest first, filterable by caseRef | Done | same file |
| `GET /api/comparisons/:ref` with its diffs | Done | same file |

## Reports

| Item from the pack | State | Where |
| --- | --- | --- |
| Case picker | Done | `src/pages/Reports.tsx` |
| Twelve sections, each a tick box | Done | `SECTION_DEFS` in `server/report-sections.ts`, served by `GET /api/reports/sections` |
| Section preview, built from the records now | Done | `GET /api/reports/preview?caseRef=&code=` |
| Generate report: builds the draft, saves it, records it on the timeline | Done | `POST /api/reports` writes `reports`, `report_sections`, `timeline_events` |
| Print view | Done | `PrintView` + `@media print` in `src/app/pack04.css`; printing to PDF was checked |
| Reports list with title, case, Draft/Final, Open | Done | `Reports.tsx`, `GET /api/reports` |
| Open loads a saved report into the preview | Done | `reportApi.get` |
| File integrity and comparison sections come from those modules, one line when empty | Done | `file_integrity`, `comparison_results` builders |
| "No comparison has been saved for this case." | Done | `comparison_results` builder |
| Log analysis findings list indicators and say an indicator needs a person to review it | Done | `log_findings` builder |
| AI-assisted summary labelled, with sources, and says so when TraceMind is off | Done | `ai_summary` builder (`TRACEMIND_ENABLED`) |
| Limitations and disclaimer always included, even unticked | Done | `locked: true`, re-added in `buildSections()` |
| Investigator notes labelled "entered by an investigator" | Done | `investigator_notes` builder |
| Draft can be regenerated; Final locks the section list and content, stamps user and time, cannot be edited | Done | `PATCH /api/reports/:ref` (409 on a final), `POST /api/reports/:ref/finalise` |
| `GET /api/reports?caseRef=` (report.write) | Done | `server/routes/reports.ts` |
| `POST /api/reports`, `GET /api/reports/:ref`, `PATCH`, `POST /:ref/finalise` | Done | same file |
| Reads only: evidence_files, evidence_hashes, comparisons, alerts, log_events, timeline_events, custody_events, case_notes | Done | every query in `loadReportData()` |
| Writes: reports, report_sections, timeline_events, audit_log | Done | no other table is written |

## Shared rules

| Rule | State |
| --- | --- |
| No schema change | Done: `db/schema.sql` is untouched |
| Permissions checked on the server for every route | Done: `need('comparison.run' / 'comparison.save' / 'report.write' / 'report.finalise')` |
| Case membership: outside the case is 404, not 403 | Done |
| Error shape `{ error: { code, message, details } }` | Done |
| `operationId` sent with every write that creates a custody row | Done for comparisons; reports write no custody row |
| Times stored in UTC, shown in the viewer's zone | Done: ISO from the API, formatted by `when()` |
| Every button that leads to another module's page navigates | Done: Chain of Custody, Evidence record, Case detail, Reports, File Comparison |
| Colour never alone: badges always carry the word | Done |
| Never says that a different hash, an alert or an AI suggestion proves anything | Done: checked in the summaries and the twelve builders |

## Not done

- Nothing was run against a real TiDB cluster (no cluster in this environment).
- No live seed file for the three comparisons and two reports.
- PDF text extraction (digest comparison only).
- Rate limiting (`429 RATE_LIMITED`) is not implemented anywhere in the app.
