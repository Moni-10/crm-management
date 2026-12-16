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

// Bulk edit, like Excel's Find & Replace or typing into selected cells.
//   cells   - [{ id, column }]: exactly these cells (selected in the table); otherwise
//   ids     - these rows (the ticked ones); otherwise every row matching q/sheetName/filters
//   column  - the column to change, or '*' for every column (not used with cells)
//   mode    - 'set': the cell becomes `value`
//             'replace': `find` inside the cell becomes `value`; matchCase and wholeCell work as in Excel
//   dryRun  - only count what would change
// -> { changed: cells changed, rows: rows changed }
const UPDATE_BATCH = 500;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function cellChanger({ mode, find, value, matchCase, wholeCell }) {
    const newValue = String(value ?? '');
    if (mode !== 'replace') return () => newValue;
    const text = String(find);
    if (wholeCell) {
        const wanted = matchCase ? text : text.toLowerCase();
        return (old) => ((matchCase ? old.trim() : old.trim().toLowerCase()) === wanted ? newValue : old);
    }
    const pattern = new RegExp(escapeRegExp(text), matchCase ? 'g' : 'gi');
    return (old) => old.replace(pattern, () => newValue);
}

export async function bulkUpdateImportedData({ q, sheetName, filters, ids, cells, column, mode, find, value, matchCase, wholeCell, dryRun }) {
    const words = wordsOf(q);
    const tests = buildTests(filters || {});
    const change = cellChanger({ mode, find, value, matchCase, wholeCell });

    // row id -> columns to change in it (only when cells are given)
    const cellColumns = new Map();
    for (const cell of Array.isArray(cells) ? cells : []) {
        if (!cell?.id || !cell.column) continue;
        if (!cellColumns.has(cell.id)) cellColumns.set(cell.id, new Set());
        cellColumns.get(cell.id).add(cell.column);
    }
    const onlyRows = cellColumns.size > 0 ? cellColumns : Array.isArray(ids) && ids.length > 0 ? new Set(ids) : null;

    const changes = [];
    const touched = new Set();
    let changedCells = 0;
    for (const sheet of await loadSheets()) {
        if (sheetName && !onlyRows && sheet.name !== sheetName) continue;
        const keyOf = (c) => sheet.keys.get(c) ?? c;
        const rows = onlyRows ? sheet.rows.filter((r) => onlyRows.has(r.id)) : matchingRows(sheet, words, tests);
        for (const row of rows) {
            const keys = cellColumns.size > 0
                ? [...cellColumns.get(row.id)].map(keyOf)
                : column === '*' ? Object.keys(row.data) : [keyOf(column)];
            const data = { ...row.data };
            let rowChanged = false;
            for (const key of keys) {
                const old = data[key] == null ? '' : String(data[key]);
                const next = change(old);
                if (next === old) continue;
                data[key] = next;
                rowChanged = true;
                changedCells += 1;
            }
            if (!rowChanged) continue;
            changes.push({ id: row.id, data });
            touched.add(sheet.name);
        }
    }
    if (dryRun || changes.length === 0) return { changed: changedCells, rows: changes.length };

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const now = new Date();
        for (let i = 0; i < changes.length; i += UPDATE_BATCH) {
            const batch = changes.slice(i, i + UPDATE_BATCH);
            const dataCase = batch.map(() => 'WHEN ? THEN ?').join(' ');
            const params = [
                ...batch.flatMap((c) => [c.id, JSON.stringify(c.data)]),
                ...batch.flatMap((c) => [c.id, Object.values(c.data).filter((v) => v).join(' ')]),
                now,
                batch.map((c) => c.id)
            ];
            await conn.query(
                `UPDATE imported_data SET data = CASE id ${dataCase} END, search_text = CASE id ${dataCase} END, updated_at = ? WHERE id IN (?)`,
                params
            );
        }
        await conn.commit();
    } catch (error) {
        await conn.rollback().catch(() => {});
        throw error;
    } finally {
        conn.release();
        touched.forEach(forgetSheet);
    }
    return { changed: changedCells, rows: changes.length };
}

// Read everything once at startup so the first search is quick too.
export const warmImportedData = () => loadSheets().catch((error) => console.error('Could not preload the imported data:', error.message));
