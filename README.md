# TraceLock

المشروع كله في فولدر واحد: صفحتنا (Cases / Dashboard / Case detail)، صفحات الأدلة
(Evidence Vault / Evidence record / Chain of Custody)، صفحات المقارنة والتقارير
(File Comparison / Reports)، و TraceMind - كلهم جوّه نفس الشل ونفس السيرفر.
كل التفاصيل اللي محتاجة تتغيّر موجودة في `MERGE-NOTES.md`.

## Run it (two commands, no database needed)

```bash
npm install
npm run dev
```

That starts the API on port 3001 and the app on <http://localhost:5173>. With no
`.env` the app runs in **demo mode**: the API keeps every record in memory, so all
pages work and every flow (upload, download, re-check, create a case, add a note,
compare two files, build and finalise a report, ask TraceMind) really works - and
resets when the API restarts. The top bar shows a
**Demo mode** chip while that is true.

```bash
npm run build    # type-checks the front end and the server, then builds dist/
npm start        # one process: API + the built app on http://localhost:3001
npm run seed     # live mode only: twelve evidence records with real bytes
```

To use the real TiDB database, copy `.env.example` to `.env` and fill it in; the
same app then runs against the database (`npm run db:load` first). See
`MERGE-NOTES.md` section 3.

## Pages in this build

| Page | Path | From |
|---|---|---|
| Dashboard | `/` | pack 02 |
| Cases | `/cases` | pack 02 |
| Case detail | `/cases/:caseRef` | pack 02 |
| Evidence Vault | `/evidence` | pack 03 |
| Evidence record | `/evidence/:evidenceRef` | pack 03 |
| Chain of Custody | `/custody` | pack 03 |
| File Comparison | `/compare` | pack 04 |
| Reports | `/reports` | pack 04 |
| TraceMind | `/tracemind` | TraceMind (`tracemind/`, mounted at `/api/tracemind`) |

Everything else (Log Analysis, Investigation Timeline, Relationship Map, Settings,
Users, Help) is still the shared placeholder page: the path and the name are
reserved and reachable.

Sign in at `/login` with any of the four demo accounts (password `trace123`). The
sign-in is temporary scaffolding - `MERGE-NOTES.md` section 1b says what replaces it.

---

# TraceLock Starter

ده المشروع الأساسي اللي كلنا هنبني صفحتنا جواه. شغّليه على جهازك، هتلاقي التطبيق بيفتح في المتصفح، وفيه القائمة والشريط اللي فوق والألوان، وكل صفحة من صفحاتنا موجودة باسمها ومسارها بس لسه فاضية.

## الأول: نزّلي Node.js (مرة واحدة بس)

1. افتحي <https://nodejs.org> واضغطي على زر **LTS**.
2. نزّلي الملف وافتحيه واضغطي Next لحد ما يخلص.
3. اقفلي أي نافذة Terminal مفتوحة، وافتحي واحدة جديدة.

لو الأمر `node -v` طلع رقم زي `v22.x.x`، يبقى تمام.

## التشغيل (أمرين)

افتحي Terminal جوّه فولدر المشروع، وبعدين:

```bash
npm install
npm run dev
```

`npm install` بتنزّل المكتبات اللي المشروع محتاجها، وبتاخد دقيقة أول مرة بس.
`npm run dev` بتشغّل المشروع، وبتفتح المتصفح لوحدها على <http://localhost:5173>.

عشان تقفلي المشروع: `Ctrl + C` في الـ Terminal. عشان ترجعي تشغّليه تاني: `npm run dev` بس، مش محتاجة `npm install` تاني.

## الكلمات اللي هنسمعها

- **Repo (ريبو):** الفولدر اللي فيه كل ملفات المشروع، ومحفوظ على Git عشان كلنا نشتغل على نسخ منه.
- **Shell:** الإطار اللي حوالين كل صفحة: القائمة على الشمال والشريط اللي فوق. بنكتب الصفحة جوّاه، مش بنعيد بناءه.
- **Theme:** الألوان والخطوط. كلها في ملف واحد `src/app/theme.css`، ومحدش يغيّرها لوحده.
- **Component:** قطعة جاهزة بنستخدمها بدل ما نكتبها من الأول، زي زرار أو جدول أو مودال. موجودة في `src/app/components`.
- **Route:** العنوان اللي بيظهر في المتصفح، زي `/cases`. كل صفحة لها مسار ثابت في `src/app/routes.ts`.
- **Mock:** بيانات وهمية للشكل بس. مفيش سيرفر ومفيش قاعدة بيانات في المشروع ده.

