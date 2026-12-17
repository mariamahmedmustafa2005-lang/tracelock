-- One-time migration: the two client columns on `cases`.
--
-- db/schema.sql now creates `cases` with `client_name` and `client_contact`.
-- A database that was loaded before that change keeps the old table, because
-- db/load.mjs never alters a table that already exists (it stops and lists the
-- missing columns instead). So run this once, in the TiDB SQL Editor, on a
-- database that already holds the 27 tables:
--
--   alter table `cases`
--     add column `client_name`    varchar(160) null after `summary`,
--     add column `client_contact` varchar(180) null after `client_name`;
--
-- Running it a second time answers "Duplicate column name 'client_name'",
-- which only means the columns are already there. No data is touched.

alter table `cases`
  add column `client_name`    varchar(160) null after `summary`,
  add column `client_contact` varchar(180) null after `client_name`;
