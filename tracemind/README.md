# TraceMind

TraceMind is the assistant inside TraceLock. You ask it about a case, it reads the
case rows from the database, and it answers using only those rows. Every answer
comes with the list of rows it read.

It lives in this folder on purpose. It has its own small server and its own page,
it talks to the same database as the team's back end, and it can be mounted into
the team's app later without changing either side.

```
tracemind/
  server/
    config.mjs      reads .env once
    db.mjs          one MySQL connection pool + a query helper
    retrieval.mjs   decides which rows answer the question (the important file)
    prompt.mjs      turns those rows into the system rules + the message for the model
    llm.mjs         calls Gemini, and writes the answer from the rows when there is no key
    index.mjs       Express: /api/health, /api/cases, /api/chat
  public/
    index.html      the chat page
    app.js          sends the question, shows the answer and its sources
    styles.css      TraceLock colours
  test/
    smoke.mjs       npm test: checks the answers stay grounded
```

## How one question flows

```
page  --POST /api/chat {question, case}-->  index.mjs
                                              |
                                        retrieval.mjs
                                   (SQL: case, evidence, custody,
                                    alerts, comparisons, logs, notes)
                                              |
                                        prompt.mjs
                                  (rows + rules -> one message)
                                              |
                                    llm.mjs  ->  Gemini API
                                              |
page  <-- {answer, sources[], meta} ----------+
```

Three shapes of question are recognised:

1. a case reference is named (`TRC-2026-004`, or chosen in the dropdown): the whole
   case bundle is read, evidence and alerts included;
2. a list is asked for (`which cases are critical`, `how many are closed`): the case
   table is filtered and counted;
3. anything else: the words are searched across titles, summaries, types and tags.

If the reference does not exist, the answer says so and reads nothing. That path is
tested, because "invent a case that looks plausible" is the failure that matters.

## Why the answer is grounded

The rules in `prompt.mjs` are the contract:

- answer only from the rows in the message, and say what is missing when they do not
  contain the answer;
- cite the reference of every row used, and never cite a reference that was not read;
- never say or imply that a person is guilty: an alert or a hash difference is a lead,
  not proof;
- keep recorded times, imported log times and investigator-entered times apart.

`npm test` checks the parts a machine can check: that a real case returns its evidence,
that a made-up case returns no rows and no invented evidence, that a "critical cases"
question returns only critical cases, and that the answer cites nothing that was not read.

## Getting the key (free, about two minutes)

1. Open <https://aistudio.google.com/apikey> and sign in with a Google account.
2. Accept the terms. A default project and key are created for a new account.
3. Press **Create API key** if there is no key yet, then **copy** the key.
4. In this folder, copy `.env.example` to `.env` and paste the key after `GEMINI_API_KEY=`.
5. Restart the server. The badge in the top right changes from *Offline mode* to *Gemini*.

The model used is `gemini-4-hydrogen`. It is a current model, and both its input and
its output are free of charge on the free tier, so an AI Studio key is enough; no paid
plan is needed. Change `GEMINI_MODEL` in `.env` if you want another one; the list is at
<https://ai.google.dev/gemini-api/docs/models>. Free-tier limits are shown on your
AI Studio dashboard.

### When Google is busy

`gemini-4-hydrogen` can answer `503 service_unavailable` when demand spikes. That is
Google's side, not a bad key and not a bad model name. The service handles it in three
steps, so a busy moment never costs you the answer:

1. wait about a second and try the same model once more;
2. then try `GEMINI_FALLBACK_MODELS` in order, default `gemini-3.5-flash-lite` then
   `gemini-3.8-flash`;
3. if all of them are busy, answer from the rows, exactly as in offline mode.

A wrong key (401) or a refused request (403) is not retried: no other model accepts a
bad key, so the real message goes straight to the page. When a fallback model answers,
the answer's note says which model was busy and which one answered.

**بالعربي:** لو جوجل ردّت `503` معناها الموديل مشغول دلوقتي، مش إن المفتاح غلط. البرنامج
بيستنى ثانية ويجرّب تاني، وبعدين بيجرّب موديل تاني، وبعدين بيجاوب من صفوف الداتابيز. مفتاح
Google AI Studio كفاية، مش محتاجة خطة مدفوعة.

**Never commit the key.** `.env` is in `.gitignore`. If a key ever lands in a commit,
revoke it in AI Studio and make a new one.

