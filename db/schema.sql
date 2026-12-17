-- TraceLock database schema for TiDB Serverless (MySQL 8 compatible).
-- Generated from TraceLock-TiDB-Schema-v3.sql for the loader in this folder.
--
-- Two things are deliberately different from the v3 file:
--   1. No CHECK constraints. TiDB parses them but only enforces them when
--      tidb_enable_check_constraint is ON, which is off by default on TiDB
--      Cloud Serverless, so they would silently do nothing. The same rules are
--      enforced in the app and re-checked by db/load.mjs after the load.
--      The rules that were dropped:
--      cases: constraint chk_cases_closed_needs_date check (status <> 'closed' or closed_at is not null)
--      case_members: constraint chk_case_members_role check (case_role in ('lead','member','observer'))
--      evidence_files: constraint chk_evidence_size check (size_bytes > 0)
--      evidence_hashes: constraint chk_evidence_hashes_hex check (digest regexp '^[0-9a-f]+$')
--      evidence_hashes: constraint chk_evidence_hashes_len check ((algorithm = 'sha256' and char_length(digest) = 64) or (algorithm = 'sha1' and char_length(digest) = 40) or (algorithm = 'md5' and char_length(digest) = 32))
--   2. No FOREIGN KEY inside create table. On TiDB a foreign key can fail while
--      the table itself is fine, which is what stopped the earlier migration at
--      table 9. The keys live in db/foreign-keys.sql and the loader adds them
--      one by one after the tables exist, so a refused key never blocks the
--      tables. Integrity is verified by queries either way.
--
-- Safe to run more than once: every statement is create table if not exists.

set names utf8mb4;

