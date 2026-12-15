import { createCrud } from '../lib/crud.js';

// Visiting cards. Cards differ, so the details are a free list read from the photos (see routes/card-scan.js):
// details = [{ label, value, kind }], kind: phone | email | website | address | text.
// Images are stored as data URLs (the browser shrinks them before upload).
export const cardFields = [
    { key: 'name', col: 'name' },
    { key: 'company', col: 'company' },
    { key: 'details', col: 'details', type: 'json' },
    { key: 'notes', col: 'notes' },
    { key: 'frontImage', col: 'front_image' },
    { key: 'backImage', col: 'back_image' }
];

export const cards = createCrud({
    table: 'visiting_cards',
    entity: 'visiting card',
    nameOf: (r) => r.name || r.company || 'card',
    fields: cardFields,
    orderBy: 't.created_at DESC',
    searchCols: ['t.name', 't.company', 't.details', 't.notes']
});
