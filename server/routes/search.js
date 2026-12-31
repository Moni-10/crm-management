import { Router } from 'express';
import { can, sectionOf } from '../auth/permissions.js';
import { resources } from '../resources/index.js';

const router = Router();

// Sections the user's role cannot see come back empty.
// GET /api/search?q=term&limit=5 -> { salespersons: [], parties: [], machines: [], quotations: [], events: [] }
router.get('/', async (req, res, next) => {
    try {
        const term = String(req.query.q || '').trim();
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 5, 1), 100);
        const results = {};
        const names = Object.keys(resources);
        const lists = await Promise.all(
            names.map((name) => (term && can(req.user, sectionOf(name), 'view') ? resources[name].search(term, limit) : []))
        );
        names.forEach((name, i) => { results[name] = lists[i]; });
        // The results only show text: without the card photos the answer is small and quick.
        results.cards = (results.cards || []).map(({ frontImage: _front, backImage: _back, ...card }) => card);
        res.json(results);
    } catch (error) {
        next(error);
    }
});

export default router;
