// The same column is named differently in some sheets, so show and filter them as one.
// Keep in sync with COLUMN_ALIASES in server/lib/imported-data.js.
const ALIASES = { 'S.NO.': 'sno.', DATE: 'date', MACHINES: 'machine' };

// Excel columns without a heading are imported as __EMPTY, __EMPTY_1, …
const isUntitled = (column) => column.startsWith('__EMPTY');
export const columnLabel = (column) => (isUntitled(column) ? `Other ${Number(column.split('_').pop() || 0) + 1}` : column);

// Headings first; untitled columns only when they hold something on this page or are being filtered.
export const visibleColumns = (columns, items, isFiltered) => [
    ...columns.filter((c) => !isUntitled(c)),
    ...columns.filter((c) => isUntitled(c) && (isFiltered(c) || items.some((i) => String(i.data[c] ?? '').trim() !== '')))
];

export const cellValue = (data, column) => {
    if (column in data) return data[column];
    const key = Object.keys(data).find((k) => ALIASES[k] === column);
    return key ? data[key] : undefined;
};
