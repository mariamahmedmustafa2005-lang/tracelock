-- Foreign keys for the TraceLock schema, split out of db/schema.sql.
-- db/load.mjs applies these one at a time after every table exists, and keeps
-- going if TiDB refuses one (it prints which ones it skipped).
-- Run by hand only if you want to: mysql < db/foreign-keys.sql

-- 1. role_permissions.fk_role_permissions_role
alter table role_permissions add constraint fk_role_permissions_role
  foreign key (role_id) references roles (id) on delete cascade;

-- 2. role_permissions.fk_role_permissions_permission
alter table role_permissions add constraint fk_role_permissions_permission
  foreign key (permission_id) references permissions (id) on delete cascade;

-- 3. users.fk_users_role
alter table users add constraint fk_users_role
  foreign key (role_id) references roles (id) on delete restrict;

-- 4. cases.fk_cases_lead
alter table cases add constraint fk_cases_lead
  foreign key (lead_user_id) references users (id) on delete restrict;

-- 5. cases.fk_cases_created_by
alter table cases add constraint fk_cases_created_by
  foreign key (created_by) references users (id) on delete restrict;

-- 6. case_members.fk_case_members_case
alter table case_members add constraint fk_case_members_case
  foreign key (case_id) references cases (id) on delete cascade;

-- 7. case_members.fk_case_members_user
alter table case_members add constraint fk_case_members_user
  foreign key (user_id) references users (id) on delete cascade;

-- 8. case_members.fk_case_members_added_by
alter table case_members add constraint fk_case_members_added_by
  foreign key (added_by) references users (id) on delete set null;

-- 9. case_notes.fk_case_notes_case
alter table case_notes add constraint fk_case_notes_case
  foreign key (case_id) references cases (id) on delete cascade;

-- 10. case_notes.fk_case_notes_author
alter table case_notes add constraint fk_case_notes_author
  foreign key (author_id) references users (id) on delete restrict;

-- 11. evidence_files.fk_evidence_case
alter table evidence_files add constraint fk_evidence_case
  foreign key (case_id) references cases (id) on delete restrict;

-- 12. evidence_files.fk_evidence_uploader
alter table evidence_files add constraint fk_evidence_uploader
  foreign key (uploaded_by) references users (id) on delete restrict;

-- 13. evidence_hashes.fk_evidence_hashes_evidence
alter table evidence_hashes add constraint fk_evidence_hashes_evidence
  foreign key (evidence_id) references evidence_files (id) on delete restrict;

-- 14. evidence_hashes.fk_evidence_hashes_computed_by
alter table evidence_hashes add constraint fk_evidence_hashes_computed_by
  foreign key (computed_by) references users (id) on delete set null;

-- 15. custody_events.fk_custody_case
alter table custody_events add constraint fk_custody_case
  foreign key (case_id) references cases (id) on delete restrict;

-- 16. custody_events.fk_custody_evidence
alter table custody_events add constraint fk_custody_evidence
  foreign key (evidence_id) references evidence_files (id) on delete restrict;

-- 17. custody_events.fk_custody_actor
alter table custody_events add constraint fk_custody_actor
  foreign key (actor_user_id) references users (id) on delete restrict;

-- 18. comparisons.fk_comparisons_case
alter table comparisons add constraint fk_comparisons_case
  foreign key (case_id) references cases (id) on delete restrict;

-- 19. comparisons.fk_comparisons_evidence_a
alter table comparisons add constraint fk_comparisons_evidence_a
  foreign key (evidence_a_id, case_id) references evidence_files (id, case_id) on delete restrict;

-- 20. comparisons.fk_comparisons_evidence_b
alter table comparisons add constraint fk_comparisons_evidence_b
  foreign key (evidence_b_id, case_id) references evidence_files (id, case_id) on delete restrict;

-- 21. comparisons.fk_comparisons_run_by
alter table comparisons add constraint fk_comparisons_run_by
  foreign key (run_by) references users (id) on delete restrict;

-- 22. comparison_diffs.fk_comparison_diffs_comparison
alter table comparison_diffs add constraint fk_comparison_diffs_comparison
  foreign key (comparison_id) references comparisons (id) on delete cascade;

-- 23. log_imports.fk_log_imports_case
alter table log_imports add constraint fk_log_imports_case
  foreign key (case_id) references cases (id) on delete restrict;

