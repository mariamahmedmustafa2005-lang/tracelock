#!/usr/bin/env node
/**
 * TraceLock database loader for TiDB Serverless.
 *
 *   npm run db:check   report what exists and what is missing, change nothing
 *   npm run db:load    create what is missing, load the seed data, add the keys
 *
 * Options: --check  --no-fk  --no-seed  --help
 *
 * Reads DATABASE_URL from the first .env it finds: db/.env, then the repo
 * root .env, then tracemind/.env. Nothing is hard-coded.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const args = new Set(process.argv.slice(2));

if (args.has('--help') || args.has('-h')) {
  console.log(`TraceLock database loader

  npm run db:check     report what exists and what is missing (changes nothing)
  npm run db:load      create the missing tables, load the seed, add the keys

Options
  --check     same as db:check
  --no-fk     skip the foreign key step
  --no-seed   schema only, no rows
  --help      this text

It reads DATABASE_URL from db/.env, the repo root .env, or tracemind/.env,
whichever exists first.`);
  process.exit(0);
}

const CHECK_ONLY = args.has('--check');
const SKIP_FK = args.has('--no-fk');
const SKIP_SEED = args.has('--no-seed');

/* ------------------------------------------------------------------ output */

const line = (s = '') => console.log(s);
const pad = (s, n) => (String(s).length >= n ? String(s) : String(s) + ' '.repeat(n - String(s).length));
function head(title) {
  line();
  line(title);
  line('-'.repeat(title.length));
}

/* --------------------------------------------------------------- env + url */

function parseEnvFile(file) {
  const out = {};
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const s = raw.trim();
    if (!s || s.startsWith('#')) continue;
    const eq = s.indexOf('=');
    if (eq < 0) continue;
    let v = s.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[s.slice(0, eq).trim()] = v;
  }
  return out;
}

function findDatabaseUrl() {
  const candidates = [path.join(HERE, '.env'), path.join(ROOT, '.env'), path.join(ROOT, 'tracemind', '.env')];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const env = parseEnvFile(file);
    if (env.DATABASE_URL) return { url: env.DATABASE_URL, file };
  }
  return null;
}

let sslNote = '';

