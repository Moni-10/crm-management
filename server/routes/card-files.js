import { Router } from 'express';
import { requirePermission } from '../auth/middleware.js';
import { can } from '../auth/permissions.js';
import { pool } from '../db/pool.js';
import { HttpError, generateId, nowSql } from '../lib/mapping.js';

// Price lists and quotations kept with a visiting card. Keep in sync with src/pages/VisitingCards/CardFiles.jsx.
const EXCEL = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel' };
const PDF_AND_PHOTOS = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const TYPES = {
    price: { ...EXCEL, ...PDF_AND_PHOTOS, csv: 'text/csv' },
    quotation: {
        ...EXCEL,
        ...PDF_AND_PHOTOS,
        doc: 'application/msword',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    }
};
const MAX_BYTES = 10 * 1024 * 1024;
const PART_BYTES = 400 * 1024; // MySQL takes 1 MB per query by default (binary data can double when escaped)

const router = Router();

// Who may edit the card may change its files; who just added it may also attach files to it.
async function requireCardEdit(req, res, next) {
    try {
        const [[row]] = await pool.query('SELECT created_by FROM visiting_cards WHERE id = ?', [req.params.id]);
        if (!row) throw new HttpError(404, 'Not found');
        const own = row.created_by && row.created_by === req.user.id;
        const allowed = can(req.user, 'cards', 'edit', { createdBy: row.created_by })
            || (req.method === 'POST' && own && can(req.user, 'cards', 'add'));
        if (!allowed) throw new HttpError(403, 'Your role does not allow this');
        next();
    } catch (error) {
        next(error);
    }
}

// { kind: 'price' | 'quotation', name, data: base64 }
router.post('/:id/files', requireCardEdit, async (req, res, next) => {
    let conn;
    try {
        const { kind, data } = req.body || {};
        const name = String(req.body?.name || '').trim();
        const types = Object.hasOwn(TYPES, kind) ? TYPES[kind] : null;
        if (!types) throw new HttpError(400, 'Unknown kind of file');
        const ext = name.split('.').pop().toLowerCase();
        if (!Object.hasOwn(types, ext)) throw new HttpError(400, `Choose one of these file types: ${Object.keys(types).join(', ')}`);
        const bytes = Buffer.from(String(data || ''), 'base64');
        if (bytes.length === 0) throw new HttpError(400, 'The file is empty');
        if (bytes.length > MAX_BYTES) throw new HttpError(400, 'The file is too large: keep it under 10 MB');

        const file = { id: generateId(), card_id: req.params.id, kind, name: name.slice(-255), mime: types[ext], size: bytes.length, created_at: nowSql() };
        conn = await pool.getConnection();
        await conn.beginTransaction();
        await conn.query('INSERT INTO visiting_card_files SET ?', [file]);
        for (let part = 0; part * PART_BYTES < bytes.length; part += 1) {
            await conn.query('INSERT INTO visiting_card_file_parts (file_id, part_no, data) VALUES (?, ?, ?)', [file.id, part, bytes.subarray(part * PART_BYTES, (part + 1) * PART_BYTES)]);
        }
        await conn.commit();
        res.status(201).json({ id: file.id, kind, name: file.name, size: file.size });
    } catch (error) {
        await conn?.rollback().catch(() => {});
        next(error);
    } finally {
        conn?.release();
    }
});

// -> { name, data: data URL }
router.get('/:id/files/:fileId', requirePermission('cards', 'view'), async (req, res, next) => {
    try {
        const [[file]] = await pool.query('SELECT id, name, mime FROM visiting_card_files WHERE id = ? AND card_id = ?', [req.params.fileId, req.params.id]);
        if (!file) throw new HttpError(404, 'Not found');
        const [parts] = await pool.query('SELECT data FROM visiting_card_file_parts WHERE file_id = ? ORDER BY part_no', [file.id]);
        res.json({ name: file.name, data: `data:${file.mime};base64,${Buffer.concat(parts.map((p) => p.data)).toString('base64')}` });
    } catch (error) {
        next(error);
    }
});

router.delete('/:id/files/:fileId', requireCardEdit, async (req, res, next) => {
    try {
        const [result] = await pool.query('DELETE FROM visiting_card_files WHERE id = ? AND card_id = ?', [req.params.fileId, req.params.id]);
        if (result.affectedRows === 0) throw new HttpError(404, 'Not found');
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
});

export default router;