## الفولدرات

```
src/
  app/routes.ts          أسماء الصفحات ومساراتها، ثابتة ومكتوبة مرة واحدة
  app/theme.css          الألوان والخطوط
  app/theme.tsx          سويتش الوضع الليلي والنهاري
  app/shell/AppShell.tsx القائمة + الشريط اللي فوق + الجرس + قائمة المستخدم
  app/api/apiClient.ts   الاتصال بالسيرفر لما يبقى موجود
  app/auth/useMe.tsx     المستخدم الحالي والصلاحيات (can)
  app/components/        القطع الجاهزة: PageHead, Table, StatusBadge, Modal, Toast, Empty, Pager, Tabs, Field
  mock/                  حسابات التجربة والبيانات الوهمية
  pages/                 الصفحات
  App.tsx                جدول المسارات: كل مسار واسم الصفحة اللي بتفتح
  main.tsx               نقطة البداية
```

## الدخول للتجربة

افتحي `/login` واختاري حساب من الأربعة اللي تحت. كلمة السر للكل هي `trace123`، ومكتوبة على الصفحة نفسها لأن ده تسجيل دخول وهمي.

| الحساب | الدور | هتشوفي إيه |
|---|---|---|
| dana@ghostbyte.demo | Admin | كل الصفحات |
| omar@ghostbyte.demo | Investigator | كل حاجة ما عدا إدارة المستخدمين |
| lina@ghostbyte.demo | Analyst | من غير أدلة تتكتب ولا تقارير |
| samir@ghostbyte.demo | Viewer | قراءة بس |

جرّبي تدخلي بحساب Viewer وبعدين Admin، وشوفي القائمة بتقصر وبتطول إزاي. ده لأن كل صفحة لها `permission` في `src/app/routes.ts`.

## الخطوة اللي بعدها

1. افتحي `src/pages/Placeholder.tsx` واقرأيه. دي الصفحة اللي بتظهر في كل مسار دلوقتي.
2. اعملي صفحتك في ملف جديد جوه `src/pages`، وابدئي بـ `PageHead` والكارد والجدول الجاهزين.
3. في `src/App.tsx`، بدّلي `PlaceholderPage` بصفحتك في المسار بتاعك بس.
4. سيبكي اسم الصفحة والمسار زي ما هما في `src/app/routes.ts`. الأسماء دي ثابتة عشان كلنا نتكلم بنفس الكلمات.
5. لما السيرفر بتاع مريم يبقى جاهز، استخدمي `api` من `src/app/api/apiClient.ts` بدل البيانات الوهمية.

## ملاحظات مهمة

- مفيش سيرفر ومفيش قاعدة بيانات. كل حاجة هنا وهمية ومكتوب عليها كده.
- تسجيل الدخول وهمي: مفيش كلمة سر بتتشيك على سيرفر، والجلسة محفوظة في المتصفح بس.
- `node_modules` مش موجودة في الفولدر، لأن `npm install` هي اللي بتنزّلها.
- لو ظهرت رسالة `npm: command not found`، معناها Node.js مش متسطّب. ارجعي للخطوة الأولى.
- لو ظهرت رسالة `EADDRINUSE`، معناها المشروع شغال في نافذة تانية. اقفليه من هناك أو غيّري البورت في `vite.config.ts`.

## قاعدة البيانات (TiDB)

الفولدر `db` فيه كل حاجة تخص الداتابيز، وأمرين بس:

```
npm run db:check
npm run db:load
```

`db:check` بيقولك الجداول اللي موجودة والناقصة من غير ما يغيّر حاجة، و`db:load` بيعمل الناقص. تفاصيل الاتصال والأخطاء في `db/README.md`.
