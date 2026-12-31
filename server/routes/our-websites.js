import { Router } from 'express';
import { requireAdmin } from '../auth/middleware.js';
import { pool } from '../db/pool.js';
import { logActivity } from '../lib/activity.js';
import { HttpError, generateId, nowSql } from '../lib/mapping.js';

// The company's own websites. Everyone logged in sees them; only admins add, change or remove them.
const router = Router();

const DEFAULTS = [
    ['MMW Machine', 'https://www.mmwmachine.com/'],
    ['Mohindra Engineering Company', 'https://mohindraengineeringcompany.com/'],
    ['Mohindra Roto', 'https://www.mohindraroto.com/'],
    ['Mohindra Mechanical Works', 'https://www.mohindramechanicalworks.com/'],
    ['Pharmaceutical Foil Printing Machine', 'https://www.pharmaceuticalfoilprintingmachine.com/'],
    ['Mohindra Engineering Company (UAE)', 'https://mohindraengineeringcompany.ae/'],
    ['Paper Bag Making Machine', 'https://paperbagmakingmachine.co.in/'],
    ['Spare Parts', 'https://spareparts.mohindraengineeringcompany.com/']
];

// Runs at startup: fills the list once, on a database that has never had it.
export async function ensureOurWebsites() {
    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM our_websites');
    if (total > 0) return;
    for (const [i, [name, url]] of DEFAULTS.entries()) {
        const at = nowSql().slice(0, 17) + String(i).padStart(2, '0'); // keeps the default order
        await pool.query('INSERT INTO our_websites SET ?', [{ id: generateId(), name, url, created_at: at, updated_at: at }]);
    }
}

const toApi = (row) => ({ id: row.id, name: row.name, url: row.url });

function clean(body) {
    const name = String(body?.name || '').trim().slice(0, 200);
    let url = String(body?.url || '').trim().slice(0, 500);
    if (!url) throw new HttpError(400, 'Enter the website link');
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try {
        const host = new URL(url).hostname;
        if (!host.includes('.')) throw new Error();
        return { name: name || host.replace(/^www\./, ''), url };
    } catch {
        throw new HttpError(400, 'This is not a valid website link');
    }
}

const handler = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

router.get('/', handler(async (req, res) => {
    const [rows] = await pool.query('SELECT * FROM our_websites ORDER BY DATE(created_at) DESC, created_at, name');
    res.json(rows.map(toApi));
}));

router.post('/', requireAdmin, handler(async (req, res) => {
    const site = clean(req.body);
    const now = nowSql();
    const id = generateId();
    await pool.query('INSERT INTO our_websites SET ?', [{ id, ...site, created_at: now, updated_at: now }]);
    logActivity('website', `Added our website "${site.name}"`);
    res.status(201).json({ id, ...site });
}));

router.put('/:id', requireAdmin, handler(async (req, res) => {
    const site = clean(req.body);
    const [result] = await pool.query('UPDATE our_websites SET ? WHERE id = ?', [{ ...site, updated_at: nowSql() }, req.params.id]);
    if (!result.affectedRows) throw new HttpError(404, 'Not found');
    logActivity('website', `Updated our website "${site.name}"`);
    res.json({ id: req.params.id, ...site });
}));

router.delete('/:id', requireAdmin, handler(async (req, res) => {
    const [result] = await pool.query('DELETE FROM our_websites WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) throw new HttpError(404, 'Not found');
    res.json({ success: true });
}));

export default router;