function buildConfig(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    fail(`DATABASE_URL is not a valid url: ${url}`);
  }
  if (!/^mysql:?$/.test(u.protocol)) fail(`DATABASE_URL must start with mysql:// (got ${u.protocol}//)`);
  const params = u.searchParams;
  const database = decodeURIComponent(u.pathname.replace(/^\//, ''));
  if (!database) fail('DATABASE_URL has no database name at the end, for example .../tracelock?ssl=true');

  const cfg = {
    host: u.hostname,
    port: u.port ? Number(u.port) : 4000,
    user: decodeURIComponent(u.username || 'root'),
    password: decodeURIComponent(u.password || ''),
    database,
    connectTimeout: 20000,
    multipleStatements: false,
  };

  const sslParam = (params.get('ssl') || '').toLowerCase();
  const wantsSsl = sslParam && !['0', 'false', 'off', 'no'].includes(sslParam);
  const looksLikeCloud = /(^|\.)tidbcloud\.com$/i.test(cfg.host);
  const ca = params.get('ssl_ca') || params.get('ssl-ca') || params.get('sslca');
  if (wantsSsl || looksLikeCloud) {
    cfg.ssl = { minVersion: 'TLSv1.2' };
    if (ca && fs.existsSync(ca)) cfg.ssl.ca = fs.readFileSync(ca);
    sslNote = wantsSsl
      ? 'from ?ssl=true in DATABASE_URL'
      : 'TiDB Cloud needs TLS, so ssl is switched on even though DATABASE_URL has no ?ssl=true';
  }
  return cfg;
}

function fail(msg) {
  line();
  line('STOPPED: ' + msg);
  process.exit(1);
}

/* ------------------------------------------------------------- sql parsing */

function splitStatements(sql) {
  const out = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (quote) {
      cur += c;
      if (c === '\\' && quote === "'" && i + 1 < sql.length) {
        cur += sql[++i];
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      quote = c;
      cur += c;
      continue;
    }
    if (c === '-' && sql[i + 1] === '-') {
      const nl = sql.indexOf('\n', i);
      i = nl < 0 ? sql.length : nl;
      continue;
    }
    if (c === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i);
      i = end < 0 ? sql.length : end + 1;
      continue;
    }
    if (c === ';') {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseSchema(sql) {
  const tables = [];
  const re = /create table if not exists (\w+)\s*\(/gi;
  let m;
  while ((m = re.exec(sql))) {
    const start = re.lastIndex;
    let depth = 1;
    let i = start;
    while (depth > 0 && i < sql.length) {
      if (sql[i] === '(') depth++;
      else if (sql[i] === ')') depth--;
      i++;
    }
    const body = sql.slice(start, i - 1);
    const columns = [];
    for (const item of splitTopLevel(body)) {
      const s = item.trim();
      if (/^(primary|unique|key|index|constraint|foreign|fulltext|check)\b/i.test(s)) continue;
      const cm = s.match(/^`?(\w+)`?/);
      if (cm) columns.push(cm[1]);
    }
    tables.push({ table: m[1], columns });
  }
  return tables;
}

function splitTopLevel(body) {
  const items = [];
  let cur = '';
  let depth = 0;
  let quote = null;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quote) {
      cur += c;
      if (c === '\\' && quote === "'" && i + 1 < body.length) {
        cur += body[++i];
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      quote = c;
      cur += c;
      continue;
    }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && depth === 0) {
      items.push(cur);
      cur = '';
      continue;
    }
    cur += c;
  }
  if (cur.trim()) items.push(cur);
  return items;
}

function parseForeignKeys(sql) {
  const out = [];
  for (const st of splitStatements(sql)) {
    const m = st.match(
      /alter table (\w+)\s+add constraint (\w+)\s+foreign key\s*\(([^)]*)\)\s*references\s+(\w+)\s*\(([^)]*)\)/i
    );
    if (!m) continue;
    out.push({
      child: m[1],
      name: m[2],
      childCols: m[3].split(',').map((s) => s.trim()),
      parent: m[4],
      parentCols: m[5].split(',').map((s) => s.trim()),
      sql: st + ';',
    });
  }
  return out;
}

/* ------------------------------------------------------------------- main */

const found = findDatabaseUrl();
if (!found) {
  fail(
    'No DATABASE_URL found.\n' +
      '  Create a file called .env in the db folder (copy db/.env.example) and put your\n' +
      '  TiDB connection string in it, like:\n' +
      '  DATABASE_URL=mysql://user:password@gateway01.eu-central-1.prod.aws.tidbcloud.com:4000/tracelock?ssl=true'
  );
}
const cfg = buildConfig(found.url);
const schemaSql = fs.readFileSync(path.join(HERE, 'schema.sql'), 'utf8');
const fkSql = fs.readFileSync(path.join(HERE, 'foreign-keys.sql'), 'utf8');
const seedSql = fs.readFileSync(path.join(HERE, 'seed.sql'), 'utf8');
const expectedTables = parseSchema(schemaSql);
const expectedFks = parseForeignKeys(fkSql);
const schemaStatements = splitStatements(schemaSql).filter((s) => !/^set names/i.test(s));

head('TraceLock database ' + (CHECK_ONLY ? 'check' : 'load'));
line('  env file   ' + path.relative(ROOT, found.file));
line('  host       ' + cfg.host + ':' + cfg.port);
line('  database   ' + cfg.database);
if (cfg.ssl) line('  tls        on (' + (sslNote || 'ssl requested') + ')');
else line('  tls        off (local server)');

