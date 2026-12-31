import { pool } from '../db/pool.js';
import { createCrud } from '../lib/crud.js';
import { fromRow } from '../lib/mapping.js';

// Complete quotations kept as formats (Quotations > All formats). `body` holds the rows of the
// No. | Particulars | Amount table as HTML; the web app cleans it before showing it.
const libraryFields = [
    { key: 'category', col: 'category', required: true },
    { key: 'title', col: 'title', required: true },
    { key: 'customer', col: 'customer' },
    { key: 'source', col: 'source_file' },
    { key: 'currency', col: 'currency' },
    { key: 'amount', col: 'amount', type: 'num' },
    { key: 'position', col: 'position', type: 'int' },
    { key: 'body', col: 'body', required: true }
];

export const quotationLibrary = createCrud({
    table: 'quotation_library',
    entity: 'quotation format',
    nameOf: (r) => r.title,
    fields: libraryFields,
    orderBy: 't.position, t.title'
});

// Price lists (Price List page): one A4 page each, `body` is its HTML.
const priceListFields = [
    { key: 'category', col: 'category', required: true },
    { key: 'title', col: 'title', required: true },
    { key: 'priceSet', col: 'price_set' },
    { key: 'source', col: 'source_file' },
    { key: 'listDate', col: 'list_date', type: 'date' },
    { key: 'position', col: 'position', type: 'int' },
    { key: 'body', col: 'body', required: true }
];

export const priceLists = createCrud({
    table: 'price_lists',
    entity: 'price list',
    nameOf: (r) => r.title,
    fields: priceListFields,
    orderBy: 't.position, t.title'
});

// The page lists hundreds of these, so the list leaves the long texts out. With ?q= every word must be
// in the title, customer, file name or text.
export const listShort = (resource) => async (req, res, next) => {
    try {
        const words = String(req.query.q || '').trim().split(/\s+/).filter(Boolean).slice(0, 8);
        const fields = resource.fields.filter((f) => f.key !== 'body');
        const searched = resource.fields.filter((f) => ['category', 'title', 'customer', 'source', 'body'].includes(f.key)).map((f) => `t.${f.col}`);
        const where = words.map(() => `CONCAT_WS(' ', ${searched.join(', ')}) LIKE ?`).join(' AND ');
        const columns = ['id', 'created_by', 'created_at', 'updated_at', ...fields.map((f) => f.col)].map((c) => `t.${c}`).join(', ');
        const [rows] = await pool.query(
            `SELECT ${columns} FROM ${resource.table} t ${where && `WHERE ${where}`} ORDER BY t.position, t.title`,
            words.map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`)
        );
        res.json(rows.map((row) => fromRow(fields, row)));
    } catch (error) {
        next(error);
    }
};
