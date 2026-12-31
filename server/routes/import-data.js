import express from 'express';
import { randomUUID } from 'crypto';
import { pool } from '../db/pool.js';
import { requireAdmin } from '../auth/middleware.js';
import { bulkUpdateImportedData, distinctValues, forgetSheet, searchImportedData } from '../lib/imported-data.js';
import { readRowFiles, saveRowFiles } from '../lib/row-files.js';

const INSERT_BATCH = 250; // keeps each INSERT under MySQL's default 1 MB packet limit

const FILES_OF_SHEET = (table) => `DELETE f FROM party_row_files f JOIN ${table} t ON t.id = f.row_id WHERE t.sheet_name = ?`;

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

// The same routes serve Old Party Data and New Party Data; `table` is one of IMPORT_TABLES.
export default function importDataRoutes(table) {
    const router = express.Router();

    // Get imported data with search + column filters (changing it is admin only, below)
    router.get('/', async (req, res, next) => {
        try {
            const { q, sheetName } = req.query;
            res.json(await searchImportedData(table, {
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

    // Unique values of one column for the filter menu; `top=8` gives the 8 most used. -> { values: [{ value, count }], truncated }
    router.get('/distinct', async (req, res, next) => {
        try {
            const { q, sheetName, column, search, top } = req.query;
            if (!column) return res.status(400).json({ error: 'column is required' });
            res.json(await distinctValues(table, { q, sheetName, column, search, filters: parseFilters(req.query.filters), limit: 500, top: Math.min(50, Number(top) || 0) }));
        } catch (error) {
            next(error);
        }
    });

    // Import Excel data (admin only). Big sheets arrive in parts: `offset` is the position of the
    // part's first row. The first part (offset 0) replaces the sheet, later parts are added to it.
    // `append: true` adds rows above the existing ones instead (Add New): they get the numbers 0, -1, ...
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
                const [[{ first }]] = await conn.query(`SELECT LEAST(COALESCE(MIN(\`row_number\`), 1), 1) AS first FROM ${table} WHERE sheet_name = ?`, [sheetName]);
                start = first - rows.length - 1;
            } else if (offset === 0) {
                await conn.query(FILES_OF_SHEET(table), [sheetName]);
                await conn.query(`DELETE FROM ${table} WHERE sheet_name = ?`, [sheetName]);
            }

            const now = new Date();
            const values = rows.map((row, i) => [
                randomUUID(), sheetName, start + i + 1, JSON.stringify(row),
                Object.values(row).filter((v) => v).join(' '), now, now
            ]);
            for (let i = 0; i < values.length; i += INSERT_BATCH) {
                await conn.query(
                    `INSERT INTO ${table} (id, sheet_name, \`row_number\`, data, search_text, created_at, updated_at) VALUES ?`,
                    [values.slice(i, i + INSERT_BATCH)]
                );
            }

            await conn.commit();
            forgetSheet(table, sheetName);
            res.json({ created: rows.length, ...(append ? { ids: values.map(([id]) => id) } : {}), message: `Imported ${rows.length} rows from "${sheetName}"` });
        } catch (error) {
            await conn?.rollback().catch(() => {});
            next(error);
        } finally {
            conn?.release();
        }
    });

    // Bulk edit one column in many rows (admin only), see bulkUpdateImportedData for the body.
    router.post('/bulk-update', requireAdmin, async (req, res, next) => {
        try {
            const { column, cells, mode = 'set', find = '', value = '', ids, q, sheetName, matchCase = false, wholeCell = false, dryRun = false } = req.body;
            const hasCells = Array.isArray(cells) && cells.length > 0;
            if (!column && !hasCells) return res.status(400).json({ error: 'Choose a column' });
            if (mode !== 'set' && mode !== 'replace') return res.status(400).json({ error: 'Unknown change type' });
            if (mode === 'replace' && !String(find)) return res.status(400).json({ error: 'Enter the text to find' });
            if (mode === 'set' && column === '*' && !hasCells) return res.status(400).json({ error: 'Choose one column to set' });
            const filters = typeof req.body.filters === 'string' ? parseFilters(req.body.filters) : req.body.filters;
            res.json(await bulkUpdateImportedData(table, { q, sheetName, filters, ids, cells, column, mode, find, value, matchCase, wholeCell, dryRun }));
        } catch (error) {
            next(error);
        }
    });

    // Get single data
    router.get('/:id', async (req, res, next) => {
        try {
            const [rows] = await pool.query(`SELECT * FROM ${table} WHERE id = ?`, [req.params.id]);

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

    // Change the cells of one row (admin only): { data: { column: text } }
    router.put('/row/:id', requireAdmin, async (req, res, next) => {
        try {
            const { data } = req.body || {};
            if (!data || typeof data !== 'object' || Array.isArray(data)) return res.status(400).json({ error: 'Invalid data format' });
            const [[row]] = await pool.query(`SELECT sheet_name FROM ${table} WHERE id = ?`, [req.params.id]);
            if (!row) return res.status(404).json({ error: 'This row is no longer there' });
            await pool.query(
                `UPDATE ${table} SET data = ?, search_text = ?, updated_at = ? WHERE id = ?`,
                [JSON.stringify(data), Object.values(data).filter((v) => v).join(' '), new Date(), req.params.id]
            );
            forgetSheet(table, row.sheet_name);
            res.json({ success: true });
        } catch (error) {
            next(error);
        }
    });

    // Pictures and files of one row: { sirImages: [], priceImages: [] } as data URLs
    router.get('/row/:id/files', async (req, res, next) => {
        try {
            res.json(await readRowFiles('party_row_files', req.params.id));
        } catch (error) {
            next(error);
        }
    });
    router.put('/row/:id/files', requireAdmin, async (req, res, next) => {
        try {
            const [[row]] = await pool.query(`SELECT id FROM ${table} WHERE id = ?`, [req.params.id]);
            if (!row) return res.status(404).json({ error: 'This row is no longer there' });
            await saveRowFiles('party_row_files', row.id, req.body);
            res.json({ success: true });
        } catch (error) {
            next(error);
        }
    });

    // Delete one row (admin only)
    router.delete('/row/:id', requireAdmin, async (req, res, next) => {
        try {
            const [[row]] = await pool.query(`SELECT sheet_name FROM ${table} WHERE id = ?`, [req.params.id]);
            if (!row) return res.status(404).json({ error: 'This row is no longer there' });
            await pool.query('DELETE FROM party_row_files WHERE row_id = ?', [req.params.id]);
            await pool.query(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
            forgetSheet(table, row.sheet_name);
            res.json({ success: true });
        } catch (error) {
            next(error);
        }
    });

    // Delete all data for a sheet (admin only)
    router.delete('/sheet/:sheetName', requireAdmin, async (req, res, next) => {
        try {
            await pool.query(FILES_OF_SHEET(table), [req.params.sheetName]);
            const [result] = await pool.query(`DELETE FROM ${table} WHERE sheet_name = ?`, [req.params.sheetName]);
            forgetSheet(table, req.params.sheetName);
            res.json({ deleted: result.affectedRows, message: `Deleted data from "${req.params.sheetName}"` });
        } catch (error) {
            next(error);
        }
    });

    return router;
}
