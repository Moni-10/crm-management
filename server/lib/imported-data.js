import { pool } from '../db/pool.js';

// Search over the imported Excel rows ("Previous Data").
// Scanning hundreds of thousands of JSON rows in MySQL takes several seconds per search, so every
// sheet is kept in memory after its first use. MySQL stays the source of truth: call forgetSheet()
// after changing a sheet's rows and the next search reads that sheet again.

// ---- Excel-style column filters ---------------------------------------------
// filters: { "<column>": { op, value, values: [], excluded: [] } }
//   op: contains | notContains | equals | notEquals | startsWith | endsWith |
//       gt | lt | gte | lte | blank | notBlank
//   values: cell values to keep (the Excel checkbox list; '' = blanks)
//   excluded: cell values to hide (everything else stays)
const TEXT_OPS = {
    contains: (cell, v) => cell.includes(v),
    notContains: (cell, v) => !cell.includes(v),
    equals: (cell, v) => cell === v,
    notEquals: (cell, v) => cell !== v,
    startsWith: (cell, v) => cell.startsWith(v),
    endsWith: (cell, v) => cell.endsWith(v)
};
const NUM_OPS = {
    gt: (cell, v) => cell > v,
    lt: (cell, v) => cell < v,
    gte: (cell, v) => cell >= v,
    lte: (cell, v) => cell <= v
};
const NUMBER_RE = /^-?\d+(\.\d+)?$/;

// The same column is named differently in some sheets; keep in sync with src/pages/ImportedData/columns.js.
const COLUMN_ALIASES = { 'S.NO.': 'sno.', DATE: 'date', MACHINES: 'machine' };
const columnOf = (key) => (Object.hasOwn(COLUMN_ALIASES, key) ? COLUMN_ALIASES[key] : key);

// Excel cells often carry line breaks, tabs or non-breaking spaces; treat them all as plain spaces.
const clean = (v) => (v == null ? '' : String(v).replace(/[ \t\r\n]/g, ' ').trim());
const fold = (v) => clean(v).toLowerCase();

const sheets = new Map(); // sheet name -> Promise<{ rows, keys, columns }>

// One pass over the table: far quicker than using the sheet index, which looks up every row separately.
async function readSheets(names) {
    const [found] = await pool.query(
        'SELECT id, sheet_name, `row_number`, data FROM imported_data IGNORE INDEX (idx_sheet) WHERE sheet_name IN (?)',
        [names]
    );
    const bySheet = new Map(names.map((name) => [name, []]));
    for (const row of found) bySheet.get(row.sheet_name)?.push(row);
    return new Map([...bySheet].map(([name, rows]) => [name, prepareSheet(name, rows)]));
}

function prepareSheet(name, found) {
    found.sort((a, b) => a.row_number - b.row_number);
    const keys = new Map(); // column -> the key this sheet uses for it
    const filled = new Set();
    const rows = found.map((r) => {
        const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
        const cells = [];
        for (const [key, value] of Object.entries(data)) {
            const column = columnOf(key);
            if (!keys.has(column)) keys.set(column, key);
            const text = fold(value);
            if (text) {
                filled.add(column);
                cells.push(text);
            }
        }
        return { id: r.id, sheet_name: name, row_number: r.row_number, data, text: cells.join('\n') };
    });
    // Columns without a heading in Excel (__EMPTY…) only matter when something is written in them.
    const columns = [...keys.keys()].filter((c) => !c.startsWith('__EMPTY') || filled.has(c));
    return { rows, keys, columns };
}

export function forgetSheet(name) {
    sheets.delete(name);
}

async function loadSheets() {
    const [found] = await pool.query('SELECT DISTINCT sheet_name FROM imported_data ORDER BY sheet_name DESC');
    const names = found.map((r) => r.sheet_name);
    for (const name of sheets.keys()) if (!names.includes(name)) sheets.delete(name);

    const missing = names.filter((name) => !sheets.has(name));
    if (missing.length > 0) {
        const reading = readSheets(missing);
        for (const name of missing) {
            const sheet = reading.then((read) => read.get(name));
            sheets.set(name, sheet);
            // Do not remember a failed read.
            sheet.catch(() => { if (sheets.get(name) === sheet) sheets.delete(name); });
        }
    }
    const loaded = await Promise.all(names.map((name) => sheets.get(name)));
    return names.map((name, i) => ({ name, ...loaded[i] }));
}

