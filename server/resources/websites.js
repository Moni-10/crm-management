import { createCrud } from '../lib/crud.js';

export const websiteFields = [
    { key: 'name', col: 'name', required: true },
    { key: 'url', col: 'url' },
    { key: 'renewalDate', col: 'renewal_date', type: 'date' },
    { key: 'notes', col: 'notes' }
];

export const websites = createCrud({
    table: 'websites',
    entity: 'website',
    nameOf: (r) => r.name,
    fields: websiteFields,
    orderBy: 't.created_at DESC, t.name',
    searchCols: ['t.name', 't.url', 't.notes']
});
