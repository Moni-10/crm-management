import { pool } from '../db/pool.js';
import { HttpError } from './mapping.js';

// The pictures and files of one row: { sirImages: [], priceImages: [] } as data URLs, stored in parts.
// `table` is party_row_files or enquiry_files, never user input.
const PART_BYTES = 400 * 1024; // MySQL takes 1 MB per query by default (binary data can double when escaped)

export async function readRowFiles(table, id) {
    const [parts] = await pool.query(`SELECT data FROM ${table} WHERE row_id = ? ORDER BY part_no`, [id]);
    return parts.length ? JSON.parse(Buffer.concat(parts.map((p) => p.data)).toString('utf8')) : { sirImages: [], priceImages: [] };
}

export async function saveRowFiles(table, id, body) {
    const { sirImages, priceImages } = body || {};
    if (!Array.isArray(sirImages) || !Array.isArray(priceImages)) throw new HttpError(400, 'Invalid data format');
    const bytes = sirImages.length + priceImages.length ? Buffer.from(JSON.stringify({ sirImages, priceImages })) : Buffer.alloc(0);
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        await conn.query(`DELETE FROM ${table} WHERE row_id = ?`, [id]);
        for (let n = 0; n * PART_BYTES < bytes.length; n += 1) {
            await conn.query(`INSERT INTO ${table} (row_id, part_no, data) VALUES (?, ?, ?)`, [id, n, bytes.subarray(n * PART_BYTES, (n + 1) * PART_BYTES)]);
        }
        await conn.commit();
    } catch (error) {
        await conn.rollback().catch(() => {});
        throw error;
    } finally {
        conn.release();
    }
}