// Turns the filters into one test per column. `skipColumn` leaves out that column's own
// filter so its value list still shows every option (as Excel does).
function buildTests(filters, skipColumn) {
    const tests = [];
    for (const [column, f] of Object.entries(filters)) {
        if (column === skipColumn || !f || typeof f !== 'object') continue;
        const checks = [];

        if (Array.isArray(f.values) && f.values.length > 0) {
            const keep = new Set(f.values.map(fold));
            checks.push((cell) => keep.has(cell));
        }
        if (Array.isArray(f.excluded) && f.excluded.length > 0) {
            const hide = new Set(f.excluded.map(fold));
            checks.push((cell) => !hide.has(cell));
        }

        const value = fold(f.value);
        if (f.op === 'blank') {
            checks.push((cell) => cell === '');
        } else if (f.op === 'notBlank') {
            checks.push((cell) => cell !== '');
        } else if (value !== '' && Object.hasOwn(TEXT_OPS, f.op)) {
            checks.push((cell) => TEXT_OPS[f.op](cell, value));
        } else if (value !== '' && Object.hasOwn(NUM_OPS, f.op) && !Number.isNaN(Number(value))) {
            const number = Number(value);
            checks.push((cell) => NUMBER_RE.test(cell) && NUM_OPS[f.op](Number(cell), number));
        }

        if (checks.length > 0) tests.push({ column, checks });
    }
    return tests;
}

function matchingRows(sheet, words, tests) {
    if (words.length === 0 && tests.length === 0) return sheet.rows;
    return sheet.rows.filter((row) =>
        words.every((word) => row.text.includes(word)) &&
        tests.every(({ column, checks }) => {
            const cell = fold(row.data[sheet.keys.get(column)]);
            return checks.every((check) => check(cell));
        }));
}

// Every word must appear somewhere in the row; part of a word, a number or an email is enough.
const wordsOf = (q) => fold(q).split(/\s+/).filter(Boolean);

export async function searchImportedData({ q, sheetName, filters, page, pageSize }) {
    const all = await loadSheets();
    const words = wordsOf(q);
    const tests = buildTests(filters);

    const items = [];
    const columns = new Set();
    const sheetCounts = {}; // matches in every sheet, also when only one is shown
    const start = (page - 1) * pageSize;
    let total = 0;
    for (const sheet of all) {
        const matches = matchingRows(sheet, words, tests);
        sheetCounts[sheet.name] = matches.length;
        if (sheetName && sheet.name !== sheetName) continue;

        sheet.columns.forEach((c) => columns.add(c));
        const from = Math.max(0, start - total);
        if (items.length < pageSize) {
            for (const { text: _text, ...row } of matches.slice(from, from + pageSize - items.length)) items.push(row);
        }
        total += matches.length;
    }

    return { items, total, sheets: all.map((s) => s.name).reverse(), sheetCounts, columns: [...columns] };
}

// Unique values of one column (Excel's checkbox list), honouring the search, sheet and
// every other column's filter.
export async function distinctValues({ q, sheetName, filters, column, search, limit }) {
    const words = wordsOf(q);
    const tests = buildTests(filters, column);
    const wanted = fold(search);

    const counts = new Map(); // lower-case value -> { value, count }
    for (const sheet of await loadSheets()) {
        if (sheetName && sheet.name !== sheetName) continue;
        const key = sheet.keys.get(column);
        for (const row of matchingRows(sheet, words, tests)) {
            const value = clean(row.data[key]);
            const folded = value.toLowerCase();
            if (wanted && !folded.includes(wanted)) continue;
            const seen = counts.get(folded);
            if (seen) seen.count += 1;
            else counts.set(folded, { value, count: 1 });
        }
    }

    const sorted = [...counts.keys()].sort(); // '' (blanks) comes first
    return { values: sorted.slice(0, limit).map((k) => counts.get(k)), truncated: sorted.length > limit };
}

// Read everything once at startup so the first search is quick too.
export const warmImportedData = () => loadSheets().catch((error) => console.error('Could not preload the imported data:', error.message));
