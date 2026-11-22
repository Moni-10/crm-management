import express from 'express';
import { randomUUID } from 'crypto';
import { pool } from '../db/pool.js';
import { requireAdmin } from '../auth/middleware.js';

const router = express.Router();

// Get imported data with search (read-only - allow all authenticated users)
router.get('/', async (req, res, next) => {
    try {
        const { q, sheetName, page = 1, pageSize = 50 } = req.query;

        let query = 'SELECT * FROM imported_data WHERE 1=1';
        const params = [];

        if (q) {
            query += ' AND MATCH(search_text) AGAINST(? IN BOOLEAN MODE)';
            params.push(`+${q}`);
        }

        if (sheetName) {
            query += ' AND sheet_name = ?';
            params.push(sheetName);
        }

        // Count total
        const countQuery = `SELECT COUNT(*) as total FROM imported_data WHERE 1=1 ${q ? 'AND MATCH(search_text) AGAINST(? IN BOOLEAN MODE)' : ''} ${sheetName ? 'AND sheet_name = ?' : ''}`;
        const [[{ total }]] = await pool.query(countQuery, params);

        // Get paginated results
        query += ' ORDER BY sheet_name DESC, row_number ASC LIMIT ? OFFSET ?';
        params.push(Number(pageSize), (Number(page) - 1) * Number(pageSize));

        const [rows] = await pool.query(query, params);

        // Get unique sheet names
        const [sheets] = await pool.query('SELECT DISTINCT sheet_name FROM imported_data ORDER BY sheet_name');

        res.json({
            items: rows.map(r => ({
                ...r,
                data: typeof r.data === 'string' ? JSON.parse(r.data) : r.data
            })),
            total,
            sheets: sheets.map(s => s.sheet_name)
        });
    } catch (error) {
        next(error);
    }
});

// Import Excel data (admin only)
router.post('/import', requireAdmin, async (req, res, next) => {
    try {
        const { rows, sheetName } = req.body;

        if (!Array.isArray(rows) || !sheetName) {
            return res.status(400).json({ error: 'Invalid data format' });
        }

        const conn = await pool.getConnection();

        try {
            // Delete existing data with same sheet name
            await conn.query('DELETE FROM imported_data WHERE sheet_name = ?', [sheetName]);

            // Insert new data
            let created = 0;
            for (let i = 0; i < rows.length; i++) {
                const row = rows[i];
                const id = randomUUID();
                const now = new Date();

                // Create searchable text from all fields
                const searchText = Object.values(row).filter(v => v).join(' ');

                await conn.query(
                    'INSERT INTO imported_data (id, sheet_name, row_number, data, search_text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [id, sheetName, i + 1, JSON.stringify(row), searchText, now, now]
                );
                created++;
            }

            res.json({ created, message: `Imported ${created} rows from "${sheetName}"` });
        } finally {
            await conn.release();
        }
    } catch (error) {
        next(error);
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
        res.json({ deleted: result.affectedRows, message: `Deleted data from "${req.params.sheetName}"` });
    } catch (error) {
        next(error);
    }
});

export default router;