**Privacy, worth saying in the defence:** on the free tier Google may use the content
of your requests to improve its products (the pricing page lists "Used to improve our
products: Yes"). With the seed data that is fine. Do not paste real evidence into a
free-tier key.

## Running it

Needs Node 20 or newer, and the TraceLock database already loaded
(`TraceLock-TiDB-Schema-v3.sql`, then `TraceLock-Seed-Data.sql`).

```bash
cd tracemind
npm install
cp .env.example .env      # then put your database URL and key in it
npm start                 # http://localhost:4001
```

`npm run dev` restarts on every file change while you are working.

### التشغيل بالعربي

1. نزّلي Node.js من nodejs.org (زرار LTS) لو مش منزّل.
2. افتحي الـ terminal جوه فولدر `tracemind` واكتبي `npm install`.
3. اعملي نسخة من `.env.example` باسم `.env`، وحطي فيها:
   - `DATABASE_URL` بتاع قاعدة البيانات اللي فيها الـ schema والبيانات التجريبية،
     بالشكل: `mysql://user:password@host:port/tracelock`
   - `GEMINI_API_KEY` المفتاح اللي جبتيه من Google AI Studio (لو سبتيه فاضي، البرنامج
     بيشتغل ويجاوب من الداتابيز بدون موديل).
4. اكتبي `npm start`، وبعدين افتحي `http://localhost:4001`.
5. لو ظهر في أعلى الصفحة "Offline mode · no API key" يبقى المفتاح مش متقرأ، راجعي `.env`
   وأعيدي تشغيل السيرفر.

### لو الداتابيز مش شغالة (بالعربي)

الصفحة بقت بتقول السبب بنفسها في أول المحادثة، وفيه أربع حالات مختلفة:

| اللي مكتوب في الصفحة | معناها | الحل |
| --- | --- | --- |
| `Database not reachable` | السيرفر مش عارف يوصل لـ TiDB خالص | الرابط أو الباسورد أو النت. الرسالة تحتها بتقول السبب بالظبط |
| `Tables missing · run npm run db:load` | الاتصال شغال، بس الجداول مش متعملة | `npm run db:load` في فولدر المشروع |
| `Database empty · run npm run db:load` | الجداول موجودة ومفيش صفوف | `npm run db:load` |
| `Offline mode · no API key` | كل حاجة تمام، بس مفيش مفتاح Gemini | عادي، بيجاوب من الصفوف |

والأمر اللي بيفرّق بينهم في ثانية واحدة، من فولدر المشروع: `npm run db:check`.

### Running next to the team's stack

TraceMind listens on **4001** so it does not collide with the team's Vite dev server
(5173) or their API (usually 4000). Both apps point at the same database, so there is
one copy of the data, not two. Nothing in this folder imports from the team's code and
nothing in their folder imports from here, which is why it can be built in parallel.

## Mounting it into the team's app later

- Move the `tracemind/server` files under the team's back end, or keep this service and
  put it behind their API gateway at `/api/tracemind`.
- Point `public/` at a route in their React app, or keep the page as it is in an iframe.
- `POST /api/chat` already returns JSON with `answer`, `sources` and `meta`, so the
  team's UI only needs to render it.
- Delete the seed data and point `DATABASE_URL` at the real database. No code change.

## When the database is the problem

The page now names the failure instead of saying "not reachable" for everything:
`Database not reachable` (no connection at all, with the reason underneath),
`Tables missing` (connected, schema never created), `Database empty` (connected,
no rows), and `Offline mode` (fine, no Gemini key). `/api/health` returns the same
four states as `database`: `up`, `no-tables`, `empty`, `down`, plus a `problem`
object with a plain sentence and one thing to do next.

TLS is on for any `?ssl=true` in the URL and for every host ending in
`tidbcloud.com`, so a forgotten query parameter cannot be the reason TiDB Cloud
refuses the connection.

## API

`POST /api/chat`

```json
{ "question": "What is the status of TRC-2026-001?", "case": "TRC-2026-001" }
```

```json
{
  "answer": "TRC-2026-001, Ransomware on the head-office file server, is in progress ...",
  "sources": [{ "table": "cases", "reference": "TRC-2026-001", "label": "..." }],
  "intent": "case",
  "meta": { "provider": "gemini", "model": "gemini-4-hydrogen", "rows_read": { "evidence": 4 }, "latency_ms": 812 }
}
```

`case` is optional. When it is sent it wins over whatever the question says.
`GET /api/health` reports whether the database is reachable and whether a key is set.
`GET /api/cases` returns the list for the dropdown.
