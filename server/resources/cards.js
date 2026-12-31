import { pool } from '../db/pool.js';
import { createCrud } from '../lib/crud.js';

// Visiting cards. Cards differ, so the details are a free list read from the photos (see routes/card-scan.js):
// details = [{ label, value, kind }], kind: phone | email | website | address | text.
// Images are stored as data URLs (the browser shrinks them before upload).
export const cardFields = [
    { key: 'name', col: 'name' },
    { key: 'company', col: 'company' },
    { key: 'nickname', col: 'nickname' },
    { key: 'salesperson', col: 'salesperson' },
    { key: 'source', col: 'source' }, // 'photo' | 'form'
    { key: 'details', col: 'details', type: 'json' },
    { key: 'notes', col: 'notes' },
    { key: 'frontImage', col: 'front_image' },
    { key: 'backImage', col: 'back_image' }
];

// Adds each card's price lists and quotations (names only; the content comes from routes/card-files.js).
async function attachFiles(items) {
    if (items.length === 0) return items;
    const [rows] = await pool.query('SELECT id, card_id, kind, name, size FROM visiting_card_files WHERE card_id IN (?) ORDER BY created_at, id', [items.map((c) => c.id)]);
    const byCard = new Map(items.map((c) => [c.id, []]));
    for (const { card_id: cardId, ...file } of rows) byCard.get(cardId).push(file);
    return items.map((c) => ({ ...c, files: byCard.get(c.id) }));
}

export const cards = createCrud({
    table: 'visiting_cards',
    entity: 'visiting card',
    nameOf: (r) => r.name || r.company || 'card',
    fields: cardFields,
    orderBy: 't.created_at DESC',
    decorate: attachFiles,
    // The last two find "9810294576" in "98102 94576" and "classicrollers" in "Classic Rollers".
    searchCols: ['t.name', 't.company', 't.nickname', 't.salesperson', 't.details', 't.notes', "REPLACE(REPLACE(t.details, ' ', ''), '-', '')", "REPLACE(t.company, ' ', '')"]
});
