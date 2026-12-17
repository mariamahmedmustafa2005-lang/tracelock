import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../db';
import { requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errors';
import { appendAuditLog } from '../helpers/appendOnly';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['text/csv', 'text/plain'];
    if (allowed.includes(file.mimetype) || file.originalname.match(/\.(csv|txt)$/i)) {
      cb(null, true);
    } else {
      cb(new AppError(422, 'VALIDATION_FAILED', 'Only CSV and plain text files are allowed.'));
    }
  },
});

async function resolveCase(caseRef: string, userId: string) {
  const [rows]: any = await pool.query(
    `SELECT c.id, c.reference FROM cases c
     JOIN case_members cm ON cm.case_id = c.id
     WHERE c.reference = ? AND cm.user_id = ? AND c.deleted_at IS NULL`,
    [caseRef, userId]
  );
  if (!rows.length) {
    throw new AppError(404, 'NOT_FOUND', 'Case not found.');
  }
  return rows[0];
}

router.post(
  '/imports',
  requirePermission('logs.import'),
  upload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    const conn = await pool.getConnection();
    try {
      const { caseRef, columnMapping } = req.body;
      const userId = (req as any).user.id;
      const file = req.file;
      if (!file) throw new AppError(422, 'VALIDATION_FAILED', 'File is required.');
      if (!caseRef) throw new AppError(422, 'VALIDATION_FAILED', 'caseRef is required.');

      const mapping = typeof columnMapping === 'string' ? JSON.parse(columnMapping) : columnMapping;
      const targetCase = await resolveCase(caseRef, userId);

      const content = file.buffer.toString('utf-8');
      const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        throw new AppError(422, 'VALIDATION_FAILED', 'File must contain a header row and at least one data row.');
      }

      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
      const getColIdx = (key: string) => headers.indexOf((mapping?.[key] || key).toLowerCase());

      const tsIdx = getColIdx('timestamp');
      const userIdx = getColIdx('user');
      const ipIdx = getColIdx('address');
      const eventIdx = getColIdx('event');
      const statusIdx = getColIdx('status');
      const descIdx = getColIdx('description');

      const validRows: any[] = [];
      const rejectedRows: { line: number; reason: string }[] = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.trim());
        const rawTs = tsIdx >= 0 ? cols[tsIdx] : '';
        const parsedDate = new Date(rawTs);

        if (!rawTs || isNaN(parsedDate.getTime())) {
          rejectedRows.push({ line: i + 1, reason: 'Invalid or missing timestamp' });
          continue;
        }
        const rawStatus = (statusIdx >= 0 ? cols[statusIdx] : '').toLowerCase();
        if (!['success', 'failure'].includes(rawStatus)) {
          rejectedRows.push({ line: i + 1, reason: 'Status must be "success" or "failure"' });
          continue;
        }

        validRows.push({
          id: uuidv4(),
          event_time: parsedDate.toISOString().slice(0, 23).replace('T', ' '),
          actor_user: userIdx >= 0 ? cols[userIdx] || 'unknown' : 'unknown',
          ip_address: ipIdx >= 0 ? cols[ipIdx] || null : null,
          event_type: eventIdx >= 0 ? cols[eventIdx] || 'log_entry' : 'log_entry',
          status: rawStatus,
          description: descIdx >= 0 ? cols[descIdx] || '' : '',
          raw_record: JSON.stringify({ line: i + 1, raw: lines[i] }),
        });
      }

      await conn.beginTransaction();
      const importId = uuidv4();
      await conn.query(
        `INSERT INTO log_imports (id, case_id, file_name, uploaded_by, total_rows, parsed_rows, rejected_rows, metadata)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [importId, targetCase.id, file.originalname, userId, lines.length - 1, validRows.length, rejectedRows.length, JSON.stringify({ rejectedDetails: rejectedRows })]
      );

      for (const row of validRows) {
        await conn.query(
          `INSERT INTO log_events (id, case_id, import_id, event_time, actor_user, ip_address, event_type, status, description, raw_record)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [row.id, targetCase.id, importId, row.event_time, row.actor_user, row.ip_address, row.event_type, row.status, row.description, row.raw_record]
        );
      }

      const [rules]: any = await conn.query(`SELECT * FROM alert_rules WHERE is_active = 1`);
      for (const rule of rules) {
        const params = typeof rule.parameters === 'string' ? JSON.parse(rule.parameters) : rule.parameters;
        if (rule.code === 'REPEATED_FAILURES') {
          const threshold = params?.threshold ?? 5;
          const windowMinutes = params?.windowMinutes ?? 60;
          const [failures]: any = await conn.query(
            `SELECT ip_address, COUNT(*) as cnt, GROUP_CONCAT(id) as event_ids
             FROM log_events
             WHERE case_id = ? AND status = 'failure' AND ip_address IS NOT NULL
             GROUP BY ip_address HAVING cnt >= ?`,
            [targetCase.id, threshold]
          );
          for (const f of failures) {
            const alertId = uuidv4();
            const alertRef = `ALT-${Math.floor(1000 + Math.random() * 9000)}`;
            await conn.query(
              `INSERT INTO alerts (id, reference, case_id, rule_id, severity, title, status, metadata)
               VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
              [alertId, alertRef, targetCase.id, rule.id, rule.severity || 'high', `Repeated failures (${f.cnt}) from ${f.ip_address} within ${windowMinutes}m`, JSON.stringify({ ip: f.ip_address, count: f.cnt })]
            );
            for (const eid of String(f.event_ids).split(',')) {
              await conn.query(`INSERT INTO alert_log_events (alert_id, log_event_id) VALUES (?, ?)`, [alertId, eid]);
            }
          }
        }
      }

      await conn.commit();
      res.status(201).json({ data: { importId, fileName: file.originalname, storedCount: validRows.length, rejectedCount: rejectedRows.length, rejectedRows } });
    } catch (err) {
      await conn.rollback();
      next(err);
    } finally {
      conn.release();
    }
  }
);

router.get('/imports', requirePermission('logs.read'), async (req, res, next) => {
  try {
    const targetCase = await resolveCase(String(req.query.caseRef || ''), (req as any).user.id);
    const [rows] = await pool.query(
      `SELECT id, file_name as fileName, total_rows as totalRows, parsed_rows as parsedRows, rejected_rows as rejectedRows, created_at as createdAt, metadata
       FROM log_imports WHERE case_id = ? ORDER BY created_at DESC`,
      [targetCase.id]
    );
    res.json({ data: rows });
  } catch (err) { next(err); }
});

router.get('/summary', requirePermission('logs.read'), async (req, res, next) => {
  try {
    const targetCase = await resolveCase(String(req.query.caseRef || ''), (req as any).user.id);
    const [[eventStats]]: any = await pool.query(
      `SELECT COUNT(*) as totalEvents, SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as successfulLogins,
              SUM(CASE WHEN status = 'failure' THEN 1 ELSE 0 END) as failedLogins, COUNT(DISTINCT ip_address) as uniqueIpAddresses
       FROM log_events WHERE case_id = ?`,
      [targetCase.id]
    );
    const [[importStats]]: any = await pool.query(
      `SELECT COALESCE(SUM(parsed_rows), 0) as parsedRows, COALESCE(SUM(rejected_rows), 0) as rejectedRows
       FROM log_imports WHERE case_id = ?`,
      [targetCase.id]
    );
    const [[alertStats]]: any = await pool.query(`SELECT COUNT(*) as indicatorsRaised FROM alerts WHERE case_id = ?`, [targetCase.id]);
    res.json({
      data: {
        totalEvents: Number(eventStats.totalEvents || 0),
        parsedRows: Number(importStats.parsedRows || 0),
        rejectedRows: Number(importStats.rejectedRows || 0),
        successfulLogins: Number(eventStats.successfulLogins || 0),
        failedLogins: Number(eventStats.failedLogins || 0),
        uniqueIpAddresses: Number(eventStats.uniqueIpAddresses || 0),
        indicatorsRaised: Number(alertStats.indicatorsRaised || 0),
      },
    });
  } catch (err) { next(err); }
});

router.get('/events', requirePermission('logs.read'), async (req, res, next) => {
  try {
    const { caseRef, q, user, ip, event, status, sort = '-eventTime', page = '1' } = req.query;
    const targetCase = await resolveCase(String(caseRef || ''), (req as any).user.id);
    const pageSize = 50;
    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const offset = (pageNum - 1) * pageSize;

    const where: string[] = ['le.case_id = ?'];
    const params: any[] = [targetCase.id];
    if (q) { where.push('(le.description LIKE ? OR le.actor_user LIKE ? OR le.ip_address LIKE ?)'); const like = `%${q}%`; params.push(like, like, like); }
    if (user) { where.push('le.actor_user = ?'); params.push(user); }
    if (ip) { where.push('le.ip_address = ?'); params.push(ip); }
    if (event) { where.push('le.event_type = ?'); params.push(event); }
    if (status && ['success', 'failure'].includes(String(status))) { where.push('le.status = ?'); params.push(status); }

    const orderDir = String(sort).startsWith('-') ? 'DESC' : 'ASC';
    const whereSql = where.join(' AND ');
    const [[{ total }]]: any = await pool.query(`SELECT COUNT(*) as total FROM log_events le WHERE ${whereSql}`, params);
    const [rows] = await pool.query(
      `SELECT le.id, le.event_time as eventTime, le.actor_user as user, le.ip_address as ipAddress,
              le.event_type as event, le.status, le.description, le.note, li.file_name as sourceFile,
              'imported from a log file' as sourceLabel
       FROM log_events le LEFT JOIN log_imports li ON li.id = le.import_id
       WHERE ${whereSql} ORDER BY le.event_time ${orderDir} LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    res.json({ data: rows, meta: { page: pageNum, pageSize, total: Number(total) } });
  } catch (err) { next(err); }
});

router.get('/events/:id', requirePermission('logs.read'), async (req, res, next) => {
  try {
    const [rows]: any = await pool.query(
      `SELECT le.id, le.event_time as eventTime, le.actor_user as user, le.ip_address as ipAddress,
              le.event_type as event, le.status, le.description, le.note, c.reference as caseRef,
              li.file_name as sourceFile, 'imported from a log file' as sourceLabel
       FROM log_events le JOIN cases c ON c.id = le.case_id LEFT JOIN log_imports li ON li.id = le.import_id
       WHERE le.id = ?`,
      [req.params.id]
    );
    if (!rows.length) throw new AppError(404, 'NOT_FOUND', 'Log event not found.');
    res.json({ data: rows[0] });
  } catch (err) { next(err); }
});

router.post('/events/:id/note', requirePermission('logs.import'), async (req, res, next) => {
  try {
    const { note } = req.body;
    const userId = (req as any).user.id;
    if (!note || !String(note).trim()) throw new AppError(422, 'VALIDATION_FAILED', 'Note text is required.');
    await pool.query(`UPDATE log_events SET note = ? WHERE id = ?`, [String(note).trim(), req.params.id]);
    await appendAuditLog({ actorUserId: userId, action: 'log_event.note_saved', targetType: 'log_event', targetId: req.params.id, details: { sourceLabel: 'entered by an investigator' } });
    res.json({ data: { id: req.params.id, note: String(note).trim(), sourceLabel: 'entered by an investigator' } });
  } catch (err) { next(err); }
});

export default router;