let conn;
try {
  conn = await mysql.createConnection(cfg);
} catch (err) {
  const msg = err && err.message ? err.message : String(err);
  if (!cfg.ssl && /ssl|tls|certificate|handshake|insecure/i.test(msg)) {
    line();
    line('  The server wants TLS. Retrying with ssl on.');
    cfg.ssl = { minVersion: 'TLSv1.2' };
    sslNote = 'switched on because the server asked for it';
    try {
      conn = await mysql.createConnection(cfg);
    } catch (err2) {
      fail(connectionHelp(err2.message));
    }
  } else {
    fail(connectionHelp(msg));
  }
}

function connectionHelp(msg) {
  if (/ER_BAD_DB_ERROR|Unknown database/i.test(msg)) {
    return (
      msg +
      '\n\n  The database "' + cfg.database + '" does not exist yet on this cluster.\n' +
      '  In the TiDB Cloud console open SQL Editor and run:\n' +
      '    create database if not exists ' + cfg.database + ';\n' +
      '  then run npm run db:load again.'
    );
  }
  if (/ER_ACCESS_DENIED|Access denied/i.test(msg)) {
    return msg + '\n\n  Check the user and password in DATABASE_URL. If the password has @ or # in it,\n  it must be written as %40 or %23.';
  }
  if (/certificate|self-signed|unable to verify/i.test(msg)) {
    return (
      msg +
      '\n\n  The server certificate could not be verified. On TiDB Cloud this usually means the\n' +
      '  host in DATABASE_URL is not the cluster gateway. Copy the string from the Connect\n' +
      '  panel again. On a server with its own certificate, add the file it gave you:\n' +
      '  ?ssl=true&ssl_ca=C:/path/to/ca.pem'
    );
  }
  if (/ETIMEDOUT|ENOTFOUND|ECONNREFUSED|getaddrinfo/i.test(msg)) {
    return msg + '\n\n  The host did not answer. Copy the host and port from the TiDB Cloud\n  Connect panel again, and add ?ssl=true at the end of DATABASE_URL.';
  }
  return msg;
}

const q = async (sql, params = []) => {
  const [rows] = await conn.query(sql, params);
  return rows;
};

const server = await q('select version() as v');
line('  server     ' + server[0].v);

/* ------------------------------------------------------- read current state */

async function readState() {
  const cols = await q(
    `select table_name as t, column_name as c
       from information_schema.columns
      where table_schema = database()
      order by table_name, ordinal_position`
  );
  const byTable = new Map();
  for (const r of cols) {
    if (!byTable.has(r.t)) byTable.set(r.t, []);
    byTable.get(r.t).push(r.c);
  }
  const state = [];
  for (const exp of expectedTables) {
    const have = byTable.get(exp.table) || [];
    const missingCols = exp.columns.filter((c) => !have.includes(c));
    let rows = null;
    if (have.length) {
      try {
        const r = await q('select count(*) as n from `' + exp.table + '`');
        rows = Number(r[0].n);
      } catch {
        rows = null;
      }
    }
    state.push({
      table: exp.table,
      expected: exp.columns.length,
      have: have.length,
      missingCols,
      rows,
      status: have.length === 0 ? 'missing' : missingCols.length === 0 ? 'ok' : 'partial',
    });
  }
  const fkRows = await q(
    `select table_name as t, constraint_name as n
       from information_schema.table_constraints
      where table_schema = database() and constraint_type = 'FOREIGN KEY'`
  );
  const fkHave = new Set(fkRows.map((r) => r.t + '.' + r.n));
  return { state, fkHave };
}

let { state, fkHave } = await readState();

function reportState(state, fkHave) {
  head('Tables');
  for (const t of state) {
    let note;
    if (t.status === 'ok') note = t.rows === null ? 'present' : t.rows + ' rows';
    else if (t.status === 'partial') note = t.have + ' of ' + t.expected + ' columns, missing: ' + t.missingCols.join(', ');
    else note = 'not there yet';
    line('  ' + pad(t.status.toUpperCase(), 8) + pad(t.table, 26) + note);
  }
  const ok = state.filter((t) => t.status === 'ok').length;
  const partial = state.filter((t) => t.status === 'partial').length;
  const missing = state.filter((t) => t.status === 'missing').length;
  line();
  line(`  ${state.length} tables expected: ${ok} complete, ${partial} half-made, ${missing} missing`);
  line(`  foreign keys present: ${fkHave.size} of ${expectedFks.length}`);
  const seeded = state.filter((t) => t.rows > 0).length;
  const totalRows = state.reduce((a, t) => a + (t.rows || 0), 0);
  line(`  tables with data: ${seeded} of ${state.length} (${totalRows} rows in total, the seed holds 995)`);
}

