import express from 'express';
import { randomUUID } from 'crypto';
import { pool } from '../db/pool.js';
import { requireAdmin } from '../auth/middleware.js';
import { distinctValues, forgetSheet, searchImportedData } from '../lib/imported-data.js';

const router = express.Router();
const INSERT_BATCH = 250; // keeps each INSERT under MySQL's default 1 MB packet limit

// `filters` query param is JSON, see server/lib/imported-data.js for its shape.
function parseFilters(raw) {
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

// Get imported data with search + column filters (read-only - allow all authenticated users)
router.get('/', async (req, res, next) => {
    try {
        const { q, sheetName } = req.query;
        res.json(await searchImportedData({
            q,
            sheetName,
            filters: parseFilters(req.query.filters),
            page: Math.max(1, Number(req.query.page) || 1),
            pageSize: Math.max(1, Number(req.query.pageSize) || 50)
        }));
    } catch (error) {
        next(error);
    }
});

// Unique values of one column for the filter menu. -> { values: [{ value, count }], truncated }
router.get('/distinct', async (req, res, next) => {
    try {
        const { q, sheetName, column, search } = req.query;
        if (!column) return res.status(400).json({ error: 'column is required' });
        res.json(await distinctValues({ q, sheetName, column, search, filters: parseFilters(req.query.filters), limit: 500 }));
    } catch (error) {
        next(error);
    }
});

// Import Excel data (admin only). Big sheets arrive in parts: `offset` is the position of the
// part's first row. The first part (offset 0) replaces the sheet, later parts are added to it.
// `append: true` adds rows after the existing ones instead (Add New).
router.post('/import', requireAdmin, async (req, res, next) => {
    const { rows, sheetName, append = false } = req.body;
    const offset = Number(req.body.offset) || 0;
    if (!Array.isArray(rows) || !sheetName) {
        return res.status(400).json({ error: 'Invalid data format' });
    }

    let conn;
    try {
        conn = await pool.getConnection();
        await conn.beginTransaction();

        let start = offset;
        if (append) {
            const [[{ last }]] = await conn.query('SELECT COALESCE(MAX(row_number), 0) AS last FROM imported_data WHERE sheet_name = ?', [sheetName]);
            start = last;
        } else if (offset === 0) {
            await conn.query('DELETE FROM imported_data WHERE sheet_name = ?', [sheetName]);
        }

        const now = new Date();
        const values = rows.map((row, i) => [
            randomUUID(), sheetName, start + i + 1, JSON.stringify(row),
            Object.values(row).filter((v) => v).join(' '), now, now
        ]);
        for (let i = 0; i < values.length; i += INSERT_BATCH) {
            await conn.query(
                'INSERT INTO imported_data (id, sheet_name, row_number, data, search_text, created_at, updated_at) VALUES ?',
                [values.slice(i, i + INSERT_BATCH)]
            );
        }

        await conn.commit();
        forgetSheet(sheetName);
        res.json({ created: rows.length, message: `Imported ${rows.length} rows from "${sheetName}"` });
    } catch (error) {
        await conn?.rollback().catch(() => {});
        next(error);
    } finally {
        conn?.release();
    }
});

// Get single data
router.get('/:id', async (req, res, next) => {
    try {
        const [rows] = await pool.query('SELECT * FROM imported_data WHERE id = ?', [req.params.id]);

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Not found' });
        }

        const row = rows[0];
        res.json({
            ...row,
            data: typeof row.data === 'string' ? JSON.parse(row.data) : row.data
        });
    } catch (error) {
        next(error);
    }
});

// Delete all data for a sheet (admin only)
router.delete('/sheet/:sheetName', requireAdmin, async (req, res, next) => {
    try {
        const [result] = await pool.query('DELETE FROM imported_data WHERE sheet_name = ?', [req.params.sheetName]);
        forgetSheet(req.params.sheetName);
        res.json({ deleted: result.affectedRows, message: `Deleted data from "${req.params.sheetName}"` });
    } catch (error) {
        next(error);
    }
});

export default router;
