import { Router } from 'express';
import { pool } from '../db';
import { requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errors';
import { appendAlertReview } from '../helpers/appendOnly';

const router = Router();

router.get('/', requirePermission('logs.read'), async (req, res, next) => {
  try {
    const { caseRef } = req.query;
    const [alerts]: any = await pool.query(
      `SELECT a.id, a.reference, a.severity, a.title, a.status, a.created_at as createdAt,
              ar.name as ruleName, ar.description as ruleDescription
       FROM alerts a JOIN cases c ON c.id = a.case_id JOIN alert_rules ar ON ar.id = a.rule_id
       WHERE c.reference = ? ORDER BY a.created_at DESC`,
      [caseRef]
    );
    for (const alert of alerts) {
      const [events] = await pool.query(
        `SELECT le.id, le.event_time as eventTime, le.actor_user as user, le.ip_address as ipAddress, le.status, le.description
         FROM alert_log_events ale JOIN log_events le ON le.id = ale.log_event_id WHERE ale.alert_id = ?`,
        [alert.id]
      );
      alert.supportingEvents = events;
    }
    res.json({ data: alerts });
  } catch (err) { next(err); }
});

router.post('/:ref/reviews', requirePermission('alert.review'), async (req, res, next) => {
  try {
    const { decision, reason, operationId } = req.body;
    const userId = (req as any).user.id;
    if (!['reviewed', 'dismissed'].includes(decision)) throw new AppError(422, 'VALIDATION_FAILED', 'Decision must be "reviewed" or "dismissed".');
    if (decision === 'dismissed' && !reason?.trim()) throw new AppError(422, 'VALIDATION_FAILED', 'A reason is required when dismissing an indicator.');
    const [rows]: any = await pool.query(`SELECT id FROM alerts WHERE reference = ?`, [req.params.ref]);
    if (!rows.length) throw new AppError(404, 'NOT_FOUND', 'Indicator not found.');
    const review = await appendAlertReview({ alertId: rows[0].id, reviewerId: userId, decision, reason: reason?.trim() || null, operationId });
    res.status(201).json({ data: review });
  } catch (err) { next(err); }
});

export default router;
