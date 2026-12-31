// The same column is named differently in some sheets, so show and filter them as one: the column's name in
// the first sheets -> other headings for it (small letters, no spaces or dots).
// Keep in sync with NAMES in server/lib/imported-data.js.
const NAMES = {
    'sno.': ['sno', 'srno', 'serialno'],
    date: ['date'],
    machine: ['machine', 'machines', 'machinename', 'machinerequired'],
    LOCATION: ['location', 'city'],
    COMING: ['coming', 'salesperson', 'salespersonname', 'handledby', 'assignedto'],
    'CONTACT ': ['contact', 'contactno', 'contactnumber', 'mobile', 'mobileno', 'mobilenumber', 'phone', 'phoneno', 'phonenumber'],
    'EMAIL ID ': ['emailid', 'email'],
    Company: ['company', 'companyname', 'partyname'],
    'Client Name': ['clientname', 'contactperson', 'name']
};
const COLUMN_OF = new Map(Object.entries(NAMES).flatMap(([column, names]) => names.map((name) => [name, column])));
const known = new Map(); // heading as written -> its column, so each is worked out once
const aliasOf = (key) => {
    if (!known.has(key)) known.set(key, COLUMN_OF.get(key.toLowerCase().replace(/[^a-z0-9]/g, '')));
    return known.get(key);
};

// Shown first and named as on the All Parties page. The sheets keep the salesperson under COMING.
const LABELS = {
    'sno.': 'S.No', 'Client Name': 'Client Name', Company: 'Company', 'CONTACT ': 'Mobile', 'EMAIL ID ': 'Email',
    COMING: 'Salesperson', LOCATION: 'City', machine: 'Machines', date: 'Date'
};
export const LIST_COLUMNS = Object.keys(LABELS);

// The columns of the party data sheets, spelled as they are stored. The form and an empty page use them.
export const PARTY_COLUMNS = ['sno.', 'date', 'machine', 'LOCATION', 'COMING', 'CONTACT ', 'EMAIL ID '];
export const FORM_COLUMNS = [...PARTY_COLUMNS, 'Company', 'Client Name', 'Nick Name', 'WhatsApp', 'Website', 'Address', 'State', 'Visited By', 'Visits', 'Notes'];

// Excel columns without a heading are imported as __EMPTY, __EMPTY_1, …
const isUntitled = (column) => column.startsWith('__EMPTY');

// Sheets mix "date", "LOCATION" and "sno.": show every heading the same way (Date, Location, S.No).
// Only the text on screen changes; the stored column names stay as they are in the sheet.
const tidyWord = (word) => {
    const shout = word === word.toUpperCase() && word.length > 3; // short ones such as ID and GST stay capital
    return word === word.toLowerCase() || shout ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word;
};
export const columnLabel = (column) => {
    if (Object.hasOwn(LABELS, column)) return LABELS[column];
    if (isUntitled(column)) return `Other ${Number(column.match(/\d+$/)?.[0] || 0) + 1}`;
    if (/^s\.?\s*no\.?$/i.test(column.trim())) return 'S.No';
    return column.trim().split(/\s+/).map(tidyWord).join(' ');
};

// Headings first; untitled columns only when they hold something on this page or are being filtered.
export const visibleColumns = (columns, items, isFiltered) => [
    ...columns.filter((c) => !isUntitled(c)),
    ...columns.filter((c) => isUntitled(c) && (isFiltered(c) || items.some((i) => String(i.data[c] ?? '').trim() !== '')))
];

// The name a row uses for a column
export const keyOf = (data, column) => (column in data ? column : Object.keys(data).find((k) => aliasOf(k) === column) || column);
export const cellValue = (data, column) => data[keyOf(data, column)];
