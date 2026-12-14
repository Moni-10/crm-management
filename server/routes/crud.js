import { Router } from 'express';
import { HttpError } from '../lib/mapping.js';
import { requirePermission } from '../auth/middleware.js';
import { can, sectionOf } from '../auth/permissions.js';
import { resources } from '../resources/index.js';

const router = Router();

const handler = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

for (const [name, resource] of Object.entries(resources)) {
    // What each role may do here is set in Settings > Roles.
    const section = sectionOf(name);
    const allow = (action) => requirePermission(section, action);
    const owner = (req) => ({ createdBy: req.user.id });

    router.get(`/${name}`, allow('view'), handler(async (req, res) => {
        res.json(await resource.list());
    }));

    router.get(`/${name}/:id`, allow('view'), handler(async (req, res) => {
        const item = await resource.get(req.params.id);
        if (!item) throw new HttpError(404, 'Not found');
        res.json(item);
    }));

    router.post(`/${name}/bulk`, allow('upload'), handler(async (req, res) => {
        const records = req.body?.records;
        if (!Array.isArray(records) || records.length === 0) {
            throw new HttpError(400, 'No records to import');
        }
        if (records.length > 5000) throw new HttpError(400, 'Too many rows (max 5000 per upload)');
        res.json(await resource.bulkCreate(records, owner(req)));
    }));

    router.post(`/${name}`, allow('add'), handler(async (req, res) => {
        res.status(201).json(await resource.create(req.body || {}, owner(req)));
    }));

    router.put(`/${name}/:id`, allow('view'), handler(async (req, res) => {
        if (req.user.role !== 'admin') {
            const existing = await resource.get(req.params.id);
            if (!existing) throw new HttpError(404, 'Not found');
            if (!can(req.user, section, 'edit', existing)) {
                const ownOnly = req.user.permissions[section].edit === 'own';
                throw new HttpError(403, ownOnly ? 'You can only edit records you added' : 'Your role does not allow this');
            }
        }
        const item = await resource.update(req.params.id, req.body || {});
        if (!item) throw new HttpError(404, 'Not found');
        res.json(item);
    }));

    router.delete(`/${name}/:id`, allow('delete'), handler(async (req, res) => {
        if (!(await resource.remove(req.params.id))) throw new HttpError(404, 'Not found');
        res.json({ success: true });
    }));
}

export default router;