reportState(state, fkHave);

if (CHECK_ONLY) {
  line();
  line('Nothing was changed. To create what is missing run:');
  line('  npm run db:load');
  await conn.end();
  process.exit(0);
}

const earlyPartials = state.filter((t) => t.status === 'partial');
if (earlyPartials.length) {
  head('STOP');
  line('  ' + earlyPartials.length + ' table(s) already exist but do not match db/schema.sql:');
  for (const t of earlyPartials) {
    line('    ' + pad(t.table, 22) + t.have + ' of ' + t.expected + ' columns, ' +
      (t.rows === null ? 'cannot read the rows' : t.rows + ' rows'));
    line('      missing: ' + t.missingCols.join(', '));
  }
  line();
  line('  The loader never changes a table that is already there, because that can lose data.');
  line('  If what is inside those tables does not matter, delete them and run this again.');
  line('  In the TiDB SQL Editor:');
  for (const t of earlyPartials) {
    line('    drop table `' + t.table + '`;' + (t.rows === 0 ? '   (it is empty)' : ''));
  }
  line('  Or start clean:');
  line('    drop database ' + cfg.database + '; create database ' + cfg.database + ';');
  line('  then: npm run db:load');
  line();
  line('  Nothing was created or changed.');
  await conn.end();
  process.exit(1);
}

/* ------------------------------------------------------------- 1. schema */

head('1. Tables');
let created = 0;
const alreadyOk = state.filter((t) => t.status === 'ok').length;
const tableFailures = [];
for (const st of schemaStatements) {
  const m = st.match(/^create table if not exists (\w+)/i);
  try {
    await conn.query(st);
    if (m && state.find((t) => t.table === m[1] && t.status === 'missing')) created++;
  } catch (err) {
    tableFailures.push([m ? m[1] : st.slice(0, 40), err.message]);
    line('  FAILED   ' + (m ? m[1] : 'statement') + ': ' + err.message);
  }
}
line(`  ${created} table(s) created, ${alreadyOk} were already complete`);
if (tableFailures.length) {
  line(`  ${tableFailures.length} table(s) could not be created. Fix those lines in db/schema.sql and run again;`);
  line('  everything else below still runs.');
}

const after = await readState();
state = after.state;
fkHave = after.fkHave;

/* --------------------------------------------------------------- 2. seed */

if (SKIP_SEED) {
  head('2. Seed data');
  line('  skipped (--no-seed)');
} else {
  head('2. Seed data');
  const seedStatements = splitStatements(seedSql).filter((s) => !/^set names/i.test(s));
  const before = new Map(state.map((t) => [t.table, t.rows || 0]));
  let ran = 0;
  const seedErrors = [];
  for (const st of seedStatements) {
    const target = (st.match(/^insert into (\w+)/i) || [])[1];
    try {
      await conn.query(st);
      if (target) ran++;
    } catch (err) {
      seedErrors.push([target || st.slice(0, 40), err.message]);
      line('  FAILED   ' + (target || 'statement') + ': ' + err.message);
      try {
        await conn.query('rollback');
      } catch {}
      break;
    }
  }
  const afterSeed = await readState();
  state = afterSeed.state;
  fkHave = afterSeed.fkHave;
  let added = 0;
  for (const t of state) {
    const b = before.get(t.table) || 0;
    if ((t.rows || 0) > b) added += (t.rows || 0) - b;
  }
  const total = state.reduce((a, t) => a + (t.rows || 0), 0);
  line(`  ${ran} insert statement(s) run, ${added} new row(s), ${total} rows in the database now`);
  if (seedErrors.length) {
    line('  The seed stopped at the first error above. Nothing after it was written.');
  }
}