-- 24. log_imports.fk_log_imports_user
alter table log_imports add constraint fk_log_imports_user
  foreign key (imported_by) references users (id) on delete restrict;

-- 25. log_events.fk_log_events_case
alter table log_events add constraint fk_log_events_case
  foreign key (case_id) references cases (id) on delete restrict;

-- 26. log_events.fk_log_events_import
alter table log_events add constraint fk_log_events_import
  foreign key (log_import_id) references log_imports (id) on delete restrict;

-- 27. alert_rules.fk_alert_rules_created_by
alter table alert_rules add constraint fk_alert_rules_created_by
  foreign key (created_by) references users (id) on delete set null;

-- 28. alerts.fk_alerts_case
alter table alerts add constraint fk_alerts_case
  foreign key (case_id) references cases (id) on delete restrict;

-- 29. alerts.fk_alerts_rule
alter table alerts add constraint fk_alerts_rule
  foreign key (rule_id) references alert_rules (id) on delete set null;

-- 30. alert_evidence.fk_alert_evidence_alert
alter table alert_evidence add constraint fk_alert_evidence_alert
  foreign key (alert_id) references alerts (id) on delete cascade;

-- 31. alert_evidence.fk_alert_evidence_evidence
alter table alert_evidence add constraint fk_alert_evidence_evidence
  foreign key (evidence_id) references evidence_files (id) on delete cascade;

-- 32. alert_log_events.fk_alert_log_events_alert
alter table alert_log_events add constraint fk_alert_log_events_alert
  foreign key (alert_id) references alerts (id) on delete cascade;

-- 33. alert_log_events.fk_alert_log_events_event
alter table alert_log_events add constraint fk_alert_log_events_event
  foreign key (log_event_id) references log_events (id) on delete cascade;

-- 34. alert_reviews.fk_alert_reviews_alert
alter table alert_reviews add constraint fk_alert_reviews_alert
  foreign key (alert_id) references alerts (id) on delete restrict;

-- 35. alert_reviews.fk_alert_reviews_reviewer
alter table alert_reviews add constraint fk_alert_reviews_reviewer
  foreign key (reviewer_id) references users (id) on delete restrict;

-- 36. timeline_events.fk_timeline_case
alter table timeline_events add constraint fk_timeline_case
  foreign key (case_id) references cases (id) on delete restrict;

-- 37. timeline_events.fk_timeline_created_by
alter table timeline_events add constraint fk_timeline_created_by
  foreign key (created_by) references users (id) on delete set null;

-- 38. reports.fk_reports_case
alter table reports add constraint fk_reports_case
  foreign key (case_id) references cases (id) on delete restrict;

-- 39. reports.fk_reports_author
alter table reports add constraint fk_reports_author
  foreign key (author_id) references users (id) on delete restrict;

-- 40. reports.fk_reports_finalised_by
alter table reports add constraint fk_reports_finalised_by
  foreign key (finalised_by) references users (id) on delete set null;

-- 41. report_sections.fk_report_sections_report
alter table report_sections add constraint fk_report_sections_report
  foreign key (report_id) references reports (id) on delete cascade;

-- 42. notifications.fk_notifications_user
alter table notifications add constraint fk_notifications_user
  foreign key (user_id) references users (id) on delete restrict;

-- 43. notifications.fk_notifications_case
alter table notifications add constraint fk_notifications_case
  foreign key (case_id) references cases (id) on delete cascade;

-- 44. audit_log.fk_audit_actor
alter table audit_log add constraint fk_audit_actor
  foreign key (actor_user_id) references users (id) on delete restrict;

-- 45. audit_log.fk_audit_case
alter table audit_log add constraint fk_audit_case
  foreign key (case_id) references cases (id) on delete restrict;

-- 46. ai_conversations.fk_ai_conversations_case
alter table ai_conversations add constraint fk_ai_conversations_case
  foreign key (case_id) references cases (id) on delete restrict;

-- 47. ai_conversations.fk_ai_conversations_user
alter table ai_conversations add constraint fk_ai_conversations_user
  foreign key (user_id) references users (id) on delete restrict;

-- 48. ai_messages.fk_ai_messages_conversation
alter table ai_messages add constraint fk_ai_messages_conversation
  foreign key (conversation_id) references ai_conversations (id) on delete restrict;

-- 49. ai_message_sources.fk_ai_message_sources_message
alter table ai_message_sources add constraint fk_ai_message_sources_message
  foreign key (message_id) references ai_messages (id) on delete cascade;