-- 1. roles
create table if not exists roles (
  id          char(36)     not null default (uuid()),
  code        varchar(40)  not null,
  name        varchar(80)  not null,
  description varchar(255) null,
  is_system   tinyint(1)   not null default 1,
  created_at  datetime(6)  not null default current_timestamp(6),
  updated_at  datetime(6)  not null default current_timestamp(6)
                           on update current_timestamp(6),
  primary key (id),
  unique key uq_roles_code (code)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 2. permissions
create table if not exists permissions (
  id          char(36)     not null default (uuid()),
  code        varchar(60)  not null,
  resource    varchar(40)  not null,
  action      varchar(40)  not null,
  description varchar(255) null,
  created_at  datetime(6)  not null default current_timestamp(6),
  primary key (id),
  unique key uq_permissions_code (code)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 3. role_permissions
create table if not exists role_permissions (
  role_id       char(36) not null,
  permission_id char(36) not null,
  primary key (role_id, permission_id),
  key idx_role_permissions_permission (permission_id)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 4. users
create table if not exists users (
  id             char(36)    not null default (uuid()),
  email          varchar(255) not null,
  full_name      varchar(160) not null,
  initials       varchar(8)  null,
  password_hash  varchar(255) null,
  role_id        char(36)    not null,
  status         enum('active','invited','deactivated') not null default 'invited',
  last_active_at datetime(6) null,
  deactivated_at datetime(6) null,
  created_at     datetime(6) not null default current_timestamp(6),
  updated_at     datetime(6) not null default current_timestamp(6)
                             on update current_timestamp(6),
  primary key (id),
  unique key uq_users_email (email),
  key idx_users_role (role_id),
  key idx_users_status (status)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 5. cases
create table if not exists cases (
  id             char(36)    not null default (uuid()),
  reference      varchar(40) not null,
  slug           varchar(80) not null,
  title          varchar(255) not null,
  case_type      varchar(80) not null,
  priority       enum('low','medium','high','critical') not null default 'medium',
  status         enum('open','in_progress','under_review','closed')
                 not null default 'open',
  lead_user_id   char(36)    null,
  summary        text        null,
  client_name    varchar(160) null,
  client_contact varchar(180) null,
  findings       json        not null,
  tags           json        not null,
  opened_at      datetime(6) not null default current_timestamp(6),
  closed_at      datetime(6) null,
  created_by     char(36)    not null,
  deleted_at     datetime(6) null,
  live_opened_at datetime(6) generated always as
                 (if(deleted_at is null, opened_at, null)) stored,
  created_at     datetime(6) not null default current_timestamp(6),
  updated_at     datetime(6) not null default current_timestamp(6)
                             on update current_timestamp(6),
  primary key (id),
  unique key uq_cases_reference (reference),
  unique key uq_cases_slug (slug),
  key idx_cases_status_priority (status, priority),
  key idx_cases_lead (lead_user_id),
  key idx_cases_live (live_opened_at)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 6. case_members
create table if not exists case_members (
  id        char(36)    not null default (uuid()),
  case_id   char(36)    not null,
  user_id   char(36)    not null,
  case_role varchar(20) not null default 'member',
  added_by  char(36)    null,
  added_at  datetime(6) not null default current_timestamp(6),
  primary key (id),
  unique key uq_case_members_case_user (case_id, user_id),
  key idx_case_members_user (user_id),
  key idx_case_members_added_by (added_by)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 7. case_notes
create table if not exists case_notes (
  id         char(36)    not null default (uuid()),
  case_id    char(36)    not null,
  author_id  char(36)    not null,
  body       text        not null,
  pinned     tinyint(1)  not null default 0,
  created_at datetime(6) not null default current_timestamp(6),
  updated_at datetime(6) not null default current_timestamp(6)
                         on update current_timestamp(6),
  primary key (id),
  key idx_case_notes_case (case_id, created_at),
  key idx_case_notes_author (author_id)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 8. evidence_files
create table if not exists evidence_files (
  id              char(36)    not null default (uuid()),
  reference       varchar(40) not null,
  case_id         char(36)    not null,
  file_name       varchar(255) not null,
  kind            enum('pdf','docx','xlsx','csv','txt','image',
                       'email','archive','binary','other')
                  not null default 'other',
  mime_type       varchar(255) not null,
  size_bytes      bigint      not null,
  storage_key     varchar(512) not null,
  status          enum('queued','processing','analyzed','integrity_flag')
                  not null default 'queued',
  version_label   varchar(20) not null default 'v1',
  source          varchar(255) null,
  notes           text        null,
  uploaded_by     char(36)    not null,
  uploaded_at     datetime(6) not null default current_timestamp(6),
  file_created_at datetime(6) null,
  analysed_at     datetime(6) null,
  deleted_at      datetime(6) null,
  created_at      datetime(6) not null default current_timestamp(6),
  updated_at      datetime(6) not null default current_timestamp(6)
                              on update current_timestamp(6),
  primary key (id),
  unique key uq_evidence_reference (reference),
  unique key uq_evidence_storage_key (storage_key),
  unique key uq_evidence_id_case (id, case_id),
  key idx_evidence_case_recent (case_id, uploaded_at),
  key idx_evidence_status (status),
  key idx_evidence_kind (kind),
  key idx_evidence_uploaded_by (uploaded_by)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 9. evidence_hashes
create table if not exists evidence_hashes (
  id                  char(36)    not null default (uuid()),
  evidence_id         char(36)    not null,
  algorithm           enum('sha256','sha1','md5') not null default 'sha256',
  digest              varchar(64) not null,
  is_primary          tinyint(1)  not null default 0,
  computed_by         char(36)    null,
  computed_at         datetime(6) not null default current_timestamp(6),
  source              varchar(60) not null default 'calculated_at_upload',
  primary_evidence_id char(36) generated always as
                      (if(is_primary = 1, evidence_id, null)) stored,
  primary key (id),
  unique key uq_evidence_hashes_primary (primary_evidence_id),
  key idx_evidence_hashes_evidence (evidence_id),
  key idx_evidence_hashes_digest (digest),
  key idx_evidence_hashes_computed_by (computed_by)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 10. custody_events
create table if not exists custody_events (
  id            char(36)    not null default (uuid()),
  case_id       char(36)    not null,
  evidence_id   char(36)    not null,
  action        enum('uploaded','hashed','viewed','downloaded','analysed',
                     'compared','exported','deleted','hash_reverified') not null,
  actor_user_id char(36)    null,
  actor_label   varchar(160) not null,
  occurred_at   datetime(6) not null default current_timestamp(6),
  notes         text        null,
  operation_id  char(36)    not null,
  ip_address    varchar(45) null,
  metadata      json        not null,
  created_at    datetime(6) not null default current_timestamp(6),
  chain_seq     bigint      not null,
  prev_hash     char(64)    null,
  row_hash      char(64)    not null,
  primary key (id),
  unique key custody_chain_uq (case_id, chain_seq),
  unique key uq_custody_operation (operation_id),
  key idx_custody_case (case_id, occurred_at),
  key idx_custody_evidence (evidence_id, occurred_at),
  key idx_custody_actor (actor_user_id)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 11. comparisons
create table if not exists comparisons (
  id            char(36)    not null default (uuid()),
  reference     varchar(40) not null,
  case_id       char(36)    not null,
  evidence_a_id char(36)    not null,
  evidence_b_id char(36)    not null,
  mode          enum('text','pdf','binary') not null default 'text',
  outcome       enum('identical','different','not_comparable') not null,
  hash_match    tinyint(1)  null,
  lines_added   int         not null default 0,
  lines_removed int         not null default 0,
  lines_changed int         not null default 0,
  summary       text        null,
  notes         text        null,
  run_by        char(36)    not null,
  run_at        datetime(6) not null default current_timestamp(6),
  created_at    datetime(6) not null default current_timestamp(6),
  primary key (id),
  unique key uq_comparisons_reference (reference),
  key idx_comparisons_case (case_id, run_at),
  key idx_comparisons_a (evidence_a_id, case_id),
  key idx_comparisons_b (evidence_b_id, case_id),
  key idx_comparisons_run_by (run_by)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 12. comparison_diffs
create table if not exists comparison_diffs (
  id            char(36) not null default (uuid()),
  comparison_id char(36) not null,
  line_no       int      not null,
  line_type     enum('same','added','removed','changed') not null,
  a_line_no     int      null,
  b_line_no     int      null,
  a_text        text     null,
  b_text        text     null,
  primary key (id),
  unique key uq_comparison_diffs_line (comparison_id, line_no)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 13. log_imports
create table if not exists log_imports (
  id             char(36)    not null default (uuid()),
  case_id        char(36)    not null,
  file_name      varchar(255) not null,
  source_system  varchar(120) not null,
  row_count      int         not null default 0,
  rejected_count int         not null default 0,
  imported_by    char(36)    not null,
  imported_at    datetime(6) not null default current_timestamp(6),
  notes          text        null,
  created_at     datetime(6) not null default current_timestamp(6),
  primary key (id),
  key idx_log_imports_case (case_id, imported_at),
  key idx_log_imports_user (imported_by)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 14. log_events
create table if not exists log_events (
  id            char(36)    not null default (uuid()),
  reference     varchar(40) not null,
  case_id       char(36)    not null,
  log_import_id char(36)    null,
  occurred_at   datetime(6) not null,
  raw_timestamp varchar(64) not null,
  actor_name    varchar(160) null,
  actor_ip      varchar(45) null,
  event_code    varchar(40) null,
  event_label   varchar(120) null,
  status        enum('success','failure') not null,
  source        varchar(120) null,
  description   text        null,
  raw_record    json        not null,
  created_at    datetime(6) not null default current_timestamp(6),
  primary key (id),
  unique key uq_log_events_reference (reference),
  key idx_log_events_case_time (case_id, occurred_at),
  key idx_log_events_case_status (case_id, status),
  key idx_log_events_actor_ip (actor_ip),
  key idx_log_events_import (log_import_id)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 15. alert_rules
create table if not exists alert_rules (
  id          char(36)    not null default (uuid()),
  code        varchar(60) not null,
  name        varchar(160) not null,
  description text        null,
  severity    enum('low','medium','high','critical') not null default 'high',
  is_active   tinyint(1)  not null default 1,
  parameters  json        not null,
  created_by  char(36)    null,
  created_at  datetime(6) not null default current_timestamp(6),
  primary key (id),
  unique key uq_alert_rules_code (code),
  key idx_alert_rules_created_by (created_by)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 16. alerts
create table if not exists alerts (
  id         char(36)    not null default (uuid()),
  reference  varchar(40) not null,
  case_id    char(36)    not null,
  rule_id    char(36)    null,
  severity   enum('low','medium','high','critical') not null,
  title      varchar(255) not null,
  detail     text        not null,
  raised_at  datetime(6) not null default current_timestamp(6),
  dedupe_key varchar(191) null,
  created_at datetime(6) not null default current_timestamp(6),
  primary key (id),
  unique key uq_alerts_reference (reference),
  unique key uq_alerts_dedupe (case_id, dedupe_key),
  key idx_alerts_case (case_id, raised_at),
  key idx_alerts_rule (rule_id)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 17. alert_evidence
create table if not exists alert_evidence (
  alert_id    char(36) not null,
  evidence_id char(36) not null,
  primary key (alert_id, evidence_id),
  key idx_alert_evidence_evidence (evidence_id)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 18. alert_log_events
create table if not exists alert_log_events (
  alert_id     char(36) not null,
  log_event_id char(36) not null,
  primary key (alert_id, log_event_id),
  key idx_alert_log_events_event (log_event_id)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 19. alert_reviews
create table if not exists alert_reviews (
  id          char(36)    not null default (uuid()),
  alert_id    char(36)    not null,
  reviewer_id char(36)    not null,
  decision    enum('true_positive','false_positive','needs_more_data') not null,
  rationale   text        not null,
  reviewed_at datetime(6) not null default current_timestamp(6),
  chain_seq     bigint      not null,
  prev_hash     char(64)    null,
  row_hash      char(64)    not null,
  primary key (id),
  unique key review_chain_uq (alert_id, chain_seq),
  key idx_alert_reviews_alert (alert_id, reviewed_at),
  key idx_alert_reviews_reviewer (reviewer_id)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 20. timeline_events
create table if not exists timeline_events (
  id               char(36)    not null default (uuid()),
  reference        varchar(40) not null,
  case_id          char(36)    not null,
  occurred_at      datetime(6) not null,
  category         enum('evidence','comparison','log','custody','note','report')
                   not null,
  title            varchar(255) not null,
  detail           text        null,
  timestamp_source enum('recorded','imported','entered') not null,
  source_table     varchar(64) null,
  source_id        char(36)    null,
  created_by       char(36)    null,
  created_at       datetime(6) not null default current_timestamp(6),
  primary key (id),
  unique key uq_timeline_reference (reference),
  key idx_timeline_case (case_id, occurred_at),
  key idx_timeline_source (source_table, source_id),
  key idx_timeline_created_by (created_by)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 21. reports
create table if not exists reports (
  id           char(36)    not null default (uuid()),
  reference    varchar(40) not null,
  case_id      char(36)    not null,
  title        varchar(255) not null,
  status       enum('draft','final') not null default 'draft',
  author_id    char(36)    not null,
  finalised_by char(36)    null,
  finalised_at datetime(6) null,
  storage_key  varchar(512) null,
  version      int         not null default 1,
  created_at   datetime(6) not null default current_timestamp(6),
  updated_at   datetime(6) not null default current_timestamp(6)
                           on update current_timestamp(6),
  primary key (id),
  unique key uq_reports_reference (reference),
  key idx_reports_case (case_id, created_at),
  key idx_reports_author (author_id),
  key idx_reports_finalised_by (finalised_by)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 22. report_sections
create table if not exists report_sections (
  id                char(36)    not null default (uuid()),
  report_id         char(36)    not null,
  sort_order        int         not null,
  section_code      varchar(60) not null,
  heading           varchar(255) not null,
  body              text        null,
  source_refs       json        not null,
  is_generated      tinyint(1)  not null default 0,
  needs_human_input tinyint(1)  not null default 0,
  primary key (id),
  unique key uq_report_sections_order (report_id, sort_order)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 23. notifications
create table if not exists notifications (
  id             char(36)    not null default (uuid()),
  user_id        char(36)    not null,
  case_id        char(36)    null,
  kind           enum('alert','upload','comparison','report','mention','system')
                 not null,
  title          varchar(255) not null,
  body           text        null,
  href           varchar(512) null,
  read_at        datetime(6) null,
  unread_user_id char(36) generated always as
                 (if(read_at is null, user_id, null)) stored,
  created_at     datetime(6) not null default current_timestamp(6),
  primary key (id),
  key idx_notifications_unread (unread_user_id),
  key idx_notifications_user_recent (user_id, created_at),
  key idx_notifications_case (case_id)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 24. audit_log
create table if not exists audit_log (
  id            char(36)    not null default (uuid()),
  actor_user_id char(36)    null,
  action        varchar(80) not null,
  target_table  varchar(64) null,
  target_id     char(36)    null,
  case_id       char(36)    null,
  ip_address    varchar(45) null,
  metadata      json        not null,
  occurred_at   datetime(6) not null default current_timestamp(6),
  chain_seq     bigint      not null,
  prev_hash     char(64)    null,
  row_hash      char(64)    not null,
  primary key (id),
  unique key audit_chain_uq (chain_seq),
  key idx_audit_case (case_id, occurred_at),
  key idx_audit_actor (actor_user_id, occurred_at),
  key idx_audit_action (action)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 25. ai_conversations
create table if not exists ai_conversations (
  id              char(36)    not null default (uuid()),
  case_id         char(36)    not null,
  user_id         char(36)    not null,
  title           varchar(255) null,
  model           varchar(120) null,
  prompt_version  varchar(40) null,
  created_at      datetime(6) not null default current_timestamp(6),
  last_message_at datetime(6) not null default current_timestamp(6),
  primary key (id),
  key idx_ai_conversations_case_user (case_id, user_id, last_message_at)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 26. ai_messages
create table if not exists ai_messages (
  id              char(36) not null default (uuid()),
  conversation_id char(36) not null,
  `role`          enum('user','assistant') not null,
  body            text     not null,
  status          enum('ok','no_data','error') null,
  context_refs    json     not null,
  model           varchar(120) null,
  input_tokens    int      null,
  output_tokens   int      null,
  latency_ms      int      null,
  created_at      datetime(6) not null default current_timestamp(6),
  chain_seq     bigint      not null,
  prev_hash     char(64)    null,
  row_hash      char(64)    not null,
  primary key (id),
  unique key ai_chain_uq (conversation_id, chain_seq),
  key idx_ai_messages_conversation (conversation_id, created_at)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

-- 27. ai_message_sources
create table if not exists ai_message_sources (
  id            char(36) not null default (uuid()),
  message_id    char(36) not null,
  ref_type      varchar(40) not null,
  ref_reference varchar(40) not null,
  ref_id        char(36) null,
  primary key (id),
  key idx_ai_message_sources_message (message_id)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_general_ci;

