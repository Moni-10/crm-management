import { createCrud } from '../lib/crud.js';

export const importedDataFields = [
    { key: 'sheetName', col: 'sheet_name', required: true },
    { key: 'rowNumber', col: 'row_number', type: 'int' },
    { key: 'data', col: 'data', type: 'json' },
    { key: 'searchText', col: 'search_text' }
];

export const importedData = createCrud({
    table: 'imported_data',
    entity: 'imported_data',
    nameOf: (r) => r.sheetName,
    fields: importedDataFields,
    orderBy: 't.sheet_name DESC, t.row_number ASC',
    searchCols: ['t.search_text', 't.sheet_name']
});
