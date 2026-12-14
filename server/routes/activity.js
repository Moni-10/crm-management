import { Router } from 'express';
import { can, sectionOf } from '../auth/permissions.js';
import { pool } from '../db/pool.js';
import { resources } from '../resources/index.js';

const router = Router();

// GET /api/activity?limit=10 -> most recent changes, newest first. Leaves out sections the user's role cannot see.
router.get('/', async (req, res, next) => {
    try {
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
        const hidden = Object.entries(resources)
            .filter(([name]) => !can(req.user, sectionOf(name), 'view'))
            .map(([, resource]) => resource.entity);
        const [rows] = await pool.query(
            `SELECT id, type, description, created_at FROM activity ${hidden.length ? 'WHERE type NOT IN (?)' : ''}
             ORDER BY created_at DESC, id DESC LIMIT ?`,
            hidden.length ? [hidden, limit] : [limit]
        );
        res.json(rows.map((row) => ({
            id: row.id,
            type: row.type,
            description: row.description,
            createdAt: `${String(row.created_at).replace(' ', 'T')}Z`
        })));
    } catch (error) {
        next(error);
    }
});

export default router;
