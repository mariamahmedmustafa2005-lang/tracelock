# TraceLock — Pack 05 Handover (Log Analysis & Investigation Timeline)

**Owner:** Teammate 4
**Routes:** `/logs` (Log Analysis), `/timeline` (Investigation Timeline)
**Server Routes:** `/api/logs`, `/api/alerts`, `/api/timeline`

## 1. What this module does
- **Log Analysis (`/logs`):**
  - Imports CSV/TXT log files up to 20 MB with header guessing, manual column mapping, and a 5-row preview before storage.
  - Validates every row; rejected rows are never dropped silently and are returned with line numbers.
  - Displays the 6 summary counts, debounced search + 4 filters (user, IP, event, status) + time sorting + pagination (50/page).
  - Runs data-driven rules from `alert_rules` (no hardcoded rules) and renders indicator cards clearly labelled as patterns needing review, not proof of wrongdoing.
  - Event detail modal displays timestamp with `"imported from a log file"` label, investigator note saving (`"entered by an investigator"`), and action to add to Investigation Timeline.
- **Investigation Timeline (`/timeline`):**
  - Aggregates recorded events grouped by day across categories (`evidence`, `comparison`, `log`, `custody`, `note`, `report`).
  - Every entry displays one of the three timestamp source badges: `Recorded by TraceLock`, `Imported from a log file`, or `Entered by an investigator`.
  - Allows adding investigator notes via modal without reloading the page.

## 2. How to test (3-point checklist)
1. **Bad row import:** Upload a CSV with 60 rows where 1 row has an invalid timestamp or status. Confirm the response reports **59 stored and 1 rejected** with the exact line number.
2. **Repeated failures rule & review:** Import 5+ failures from the same IP within an hour, then call `POST /api/alerts/:ref/reviews` as an Investigator. Confirm a row is appended to `alert_reviews`, and retrying with the same `operationId` does not create a duplicate row.
3. **Timeline source labels:** Add a note from `/timeline`. Confirm it appears immediately labelled `"Entered by an investigator"` next to a log entry still labelled `"Imported from a log file"`.

## 3. Seed data
Run `server/seeds/seed-05-logs-timeline.ts` to populate 1 imported log file (60 rows), 2 active `alert_rules` (`REPEATED_FAILURES` and `SUCCESS_AFTER_FAILURES`), and sample investigator timeline notes.

## 4. Known issues / bugs
None remaining in module scope. Cross-page link from Log Event Modal to `/timeline` is wired to `POST /api/timeline/events` and ready for shell routing integration.
