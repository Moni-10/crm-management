import { Router } from 'express';
import { requirePermission } from '../auth/middleware.js';
import { can } from '../auth/permissions.js';
import { pool } from '../db/pool.js';
import { HttpError } from '../lib/mapping.js';
import { readRowFiles, saveRowFiles } from '../lib/row-files.js';

// Pictures and files of a website enquiry; deleted together with it.
const router = Router();

router.get('/:id/files', requirePermission('enquiries', 'view'), async (req, res, next) => {
    try {
        res.json(await readRowFiles('enquiry_files', req.params.id));
    } catch (error) {
        next(error);
    }
});

// Who may edit the enquiry may change its files; who just added it may also attach files to it.
router.put('/:id/files', async (req, res, next) => {
    try {
        const [[row]] = await pool.query('SELECT id, created_by FROM website_enquiries WHERE id = ?', [req.params.id]);
        if (!row) throw new HttpError(404, 'Not found');
        const own = row.created_by && row.created_by === req.user.id;
        if (!can(req.user, 'enquiries', 'edit', { createdBy: row.created_by }) && !(own && can(req.user, 'enquiries', 'add'))) {
            throw new HttpError(403, 'Your role does not allow this');
        }
        await saveRowFiles('enquiry_files', row.id, req.body);
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
});

export default router;
