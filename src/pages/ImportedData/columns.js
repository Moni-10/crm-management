// The same column is named differently in some sheets, so show and filter them as one.
// Keep in sync with COLUMN_ALIASES in server/lib/imported-data.js.
const ALIASES = { 'S.NO.': 'sno.', DATE: 'date', MACHINES: 'machine' };

// Excel columns without a heading are imported as __EMPTY, __EMPTY_1, …
const isUntitled = (column) => column.startsWith('__EMPTY');

// Sheets mix "date", "LOCATION" and "sno.": show every heading the same way (Date, Location, S.No).
// Only the text on screen changes; the stored column names stay as they are in the sheet.
const tidyWord = (word) => {
    const shout = word === word.toUpperCase() && word.length > 3; // short ones such as ID and GST stay capital
    return word === word.toLowerCase() || shout ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word;
};
export const columnLabel = (column) => {
    if (isUntitled(column)) return `Other ${Number(column.match(/\d+$/)?.[0] || 0) + 1}`;
    if (/^s\.?\s*no\.?$/i.test(column.trim())) return 'S.No';
    return column.trim().split(/\s+/).map(tidyWord).join(' ');
};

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
