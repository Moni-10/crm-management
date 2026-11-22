import { Router } from 'express';
import { HttpError } from '../lib/mapping.js';
import { requireAdmin } from '../auth/middleware.js';
import { resources } from '../resources/index.js';

const router = Router();

const handler = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

for (const [name, resource] of Object.entries(resources)) {
    // GET operations: allow all authenticated users (members can view)
    router.get(`/${name}`, handler(async (req, res) => {
        res.json(await resource.list());
    }));

    router.get(`/${name}/:id`, handler(async (req, res) => {
        const item = await resource.get(req.params.id);
        if (!item) throw new HttpError(404, 'Not found');
        res.json(item);
    }));

    // CREATE, UPDATE, DELETE operations: admin only
    router.post(`/${name}/bulk`, requireAdmin, handler(async (req, res) => {
        const records = req.body?.records;
        if (!Array.isArray(records) || records.length === 0) {
            throw new HttpError(400, 'No records to import');
        }
        if (records.length > 5000) throw new HttpError(400, 'Too many rows (max 5000 per upload)');
        res.json(await resource.bulkCreate(records));
    }));

    router.post(`/${name}`, requireAdmin, handler(async (req, res) => {
        res.status(201).json(await resource.create(req.body || {}));
    }));

    router.put(`/${name}/:id`, requireAdmin, handler(async (req, res) => {
        const item = await resource.update(req.params.id, req.body || {});
        if (!item) throw new HttpError(404, 'Not found');
        res.json(item);
    }));

    router.delete(`/${name}/:id`, requireAdmin, handler(async (req, res) => {
        if (!(await resource.remove(req.params.id))) throw new HttpError(404, 'Not found');
        res.json({ success: true });
    }));
}

export default router;
