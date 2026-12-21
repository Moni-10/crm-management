// Reads a spreadsheet (Excel, OpenOffice, CSV, text), a table in a Word file or a contacts file (.vcf)
// into a plain array of rows (each row is an array of cell values).
import { isWordFile, readWord, wordRows } from './wordFile';

// Minimal RFC 4180 CSV parser: quoted fields, escaped quotes and newlines inside quotes.
export function parseCsv(text, delimiter = ',') {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const input = text.replace(/^﻿/, '');

    for (let i = 0; i < input.length; i++) {
        const char = input[i];
        if (inQuotes) {
            if (char === '"' && input[i + 1] === '"') {
                field += '"';
                i++;
            } else if (char === '"') {
                inQuotes = false;
            } else {
                field += char;
            }
        } else if (char === '"') {
            inQuotes = true;
        } else if (char === delimiter) {
            row.push(field);
            field = '';
        } else if (char === '\n' || char === '\r') {
            if (char === '\r' && input[i + 1] === '\n') i++;
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        } else {
            field += char;
        }
    }
    if (field !== '' || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

// Every file type the upload buttons accept.
export const SPREADSHEET_ACCEPT = '.xlsx,.xlsm,.xlsb,.xls,.xltx,.ods,.fods,.csv,.tsv,.txt,.tab,.prn,.dif,.sylk,.slk,.dbf,.xml,.html,.htm,.numbers,.vcf,.vcard';

// Comma, semicolon, tab or pipe: whichever splits the first lines most evenly.
function guessDelimiter(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
    let best = ','; let bestScore = 0;
    for (const d of [',', ';', '\t', '|']) {
        const counts = lines.map((l) => l.split(d).length - 1);
        const min = Math.min(...counts);
        if (min > bestScore) { best = d; bestScore = min; }
    }
    return best;
}

// Contacts exported from a phone or Google / Outlook (.vcf): one row per contact.
export function parseVcf(text) {
    const unfolded = text.replace(/\r?\n[ \t]/g, '');
    const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
    const value = (line) => line.slice(line.indexOf(':') + 1).replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ').trim();
    const rows = [['Name', 'Company', 'Mobile Numbers', 'Emails', 'Address', 'City', 'State', 'Notes']];
    for (const card of cards) {
        const lines = card.split(/\r?\n/).map((l) => l.replace(/^item\d+\./i, ''));
        const get = (tag) => lines.filter((l) => new RegExp(`^${tag}[;:]`, 'i').test(l)).map(value);
        const adr = get('ADR')[0]?.split(';') || [];
        const name = get('FN')[0] || (get('N')[0] || '').split(';').filter(Boolean).reverse().join(' ');
        rows.push([
            name,
            (get('ORG')[0] || '').split(';').filter(Boolean).join(' '),
            get('TEL').join(', '),
            get('EMAIL').join(', '),
            [adr[2], adr[1]].filter(Boolean).join(', '),
            adr[3] || '',
            adr[4] || '',
            get('NOTE').join(' ')
        ]);
    }
    return rows;
}

// Rows with the first one as headings -> objects, as sheet_to_json gives them.
export function rowsToObjects([head = [], ...rows]) {
    const names = head.map((h, i) => String(h ?? '').trim() || `Column ${i + 1}`);
    return rows.map((r) => Object.fromEntries(names.map((n, i) => [n, r[i] ?? ''])));
}

export async function readSpreadsheet(file) {
    if (isWordFile(file)) return wordRows(await readWord(file));
    const name = file.name.toLowerCase();
    if (/\.(vcf|vcard)$/.test(name)) return parseVcf(await file.text());
    if (/\.(csv|tsv|txt|tab|prn)$/.test(name) || file.type.startsWith('text/plain') || file.type === 'text/csv') {
        const text = await file.text();
        return parseCsv(text, guessDelimiter(text));
    }
    // Excel (old and new), OpenOffice, Numbers, HTML tables and the rest: SheetJS reads them all.
    const { read, utils } = await import('xlsx');
    let book;
    try {
        book = read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    } catch {
        throw new Error('This file could not be read. Save it from Excel as .xlsx or .csv and try again');
    }
    // The first sheet that has something in it.
    for (const sheetName of book.SheetNames) {
        const rows = utils.sheet_to_json(book.Sheets[sheetName], { header: 1, raw: true, defval: '', blankrows: false });
        if (rows.some((r) => r.some((c) => String(c ?? '').trim() !== ''))) return rows;
    }
    return [];
}

const escapeCsv = (value) => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

// The byte order mark makes Excel read the file as UTF-8.
export const csvBlob = (headers, rows) =>
    new Blob(['\uFEFF' + [headers, ...rows].map((cells) => cells.map((c) => escapeCsv(String(c ?? ''))).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });

export function downloadCsv(filename, headers, rows) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(csvBlob(headers, rows));
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
}

const normalize = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const cellToString = (cell) => {
    if (cell === null || cell === undefined) return '';
    if (cell instanceof Date) {
        // Excel stores a time without a date as a moment on its day zero (1899/1900).
        const iso = cell.toISOString();
        return cell.getUTCFullYear() <= 1900 ? iso.slice(11, 16) : iso.slice(0, 10);
    }
    return String(cell).trim();
};

/**
 * Turns raw rows into records using the first row as headers.
 * columns: [{ key, label, aliases?, required? }] — a header matches a column by its key, label or an alias.
 * Returns { records, rowNumbers, unknownHeaders, missingRequired }.
 */
//
// options (for files in any layout):
//   guess(values)  - for a column with an unknown heading: the column key its values look like, or null
//   fillRequired   - a required column with no heading of its own takes the first column left over
//   otherKey       - columns still unknown are kept in this column as "Heading: value"
// With these, a sheet without a heading row is read too (its first row is then data).
export function rowsToRecords(rows, columns, { guess, fillRequired = false, otherKey } = {}) {
    const width = Math.max(0, ...rows.map((r) => r.length));
    // Skip empty rows above the table.
    const start = rows.findIndex((r) => r.some((c) => cellToString(c) !== ''));
    const table = start > 0 ? rows.slice(start) : rows;
    const byHeader = new Map();
    for (const column of columns) {
        byHeader.set(normalize(column.key), column);
        byHeader.set(normalize(column.label), column);
        column.aliases?.forEach((alias) => byHeader.set(normalize(alias), column));
    }

    let [headerRow = [], ...dataRows] = table;
    let mapping = headerRow.map((header) => byHeader.get(normalize(header)) || null);
    let firstDataRow = (start > 0 ? start : 0) + 2;
    let headerless = false;
    const flexible = Boolean(guess || fillRequired || otherKey);
    // No heading matched and the first row holds data (a number, phone or email), not headings.
    const firstRowIsData = headerRow.some((c) => typeof c === 'number' || (guess && guess([cellToString(c)])));
    if (flexible && !mapping.some(Boolean) && firstRowIsData) {
        // Treat the first row as data.
        dataRows = table;
        headerRow = Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
        mapping = headerRow.map(() => null);
        firstDataRow -= 1;
        headerless = true;
    }
    const sample = (i) => dataRows.slice(0, 50).map((r) => cellToString(r[i])).filter(Boolean);
    if (guess) {
        headerRow.forEach((_, i) => {
            if (mapping[i]) return;
            const key = guess(sample(i));
            const column = key && columns.find((c) => c.key === key);
            if (column) mapping[i] = column;
        });
    }
    if (fillRequired) {
        for (const column of columns.filter((c) => c.required)) {
            if (mapping.some((m) => m?.key === column.key)) continue;
            const free = headerRow.findIndex((_, i) => !mapping[i] && sample(i).length > 0);
            if (free >= 0) mapping[free] = column;
        }
    }

    const extra = otherKey ? headerRow.map((h, i) => (!mapping[i] && sample(i).length ? cellToString(h) || `Column ${i + 1}` : null)) : [];
    const unknownHeaders = otherKey ? [] : headerRow.filter((header, i) => !mapping[i] && cellToString(header));
    const present = new Set(mapping.filter(Boolean).map((c) => c.key));
    const missingRequired = columns.filter((c) => c.required && !present.has(c.key)).map((c) => c.label);

    const records = [];
    const rowNumbers = [];
    dataRows.forEach((cells, index) => {
        const record = {};
        mapping.forEach((column, i) => {
            if (!column) return;
            const value = cellToString(cells[i]);
            // Two columns for the same field (e.g. "Mobile 1", "Mobile 2"): keep both.
            record[column.key] = record[column.key] && value ? `${record[column.key]}, ${value}` : record[column.key] || value;
        });
        // Columns without a real heading (a sheet with no heading row) are kept as the bare value.
        const others = extra.map((h, i) => (h && cellToString(cells[i]) ? (headerless ? cellToString(cells[i]) : `${h}: ${cellToString(cells[i])}`) : null)).filter(Boolean);
        if (others.length) record[otherKey] = [record[otherKey], ...others].filter(Boolean).join('; ');
        if (Object.values(record).every((value) => value === '' || value === undefined)) return;
        records.push(record);
        rowNumbers.push(index + firstDataRow);
    });

    return { records, rowNumbers, unknownHeaders, missingRequired };
}