/* ------------------------------------------------------- 3. foreign keys */

if (SKIP_FK) {
  head('3. Foreign keys');
  line('  skipped (--no-fk)');
} else {
  head('3. Foreign keys');
  const haveNow = new Set(
    (
      await q(
        `select table_name as t, constraint_name as n
           from information_schema.table_constraints
          where table_schema = database() and constraint_type = 'FOREIGN KEY'`
      )
    ).map((r) => r.t + '.' + r.n)
  );
  let addedFk = 0;
  const refused = [];
  for (const fk of expectedFks) {
    if (haveNow.has(fk.child + '.' + fk.name)) continue;
    try {
      await conn.query(fk.sql);
      addedFk++;
    } catch (err) {
      refused.push([fk.child + '.' + fk.name, err.message.split('\n')[0]]);
    }
  }
  const nowHave = (
    await q(
      `select constraint_name as n from information_schema.table_constraints
        where table_schema = database() and constraint_type = 'FOREIGN KEY'`
    )
  ).length;
  line(`  ${addedFk} added now, ${nowHave} of ${expectedFks.length} in place`);
  if (refused.length) {
    line(`  TiDB refused ${refused.length} key(s). That is expected on some clusters and is not fatal:`);
    for (const [name, msg] of refused) line('    ' + pad(name, 40) + msg);
    line('  The tables and the data are fine. Step 4 checks the same relations with queries,');
    line('  so a refused key does not hide a broken reference.');
  }
}

/* ---------------------------------------------------------- 4. integrity */

head('4. Check the data');
const finalState = await readState();
state = finalState.state;
const total = state.reduce((a, t) => a + (t.rows || 0), 0);
line(`  rows in total: ${total} (the seed holds 995: 920 of case data plus 75 roles and permissions)`);

let orphans = 0;
let checked = 0;
for (const fk of expectedFks) {
  const child = state.find((t) => t.table === fk.child);
  const parent = state.find((t) => t.table === fk.parent);
  if (!child || !parent || child.status === 'missing' || parent.status === 'missing') continue;
  const on = fk.childCols.map((c, i) => `p.\`${fk.parentCols[i]}\` = c.\`${c}\``).join(' and ');
  const notNull = fk.childCols.map((c) => `c.\`${c}\` is not null`).join(' and ');
  const sql =
    'select count(*) as n from `' + fk.child + '` c left join `' + fk.parent + '` p on ' + on +
    ' where ' + notNull + ' and p.`' + fk.parentCols[0] + '` is null';
  try {
    const r = await q(sql);
    checked++;
    if (Number(r[0].n) > 0) {
      orphans += Number(r[0].n);
      line(`  ORPHANS  ${fk.child}.${fk.childCols.join('+')} -> ${fk.parent}: ${r[0].n} row(s) point nowhere`);
    }
  } catch (err) {
    line(`  could not check ${fk.name}: ${err.message.split('\n')[0]}`);
  }
}
line(`  ${checked} relations checked, ${orphans} orphan row(s)`);

const sample = await q('select reference, title, status from `cases` order by reference limit 3');
if (sample.length) {
  line();
  line('  First cases in the database:');
  for (const c of sample) line('    ' + pad(c.reference, 14) + pad(c.title, 46) + c.status);
}

line();
if (total === 0) {
  line('The tables are there but there is no data in them yet.');
  line('Run npm run db:load without --no-seed to load the 995 seed rows.');
  await conn.end();
  process.exit(0);
}
if (tableFailures.length || orphans > 0) {
  line('Done, with problems listed above. Read them before you run the app.');
  await conn.end();
  process.exit(1);
}
line('Done. The database is ready.');
line('Next: npm run dev  (for the assistant: cd tracemind && npm start)');
await conn.end();
