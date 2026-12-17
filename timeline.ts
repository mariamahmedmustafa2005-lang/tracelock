import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../db';
import { requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errors';

const router = Router();

router.get('/', requirePermission('timeline.read'), async (req, res, next) => {
  try {
    const { caseRef, category, q, from, to, page = '1' } = req.query;
    const where: string[] = ['1=1'];
    const params: any[] = [];
    if (caseRef && caseRef !== 'all') { where.push('c.reference = ?'); params.push(caseRef); }
    if (category && category !== 'all') { where.push('te.category = ?'); params.push(category); }
    if (q) { where.push('te.summary LIKE ?'); params.push(`%${q}%`); }
    if (from) { where.push('te.event_time >= ?'); params.push(from); }
    if (to) { where.push('te.event_time <= ?'); params.push(to); }

    const pageSize = 50;
    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const offset = (pageNum - 1) * pageSize;

    const [rows] = await pool.query(
      `SELECT te.id, te.reference, te.category, te.event_time as eventTime, te.summary, te.source_kind as sourceKind, c.reference as caseRef
       FROM timeline_events te JOIN cases c ON c.id = te.case_id
       WHERE ${where.join(' AND ')} ORDER BY te.event_time DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    const [counts] = await pool.query(
      `SELECT te.category, COUNT(*) as count FROM timeline_events te JOIN cases c ON c.id = te.case_id
       ${caseRef && caseRef !== 'all' ? 'WHERE c.reference = ?' : ''} GROUP BY te.category`,
      caseRef && caseRef !== 'all' ? [caseRef] : []
    );
    res.json({ data: rows, meta: { page: pageNum, pageSize, categoryCounts: counts } });
  } catch (err) { next(err); }
});

router.post('/notes', requirePermission('timeline.write'), async (req, res, next) => {
  try {
    const { caseRef, text } = req.body;
    const userId = (req as any).user.id;
    if (!text?.trim()) throw new AppError(422, 'VALIDATION_FAILED', 'Note text is required.');
    const [cases]: any = await pool.query(`SELECT id FROM cases WHERE reference = ?`, [caseRef]);
    if (!cases.length) throw new AppError(404, 'NOT_FOUND', 'Case not found.');
    const id = uuidv4();
    const reference = `TL-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString().slice(0, 23).replace('T', ' ');
    await pool.query(
      `INSERT INTO timeline_events (id, case_id, reference, category, event_time, summary, source_kind, created_by)
       VALUES (?, ?, ?, 'note', ?, ?, 'Entered by an investigator', ?)`,
      [id, cases[0].id, reference, now, text.trim(), userId]
    );
    res.status(201).json({ data: { id, reference, category: 'note', eventTime: new Date().toISOString(), summary: text.trim(), sourceKind: 'Entered by an investigator' } });
  } catch (err) { next(err); }
});

router.post('/events', requirePermission('timeline.write'), async (req, res, next) => {
  try {
    const { caseRef, logEventId, eventTime, summary } = req.body;
    const userId = (req as any).user.id;
    const [cases]: any = await pool.query(`SELECT id FROM cases WHERE reference = ?`, [caseRef]);
    if (!cases.length) throw new AppError(404, 'NOT_FOUND', 'Case not found.');
    const id = uuidv4();
    const reference = `TL-${Math.floor(1000 + Math.random() * 9000)}`;
    await pool.query(
      `INSERT INTO timeline_events (id, case_id, reference, category, event_time, summary, source_kind, related_id, created_by)
       VALUES (?, ?, ?, 'log', ?, ?, 'Imported from a log file', ?, ?)`,
      [id, cases[0].id, reference, eventTime, summary, logEventId, userId]
    );
    res.status(201).json({ data: { id, reference, sourceKind: 'Imported from a log file' } });
  } catch (err) { next(err); }
});

export default router;
