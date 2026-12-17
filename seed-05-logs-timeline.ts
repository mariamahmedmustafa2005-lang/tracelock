import { v4 as uuidv4 } from 'uuid';
import { pool } from '../db';

export async function seedLogsAndTimeline(caseId: string, adminUserId: string) {
  const importId = uuidv4();
  await pool.query(
    `INSERT INTO log_imports (id, case_id, file_name, uploaded_by, total_rows, parsed_rows, rejected_rows, metadata)
     VALUES (?, ?, 'auth_server_2026-11.csv', ?, 60, 60, 0, '{}')`,
    [importId, caseId, adminUserId]
  );

  const rule1Id = uuidv4();
  const rule2Id = uuidv4();
  await pool.query(
    `INSERT INTO alert_rules (id, code, name, description, severity, is_active, parameters) VALUES
     (?, 'REPEATED_FAILURES', 'Repeated failures', '5 or more failed logins from one address in an hour', 'high', 1, '{"threshold":5,"windowMinutes":60}'),
     (?, 'SUCCESS_AFTER_FAILURES', 'Success after repeated failures', 'Successful login following repeated failures from same address', 'critical', 1, '{"minFailures":3}')`,
    [rule1Id, rule2Id]
  );

  for (let i = 0; i < 60; i++) {
    const isFailureBurst = i < 6;
    const isSuccessAfter = i === 6;
    await pool.query(
      `INSERT INTO log_events (id, case_id, import_id, event_time, actor_user, ip_address, event_type, status, description, raw_record)
       VALUES (?, ?, ?, DATE_ADD('2026-11-27 02:00:00', INTERVAL ? MINUTE), ?, ?, 'login', ?, ?, '{}')`,
      [
        uuidv4(),
        caseId,
        importId,
        i,
        isFailureBurst || isSuccessAfter ? 'admin_ops' : `user_${i % 5}`,
        isFailureBurst || isSuccessAfter ? '185.220.101.4' : `10.0.1.${10 + (i % 8)}`,
        isFailureBurst ? 'failure' : 'success',
        isFailureBurst ? 'Failed SSH password attempt' : isSuccessAfter ? 'SSH login accepted after failures' : 'Routine login',
      ]
    );
  }

  await pool.query(
    `INSERT INTO timeline_events (id, case_id, reference, category, event_time, summary, source_kind, created_by)
     VALUES (?, ?, 'TL-1001', 'note', '2026-11-27 03:15:00', 'Initial review started on suspicious SSH burst.', 'Entered by an investigator', ?)`,
    [uuidv4(), caseId, adminUserId]
  );
}
