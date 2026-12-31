// The "Add party" form on Old and New Party Data. A row there is a line of an Excel sheet, { heading: text },
// so the form's fields are written under the headings of the sheets, and more headings where they have none.
import { joinList, splitList } from '../../utils/helpers';
import { LIST_COLUMNS, cellValue, columnLabel, keyOf } from './columns';

const EXTRA = {
    partyName: 'Company', contactPerson: 'Client Name', nickname: 'Nick Name', whatsappNumber: 'WhatsApp', website: 'Website',
    address: 'Address', state: 'State', visitedBy: 'Visited By', notes: 'Notes'
};
const PLAIN = { machineInterest: 'machine', city: 'LOCATION', handledBy: 'COMING', mobileNumber: 'CONTACT ', email: 'EMAIL ID ', ...EXTRA };
export const FILES = 'Files'; // how many pictures and files the row has; they are kept beside the sheet

export const toSheet = (iso) => iso.split('-').reverse().join('-');
const toIso = (text) => {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(text.trim());
    if (!m || Number(m[2]) > 12 || Number(m[1]) > 31) return '';
    return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
};
// The sheets have notes in the date columns ("visited 22-6-26"): the note stays, the date goes into the form.
export const splitDate = (text) => {
    const m = /^(.*?)\s*(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\s*$/.exec(text);
    const date = m ? toIso(m[2]) : '';
    return date ? { note: m[1], date } : { note: text.trim(), date: '' };
};
const splitVisits = (text) => {
    const parts = splitList(text);
    return { note: parts.filter((p) => !toIso(p)).join(', '), dates: parts.map(toIso).filter(Boolean) };
};
export const textOf = (data, column) => String(cellValue(data, column) ?? '');

// Sheet row -> the form's record
export function recordOf(item, files = {}) {
    const record = { id: item.id, row: item.data, sheet: item.sheet_name, sirImages: files.sirImages || [], priceImages: files.priceImages || [], callTime: '' };
    for (const [field, column] of Object.entries(PLAIN)) record[field] = textOf(item.data, column);
    const date = splitDate(textOf(item.data, 'date'));
    const visits = splitVisits(textOf(item.data, 'Visits'));
    record.callDate = date.date;
    record.visitDate = joinList(visits.dates);
    record.hints = { callDate: date.note && `In the sheet: ${date.note}`, visitDate: visits.note && `In the sheet: ${visits.note}` };
    return record;
}

// The form's values -> sheet row. `before` is the row being edited: its other cells stay as they are.
export function rowOf(form, before = {}) {
    const row = { ...before };
    const put = (column, value) => {
        const key = keyOf(row, column);
        if (value || key in row) row[key] = value;
    };
    const date = splitDate(textOf(before, 'date'));
    if ((form.callDate || '') !== date.date) put('date', [date.note, form.callDate && toSheet(form.callDate)].filter(Boolean).join(' '));
    const visits = splitVisits(textOf(before, 'Visits'));
    if (joinList(splitList(form.visitDate)) !== joinList(visits.dates)) put('Visits', joinList([visits.note, ...splitList(form.visitDate).map(toSheet)]));
    for (const [field, column] of Object.entries(PLAIN)) {
        const value = String(form[field] ?? '').trim();
        const old = textOf(before, column);
        // The form tidies the commas of a list; a cell where nothing else changed keeps its exact text.
        if (value !== old.trim() && value !== joinList(splitList(old))) put(column, value);
    }
    const files = (form.sirImages?.length || 0) + (form.priceImages?.length || 0);
    put(FILES, files ? String(files) : '');
    return row;
}

export const nameOf = (item) => ['Company', 'Client Name', 'CONTACT ', 'EMAIL ID '].map((c) => textOf(item.data, c).trim()).find(Boolean) || 'Party';

// Everything a row holds, for the View sheet and the Share message.
const KINDS = { 'CONTACT ': 'tel', WhatsApp: 'wa', 'EMAIL ID ': 'mail', Website: 'web' };
export function detailsOf(item) {
    const shown = new Set(LIST_COLUMNS.map((c) => keyOf(item.data, c)));
    const others = Object.keys(item.data).filter((k) => !shown.has(k) && textOf(item.data, k).trim());
    return [
        ...[...LIST_COLUMNS, ...others].map((c) => ({ label: columnLabel(c), value: textOf(item.data, c).trim(), kind: KINDS[c] })),
        { label: 'File', value: item.sheet_name }
    ];
}
